/* Última farola · render.js — Dibujo y legibilidad en pantalla.
   Scripts clásicos cargados en orden desde index.html: comparten
   el ámbito global, sin build ni dependencias. */
/* ===== Legibilidad: qué es cada zombi, qué amenaza y qué toca aprender ===== */
const KIND={fast:{c:'#ffd23b',w:2.5},brute:{c:'#b388ff',w:4},spit:{c:'#69f06e',w:2.5},sapper:{c:'#ff5a3c',w:3},boss:{c:'#ff3b30',w:5}};
function kindMarker(z){
 const k=KIND[z.kind];if(!k&&!z.spit)return;
 x.save();
 if(k){
  x.globalAlpha=z.kind==='sapper'?.65+.35*Math.sin(now*9):.92;
  x.strokeStyle=k.c;x.lineWidth=k.w;x.beginPath();
  x.arc(z.x,z.y,z.r+4+(z.kind==='sapper'?Math.sin(now*9)*1.5:0),0,TAU);x.stroke();
  x.globalAlpha=1;
 }
 const iy=z.y-z.r-15;
 if(z.kind==='fast'){ // galones hacia ti: viene rápido
  const a=Math.atan2(p.y-z.y,p.x-z.x);
  x.translate(z.x,iy);x.rotate(a);x.strokeStyle='#ffd23b';x.lineWidth=2.5;x.lineCap='round';
  for(const o of[-5,1]){x.beginPath();x.moveTo(o,-5);x.lineTo(o+5,0);x.lineTo(o,5);x.stroke()}
 }else if(z.kind==='brute'){ // barra de vida: lo que queda por tumbar
  const w=38;x.fillStyle='#000a';x.fillRect(z.x-w/2,iy-3,w,6);
  x.fillStyle='#b388ff';x.fillRect(z.x-w/2+1,iy-2,(w-2)*Math.max(0,z.hp/(z.max||z.hp)),4);
 }else if(z.kind==='sapper'){ // aviso: va a por el poste
  x.fillStyle='#ff5a3c';x.beginPath();x.moveTo(z.x,iy-9);x.lineTo(z.x+9,iy+6);x.lineTo(z.x-9,iy+6);x.closePath();x.fill();
  x.fillStyle='#fff';x.font='900 11px system-ui';x.textAlign='center';x.fillText('!',z.x,iy+4);
 }else if(z.kind==='boss'){ // corona de púas girando
  x.translate(z.x,z.y);x.rotate(now*1.2);x.fillStyle='#ff3b30';x.globalAlpha=.85;
  for(let i=0;i<8;i++){x.rotate(TAU/8);x.beginPath();x.moveTo(z.r+7,-5);x.lineTo(z.r+16,0);x.lineTo(z.r+7,5);x.closePath();x.fill()}
  x.globalAlpha=1;
 }
 if(z.spit){ // gota verde; crece justo antes de escupir
  const sc=z.sc??1,r=4+(sc<.45?(.45-sc)*9:0),dx=z.kind==='spit'?0:13;
  x.fillStyle='#69f06e';x.beginPath();x.arc(z.x+dx,iy+2,r,0,TAU);x.fill();
  x.beginPath();x.moveTo(z.x+dx-r*.7,iy+1);x.lineTo(z.x+dx,iy-r-4);x.lineTo(z.x+dx+r*.7,iy+1);x.closePath();x.fill();
 }
 x.restore();
}
function teachWave(){
 if(wave===1){
  hint('move','Muévete con el dedo o WASD · disparas solo');
  if(runR)hint('scrap','Recoge la chatarra ⛭ · también alimenta la farola');
  else if(lamp)hint('fuse','Sigue el fusible azul y tráelo a la farola');
  else hint('dash','Esquiva con ⚡ o Espacio para salir de un cerco');
 }
 if(wave===2){
  if(runR&&runR.kit==='coil')hint('kit','Cada esquiva carga la farola; al llenarla, descarga rayos');
  else{
   hint('dash','Esquiva con ⚡ o Espacio para salir de un cerco');
   if(runR&&runR.kit==='marks')hint('kit','Tus críticos marcan: el marcado explota al morir');
   if(runR&&runR.kit==='drone')hint('kit','El dron recoge chatarra y entra en sobrecarga');
  }
 }
}
function drawOverlays(){
 // Amenaza a la farola fuera de pantalla: indicador en el borde.
 for(const z of Z){
  if(!z.sapper||(z.x>-10&&z.x<W+10&&z.y>-10&&z.y<H+10))continue;
  const cx=Math.max(20,Math.min(W-20,z.x)),cy=Math.max(76,Math.min(H-20,z.y));
  x.save();x.globalAlpha=.7+.3*Math.sin(now*9);
  circle(x,cx,cy,13,'#ff5a3c');x.fillStyle='#fff';x.font='900 14px system-ui';x.textAlign='center';x.fillText('!',cx,cy+5);
  x.restore();
 }
 if(fx.flank){
  x.save();x.globalAlpha=.55+.45*Math.sin(now*12);x.fillStyle='#ff5a3c';
  const cx=W/2,cy=H/2;
  for(const [tx,ty,a] of [[cx,26,Math.PI/2],[cx,H-26,-Math.PI/2],[22,cy,0],[W-22,cy,Math.PI]]){
   x.save();x.translate(tx,ty);x.rotate(a);x.beginPath();x.moveTo(12,0);x.lineTo(-8,-10);x.lineTo(-8,10);x.closePath();x.fill();x.restore();
  }
  x.restore();
 }
 // Recarga de esquiva alrededor del jugador.
 if(fx.dcd>0){
  x.save();x.strokeStyle='#9fd0ffb8';x.lineWidth=3;x.beginPath();
  x.arc(p.x,p.y,21,-Math.PI/2,-Math.PI/2+TAU*Math.max(0,1-fx.dcd/(fx.dmax||3)));x.stroke();x.restore();
 }
 // Vida baja: viñeta roja que respira.
 const ratio=p.hp/p.max;
 if(ratio<.3){
  const a=(.3-ratio)*1.5*(.72+.28*Math.sin(now*6));
  const g=x.createRadialGradient(W/2,H/2,Math.min(W,H)*.34,W/2,H/2,Math.max(W,H)*.72);
  g.addColorStop(0,'rgba(200,20,20,0)');g.addColorStop(1,'rgba(200,20,20,'+a+')');
  x.fillStyle=g;x.fillRect(0,0,W,H);
 }
 // Aviso del tutorial, abajo en el centro, sin bloquear.
 const h=fx.hintQ&&fx.hintQ[0];
 if(h){
  x.save();
  let fs=14;x.font='600 '+fs+'px system-ui';
  while(x.measureText(h.text).width>W-56&&fs>11){fs--;x.font='600 '+fs+'px system-ui'}
  const w=x.measureText(h.text).width+28,px=(W-w)/2,py=H-118;
  x.globalAlpha=Math.min(1,(h.dur-h.t)*4,h.t*1.6);
  x.fillStyle='#0a1220d9';x.strokeStyle='#ffca7666';x.lineWidth=1;
  x.beginPath();if(x.roundRect)x.roundRect(px,py,w,34,17);else x.rect(px,py,w,34);x.fill();x.stroke();
  x.fillStyle='#f2e8d5';x.textAlign='center';x.fillText(h.text,W/2,py+22);
  x.restore();
 }
}
function draw(dt){
x.save();if(shake>0){const sh=shake*(REDUCED?.3:1);x.translate((R()-.5)*sh,(R()-.5)*sh);shake-=dt*30}
x.drawImage(S,0,0);drawLampFloor();
for(const o of obs()){const m=[IMG.crate,IMG.bush,IMG.rock][th()];if(m.width){circle(x,o.x+3,o.y+6,24,'#0007');x.drawImage(m,o.x-27,o.y-27,54,54)}}
for(const q of fx.acid||[])circle(x,q.x,q.y,7,'#9dff3b');
for(const z of Z)if(z.rush>.6){x.strokeStyle='#ff3b30';x.lineWidth=4;x.setLineDash([10,8]);x.beginPath();x.moveTo(z.x,z.y);x.lineTo(p.x,p.y);x.stroke();x.setLineDash([])}
for(const d of D){const[n,col]=PW[d.k];x.shadowBlur=18;x.shadowColor=col;circle(x,d.x,d.y,11+Math.sin(now*6)*2,col);x.shadowBlur=0;x.fillStyle='#fff';x.font='700 11px system-ui';x.textAlign='center';x.fillText(n,d.x,d.y-18)}
for(const z of Z){kindMarker(z);zombie(z,z.hit>0?'#ffffffcc':z.kind==='boss'?'#c0201088':z.kind==='fast'?'#e0c02066':z.kind==='brute'?'#70309088':z.spit?'#20e02099':z.kind==='sapper'?'#fd68398a':'');}
if(fx.clon>0){x.globalAlpha=.6;for(const k of[-60,60])body({x:p.x+k,y:p.y},p.a,14,0);x.globalAlpha=1}
if(fx.laser>0){const a=now*3.5,L=W+H;x.lineWidth=14;x.strokeStyle='#ff202088';x.beginPath();x.moveTo(p.x-Math.cos(a)*L,p.y-Math.sin(a)*L);x.lineTo(p.x+Math.cos(a)*L,p.y+Math.sin(a)*L);x.stroke();x.lineWidth=4;x.strokeStyle='#fff';x.stroke()}
if(fx.trail)for(const tr of fx.trail){x.globalAlpha=Math.max(0,tr.t*1.6);circle(x,tr.x,tr.y,13,'#9fd0ff')}
x.globalAlpha=fx.inv>0&&Math.sin(now*30)>0?.55:1;body(p,p.a,fx.gigante>0?38:15,keys.w||keys.a||keys.s||keys.d||joy?now*12:0,1);x.globalAlpha=1;
const g=x.createRadialGradient(p.x,p.y,50,p.x,p.y,Math.max(240,Math.min(W,H)*.65));g.addColorStop(0,'#ffd27a18');g.addColorStop(1,lamp?'#040812a0':'#04060ee8');x.fillStyle=g;x.fillRect(-20,-20,W+40,H+40);
x.globalCompositeOperation='lighter';drawLampGlow();
const cone=x.createRadialGradient(p.x,p.y,10,p.x,p.y,260);cone.addColorStop(0,'#ffe9b044');cone.addColorStop(1,'#0000');x.fillStyle=cone;x.beginPath();x.moveTo(p.x,p.y);x.arc(p.x,p.y,260,p.a-.4,p.a+.4);x.fill();
if(p.cd>p.rate*.7)circle(x,p.x+Math.cos(p.a)*34,p.y+Math.sin(p.a)*34,9,'#ffb13baa');
for(const b of B){x.strokeStyle=b.boom?'#ff6a2a':'#ffe7a0';x.lineWidth=b.boom?5:2.5;x.beginPath();x.moveTo(b.x,b.y);x.lineTo(b.x-b.vx*.025,b.y-b.vy*.025);x.stroke()}
x.globalCompositeOperation='source-over';drawLampSigns();
if(fx.sierra>0)for(let i=0;i<3;i++){const a=now*5+i*TAU/3,X=p.x+Math.cos(a)*55,Y=p.y+Math.sin(a)*55;x.fillStyle='#dfe6ff';x.beginPath();for(let j=0;j<16;j++){const q=j*TAU/16+now*20,r=j%2?8:14;x.lineTo(X+Math.cos(q)*r,Y+Math.sin(q)*r)}x.fill();circle(x,X,Y,3,'#555')}
if(fx.trail)fx.trail=fx.trail.filter(tr=>(tr.t-=dt)>0);
for(const f of F){f.x+=f.vx*dt;f.y+=f.vy*dt;f.t-=dt;circle(x,f.x,f.y,2.5,f.col)}F=F.filter(f=>f.t>0);
x.restore();
if(fx.hielo>0){x.fillStyle='#6fd8ff22';x.fillRect(0,0,W,H)}
if(fx.agujero>0){const h=fx.hole;circle(x,h.x,h.y,60,'#9b5cff44');circle(x,h.x,h.y,24+Math.sin(now*12)*4,'#05020c')}
if(fx.dios>0){x.strokeStyle=`hsl(${now*400%360},100%,60%)`;x.lineWidth=6;x.beginPath();x.arc(p.x,p.y,32,0,TAU);x.stroke()}
if(fx.escudo>0){x.strokeStyle='#4d8dff';x.lineWidth=4;x.beginPath();x.arc(p.x,p.y,26,0,TAU);x.stroke()}
if(fx.torreta>0){circle(x,fx.pos.x,fx.pos.y,14,'#555b66');circle(x,fx.pos.x,fx.pos.y,7,'#c9a27a')}
if(fx.al>0){fx.al-=dt;x.strokeStyle='#b9f2ff';x.lineWidth=3;x.beginPath();fx.arc.forEach((o,i)=>i?x.lineTo(o.x+R()*8-4,o.y+R()*8-4):x.moveTo(o.x,o.y));x.stroke()}
if(runR)paintRogue();else drawWeather();drawEncounter();
const bz=Z.find(z=>z.boss);if(bz){x.fillStyle='#000a';x.fillRect(W*.15,108,W*.7,6);x.fillStyle='#ff5d5d';x.fillRect(W*.15,108,W*.7*Math.max(0,bz.hp)/(bz.max||(bz.max=bz.hp)),6)}
db.style.opacity=fx.dcd>0?.35:1;
if(flash>0){x.fillStyle=`rgba(255,250,210,${flash})`;x.fillRect(0,0,W,H);flash-=dt}
if(fx.msg&&fx.msg.t>0){fx.msg.t-=dt;let fs=30;x.font='800 '+fs+'px system-ui';while(x.measureText(fx.msg.n).width>W-24&&fs>15){fs-=2;x.font='800 '+fs+'px system-ui'}x.textAlign='center';x.lineWidth=5;x.strokeStyle='#000a';x.strokeText(fx.msg.n,W/2,H*.25);x.fillStyle=fx.msg.col;x.fillText(fx.msg.n,W/2,H*.25)}
if(joy){circle(x,joy.ox,joy.oy,40,'#ffffff22');circle(x,joy.x,joy.y,18,'#ffffff55')}
drawOverlays();renderHUD()}
function loop(t){const dt=Math.min(.033,(t-last)/1000||0);last=t;let frozen=false;if(state=='play'){if(fx&&fx.stop>0){fx.stop-=dt;frozen=true}else{now+=dt;update(dt)}}if(p)draw(state=='pause'||frozen?0:dt);requestAnimationFrame(loop)}
addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(k=='p'||k=='escape'){state=='pause'?play():pause()}else if(k==' '){e.preventDefault();dash()}else keys[k]=1});
addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=0});
c.onpointerdown=e=>{joy={id:e.pointerId,ox:e.clientX,oy:e.clientY,x:e.clientX,y:e.clientY};c.setPointerCapture(e.pointerId)};
c.onpointermove=e=>{if(joy&&e.pointerId==joy.id){const dx=e.clientX-joy.ox,dy=e.clientY-joy.oy,k=Math.min(1,40/(Math.hypot(dx,dy)||1));joy.x=joy.ox+dx*k;joy.y=joy.oy+dy*k}};
c.onpointerup=c.onpointercancel=()=>joy=null;
size();home();
requestAnimationFrame(loop);
