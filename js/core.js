/* Última farola · core.js — Estado global, guardado versionado y utilidades.
   Scripts clásicos cargados en orden desde index.html: comparten
   el ámbito global, sin build ni dependencias. */
/* Última farola · Chatarra y sangre
   Un solo archivo: CSS arriba; JS por secciones (estado y guardado,
   expedición, variantes clásicas, bucle y dibujo). Sprites en
   assets/sprites/. Guardado versionado (v1) con migración desde las
   claves originales farolaRogue3 / farolaS / farola2. */
const $=i=>document.getElementById(i),c=$('c'),x=c.getContext('2d'),menu=$('menu'),hud=$('hud'),pz=$('pz'),S=document.createElement('canvas'),s=S.getContext('2d');
let W,H,p,Z,B,F,D,fx,wave,left,spawnT,score,state='menu',shake=0,flash=0,last=0,now=0,ac,joy=null,keys={};
const R=Math.random,TAU=Math.PI*2; let runR=null,diffSel='normal'; let lamp=null, mode='mission'; const DAWN=6; let lastHUD='', trial=false; const RELAY_TIME=1.35, SIEGE_COUNT=27;
function circle(g,X,Y,r,col){g.fillStyle=col;g.beginPath();g.arc(X,Y,r,0,TAU);g.fill()}
const REDUCED=matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Guardado versionado: se escribe {v:1,...}; se lee eso o el formato
   original sin envolver. Datos corruptos o de otra versión -> defecto. */
const SAVE_V=1;
function loadSave(key,fallback,check){
 try{
  const raw=localStorage.getItem(key);if(raw==null)return fallback;
  const parsed=JSON.parse(raw);
  if(parsed&&typeof parsed==='object'&&'v' in parsed&&parsed.v!==SAVE_V)return fallback;
  return check(parsed)?parsed:fallback;
 }catch(e){return fallback}
}
function storeSave(key,data){try{localStorage.setItem(key,JSON.stringify({v:SAVE_V,...data}))}catch(e){}}
/* Tutorial implícito: avisos breves en cola, una vez por partida. */
let taught=new Set();
function hint(key,text,dur=3.4){
 if(taught.has(key))return;taught.add(key);
 fx.hintQ=fx.hintQ||[];fx.hintQ.push({text,t:dur,dur});
}


