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
/* ===== تحريك الشخصية ===== */
(function(){
  const keys={}; let M=null;

  function addLimbs(t){
    const mat=t.group.children[0].material;
    function limb(x,y,len,r){
      const p=new THREE.Group(); p.position.set(x,y,0);
      const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r*.8,len,6),mat);
      m.position.y=-len/2; p.add(m); t.group.add(p); return p;
    }
    t.limbs={aL:limb(-.32,1.2,.75,.06),aR:limb(.32,1.2,.75,.06),
             lL:limb(-.12,.3,.3,.07),lR:limb(.12,.3,.3,.07)};
    t.ph=0; t.spd=0; t.lx=t.x; t.lz=t.z; t.mh=0;
  }

  function animate(t,delta){
    if(!t.limbs)addLimbs(t);
    const L=t.limbs;
    const moved=Math.hypot(t.x-t.lx,t.z-t.lz)/Math.max(delta,.001);
    t.lx=t.x; t.lz=t.z;
    t.spd+=(Math.min(moved,3)-t.spd)*Math.min(1,delta*6);
    t.ph+=delta*(2+t.spd*4);
    const s=Math.sin(t.ph), k=Math.min(t.spd,2.6)*.35;
    L.lL.rotation.x=s*k; L.lR.rotation.x=-s*k;
    if(t.aiState==="CHASE"||t.armsUp){
      L.aL.rotation.x=-1.4+s*.1; L.aR.rotation.x=-1.4-s*.1;
    }else{
      L.aL.rotation.x=-s*k; L.aR.rotation.x=s*k;
    }
    t.group.position.y=Math.abs(s)*.05*Math.min(t.spd,2);
    t.group.children[1].rotation.z=Math.sin(t.ph*.5)*.08;
    t.group.children[0].scale.y=1+Math.sin(t.ph*.4)*.015;
  }

  function manualStep(t,delta){
    if(keys.L)t.mh+=2.8*delta;
    if(keys.R)t.mh-=2.8*delta;
    const mv=keys.U?1:keys.D?-.6:0;
    const r=resolveCollision(t.x+Math.sin(t.mh)*mv*2.5*delta,
                             t.z+Math.cos(t.mh)*mv*2.5*delta,.3);
    t.x=r.x; t.z=r.z;
    t.group.position.set(t.x,0,t.z);
    t.group.rotation.y=t.mh;
    t.group.visible=true;
  }

  const orig=updateEntity;
  updateEntity=function(t,delta){
    if(t===M) manualStep(t,delta); else orig(t,delta);
    if(!t.dead && t.group.visible) animate(t,delta);
  };

  /* واجهة التحكم */
  const ui=document.createElement('div');
  ui.style.cssText='position:fixed;left:8px;bottom:8px;z-index:99;display:none;grid-template-columns:repeat(3,54px);gap:5px';
  function btn(txt,col,row,fn,hold){
    const b=document.createElement('button');
    b.textContent=txt;
    b.style.cssText='height:54px;font-size:22px;border:0;border-radius:12px;background:rgba(255,255,255,.3);color:#fff;grid-column:'+col+';grid-row:'+row;
    if(hold){
      const on=e=>{e.preventDefault();keys[hold]=1}, off=()=>{keys[hold]=0};
      b.addEventListener('touchstart',on,{passive:false});
      b.addEventListener('touchend',off);b.addEventListener('touchcancel',off);
      b.addEventListener('mousedown',on);b.addEventListener('mouseup',off);b.addEventListener('mouseleave',off);
    }else b.onclick=fn;
    ui.appendChild(b);
  }
  btn('▲',2,1,null,'U'); btn('◀',1,2,null,'L'); btn('▼',2,2,null,'D'); btn('▶',3,2,null,'R');
  btn('✋',3,1,function(){ if(M)M.armsUp=!M.armsUp; });
  document.body.appendChild(ui);

  const tog=document.createElement('button');
  tog.textContent='🎮';
  tog.style.cssText='position:fixed;top:8px;right:8px;z-index:99;width:46px;height:46px;font-size:22px;border:0;border-radius:12px;background:rgba(255,255,255,.3)';
  tog.onclick=function(){
    if(M){M.armsUp=false;M=null;ui.style.display='none';return}
    M=state.targets.find(x=>!x.dead)||null;
    if(M){M.mh=M.group.rotation.y;ui.style.display='grid'}
  };
  document.body.appendChild(tog);

  const km={i:'U',k:'D',j:'L',l:'R'};
  addEventListener('keydown',e=>{if(km[e.key])keys[km[e.key]]=1});
  addEventListener('keyup',e=>{if(km[e.key])keys[km[e.key]]=0});
})();
