/* ---------------------------- AI / DEDUCTION TARGETS ---------------------------- */
function createEntity(name,info,danger,r,c){
  const p=cellToWorld(r,c);
  const group=new THREE.Group();
  const bodyMat=new THREE.MeshStandardMaterial({color:0x141414,transparent:true,opacity:.88,roughness:1});
  const eyeMat=new THREE.MeshBasicMaterial({color:0x550000});
  const torso=new THREE.Mesh(new THREE.CylinderGeometry(.22,.32,1.1,8),bodyMat); torso.position.y=.75; group.add(torso);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.2,10,10),bodyMat); head.position.y=1.45; group.add(head);
  const eyeL=new THREE.Mesh(new THREE.SphereGeometry(.03,6,6),eyeMat); eyeL.position.set(-.07,1.46,.17); group.add(eyeL);
  const eyeR=new THREE.Mesh(new THREE.SphereGeometry(.03,6,6),eyeMat); eyeR.position.set(.07,1.46,.17); group.add(eyeR);

  group.position.set(p.x,0,p.z);
  group.visible=false;
  scene.add(group);

  state.targets.push({
    name:name,info:info,danger:danger,
    group:group,eyeL:eyeL,eyeR:eyeR,
    r:r,c:c,x:p.x,z:p.z,
    aiState:"HIDDEN",
    discovered:false,
    dead:false,
    patrolTarget:null,
    aiTimer:0,
    losTimer:0,
    speed:1.0
  });
}

function pickRandomFloorCell(){
  let r,c,tries=0;
  do{
    r=1+((Math.random()*(CONFIG.GRID_H-2))|0);
    c=1+((Math.random()*(CONFIG.GRID_W-2))|0);
    tries++;
  }while(grid[r][c]!==1&&tries<200);
  return {r,c};
}

function hasLineOfSight(x1,z1,x2,z2){
  if(!wallMesh)return true;
  const dx=x2-x1,dz=z2-z1;
  const dist=Math.hypot(dx,dz);
  if(dist<.01)return true;
  raycaster.set(new THREE.Vector3(x1,1.2,z1), new THREE.Vector3(dx/dist,0,dz/dist));
  raycaster.far=dist;
  const hits=raycaster.intersectObject(wallMesh);
  return hits.length===0;
}

function noiseRadiusForPlayer(){
  if(state.sprinting)return 13;
  if(state.crouching)return 3;
  return 7;
}

function updateEntity(t,delta){
  if(t.dead||t.aiState==="HIDDEN")return;

  const dx=state.posX-t.x, dz=state.posZ-t.z;
  const dist=Math.hypot(dx,dz);

  // throttle far-away AI for performance
  const interval = dist>35?1.0 : dist>18?.35:0;
  t.aiTimer+=delta;
  if(t.aiTimer<interval)return;
  t.aiTimer=0;

  const los=dist<20?hasLineOfSight(t.x,t.z,state.posX,state.posZ):false;
  const heard=dist<noiseRadiusForPlayer();

  if(t.aiState==="IDLE"||t.aiState==="PATROL"){
    if((los&&dist<12)||heard){
      t.aiState="INVESTIGATE";
      t.patrolTarget={x:state.posX,z:state.posZ};
      t.losTimer=0;
    }else if(t.aiState==="IDLE"){
      t.aiState="PATROL";
      const cell=pickRandomFloorCell();
      const w=cellToWorld(cell.r,cell.c);
      t.patrolTarget=w;
    }
  }else if(t.aiState==="INVESTIGATE"){
    t.patrolTarget={x:state.posX,z:state.posZ};
    if(los&&dist<8){
      t.aiState="CHASE";
      t.losTimer=0;
    }else if(!los&&!heard){
      t.losTimer+=interval||.35;
      if(t.losTimer>3)t.aiState="SEARCH";
    }
  }else if(t.aiState==="CHASE"){
    t.patrolTarget={x:state.posX,z:state.posZ};
    if(!los){
      t.losTimer+=interval||.35;
      if(t.losTimer>2)t.aiState="SEARCH";
    }else{
      t.losTimer=0;
      if(dist<1.4){
        state.hp=Math.max(0,state.hp-14*delta*4);
        if(Math.random()<.02)spatialGrowl(t.group);
      }
    }
  }else if(t.aiState==="SEARCH"){
    if(!t.patrolTarget)t.patrolTarget=pickRandomFloorCell();
    const arrived=Math.hypot(t.x-t.patrolTarget.x,t.z-t.patrolTarget.z)<1;
    if(arrived){
      t.aiState="PATROL";
      const cell=pickRandomFloorCell();
      t.patrolTarget=cellToWorld(cell.r,cell.c);
    }
    if(los&&dist<10){ t.aiState="INVESTIGATE"; t.patrolTarget={x:state.posX,z:state.posZ}; t.losTimer=0; }
  }

  // movement toward patrolTarget
  if(t.patrolTarget){
    const tx=t.patrolTarget.x-t.x, tz=t.patrolTarget.z-t.z;
    const d=Math.hypot(tx,tz);
    if(d>.3){
      const spd = t.aiState==="CHASE"?2.6 : t.aiState==="INVESTIGATE"?1.8 : 1.0;
      let nx=t.x+(tx/d)*spd*delta;
      let nz=t.z+(tz/d)*spd*delta;
      const resolved=resolveCollision(nx,nz,.3);
      t.x=resolved.x; t.z=resolved.z;
      t.group.position.set(t.x,0,t.z);
      t.group.rotation.y=Math.atan2(tx,tz);
    }
  }

  const angry=t.aiState==="CHASE"||t.aiState==="INVESTIGATE";
  t.eyeL.material.color.setHex(angry?0xff2020:0x550000);
  t.eyeR.material.color.setHex(angry?0xff2020:0x550000);
}