function trialMenu(){
 state='menu';p=undefined;hud.innerHTML='';lastHUD='';
 screen('Banco de pruebas','Entra directamente con un equipo preparado. Estas pruebas no dan puntos para la tienda.',[['03 · Apagón',()=>start('mission',3)],['06 · Asedio',()=>start('mission',6),'aux'],['Volver al inicio',home,'aux']]);
}
function blackout(){return !!(lamp?.relay&&lamp.relay.done<2)}
function siege(){return !!lamp?.guard}
function beginEncounter(){
 lamp.relay=null;lamp.guard=null;
 if((!runR&&wave===3)||runR?.active==='blackout'){
  const pair=R()<.5?[[.18,.27],[.84,.77]]:[[.82,.27],[.16,.83]];
  lamp.relay={done:0,progress:0,clock:0,points:pair};
 }
 if((!runR&&wave===6)||runR?.active==='siege')lamp.guard={hp:100,spare:1,repair:0,hit:0};
}
function showEncounter(){
 if(blackout()){state='brief';screen('Apagón','Oleada 3. La oscuridad limita tu disparo automático. Sigue el indicador cian y quédate quieto sobre cada relé hasta que se complete el anillo.',[['Entrar a oscuras',play],['Volver al inicio',home]]);return true;}
 if(siege()){state='brief';screen('Defiende la farola','Oleada 6. Los zombis con anillo rojo van a por el poste, no a por ti. Si lo dañan, quédate quieto cerca para usar el único repuesto.',[['Aguantar el asedio',play],['Volver al inicio',home]]);return true;}
 return false;
}
function relayLoc(){const a=lamp.relay.points[lamp.relay.done];return {x:a[0]*W,y:a[1]*H}}
function vision(){const q=lamp.relay;return Math.max(105,Math.min(190,Math.min(W,H)*.34))+q.done*58+30*Math.exp(-q.clock*.24)}
function siegeEntry(i){
 const push=Math.min(2,Math.floor(i/9)),slot=i%9,f=.14+R()*.72,edge=push===0?(slot%3===0?2:0):push===1?1:(slot%2?2:3);
 const a=[{x:W*f,y:-24},{x:W+24,y:H*f},{x:W*f,y:H+24},{x:-24,y:H*f}][edge];
 return {...a,push,target:slot===0||slot===3||slot===6||(push===2&&slot===8)};
}
function tickEncounter(dt){
 const moving=Math.hypot(p.mx,p.my)>.16;
 if(blackout()){
  const b=lamp.relay,g=relayLoc();b.clock+=dt;
  const near=Math.hypot(g.x-p.x,g.y-p.y)<25;
  b.progress=near&&!moving?b.progress+dt:Math.max(0,b.progress-2.2*dt);
  if(b.progress>=RELAY_TIME){
   b.done++;b.clock=0;b.progress=0;score+=60;beep(540,.36,'triangle',.13);fx.inv=Math.max(.65,fx.inv||0);flash=.15;
   if(blackout()){fx.msg={t:1.55,n:'Relé 1 listo. Falta el otro.',col:'#98f2ff'}}
   else{lamp.energy=Math.max(lamp.energy,75);lamp.out=false;p.hp=Math.min(p.max,p.hp+15);fx.msg={t:1.9,n:'La luz ha vuelto',col:'#ffca76'};placeFuse()}
  }
 }
 if(siege()){
  const g=lamp.guard,l=loc();g.hit=Math.max(0,g.hit-dt);
  if(g.spare&&g.hp<=63&&Math.hypot(l.x-p.x,l.y-p.y)<37&&!moving){g.repair+=dt;
   if(g.repair>=1.55){g.hp=Math.min(100,g.hp+35);g.spare=0;g.repair=0;beep(520,.32,'triangle',.12);fx.msg={t:1.9,n:'Farola reparada +35',col:'#ffca76'}}
  }else g.repair=0;
 }
}
function wrapEncounter(){
 if(blackout())return true;
 if(runR)return false;
 if(trial&&wave===3){state='win';screen('Luz restaurada','Has recuperado los dos relés y despejado la calle. Ahora prueba qué pasa cuando la horda decide atacar el poste.',[['Probar el asedio',()=>start('mission',6)],['Volver al inicio',home]]);return true;}
 if(lamp&&wave===5&&lamp.installed<3)return true;
 return false;
}
function lose(){
 flash=Math.max(flash,.35);shake=Math.max(shake,14);beep(70,.6,'sine',.15);
 if(runR){rogueFail();return}
 state='over';const lost=siege()&&lamp.guard.hp<=0;
 const r=Math.max(score,best()),got=Math.floor(score/100)+(wave-1)*2;
 if(!trial){best(r);SV.pts+=got;SV.n++;save()}
 screen(lost?'Farola destruida':'Te han devorado',(lost?'La horda ha derribado el poste. ':'')+'Oleada '+wave+(trial?'. Prueba sin puntos.':', récord '+r+'. Ganas '+got+' puntos.'),[['Reintentar',()=>start(mode,trial?wave:0)],['Volver al inicio',home]]);
}
function streetDetails(gutter,edge){
 const g=gutter,mid=W*.5,ww=W-edge*2;
 g.fillStyle='#a8a39139';
 for(const y of [H*.19,H*.81]){for(let k=-3;k<=3;k++){const w=ww*.055,dx=mid+k*w*1.52;g.fillRect(dx-w/2,y-7,w,14);g.fillStyle='#0a13234f';g.fillRect(dx-w*.18,y-5,w*.23,2);g.fillStyle='#a8a39139'}}
 g.strokeStyle='#5e708438';g.lineWidth=1;
 for(let a=0;a<H;a+=28){g.beginPath();g.moveTo(0,a);g.lineTo(edge,a);g.moveTo(W-edge,a+14);g.lineTo(W,a+14);g.stroke()}
 for(const xx of [edge+14,W-edge-14])for(const yy of [H*.31,H*.68]){g.fillStyle='#0d1423';g.fillRect(xx-6,yy-9,12,18);g.fillStyle='#798a9e49';for(let i=0;i<5;i++)g.fillRect(xx-5,yy-7+i*3,10,1)}
}
const RAIN=Array.from({length:72},()=>[R(),R(),.7+R()*.6]);
function drawWeather(){
 if(!lamp)return;
 x.save();x.lineWidth=1;x.strokeStyle=blackout()?'#9cc8ff16':'#bfdcff2b';x.beginPath();
 for(const [a,b,v] of RAIN){const xx=(a*W+(now*23*v)%(W+25))%(W+25),yy=(b*H+now*182*v)%(H+20);x.moveTo(xx,yy);x.lineTo(xx+3*v,yy+11*v)}x.stroke();x.restore();
}
function drawEncounter(){
 if(blackout()){
  const q=lamp.relay,rad=vision(),g=relayLoc();
  const mask=x.createRadialGradient(p.x,p.y,rad*.28,p.x,p.y,rad);
  mask.addColorStop(0,'#0000');mask.addColorStop(.59,'#050a244a');mask.addColorStop(1,'#020412f6');
  x.fillStyle=mask;x.fillRect(0,0,W,H);
  const a=Math.atan2(g.y-p.y,g.x-p.x),d=Math.hypot(g.x-p.x,g.y-p.y),near=d<rad*.84;
  const xx=near?g.x:p.x+Math.cos(a)*Math.min(75,rad*.62);
  const yy=near?g.y:p.y+Math.sin(a)*Math.min(75,rad*.62);
  x.save();x.translate(xx,yy);x.lineWidth=2;x.strokeStyle='#96f7ff';x.fillStyle='#96f7ff';x.shadowColor='#45d3f6';x.shadowBlur=15;
  if(near){
   x.fillStyle='#102939';x.fillRect(-10,-8,20,16);x.strokeRect(-10,-8,20,16);
   x.shadowBlur=0;x.fillStyle='#b9f4ff';x.font='800 10px system-ui';x.textAlign='center';x.fillText('RELÉ '+(q.done+1),0,-20);
   x.beginPath();x.strokeStyle='#71c8d762';x.arc(0,0,24,0,TAU);x.stroke();
   if(q.progress>0){x.lineWidth=4;x.strokeStyle='#b3fff0';x.beginPath();x.arc(0,0,24,-Math.PI/2,-Math.PI/2+TAU*Math.min(1,q.progress/RELAY_TIME));x.stroke()}
  }else{x.rotate(a);x.beginPath();x.moveTo(-5,-6);x.lineTo(9,0);x.lineTo(-5,6);x.closePath();x.fill()}
  x.restore();
 }
 if(siege()){
  const l=loc(),g=lamp.guard,r=lampRadius();
  x.save();
  x.strokeStyle=g.hit>0?'#ff785f':'#ffc27355';x.lineWidth=g.hit>0?3:1.5;x.beginPath();x.arc(l.x,l.y,r,0,TAU);x.stroke();
  if(g.repair>0){x.strokeStyle='#a2ffe9';x.lineWidth=4;x.beginPath();x.arc(l.x,l.y,29,-Math.PI/2,-Math.PI/2+TAU*Math.min(1,g.repair/1.55));x.stroke()}
  if(g.hit>0){
   x.fillStyle='#ff9979';x.font='800 11px system-ui';x.textAlign='center';x.fillText('¡ATACAN EL POSTE!',l.x,l.y-52);
  }
  x.restore();
 }
}


