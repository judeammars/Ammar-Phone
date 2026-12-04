/* Local, dependency-free 3D obby for Ammar Phone. */
(function(){
"use strict";
const platforms=[
 {x:0,z:0,w:5,d:5,y:0,c:"#83c6a1",checkpoint:true},
 {x:1.1,z:5.5,w:3.3,d:3.5,y:.2,c:"#f6b7c9"},
 {x:-.6,z:10.4,w:3.3,d:3.4,y:.45,c:"#a9a4ed"},
 {x:0,z:15.3,w:4.6,d:3.6,y:.2,c:"#88d1c7",checkpoint:true},
 {x:-1.4,z:20.1,w:3.1,d:3.1,y:.55,c:"#f4cc85"},
 {x:1.0,z:24.8,w:3.2,d:3.3,y:.8,c:"#efb0cb"},
 {x:0,z:29.7,w:4.4,d:3.5,y:.4,c:"#94c7ed",checkpoint:true},
 {x:1.2,z:34.6,w:3.1,d:3.4,y:.7,c:"#bcacee"},
 {x:-.6,z:39.5,w:3.4,d:3.5,y:1,c:"#f6c98e"},
 {x:0,z:44.8,w:5,d:5,y:.7,c:"#91d5aa",checkpoint:true,finish:true}
];
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function makePlayer(){return {x:0,y:0,z:0,vy:0,ground:0,checkpoint:0,stage:1,deaths:0,won:false,walk:0}}
function contains(p,x,z){return Math.abs(x-p.x)<=p.w/2+.16&&Math.abs(z-p.z)<=p.d/2+.16}
function respawn(s){const p=platforms[s.checkpoint];s.x=p.x;s.z=p.z;s.y=p.y;s.vy=0;s.ground=s.checkpoint;s.deaths++;s.walk=0}
function step(s,dt,dx,dz,jump){
 if(s.won)return;
 const len=Math.hypot(dx,dz);if(len>1){dx/=len;dz/=len}
 s.x+=dx*5.6*dt;s.z+=dz*5.6*dt;s.walk+=Math.hypot(dx,dz)*dt*10;
 const old=s.y;
 if(jump&&s.ground!==null){s.vy=8.4;s.ground=null}
 if(s.ground!==null&&!contains(platforms[s.ground],s.x,s.z))s.ground=null;
 if(s.ground===null){
  s.vy-=21*dt;s.y+=s.vy*dt;
  if(s.vy<=0){
   let landing=-1;for(let i=0;i<platforms.length;i++){const p=platforms[i];if(old>=p.y-.04&&s.y<=p.y&&contains(p,s.x,s.z)&&(landing<0||p.y>platforms[landing].y))landing=i}
   if(landing>=0){const p=platforms[landing];s.y=p.y;s.vy=0;s.ground=landing;s.stage=Math.max(s.stage,landing+1);if(p.checkpoint&&landing>=s.checkpoint)s.checkpoint=landing;if(p.finish)s.won=true}
  }
 }else{s.y=platforms[s.ground].y;s.vy=0}
 if(s.y< -7||Math.abs(s.x)>25||s.z< -25||s.z>70)respawn(s);
}
function mount(root){
 const canvas=root.querySelector("canvas"),ctx=canvas.getContext("2d",{alpha:false});
 if(!ctx)throw Error("Canvas unavailable.");
 const status=root.querySelector(".ob-stage"),attempts=root.querySelector(".ob-attempts"),overlay=root.querySelector(".ob-win"),stick=root.querySelector(".ob-joystick"),knob=root.querySelector(".ob-knob");
 let s=makePlayer(),alive=true,raf=0,last=0,jump=false,joy={x:0,z:0,id:null},keys=new Set(),cam={x:0,y:5.7,z:-8},lastStage=0,lastDeaths=-1,wasWon=false;
 const dispose=[];
 const listen=(target,name,fn,opts)=>{target.addEventListener(name,fn,opts);dispose.push(()=>target.removeEventListener(name,fn,opts))};
 function clear(){keys.clear();joy={x:0,z:0,id:null};knob.style.transform="translate(0,0)";jump=false}
 function reset(){s=makePlayer();cam={x:0,y:5.7,z:-8};overlay.hidden=true;wasWon=false;clear()}
 const relevant=e=>!e.target.closest?.("input,textarea,select,[contenteditable],#ammar-workspace")&&!document.querySelector("dialog[open]");
 listen(document,"keydown",e=>{if(!relevant(e))return;const k=e.key.toLowerCase();if(!["w","a","s","d","arrowup","arrowleft","arrowdown","arrowright"," "].includes(k))return;e.preventDefault();e.stopPropagation();if(k===" "){if(!e.repeat)jump=true}else keys.add(k)},true);
 listen(document,"keyup",e=>{keys.delete(e.key.toLowerCase())},true);
 listen(window,"blur",clear);listen(document,"visibilitychange",()=>{clear();last=0});
 function steer(e){if(joy.id!==e.pointerId)return;const r=stick.getBoundingClientRect(),limit=r.width*.32;let x=(e.clientX-r.left-r.width/2)/limit,y=(e.clientY-r.top-r.height/2)/limit;const len=Math.hypot(x,y);if(len>1){x/=len;y/=len}joy.x=x;joy.z=-y;knob.style.transform="translate("+x*limit+"px,"+y*limit+"px)"}
 listen(stick,"pointerdown",e=>{if(joy.id!==null)return;e.preventDefault();joy.id=e.pointerId;stick.setPointerCapture(e.pointerId);steer(e)});
 listen(stick,"pointermove",steer);
 const release=e=>{if(joy.id===e.pointerId){joy={x:0,z:0,id:null};knob.style.transform="translate(0,0)"}};
 for(const event of ["pointerup","pointercancel","lostpointercapture"])listen(stick,event,release);
 listen(root.querySelector(".ob-jump"),"pointerdown",e=>{e.preventDefault();jump=true});
 listen(root.querySelector(".ob-jump"),"click",e=>{if(e.detail===0)jump=true});
 listen(root.querySelector(".ob-reset"),"click",()=>{respawn(s);cam.x=s.x;cam.y=s.y+5.7;cam.z=s.z-8});
 listen(root.querySelector(".ob-replay"),"click",reset);
 function tint(hex,f){const n=parseInt(hex.slice(1),16);return "rgb("+[n>>16&255,n>>8&255,n&255].map(v=>Math.round(clamp(v*f,0,255))).join(",")+")"}
 function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const ratio=Math.min(devicePixelRatio||1,1.6),W=Math.round(w*ratio),H=Math.round(h*ratio);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
  ctx.setTransform(ratio,0,0,ratio,0,0);
  const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,"#8cc8f2");sky.addColorStop(1,"#e8f4fd");ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  ctx.fillStyle="#ffffff99";for(let i=0;i<5;i++){const x=((i*113-cam.z*2)% (w+110)+w+110)%(w+110)-55,y=22+(i%3)*35;ctx.beginPath();ctx.ellipse(x,y,34,9,0,0,Math.PI*2);ctx.ellipse(x+12,y-7,19,12,0,0,Math.PI*2);ctx.fill()}
  const f=Math.min(w,h)*1.17,faces=[],forward={y:-.45,z:.893},up={y:.893,z:.45};
  function project(v){const x=v[0]-cam.x,y=v[1]-cam.y,z=v[2]-cam.z,d=y*forward.y+z*forward.z;if(d<.35)return null;return {x:w/2+x*f/d,y:h*.48-(y*up.y+z*up.z)*f/d,d}}
  function box(x,y,z,bw,bh,bd,c){
   const X=x-bw/2,Y=y,Z=z-bd/2,U=x+bw/2,V=y+bh,T=z+bd/2;
   const v=[[X,Y,Z],[U,Y,Z],[U,V,Z],[X,V,Z],[X,Y,T],[U,Y,T],[U,V,T],[X,V,T]];
   const sides=[[[0,3,2,1],[0,0,-1],.84],[[4,5,6,7],[0,0,1],.74],[[0,4,7,3],[-1,0,0],.77],[[1,2,6,5],[1,0,0],.92],[[3,7,6,2],[0,1,0],1.1],[[0,1,5,4],[0,-1,0],.58]];
   for(const [ids,n,shade] of sides){
    const center=ids.reduce((a,i)=>a.map((q,k)=>q+v[i][k]/4),[0,0,0]);
    if(n[0]*(cam.x-center[0])+n[1]*(cam.y-center[1])+n[2]*(cam.z-center[2])<=0)continue;
    const pts=ids.map(i=>project(v[i]));if(pts.some(p=>!p))continue;
    faces.push({pts,d:pts.reduce((a,p)=>a+p.d,0)/4,color:tint(c,shade)})
   }
  }
  for(const [i,p] of platforms.entries()){
   if(p.z<cam.z-3||p.z>cam.z+40)continue;
   box(p.x,p.y-.48,p.z,p.w,.48,p.d,p.c);
   if(p.checkpoint){box(p.x,p.y+.008,p.z,Math.min(1.7,p.w-.3),.035,1.2,p.finish?"#f5b6c6":"#e9f7e8");box(p.x-p.w/2+.25,p.y,p.z+.7,.12,1.6,.12,"#f5f5f3");box(p.x-p.w/2+.58,p.y+1.15,p.z+.7,.65,.44,.1,p.finish?"#e45483":"#ffcd69")}
   if(p.finish){box(-1.5,p.y,p.z+1.7,.23,2.1,.23,"#f5f0e6");box(1.5,p.y,p.z+1.7,.23,2.1,.23,"#f5f0e6");box(0,p.y+1.9,p.z+1.7,3.2,.4,.45,"#ed86a6")}
  }
  const y=s.y,sw=Math.sin(s.walk)*.11,skin="#efc08b";
  box(s.x-.16,y,s.z+sw,.25,.39,.32,"#304263");box(s.x+.16,y,s.z-sw,.25,.39,.32,"#304263");
  box(s.x,y+.39,s.z,.65,.56,.34,"#5a91d8");
  box(s.x-.43,y+.40,s.z-sw,.19,.53,.23,skin);box(s.x+.43,y+.40,s.z+sw,.19,.53,.23,skin);
  box(s.x,y+.95,s.z,.48,.46,.43,skin);box(s.x,y+1.35,s.z,.50,.15,.45,"#523a32");
  faces.sort((a,b)=>b.d-a.d);for(const face of faces){ctx.beginPath();ctx.moveTo(face.pts[0].x,face.pts[0].y);for(const p of face.pts.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.fillStyle=face.color;ctx.fill();ctx.strokeStyle="#26324c18";ctx.lineWidth=.7;ctx.stroke()}
 }
 function frame(t){
  if(!alive)return;
  if(!root.isConnected){stop();return}
  const dt=last?Math.min(.035,(t-last)/1000):0;last=t;
  if(!document.hidden){
   let dx=joy.x+(keys.has("d")||keys.has("arrowright")?1:0)-(keys.has("a")||keys.has("arrowleft")?1:0);
   let dz=joy.z+(keys.has("w")||keys.has("arrowup")?1:0)-(keys.has("s")||keys.has("arrowdown")?1:0);
   const oldDeaths=s.deaths;step(s,dt,dx,dz,jump);jump=false;
   const k=s.deaths!==oldDeaths?1:Math.min(1,dt*7);
   cam.x+=(s.x-cam.x)*k;cam.y+=(s.y+5.7-cam.y)*k;cam.z+=(s.z-8-cam.z)*k;
   if(lastStage!==s.stage){lastStage=s.stage;status.textContent="Stage "+s.stage+" / "+platforms.length}
   if(lastDeaths!==s.deaths){lastDeaths=s.deaths;attempts.textContent="Falls: "+s.deaths}
   if(s.won&&!wasWon){wasWon=true;overlay.hidden=false;clear()}
   draw();
  }
  raf=requestAnimationFrame(frame);
 }
 function stop(){if(!alive)return;alive=false;cancelAnimationFrame(raf);for(const fn of dispose)fn();clear()}
 raf=requestAnimationFrame(frame);return stop;
}
window.AmmarObby={mount};
})();