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


/* ===== Expedición (modo principal): kits, contratos, taller ===== */
const KITS={
 marks:{name:'Piromante',line:'Los críticos marcan; los marcados revientan al morir.',color:'#ff9c6f',fee:0},
 coil:{name:'Bobina',line:'Esquiva para cargar la farola; al llenarla descarga rayos.',color:'#8ff9f3',fee:4},
 drone:{name:'Chatarrero',line:'El dron recoge chatarra y la convierte en sobrecarga.',color:'#d7a4ff',fee:7}
};
const CONTRACTS={
 3:[['blackout','Apagón','Menos alcance y dos relés. Premio: una evolución.'],['swarm','Doble horda','Muchos más cuerpos, menos vida por cabeza. +9 chatarra al ganar.']],
 6:[['siege','Asedio','Protege el poste de los zombis rojos. Premio: una evolución.'],['quick','Carrera de muertos','Muchos enemigos rápidos y frágiles. +12 chatarra al ganar.']],
 9:[['acid','Lluvia ácida','Las zonas verdes estallan tras un aviso. Premio: una evolución.'],['swarm','La avalancha','Una masa de rápidos y blindados. +15 chatarra al ganar.']]
};
function rootMeta(){
 const base={bank:0,best:0,opened:{marks:true},wins:0};
 const d=loadSave('farolaRogue3',null,d=>d&&Number.isFinite(d.bank)&&Number.isFinite(d.best)&&d.opened&&typeof d.opened==='object');
 if(!d)return base;
 return {bank:Math.max(0,Math.floor(d.bank)),best:Math.max(0,Math.min(13,Math.floor(d.best))),
  wins:Number.isFinite(d.wins)?Math.max(0,Math.floor(d.wins)):0,
  opened:{marks:true,coil:!!d.opened.coil,drone:!!d.opened.drone}};
}
let META=rootMeta();
function saveR(){storeSave('farolaRogue3',META)}
function newRun(kit,practice,diff){return {kit,practice,diff:diff||diffSel,bursts:[],bossDone:false,scrap:practice?22:0,earned:0,cleared:0,paid:false,
 active:null,waveSize:0,lvl:{},ev:{},drops:[],arcs:[],rings:[],debt:[],motes:[],meter:0,
 bonus:false,cool:0,acid:0,over:0,drone:null,serial:0,invest:0,chain:0,chainTime:0,peak:0,contracts:0}}
function rank(k){return runR?.lvl[k]||0}
function fichaMult(){return runR&&runR.diff==='pesadilla'?1.5:1}
function diffF(){return runR&&runR.diff==='pesadilla'?1.22:1}
function configureKit(){
 lamp.installed=3;lamp.energy=100;
 if(runR.kit==='marks'){p.crit=.24;p.dmg=15}
 if(runR.kit==='coil'){p.dmg=13;p.rate=.39}
 if(runR.kit==='drone'){p.dmg=13;p.sp=172}
 if(runR.practice){const e=evolutionList()[0];runR.ev[e[0]]=true;}
}
function classicMenu(){state='menu';screen('Variantes clásicas','El juego original, como variantes: la campaña de fusibles de seis oleadas, el modo sin final y el banco de pruebas del apagón y el asedio.',[['Variante · Campaña de fusibles',()=>start('mission')],['Variante · Oleadas sin final',()=>start('endless'),'aux'],['Banco de pruebas · oleadas 3 y 6',trialMenu,'aux'],['Tienda clásica',shop,'aux'],['Volver al inicio',home,'aux']])}
function addLock(i,disabled){const b=menu.querySelectorAll('button')[i];if(b&&disabled)b.disabled=true}
function pickKit(practice){
 state='menu';p=undefined;hud.innerHTML='';lastHUD='';lamp=null;runR=null;
 const keys=Object.keys(KITS),choices=keys.map(k=>{
  const o=KITS[k],locked=!practice&&!META.opened[k];
  return [o.name+(locked?' · desbloquear '+o.fee+' fichas':'')+' · '+o.line,()=>{
   if(locked){if(META.bank<o.fee)return;META.bank-=o.fee;META.opened[k]=true;saveR();pickKit(false);return}
   start('rogue',0,k,practice)
  }]
 });
 screen(practice?'Laboratorio':'Elige build',practice?'Los tres kits están disponibles con una evolución y 22 de chatarra. No se ganan fichas.':'Fichas: '+META.bank+' · Récord: '+META.best+'/13. Desbloqueas formas de jugar, no mejoras de fuerza permanentes. '+(diffSel==='pesadilla'?'Pesadilla: más cuerpos, más daño, +50% de fichas.':'Normal ya aprieta; Pesadilla paga +50% de fichas.'),
 [...choices,['Dificultad: '+(diffSel==='pesadilla'?'PESADILLA · +50% fichas':'Normal')+' — tocar para cambiar',()=>{diffSel=diffSel==='pesadilla'?'normal':'pesadilla';pickKit(practice)},'aux'],['Volver al inicio',home,'aux']]);
 keys.forEach((k,i)=>addLock(i,!practice&&!META.opened[k]&&META.bank<KITS[k].fee));
}
function evolutionList(){
 if(runR.kit==='marks')return [
 ['chain','Reacción en cadena','Las explosiones marcan al siguiente grupo antes de dañarlo.'],
 ['volatile','Metralla','Los marcados detonan más fuerte y dejan metralla que atraviesa la horda.']];
 if(runR.kit==='coil')return [
 ['loop','Bucle de retorno','Cada baja de una descarga recarga la bobina y acorta la siguiente esquiva.'],
 ['fork','Arco bifurcado','La descarga salta a objetivos fuera del círculo de la farola.']];
 return [
 ['recycle','Reciclaje bélico','Cada recogida dispara metralla y acelera el dron durante la sobrecarga.'],
 ['swarmDrone','Doble dron','Dos drones barren lados opuestos y la sobrecarga dura más.']];
}
const COMMON=[
 ['dmg','Munición pesada','+4 daño',7,3,()=>p.dmg+=4],
 ['cad','Alimentación rápida','Disparas más rápido',8,3,()=>p.rate*=.87],
 ['dash','Botas de impulso','Esquivas con más frecuencia',7,2,()=>{}],
 ['hp','Blindaje de calle','+16 vida máxima, recuperas 25',8,2,()=>{p.max+=16;p.hp=Math.min(p.max,p.hp+25)}],
 ['pierce','Munición perforante','Atraviesas un enemigo más',9,2,()=>p.pierce++],
 ['barrel','Segundo cañón','Un proyectil extra por ataque',18,2,()=>p.shots++]
];
const SPECIAL={
 marks:[['crit','Punto débil','+9% crítico',6,3,()=>p.crit+=.09],['blast','Mecha larga','Mayor radio y daño de explosión',9,3,()=>{}]],
 coil:[['wire','Condensador','+10 carga por esquiva',6,3,()=>{}],['field','Bobinado ancho','+18 al radio de descarga y más daño',9,3,()=>{}]],
 drone:[['range','Antena de rapiña','Mayor alcance de recogida',6,3,()=>{}],['motor','Rotor rápido','Dron más rápido y preciso',9,3,()=>{}]]
};
function evolveCost(){return 24+Object.keys(runR.ev).length*8}
function evolutionShop(free=false){
 state='evoMenu';const entries=evolutionList().filter(([key])=>!runR.ev[key]),cost=evolveCost();
 if(!entries.length){if(free)runR.scrap+=16;workbench();return}
 screen('Evolución',free?'Contrato completado. Elige lo que hará tu build a partir de ahora.':'Chatarra: '+runR.scrap+' · Esta evolución cuesta '+cost+'.',
 [...entries.map(([key,name,detail])=>[name+' · '+detail,()=>{
  if(!free&&runR.scrap<cost)return;
  if(!free){runR.scrap-=cost;runR.invest+=cost}
  runR.ev[key]=true;workbench()
 }]),[free?'Cambiar premio por 16 de chatarra':'Volver al taller',()=>{if(free)runR.scrap+=16;workbench()},'aux']]);
 if(!free)entries.forEach((_,i)=>addLock(i,runR.scrap<cost));
}
function workbench(){
 state='work';
 const opts=[...SPECIAL[runR.kit],...COMMON].filter(([key,,,,max])=>rank(key)<max);
 // The kit upgrades stay put; the common stock rotates with each wave.
 const kit=opts.filter(x=>SPECIAL[runR.kit].includes(x)), common=opts.filter(x=>COMMON.includes(x));
 const turn=common.length?(wave*2)%common.length:0;
 const offers=[...kit,...common.slice(turn).concat(common.slice(0,turn)).slice(0,2)];
 const canEvolve=evolutionList().some(([k])=>!runR.ev[k]);
 const labels=offers.map(([key,name,detail,base,max,apply])=>{
  const cost=base+rank(key)*4;
  return [name+' · '+cost+' ⛭ · '+detail,()=>{
   if(runR.scrap<cost||rank(key)>=max)return;
   runR.scrap-=cost;runR.invest+=cost;runR.lvl[key]=rank(key)+1;apply();workbench()
  },cost];
 });
 const nextTitle=wave===12?'Decidir si extraer':CONTRACTS[wave+1]?'Elegir contrato':'Seguir · Oleada '+(wave+1);
 screen('Taller de campaña','Chatarra: '+runR.scrap+' · Fichas en juego: '+Math.round(runR.earned*fichaMult())+' · Vida '+Math.ceil(p.hp)+'/'+p.max+'. Puedes comprar varias mejoras o ahorrar para evolucionar.'+(wave===1?' La evolución cuesta '+evolveCost()+' ⛭: aún no llegas, tú decides si guardas.':''),
 [[nextTitle,()=>wave===12?bonusMenu():advanceRogue()],...(canEvolve?[['Ver evoluciones · '+evolveCost()+' ⛭',()=>evolutionShop(false)]]:[]),
 ...labels.map(([l,f])=>[l,f])]);
 labels.forEach((x,i)=>addLock(i+(canEvolve?2:1),runR.scrap<x[2]));
}
function advanceRogue(){
 const offers=CONTRACTS[wave+1];
 if(!offers){runR.active=null;next();return}
 state='contract';
 screen('Firma si te atreves','Oleada '+(wave+1)+'. Elige qué complicación te conviene según tu build.',
 [...offers.map(([id,label,detail])=>[label+' · '+detail,()=>{runR.active=id;next()}]),['Volver al taller',workbench]]);
}
function rogueCount(){return runR.waveSize}
function rogueBegin(){
 const q=runR;
 q.waveSize=q.active==='siege'?27:wave===13?36:8+Math.floor(wave*1.7)+(q.active==='swarm'?10:q.active==='quick'?4:0)+(q.diff==='pesadilla'?2:0);
 q.bursts=[Math.ceil(q.waveSize*.66),Math.ceil(q.waveSize*.33)];q.bossDone=false;lamp.energy=Math.max(lamp.energy,72);
 q.debt=[];q.acid=1.1;q.drops=[];q.rings=[];q.arcs=[];q.motes=[];
 const label=CONTRACTS[wave]?.find(c=>c[0]===q.active)?.[1];
 if(label)fx.msg={t:2.2,n:label,col:'#ffb980'};
 if(wave===12||wave===13)fx.msg={t:2,n:wave===12?'El capataz':'DOBLE O NADA',col:'#ff9c76'};
}
function rogueEnemy(z){
 const q=runR,r=R();
 if(z.sapper){z.hp=(80+(z.push||0)*18)*diffF();z.sp=82+(z.push||0)*7;z.max=z.hp;return}
 z.hp=(23+wave*4.1)*(q.active==='swarm'?.73:1)*diffF();
 z.sp=(54+Math.min(56,wave*4.6)+r*14)*(q.diff==='pesadilla'?1.08:1);
 if(q.active==='quick'||(wave>=3&&r<.28)){z.r=11;z.hp*=.72;z.sp*=1.38;z.kind='fast';z.shirt='#96814a'}
 else if(wave>=5&&r>.84){z.r=19;z.hp*=1.85;z.sp*=.72;z.kind='brute'}
 if((wave===12||wave===13)&&!q.bossDone&&left<=(wave===13?12:9)){
  q.bossDone=true;
  Object.assign(z,{boss:1,kind:'boss',r:35,hp:(wave===13?840:720)*diffF(),sp:72,col:'#e45b52'});z.sapper=false;
  fx.msg={t:2.2,n:'EL CAPATAZ',col:'#ff5d4d'};shake=Math.max(shake,10);fx.stop=Math.max(fx.stop||0,.12);beep(55,.7,'sawtooth',.16);
 }
 z.max=z.hp;
}
function rogueClear(){
 const q=runR,active=q.active;
 q.scrap+=Math.floor(q.drops.reduce((sum,d)=>sum+d.val,0)*.15)+1+Math.floor(wave/6);
 q.drops=[];q.contracts+=active?1:0;q.active=null;q.cleared=wave;
 if(wave===13){roguePayout(true);return}
 q.earned+=wave%3===0?2:1;
 if(wave===12)q.earned+=4;
 p.hp=Math.min(p.max,p.hp+7);
 if(active==='blackout'||active==='siege'||active==='acid'){evolutionShop(true);return}
 if(active==='swarm'||active==='quick')q.scrap+=wave===3?9:wave===6?12:15;
 workbench();
}
function bonusMenu(){
 state='bank';
 screen('Doble o nada','La salida está libre. Puedes guardar '+Math.round(runR.earned*fichaMult())+' fichas o jugártelas todas en una última oleada. Si la superas, cobras '+Math.round(runR.earned*2*fichaMult())+'. Si caes, no cobras nada.',
 [['Extraer · '+Math.round(runR.earned*fichaMult())+' fichas',()=>roguePayout(false)],['Jugar la oleada 13',()=>{runR.bonus=true;runR.active='bonus';p.hp=Math.min(p.max,p.hp+15);next()}],['Volver al taller',workbench]]);
}
function payRogue(amount,won){
 if(runR.paid)return;
 runR.paid=true;
 if(runR.practice)return;
 META.bank+=amount;META.best=Math.max(META.best,runR.cleared);
 if(won)META.wins++;
 saveR();
}
function roguePayout(doubled){
 const q=runR,n=Math.round(q.earned*(doubled?2:1)*fichaMult());payRogue(n,true);state='royal';
 screen(doubled?'Todo o nada: TODO':'Botín a salvo','Oleada '+q.cleared+' · '+(q.practice?'Práctica: sin fichas':n+' fichas al almacén')+' · '+q.contracts+' contratos · '+q.invest+' chatarra invertida.',
 [['Nueva expedición',()=>pickKit(false)],['Volver al inicio',home]]);
}
function rogueFail(){
 const q=runR,n=q.bonus?0:Math.round(q.earned*fichaMult());payRogue(n,false);state='over';
 screen(q.bonus?'El doble o nada salió cruz':siege()&&lamp.guard.hp<=0?'Farola destruida':'Expedición terminada',
 'Oleada '+wave+' · '+q.cleared+' superadas · '+(q.practice?'Práctica: sin fichas':q.bonus?'Has perdido las '+q.earned+' fichas en juego.':n+' fichas al almacén.'),
 [['Otra expedición',()=>pickKit(q.practice)],['Volver al inicio',home]]);
}


function etaCircle(x0,y0,r,col,time=.52){runR.rings.push({x:x0,y:y0,r,col,t:time,max:time});if(runR.rings.length>32)runR.rings.shift()}
function rogueHit(z){
 const q=runR,crit=R()<p.crit;
 if(crit&&q.kit==='marks')z.mark=true;
 const damage=p.dmg*(fx.furia>0?3:1)*(crit?2.45:1);
 if(crit){fx.stop=Math.max(fx.stop||0,.045);shake=Math.max(shake,3);if(q.motes.length<25)q.motes.push({x:z.x,y:z.y-18,t:.6,label:'¡'+Math.round(damage)+'!'})}
 if(crit&&q.kit==='marks'&&q.motes.length<24)q.motes.push({x:z.x,y:z.y-15,t:.58,label:Math.round(damage)});
 hurt(z,damage);
}
function rogueDash(){
 const q=runR;if(q.kit!=='coil')return;
 q.meter=Math.min(100,q.meter+43+rank('wire')*10);
 const c=loc();
 etaCircle(c.x,c.y,43,'#a4ffef',.34);
 if(q.meter>=100)discharge();
}
function discharge(){
 const q=runR;if(q.kit!=='coil')return;
 q.meter=0;lamp.energy=Math.min(100,lamp.energy+25);
 const c=loc(),rad=Math.min(270,Math.max(145,Math.min(W,H)*.39))+rank('field')*18;
 const damage=42+wave*3+rank('field')*10;
 let targets=Z.filter(z=>z.hp>0&&Math.hypot(z.x-c.x,z.y-c.y)<rad);
 if(q.ev.fork)targets=targets.concat(Z.filter(z=>z.hp>0&&!targets.includes(z)).sort((a,b)=>Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y)).slice(0,5));
 etaCircle(c.x,c.y,rad,'#80ffe5',.63);const before=targets.filter(z=>z.hp>0).length;
 for(const z of targets){q.arcs.push({a:c,b:{x:z.x,y:z.y},t:.24});hurt(z,damage)}
 if(q.ev.loop){const killed=before-targets.filter(z=>z.hp>0).length;q.meter=Math.min(72,q.meter+killed*12);fx.dcd=Math.max(.15,fx.dcd-killed*.35)}
 if(targets.length){beep(540,.17,'triangle',.11);fx.msg={t:.9,n:'Descarga · '+targets.length+' alcanzados',col:'#9bffed'}}
}
function rogueKill(z){
 const q=runR;
 if(++q.serial%3===0||z.boss||z.sapper){
  q.drops.push({x:Math.max(12,Math.min(W-12,z.x)),y:Math.max(13,Math.min(H-13,z.y)),val:z.boss?12:z.sapper?3:2,t0:now});
 }
 if(q.kit==='coil'){q.meter=Math.min(99,q.meter+3);return}
 if(q.kit!=='marks'||!z.mark)return;
 const r=62+rank('blast')*16+(q.ev.volatile?18:0),d=(18+wave*2+rank('blast')*7)*(q.ev.volatile?1.55:1);
 q.chain=(q.chainTime>0?q.chain:0)+1;q.chainTime=.85;q.peak=Math.max(q.peak,q.chain);
 const target=Z.filter(o=>o.hp>0&&Math.hypot(z.x-o.x,z.y-o.y)<r);
 etaCircle(z.x,z.y,r,'#ffa06d',.5);
 if(q.ev.chain)for(const o of target)o.mark=true;
 for(const o of target)hurt(o,d);
 if(q.ev.volatile){const a=R()*TAU;for(let i=0;i<5;i++){
  const k=a+i*TAU/5;B.push({x:z.x,y:z.y,vx:Math.cos(k)*460,vy:Math.sin(k)*460,n:2,seen:new Set,boom:false})
 }}
 if(q.chain===1||q.chain%4===0)beep(140,.14,'triangle',.09);
}
function dronePoints(){
 const q=runR,a=now*2.35,rad=39+rank('motor')*4;
 const o={x:p.x+Math.cos(a)*rad,y:p.y+Math.sin(a)*rad};
 return q.ev.swarmDrone?[o,{x:p.x-Math.cos(a)*rad,y:p.y-Math.sin(a)*rad}]:[o];
}
function droneShot(o,amount){
 const nearest=Z.filter(z=>z.hp>0&&z.x>0&&z.x<W&&z.y>0&&z.y<H&&Math.hypot(z.x-o.x,z.y-o.y)<(blackout()?vision()*.8:230+rank('motor')*15))
 .sort((a,b)=>Math.hypot(a.x-o.x,a.y-o.y)-Math.hypot(b.x-o.x,b.y-o.y))[0];
 if(!nearest)return;
 runR.arcs.push({a:o,b:{x:nearest.x,y:nearest.y},t:.15,violet:1});hurt(nearest,amount);
}
function takeScrap(d){
 const q=runR;
 q.scrap+=d.val;lamp.energy=Math.min(100,lamp.energy+5);blood(d.x,d.y,'#ffde8d',6);beep(840+R()*240,.07,'triangle',.03);
 if(q.motes.length<25)q.motes.push({x:d.x,y:d.y-7,t:.53,label:'+'+d.val+' ⛭',scrap:true});
 if(q.kit==='drone'){
  q.meter+=d.val;
  if(q.ev.recycle)droneShot(dronePoints()[0],9+rank('motor')*3);
  if(q.meter>=8){q.meter%=8;q.over=Math.max(q.over,q.ev.swarmDrone?6:4.2);fx.msg={t:1,n:'¡Dron en sobrecarga!',col:'#e4aeff'};beep(770,.16,'triangle',.11)}
 }
}
function acidRain(dt){
 const q=runR;if(q.active!=='acid')return;
 q.acid-=dt;
 if(q.acid<=0){q.acid=2.15;
  q.debt.push({x:p.x,y:p.y,r:Math.min(66,Math.min(W,H)*.15),t:1.04,max:1.04,hit:false});
  q.debt.push({x:Math.max(38,Math.min(W-38,p.x+p.mx*110+(R()-.5)*95)),y:Math.max(45,Math.min(H-45,p.y+p.my*110+(R()-.5)*95)),r:45,t:1.28,max:1.28,hit:false});
 }
 q.debt=q.debt.filter(o=>{o.t-=dt;
  if(o.t<=0&&!o.hit){o.hit=true;
   if(Math.hypot(p.x-o.x,p.y-o.y)<o.r&&!(fx.escudo>0||fx.dios>0||fx.inv>0)){p.hp-=17*p.arm;shake=7}
   for(const z of Z)if(Math.hypot(z.x-o.x,z.y-o.y)<o.r)hurt(z,11);
   blood(o.x,o.y,'#9bff54',17);beep(125,.18,'triangle',.05);
  }
  return o.t>-.36
 });
}
function tickRogue(dt){
 const q=runR,isDrone=q.kit==='drone';q.chainTime-=dt;q.over-=dt;
 if(!blackout()&&!siege()){
  const l=loc(),nearLamp=Math.hypot(l.x-p.x,l.y-p.y)<58;
  lamp.energy=Math.max(30,lamp.energy-(0.9+wave*.11)*(q.diff==='pesadilla'?1.3:1)*(nearLamp?.35:1)*dt);
  if(lamp.energy<=34)hint('lampdim','La luz se estrecha: la chatarra que recoges la alimenta');
 }
 const drones=isDrone?dronePoints():[];
 const unclaimed=q.drops;q.drops=[];q.drops.push(...unclaimed.filter(d=>{
  const metric=o=>Math.hypot(o.x-d.x,o.y-d.y);
  const target=drones.find(o=>metric(o)<90+rank('range')*31)||p;
  const dist=metric(target);
  if(dist<22){takeScrap(d);return false}
  const magnet=isDrone&&target!==p ? 105+rank('range')*39 : 37;
  if(dist<magnet){const speed=Math.min(1,dt*(target!==p?6:9));d.x+=(target.x-d.x)*speed;d.y+=(target.y-d.y)*speed}
  return true;
 }));
 if(isDrone){q.cool-=dt;if(q.cool<=0){q.cool=Math.max(.16,(q.over>0?.30:.69)-rank('motor')*.08-(q.over>0&&q.ev.recycle?.09:0));for(const o of drones)droneShot(o,(8+wave*.9+rank('motor')*4)*(q.over>0?2.1:1))}}
 acidRain(dt);
 q.arcs=q.arcs.filter(o=>(o.t-=dt)>0);
 q.rings=q.rings.filter(o=>(o.t-=dt)>0);
 q.motes=q.motes.filter(o=>(o.t-=dt)>0);
}
function paintRogue(){
 const q=runR,col=KITS[q.kit].color;
 x.save();
 for(const d of q.drops){
  const pulse=3.5+Math.sin(now*6+d.t0*3)*1.5;x.translate(d.x,d.y);x.rotate(Math.PI*.25);
  x.shadowColor='#9ce1fa';x.shadowBlur=6;x.fillStyle='#ffde8d';x.fillRect(-pulse,-pulse,pulse*2,pulse*2);x.rotate(-Math.PI*.25);x.translate(-d.x,-d.y);
 }
 x.shadowBlur=0;
 if(q.kit==='marks')for(const z of Z)if(z.mark){x.fillStyle='#ff9f6b';x.beginPath();x.moveTo(z.x-4,z.y-z.r-5);x.lineTo(z.x+4,z.y-z.r-5);x.lineTo(z.x,z.y-z.r-12);x.closePath();x.fill()}
 if(q.kit==='drone')for(const d of dronePoints()){
  circle(x,d.x,d.y,9,q.over>0?'#ead6ff':'#ac78ee');circle(x,d.x,d.y,4,'#29193d');x.fillStyle='#d5efff';x.fillRect(d.x-2,d.y-2,4,4);
 }
 if(q.kit==='coil'&&!blackout()){
  const l=loc();x.strokeStyle='#a5ffe9';x.lineWidth=2;x.beginPath();x.arc(l.x,l.y,28,-Math.PI/2,-Math.PI/2+TAU*q.meter/100);x.stroke();
 }
 for(const o of q.arcs){
  x.globalAlpha=Math.min(1,o.t*6);x.strokeStyle=o.violet?'#d8a6ff':'#a2ffe8';x.lineWidth=2;x.beginPath();x.moveTo(o.a.x,o.a.y);x.lineTo((o.a.x+o.b.x)*.5+Math.sin(now*65)*14,(o.a.y+o.b.y)*.5+Math.cos(now*85)*11);x.lineTo(o.b.x,o.b.y);x.stroke();
 }
 for(const o of q.rings){
  x.globalAlpha=o.t/o.max;x.strokeStyle=o.col;x.lineWidth=3;x.beginPath();x.arc(o.x,o.y,Math.max(4,o.r*(1-o.t/o.max)),0,TAU);x.stroke();
 }
 for(const o of q.debt){
  x.globalAlpha=o.hit?.48:Math.min(.86,.43+(1-o.t)*.4);x.strokeStyle='#c0ff7f';x.fillStyle='#9fed5435';x.lineWidth=2;
  x.beginPath();x.arc(o.x,o.y,o.r,0,TAU);x.fill();x.stroke();
  if(!o.hit){x.beginPath();x.arc(o.x,o.y,o.r*.77,-Math.PI/2,-Math.PI/2+TAU*Math.max(0,1-o.t/(o.max||1.26)));x.stroke()}
 }
 x.font='800 11px system-ui';x.textAlign='center';
 for(const o of q.motes){x.globalAlpha=Math.min(1,o.t*4);x.fillStyle=o.scrap?'#ffe5a0':col;x.fillText(o.label,o.x,o.y-(.6-o.t)*28)}
 x.restore();
}
function renderRogueHUD(){
 const q=runR,hp=Math.max(0,Math.ceil(p.hp)),build=KITS[q.kit];
 let tag=blackout()?'APAGÓN · Relés '+lamp.relay.done+'/2 · '+(lamp.relay.progress>0?'Mantente quieto':'Sigue la señal cian'):
 siege()?'ASEDIO · Farola '+Math.ceil(lamp.guard.hp)+'%'+(lamp.guard.repair>0?' · Reparando…':lamp.guard.spare&&lamp.guard.hp<=63?' · Acércate para reparar':'') :
 q.active==='acid'?'LLUVIA ÁCIDA · Sal de los círculos verdes':
 q.active==='bonus'?'DOBLE O NADA · '+q.earned+' fichas en juego':
 q.active==='swarm'?'HORDA · Prioriza las cadenas':
 q.active==='quick'?'CARRERA DE MUERTOS · No dejes que te encierren':'';
 const stat=q.kit==='marks'?(q.chainTime>0?'Cadena ×'+q.chain:Math.round(p.crit*100)+'% crítico'):
 q.kit==='coil'?'Carga '+q.meter+'%':q.over>0?'Sobreacelerado '+Math.ceil(q.over)+' s':'Carga '+q.meter+'/8';
 const labels='<div class="meter" style="color:#ff8b79"><b>Vida '+hp+'</b><span class="track"><i style="width:'+Math.min(100,Math.ceil(100*hp/p.max))+'%"></i></span></div>'+
 '<div><b>Oleada '+wave+(wave===13?' BONUS':'/12')+(q.diff==='pesadilla'?' · PESADILLA':'')+'</b><br><small>'+q.scrap+' ⛭ · Luz '+Math.ceil(lamp.energy)+'%</small></div>'+
 '<div class="meter" style="color:'+build.color+'"><b>'+build.name+'</b><br><small>'+stat+'</small></div><div class="goal">'+tag+'</div>';
 if(labels!==lastHUD){hud.innerHTML=labels;lastHUD=labels}
}

function home(){
 state='menu';p=undefined;hud.innerHTML='';lastHUD='';mode='mission';lamp=null;runR=null;wave=0;ground();x.drawImage(S,0,0);
 screen('Chatarra<br>y sangre','Doce oleadas para montar una build imposible. La horda entra por los flancos y la luz se estrecha si descuidas la farola. Recoge chatarra, invierte en mejoras y decide si te juegas el botín al final. Pesadilla paga +50% de fichas. Disparo automático · dedo o WASD · esquiva con ⚡ o Espacio.',[['Nueva expedición · 12 oleadas',()=>pickKit(false)],['Laboratorio · probar las tres builds',()=>pickKit(true),'aux'],['Variantes clásicas',classicMenu,'aux']]);
}
function loc(){return {x:W*.5,y:H*.49}}
function fuseLoc(){return lamp&&lamp.fuse?{x:W*lamp.fuse[0],y:H*lamp.fuse[1]}:null}
function lampRadius(){return Math.min(163,Math.max(58,Math.min(W,H)*.24))*(.49+.51*(lamp?.energy||0)/100)}
function underLamp(o){if(!lamp||lamp.energy<=.01||blackout())return false;const l=loc();return Math.hypot(o.x-l.x,o.y-l.y)<lampRadius()}
function placeFuse(){
 if(runR||!lamp||lamp.fuse||lamp.carry||lamp.installed>=3||blackout()||wave<1+lamp.installed*2)return;
 const places=[[.80,.61],[.18,.52],[.72,.23]];
 lamp.fuse=places[lamp.installed];
 lamp.serial++;
}
function updateLamp(dt){
 if(runR||!lamp||lamp.installed===3||blackout())return;
 lamp.energy=Math.max(0,lamp.energy-dt*1.6);
 if(lamp.energy<=0&&!lamp.out){lamp.out=true;fx.msg={t:2.4,n:'La farola se ha apagado',col:'#ff9c83'};beep(90,.36,'sine',.09)}
}
function interactLamp(){
 if(!lamp||blackout())return;
 const f=fuseLoc(),l=loc();
 if(f&&Math.hypot(f.x-p.x,f.y-p.y)<23){
  lamp.fuse=null;lamp.carry=true;
  fx.msg={t:1.55,n:'Fusible encontrado. Vuelve.',col:'#98f2ff'};beep(690,.14,'triangle',.11);
 }
 if(lamp.carry&&Math.hypot(l.x-p.x,l.y-p.y)<24){
  lamp.installed++;lamp.carry=false;lamp.energy=100;lamp.out=false;
  p.hp=Math.min(p.max,p.hp+28);
  fx.inv=Math.max(fx.inv||0,.9);fx.msg={t:2,n:lamp.installed===3?'¡Luz estable!':'Farola recargada',col:'#ffca76'};
  beep(460,.34,'triangle',.12);placeFuse();
 }
}
function win(){
 state='win';const got=Math.floor(score/100)+15;if(!trial){SV.pts+=got;SV.n++;save();best(Math.max(score,best()))}
 screen('Ha amanecido','Has restaurado la farola y sobrevivido a '+wave+' oleadas.'+(trial?' Prueba completada.':' Ganas '+got+' puntos.'),[['Otra noche',()=>start('mission')],['Modo infinito',()=>start('endless')],['Tienda',shop]]);
}
function nightRoad(){
 const g=s.createLinearGradient(0,0,W,H);g.addColorStop(0,'#1b2b3c');g.addColorStop(.52,'#2d3742');g.addColorStop(1,'#111a29');s.fillStyle=g;s.fillRect(0,0,W,H);
 const edge=W*.105;s.fillStyle='#192330';s.fillRect(0,0,edge,H);s.fillRect(W-edge,0,edge,H);
 for(const xx of [edge,W-edge]){s.fillStyle='#586273';s.fillRect(xx-2,0,4,H);s.fillStyle='#0c1522';s.fillRect(xx-5,0,2,H)}
 for(let i=0;i<Math.min(9500,W*H/100);i++){s.fillStyle=i%3?'#aabcc912':'#01071554';s.fillRect(R()*W,R()*H,1+R()*3,1+R()*2)}
 for(let y=-10;y<H;y+=94){s.fillStyle='#c2a15c5c';s.fillRect(W*.5-2,y,4,36)}
 streetDetails(s,edge);
 for(let i=0;i<8;i++){const X=W*(.14+R()*.72),Y=H*R(),rx=18+R()*68,ry=5+R()*16;s.save();s.translate(X,Y);s.scale(1,ry/rx);
 const wet=s.createRadialGradient(0,0,0,0,0,rx);wet.addColorStop(0,'#8bc2ef3c');wet.addColorStop(.6,'#527d9944');wet.addColorStop(1,'#57748c00');circle(s,0,0,rx,wet);s.restore()}
 s.strokeStyle='#080d17a0';s.lineWidth=1.5;for(let i=0;i<15;i++){let px=R()*W,py=R()*H;s.beginPath();s.moveTo(px,py);for(let j=0;j<4;j++){px+=R()*22-5;py+=R()*12-4;s.lineTo(px,py)}s.stroke()}
}
/* La farola comunica su estado sin mirar el HUD: color ámbar->naranja->rojo
   e intensidad/parpadeo según carga (o vida del poste en asedio). */
function lampHealth(){return siege()?Math.max(0,lamp.guard.hp/100):Math.max(0,Math.min(1,lamp.energy/100))}
function mix3(a,b,t){return a.map((v,i)=>Math.round(v+(b[i]-v)*t))}
function lampRGB(e){return e<.5?mix3([255,64,44],[255,138,54],e*2):mix3([255,138,54],[255,205,110],(e-.5)*2)}
function lampFlicker(e){
 if(blackout())return 0;
 let f=1;
 if(e<.4)f=.78+.22*Math.sin(now*(e<.18?26:13));
 if(e<.18&&Math.sin(now*3.1)>.93)f*=.35;
 if(siege()&&lamp.guard.hit>0)f=1.3;
 return f;
}
function drawLampFloor(){
 if(!lamp)return;
 const l=loc(),r=lampRadius(),e=lampHealth();
 if(e>0&&!blackout()&&!(lamp.out&&!siege())){
  const c=lampRGB(e),a=(.09+.21*e)*lampFlicker(e);
  const glow=x.createRadialGradient(l.x,l.y,2,l.x,l.y,r);
  glow.addColorStop(0,'rgba('+c+','+a+')');
  glow.addColorStop(.65,'rgba('+c+','+(a*.62)+')');
  glow.addColorStop(1,'rgba('+c+',0)');
  circle(x,l.x,l.y,r,glow);
  x.lineWidth=1;x.strokeStyle='rgba('+c+',.34)';x.beginPath();x.arc(l.x,l.y,r,0,TAU);x.stroke();
 }
 const f=fuseLoc();if(f){const g=x.createRadialGradient(f.x,f.y,1,f.x,f.y,55);g.addColorStop(0,'#46def188');g.addColorStop(1,'#46def100');circle(x,f.x,f.y,55,g)}
}
function drawLampGlow(){
 if(!lamp||blackout())return;
 const e=lampHealth();if(e<=0||(lamp.out&&!siege()))return;
 const l=loc(),r=lampRadius(),c=lampRGB(e);
 let a=(.16+.34*e)*lampFlicker(e);
 if(runR&&runR.kit==='coil')a*=1+runR.meter/170; // la bobina se nota en el halo
 const g=x.createRadialGradient(l.x,l.y-18,0,l.x,l.y,r);
 g.addColorStop(0,'rgba('+c+','+a+')');
 g.addColorStop(.34,'rgba('+c+','+(a*.42)+')');
 g.addColorStop(1,'rgba('+c+',0)');
 circle(x,l.x,l.y,r,g);
}
function drawLampSigns(){
 if(!lamp)return;
 const l=loc(),f=fuseLoc(),e=lampHealth(),on=e>0&&!blackout()&&!(lamp.out&&!siege());
 const c=lampRGB(e);
 x.save();x.translate(l.x,l.y);x.strokeStyle='#576879';x.lineWidth=3;x.beginPath();x.moveTo(6,0);x.lineTo(6,-25);x.lineTo(0,-29);x.stroke();
 x.fillStyle='#101925';x.fillRect(1,-5,12,10);
 x.fillStyle=on?'rgba('+c+','+(.55+.45*lampFlicker(e))+')':'#445062';
 x.shadowColor='rgb('+c+')';x.shadowBlur=on?14:0;x.fillRect(-6,-32,12,5);x.shadowBlur=0;x.restore();
 if(siege()){ // vida del poste como arco alrededor de la base
  x.save();x.lineWidth=4;x.strokeStyle='#ffffff26';x.beginPath();x.arc(l.x,l.y,30,0,TAU);x.stroke();
  x.strokeStyle='rgb('+c+')';x.beginPath();x.arc(l.x,l.y,30,-Math.PI/2,-Math.PI/2+TAU*e);x.stroke();x.restore();
 }
 x.font='800 10px system-ui';x.textAlign='center';
 if(lamp.carry){x.fillStyle='#ffe2a5';x.fillText('VOLVER AQUÍ',l.x,l.y+16)}
 if(f){
  x.save();x.translate(f.x,f.y);x.rotate(Math.PI*.25);x.strokeStyle='#aff4ff';x.fillStyle='#10303d';x.lineWidth=2;
  const r=8+Math.sin(now*7)*2;x.fillRect(-r,-r,r*2,r*2);x.strokeRect(-r,-r,r*2,r*2);x.restore();
  x.fillStyle='#b8f5fb';x.fillText('FUSIBLE '+lamp.serial,f.x,f.y-17);
 }
}
function renderHUD(){
 if(runR){renderRogueHUD();return}
 const hp=Math.max(0,Math.ceil(p.hp)),ratio=Math.max(0,Math.ceil(100*p.hp/p.max)),percent=lamp?Math.ceil(siege()?lamp.guard.hp:blackout()?0:lamp.energy):0;
 const task=lamp&&(lamp.carry?'Lleva el fusible a la farola':lamp.fuse?'Busca el fusible azul':lamp.installed===3?'Luz estable':'Resiste hasta que aparezca otro fusible');
 const objective=blackout()?'APAGÓN · Relés '+lamp.relay.done+'/2 · '+(lamp.relay.progress>0?'Quédate quieto…':'Sigue la señal cian'):siege()?'ASEDIO · Embestida '+Math.min(3,1+Math.floor(Math.max(0,SIEGE_COUNT-left-1)/9))+'/3'+(lamp.guard.repair>0?' · Reparando…':lamp.guard.spare&&lamp.guard.hp<=63?' · Acércate al poste para repararlo':''):lamp?'Fusibles '+lamp.installed+'/3 · '+task:'';
 const next='<div class="meter" style="color:#ff8b79"><b>Vida '+hp+'</b><span class="track"><i style="width:'+ratio+'%"></i></span></div><div><b>Oleada '+wave+(lamp?'/6':'')+'</b><br><small>'+score+' pts</small></div>'+
 (lamp?'<div class="meter" style="color:#ffca76"><b>'+(siege()?'Farola':'Luz')+' '+percent+'%</b><span class="track"><i style="width:'+percent+'%"></i></span></div><div class="goal">'+objective+'</div>':'');
 if(next!==lastHUD){hud.innerHTML=next;lastHUD=next}
}

/* ===== Sprites (assets/sprites, mismos PNG que iban en base64) ===== */
const IMG={};for(const k of ['gun','mg','zom','road','crate','bush','rock','junk']){IMG[k]=new Image();IMG[k].src='assets/sprites/'+k+'.png'}
const MOVE=Array.from({length:8},(_,i)=>{const im=new Image();im.src='assets/sprites/move-'+i+'.png';return im});
const ATK=Array.from({length:5},(_,i)=>{const im=new Image();im.src='assets/sprites/atk-'+i+'.png';return im});
const TINT=new Map;function tinted(i,col){if(!col)return i;let m=TINT.get(i);if(!m)TINT.set(i,m={});if(!m[col]){const t=document.createElement('canvas');t.width=i.width;t.height=i.height;const g=t.getContext('2d');g.drawImage(i,0,0);g.globalCompositeOperation='source-atop';g.fillStyle=col;g.fillRect(0,0,t.width,t.height);m[col]=t}return m[col]}
function zombie(z,col){const atk=Math.hypot(p.x-z.x,p.y-z.y)<z.r+34,l=atk?ATK:MOVE,i=l[(fx.hielo>0?z.ph|0:now*(atk?14:z.sp/7)+z.ph|0)%l.length];if(!i.complete||!i.width)return;const k=z.r/21;x.save();x.translate(z.x,z.y);circle(x,4,7,z.r,'#0007');x.rotate(Math.atan2(p.y-z.y,p.x-z.x));x.scale(k,k);x.drawImage(tinted(i,col),atk?-46:-39,atk?-55:-62);x.restore()}
function body(o,a,r,walk){const i=fx.mini>0?IMG.mg:IMG.gun;if(!i.width)return;const k=r/18;x.save();x.translate(o.x,o.y);circle(x,4,7,r,'#0007');x.rotate(a+Math.sin(walk)*.09);x.scale(k,k);x.drawImage(i,-i.width*.4,-i.height/2);x.restore()}
function ground(){S.width=W;S.height=H;if(th()===0){nightRoad();return}if(!IMG.road.width){s.fillStyle='#4a4a4a';s.fillRect(0,0,W,H)}else{for(let X=0;X<W;X+=64)for(let Y=0;Y<H;Y+=64)s.drawImage(IMG.road,X,Y)}
s.fillStyle='#0004';for(let i=0;i<W*H/120;i++)s.fillRect(R()*W,R()*H,1+R()*3,1+R()*3);
if(th()){s.fillStyle=th()==1?'#2f7a3599':'#8a100c77';s.fillRect(0,0,W,H)}else{s.fillStyle='#d9c27a66';for(let j=0;j<H;j+=70)s.fillRect(W/2-4,j,8,36)}
for(const [n,q,z] of [['bush',6,56],['rock',8,34],['junk',8,40]])for(let i=0;i<q;i++){const m=IMG[n];if(!m.width)continue;s.save();s.translate(R()<.5?R()*W*.25:W-R()*W*.25,R()*H);s.rotate(R()*6.28);s.shadowColor='#000a';s.shadowBlur=8;s.shadowOffsetY=5;s.drawImage(m,-z/2,-z/2,z,z);s.restore()}}
IMG.road.onload=()=>{};Promise.all(Object.values(IMG).map(i=>i.decode())).then(ground).catch(()=>{});
function size(){const d=Math.min(2,devicePixelRatio||1),oldW=W,oldH=H;W=innerWidth;H=innerHeight;if(oldW&&oldH&&p){const seen=new Set;for(const o of [p,...Z,...B,...F,...D,...(fx.acid||[]),fx.pos,fx.hole]){if(!o||seen.has(o))continue;seen.add(o);o.x*=W/oldW;o.y*=H/oldH}}c.width=W*d;c.height=H*d;c.style.width=W+'px';c.style.height=H+'px';x.setTransform(d,0,0,d,0,0);ground()}
addEventListener('resize',size);size();
function beep(f,t,type,v){if(!ac)return;f*=.93+R()*.14;const o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(f,ac.currentTime);o.frequency.exponentialRampToValueAtTime(f/3,ac.currentTime+t);g.gain.setValueAtTime(v,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+t);o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+t)}
function best(v){
 try{
  if(v!=null){storeSave('farola2',{best:Math.max(0,Math.floor(v))});return v}
  const raw=localStorage.getItem('farola2');if(raw==null)return 0;
  const n=Number(raw); // formato original: número pelado
  if(Number.isFinite(n))return Math.max(0,n);
  const d=JSON.parse(raw);
  return d&&d.v===SAVE_V&&Number.isFinite(d.best)?Math.max(0,d.best):0;
 }catch(e){return 0}
}
function screen(title,text,opts){
 pz.style.display='none';menu.style.display='flex';db.hidden=true;menu.textContent='';
 const k=document.createElement('div');k.className='kicker';k.textContent='Última farola // Chatarra y sangre';menu.append(k);
 const h=document.createElement('h1');
 title.split('<br>').forEach((part,i)=>{if(i)h.append(document.createElement('br'));h.append(document.createTextNode(part))});
 menu.append(h);
 const pe=document.createElement('p');pe.textContent=text;menu.append(pe);
 opts.forEach(([l,f,cls])=>{const b=document.createElement('button');b.textContent=l;if(cls)b.className=cls;b.onclick=f;menu.append(b)});
}
function play(){menu.style.display='none';pz.style.display='block';db.hidden=false;joy=null;keys={};state='play'}
function pause(){if(state!='play')return;state='pause';screen('Pausa','Respira. Ellos esperan.',[['Seguir',play],['Reiniciar',()=>runR?start('rogue',0,runR.kit,runR.practice,runR.diff):start(mode,trial?wave:0)],['Volver al inicio',home]])}
pz.onclick=pause;
function dash(){if(state!='play'||fx.dcd>0)return;const a=p.mx||p.my?Math.atan2(p.my,p.mx):p.a,ox=p.x,oy=p.y;
const near=Z.filter(z=>z.hp>0&&Math.hypot(z.x-p.x,z.y-p.y)<80).length;
blood(p.x,p.y,'#9fd0ff',16);p.x=Math.max(14,Math.min(W-14,p.x+Math.cos(a)*120));p.y=Math.max(14,Math.min(H-14,p.y+Math.sin(a)*120));
fx.trail=fx.trail||[];for(let i=0;i<=8;i++)fx.trail.push({x:ox+(p.x-ox)*i/8,y:oy+(p.y-oy)*i/8,t:.34});
fx.dcd=fx.dmax=runR?Math.max(.7,3-(runR.kit==='coil'?.85:0)-.46*rank('dash')):3;fx.inv=.5;
if(near>0){fx.inv=.7;fx.stop=Math.max(fx.stop||0,.05);fx.msg={t:1,n:'¡Esquiva perfecta!',col:'#9fd0ff'};
 if(runR){const gain=Math.min(3,near);runR.scrap+=gain;fx.msg.n='¡Esquiva perfecta! +'+gain+' ⛭'}else score+=25;}
if(runR)rogueDash();beep(600,.15,'triangle',.08)}
const db=document.createElement('button');db.id='dash';db.hidden=true;db.textContent='⚡';db.setAttribute('aria-label','Esquivar');db.style.cssText='position:fixed;font-size:22px;right:16px;bottom:calc(max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)) + 18px);width:62px;height:62px;border-radius:50%;background:#141a2ecc';db.onpointerdown=e=>{e.preventDefault();dash()};document.body.insertBefore(db,menu);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
function start(kind='mission',scene=0,kit='marks',practice=false,diff){mode=kind;trial=!!scene;runR=kind==='rogue'?newRun(kit,practice,diff):null;if(runR)diffSel=runR.diff;lamp=(kind==='mission'||kind==='rogue')?{energy:100,installed:0,carry:false,fuse:null,serial:0,out:false}:null;shake=flash=now=0;lastHUD='';taught=new Set();try{ac=ac||new AudioContext();ac.resume()}catch(e){}
p={x:W/2,y:H/2,hp:100,max:100,sp:165,rate:.42,dmg:11,shots:1,pierce:0,cd:0,a:0,vamp:0,arm:1,regen:0,crit:0,luck:0,dur:1,gren:0,kb:0,n:0,boom:0,twin:0,saw:0,storm:0,kc:0,need:3,mx:0,my:0};Z=[];F=[];D=[];fx={dcd:0,dmax:3,inv:0,hintQ:[],trail:[],stop:0,flank:null};if(runR)configureKit();else SHOP.forEach(s=>{for(let i=0;i<(SV.lv[s[0]]||0);i++)s[4]()});wave=scene?scene-1:0;score=0;if(scene){lamp.installed=scene===3?1:3;p.dmg=scene===3?17:24;p.rate=.32;if(scene===6){p.shots=2;p.hp=p.max=125}}ground();next()}
function next(){p.vamp=Math.min(p.vamp,2);p.regen=Math.min(p.regen,3);p.arm=Math.max(p.arm,.55);p.shots=Math.min(p.shots,5);p.rate=Math.max(p.rate,.15);p.dur=Math.min(p.dur,1.6);p.storm=Math.min(p.storm,2);p.twin=Math.min(p.twin,2);p.boom=Math.min(p.boom,2);p.crit=Math.min(p.crit,runR ? .62 : .36);p.pierce=Math.min(p.pierce,4);
wave++;if(lamp){beginEncounter();if(runR)rogueBegin();else placeFuse()}if(wave%10==1){ground();if(wave>1)fx.msg={t:2.5,n:['La calle','El parque','El infierno'][th()],col:'#ffd27a'}}left=runR?rogueCount():siege()?SIEGE_COUNT:8+wave*3;spawnT=0;B=[];fx.acid=[];if(runR||!showEncounter())play();teachWave()}
/* ===== Variantes clásicas: mejoras entre oleadas, powerups, tienda ===== */
const UP=[['Gatillo rápido: +18 % de cadencia',()=>p.rate*=.85],['Balas pesadas: +5 de daño',()=>p.dmg+=5],['Cañón extra: un proyectil más',()=>p.shots++],['Zapatillas: +10 % de velocidad',()=>p.sp*=1.1],['Botiquín: +20 de vida máxima y curas todo',()=>{p.max+=20;p.hp=p.max}],['Perforación: atraviesas un zombi más',()=>p.pierce++],['Vampiro: cada baja te cura 1',()=>p.vamp++],['Blindaje: recibes un 15 % menos de daño',()=>p.arm*=.85],['Regeneración: +1 de vida por segundo',()=>p.regen++],['Crítico: +12 % de probabilidad de daño triple',()=>p.crit+=.12],['Suerte: caen más orbes',()=>p.luck+=.04],['Alquimia: los powerups duran un 30 % más',()=>p.dur*=1.3],['Granadero: cada 8 disparos, uno explosivo',()=>p.gren++],['Retroceso: tus balas empujan',()=>p.kb+=9],['Cadáveres bomba: tus víctimas pueden explotar',()=>p.boom++],['Gemelo fantasma: disparas también por la espalda',()=>p.twin++],['Motosierra eterna: tres sierras giran siempre contigo',()=>p.saw=1],['Tormenta: cada pocos segundos, balas en todas direcciones',()=>p.storm++],['Pacto maldito: daño x2, pero pierdes un 30 % de vida máxima',()=>{p.dmg*=2;p.max=Math.ceil(p.max*.7);p.hp=Math.min(p.hp,p.max)}]];
const PW={mini:['Minigun','#ffb13b',8],fuego:['Balas explosivas','#ff5d3b',9],sierra:['Sierras orbitales','#dfe6ff',10],hielo:['Tiempo congelado','#6fd8ff',5],nova:['Lluvia de balas','#d58bff',7],bomba:['Bombazo','#fff36b',0],vida:['Botiquín','#5dff8a',0],escudo:['Escudo','#4d8dff',8],rayo:['Rayo en cadena','#b9f2ff',9],furia:['Furia: daño x3','#ff2d75',8],turbo:['Turbo','#c8ff3b',8],torreta:['Torreta','#c9a27a',12],empuje:['Onda expansiva','#ffffff',0],iman:['Imán de orbes','#ff8ad8',10],agujero:['Agujero negro','#9b5cff',6],meteoro:['Lluvia de meteoritos','#ff7a1a',8],dios:['MODO DIOS','#ffe600',7],laser:['Láser giratorio','#ff2020',7],gigante:['Gigante aplastador','#ffa94d',7],clon:['Escuadrón de clones','#66ffe0',9]};
const MIN={agujero:4,meteoro:7,dios:11};function pool(){return Object.keys(PW).filter(k=>!(MIN[k]>wave))}
function th(){return((wave-1)/10|0)%3}
function obs(){if(lamp)return [[.20,.32],[.80,.32],[.50,.70],[.23,.76],[.79,.72]].map(([a,b])=>({x:a*W,y:b*H,r:Math.min(24,W*.046,H*.065)}));return [[[.2,.25],[.8,.28],[.5,.64],[.18,.76],[.82,.72]],[[.5,.3],[.2,.45],[.8,.45],[.35,.75],[.65,.75]],[[.25,.3],[.75,.3],[.25,.7],[.75,.7],[.5,.2]]][th()].map(([a,b])=>({x:a*W,y:b*H,r:24}))}
function los(x1,y1,x2,y2){for(const o of obs()){const dx=x2-x1,dy=y2-y1,L2=dx*dx+dy*dy||1;let t=((o.x-x1)*dx+(o.y-y1)*dy)/L2;t=Math.max(0,Math.min(1,t));if(Math.hypot(o.x-(x1+dx*t),o.y-(y1+dy*t))<o.r*.92)return false}return true}
function block(e,r,slide){for(const o of obs()){const dx=e.x-o.x,dy=e.y-o.y,d=Math.hypot(dx,dy)||1,m=o.r+r;if(d<m){e.x=o.x+dx/d*m-dy/d*slide;e.y=o.y+dy/d*m+dx/d*slide}}}
const SHOP=[['dmg','Daño +2',10,6,()=>p.dmg+=2],['rate','Cadencia +5 %',12,5,()=>p.rate*=.95],['hp','Vida máxima +15',8,6,()=>{p.max+=15;p.hp=p.max}],['sp','Velocidad +4 %',10,3,()=>p.sp*=1.04],['arm','Blindaje +6 %',20,3,()=>p.arm*=.94],['dur','Powerups 10 % más largos',20,3,()=>p.dur*=1.1],['luck','Más orbes al matar',25,3,()=>p.luck+=.02],['vamp','Vampiro: cada baja cura 1',180,1,()=>p.vamp++],['shot','Cañón extra',250,1,()=>p.shots++]];
let SV=(()=>{const base={pts:0,n:0,lv:{}};
 const d=loadSave('farolaS',null,d=>d&&Number.isFinite(d.pts)&&Number.isFinite(d.n)&&d.lv&&typeof d.lv==='object');
 if(!d)return base;
 const lv={};for(const [id,,,max] of SHOP)lv[id]=Math.max(0,Math.min(max,Math.floor(d.lv[id])||0));
 return {pts:Math.max(0,Math.floor(d.pts)),n:Math.max(0,Math.floor(d.n)),lv}})();
function save(){storeSave('farolaS',SV)}
function shop(){const items=SHOP.map(([id,l,base,max])=>{const n=SV.lv[id]||0,cost=Math.round(base*Math.pow(1.8,n));return[n>=max?`${l} (al máximo)`:`${l} · ${cost} pts (${n}/${max})`,()=>{if(n<max&&SV.pts>=cost){SV.pts-=cost;SV.lv[id]=n+1;save();const t=menu.scrollTop;shop();menu.scrollTop=t}},n<max&&SV.pts<cost]});
screen('Tienda',`Tienes ${SV.pts} puntos. Prestigio ★${SV.n}.`,[['Volver al inicio',home],...items.map(i=>[i[0],i[1]])]);items.forEach((it,i)=>{if(it[2])menu.querySelectorAll('button')[i+1].style.opacity=.45})}
function take(k){const[n,col,t]=PW[k];fx.msg={t:1.6,n,col};beep(900,.25,'triangle',.1);
if(k=='bomba'){flash=.5;shake=16;Z.forEach(z=>hurt(z,z.boss?200:9999));beep(70,.6,'sawtooth',.2)}else if(k=='empuje'){flash=.25;Z.forEach(z=>{const a=Math.atan2(z.y-p.y,z.x-p.x);z.x+=Math.cos(a)*220;z.y+=Math.sin(a)*220;hurt(z,p.dmg*2)})}else if(k=='vida')p.hp=Math.min(p.max,p.hp+40);else{fx[k]=t*p.dur;if(k=='torreta')fx.pos={x:p.x,y:p.y};if(k=='agujero')fx.hole={x:W/2,y:H/2}}}
function blood(X,Y,col,n){for(let i=0;i<n;i++)F.push({x:X,y:Y,vx:(R()-.5)*260,vy:(R()-.5)*260,t:.4,col})}
function hurt(z,d){if(z.hp<=0)return;z.hp-=d;z.hit=.07;blood(z.x,z.y,'#a3121c',3);
if(z.hp<=0){if(z.boss){fx.stop=Math.max(fx.stop||0,.18);shake=Math.max(shake,12);flash=Math.max(flash,.25);beep(60,.5,'sawtooth',.18)}score+=Math.round(z.r);if(p.vamp)p.hp=Math.min(p.max,p.hp+p.vamp);for(let i=0;i<9;i++)circle(s,z.x+(R()-.5)*z.r*2.5,z.y+(R()-.5)*z.r*2.5,2+R()*z.r*.45,'#5c0b1288');blood(z.x,z.y,z.col,10);beep(110,.12,'sawtooth',.05);
if(p.boom&&R()<.25*p.boom){blood(z.x,z.y,'#ff9a2e',25);Z.forEach(o=>{if(Math.hypot(o.x-z.x,o.y-z.y)<75)hurt(o,20+wave*5)})}
if(runR)rogueKill(z);p.kc+=R()<p.luck*3?2:1;if(z.boss||p.kc>=p.need){p.kc=0;p.need=(R()<.5?3:4)+(wave/10|0)*2;const k=pool();D.push({x:Math.max(20,Math.min(W-20,z.x)),y:Math.max(20,Math.min(H-20,z.y)),k:!z.boss&&R()<.3?'vida':k[R()*k.length|0]});D=D.slice(-8)}}}
function spawn(){const driver=siege()?siegeEntry((runR?runR.waveSize:SIEGE_COUNT)-left):null,k=R();
 // Aparecen por los bordes, a la vista: la presión se lee mejor que llegando desde lejos.
 const edge=R()*4|0,f=R();let sx,sy;
 if(edge===0){sx=f*W;sy=-26}else if(edge===1){sx=W+26;sy=f*H}else if(edge===2){sx=f*W;sy=H+26}else{sx=-26;sy=f*H}
 const z={x:sx,y:sy,r:13,kind:'normal',hp:(17+wave*4.6)*Math.pow(1.14,Math.max(0,wave-10)),sp:50+Math.min(wave*2.5,35)+Math.min(Math.max(0,wave-10)*4,70)+R()*22,col:'#7f9e66',shirt:['#4a5568','#6b4f3a','#3f5a55','#5a3f52'][R()*4|0],hit:0,ph:R()*9};
 if(wave>2&&k<.18)Object.assign(z,{r:10,kind:'fast',hp:z.hp*.6,sp:z.sp*1.7,col:'#b8b86a',shirt:'#7a2e2e'});
 else if(wave>4&&k>.88)Object.assign(z,{r:22,kind:'brute',hp:z.hp*4.2,sp:z.sp*.6,col:'#8d7a93'});
 if(!runR&&wave%5==0&&left==1)Object.assign(z,{r:40,kind:'boss',hp:(300+wave*90)*Math.pow(1.14,Math.max(0,wave-10)),sp:60,col:'#b8544c',shirt:'#2a1518',boss:1});
 if(driver){z.x=driver.x;z.y=driver.y;z.push=driver.push;if(driver.target)Object.assign(z,{sapper:true,kind:'sapper',hp:58+driver.push*15,sp:80+driver.push*7,r:15,col:'#b97563'});}
 if(runR)rogueEnemy(z);
 if(wave>(runR?5:7)&&!z.boss&&!z.sapper&&R()<.15){z.spit=1;if(z.kind==='normal')z.kind='spit'}
 z.max=z.hp;
 if(z.kind==='fast')hint('t-fast','Amarillo y pequeño: rápido, pero frágil');
 else if(z.kind==='brute')hint('t-brute','Anillo violeta: blindado, tarda en caer');
 else if(z.kind==='sapper')hint('t-sapper','Rojo: va a por el poste, no a por ti');
 else if(z.kind==='boss'&&!runR)hint('t-boss','El capataz: cuidado con su embestida');
 if(z.spit)hint('t-spit','Verde: escupe ácido, no te quedes quieto');
 Z.push(z)}
function shoot(a,boom){B.push({x:p.x+Math.cos(a)*16,y:p.y+Math.sin(a)*16,vx:Math.cos(a)*560,vy:Math.sin(a)*560,n:p.pierce,seen:new Set,boom})}
/* ===== Bucle de juego (delta-time) ===== */
function update(dt){
updateLamp(dt);if(fx.hintQ&&fx.hintQ.length){fx.hintQ[0].t-=dt;if(fx.hintQ[0].t<=0)fx.hintQ.shift()}for(const k in PW)if(fx[k]>0)fx[k]-=dt;
let dx=(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0),dy=(keys.s||keys.arrowdown?1:0)-(keys.w||keys.arrowup?1:0);
if(joy){dx=(joy.x-joy.ox)/40;dy=(joy.y-joy.oy)/40}
const m=Math.max(1,Math.hypot(dx,dy));p.mx=dx;p.my=dy;fx.dcd-=dt;fx.inv-=dt;if(p.saw)fx.sierra=1;
if(p.twin&&(fx.tw=(fx.tw||0)-dt)<=0&&Z.length){fx.tw=p.rate*1.5;for(let i=0;i<p.twin;i++)shoot(p.a+Math.PI+i*.2)}
if(p.storm&&(fx.st=(fx.st||0)-dt)<=0){fx.st=4/p.storm;for(let i=0;i<14;i++)shoot(i*TAU/14)}p.x=Math.max(14,Math.min(W-14,p.x+dx/m*p.sp*(fx.turbo>0?1.6:1)*dt));p.y=Math.max(14,Math.min(H-14,p.y+dy/m*p.sp*(fx.turbo>0?1.6:1)*dt));
tickEncounter(dt);
if(fx.flank){fx.flank.t-=dt;if(fx.flank.t<=0){let n=Math.min(fx.flank.n,left);while(n-->0){spawn();left--}fx.flank=null;shake=Math.max(shake,4);beep(150,.22,'sawtooth',.07)}}
spawnT-=dt;if(left>0&&spawnT<=0){spawn();left--;spawnT=siege()?(left&&left%9===0?2.20:.62):runR?(Math.max(.30,.78-wave*.04-(runR.active==='swarm'?.16:0))+(wave===1?.15:0))*(runR.diff==='pesadilla'?.88:1):Math.max(.24,1-wave*.055);
if(runR&&runR.bursts.includes(left)&&left>3&&!fx.flank){runR.bursts=runR.bursts.filter(b=>b!==left);fx.flank={t:1.15,n:2+Math.floor(wave/3)+(runR.diff==='pesadilla'?1:0)};fx.msg={t:1.1,n:'¡Entran por los flancos!',col:'#ff9c76'};beep(320,.18,'square',.06)}}
let t,td=1e9,tv,tvd=1e9;for(const z of Z){const d=Math.hypot(z.x-p.x,z.y-p.y);if(z.x>0&&z.x<W&&z.y>0&&z.y<H&&(!blackout()||d<vision()*.88)){if(d<td){td=d;t=z}if(d<tvd&&los(p.x,p.y,z.x,z.y)){tvd=d;tv=z}}}t=tv||t;
p.cd-=dt;if(t){p.a=Math.atan2(t.y-p.y,t.x-p.x);if(p.cd<=0){p.cd=fx.mini>0?p.rate/3.5:p.rate;for(let i=0;i<p.shots;i++)shoot(p.a+(i-(p.shots-1)/2)*.15,fx.fuego>0||(p.gren&&++p.n%Math.max(2,9-p.gren)==0));beep(220,.07,'square',.04)}}
if(fx.nova>0&&(fx.nt=(fx.nt||0)-dt)<=0){fx.nt=.18;for(let i=0;i<12;i++)shoot(i*TAU/12+now)}
if(p.regen)p.hp=Math.min(p.max,p.hp+p.regen*dt);
if(fx.rayo>0&&(fx.rt=(fx.rt||0)-dt)<=0){fx.rt=.45;let o=p;fx.arc=[p];Z.filter(z=>Math.hypot(z.x-p.x,z.y-p.y)<300).slice(0,6).forEach(z=>{fx.arc.push({x:z.x,y:z.y});hurt(z,p.dmg*2.5)});fx.al=.15}
if(fx.torreta>0&&(fx.tt=(fx.tt||0)-dt)<=0&&Z.length){fx.tt=.2;const o=fx.pos,z=Z[0],a=Math.atan2(z.y-o.y,z.x-o.x);B.push({x:o.x,y:o.y,vx:Math.cos(a)*560,vy:Math.sin(a)*560,n:0,seen:new Set})}
if(fx.iman>0)D.forEach(d=>{d.x+=(p.x-d.x)*dt*2;d.y+=(p.y-d.y)*dt*2});
if(fx.agujero>0){const h=fx.hole;Z.forEach(z=>{const k=Math.min(1,dt*(z.boss?.5:2.5));z.x+=(h.x-z.x)*k;z.y+=(h.y-z.y)*k;if(Math.hypot(z.x-h.x,z.y-h.y)<60)hurt(z,(30+wave*8)*dt)})}
if(fx.meteoro>0&&(fx.mt=(fx.mt||0)-dt)<=0){fx.mt=.25;const t=Z[R()*Z.length|0];if(t){const X=t.x,Y=t.y;blood(X,Y,'#ff9a2e',30);shake=8;Z.forEach(z=>{if(Math.hypot(z.x-X,z.y-Y)<80)hurt(z,40+wave*10)})}}
if(fx.dios>0&&(fx.dt=(fx.dt||0)-dt)<=0){fx.dt=.12;for(let i=0;i<16;i++)shoot(i*TAU/16+now*2,i%4==0)}
block(p,12,0);Z.forEach(z=>{if(!z.boss)block(z,z.r*.7,(z.ph>4.5?1:-1)*z.sp*dt*3)});
B=B.filter(b=>!obs().some(o=>Math.hypot(b.x-o.x,b.y-o.y)<o.r));
const bs=Z.find(z=>z.boss);fx.acid=fx.acid||[];if(bs&&!(fx.hielo>0)){bs.at=(bs.at??2)-dt;if(bs.at<=0){bs.at=3.2;bs.n=((bs.n||0)+1)%3;
if(bs.n==1)for(let i=0;i<14;i++){const a=i*TAU/14+now;fx.acid.push({x:bs.x,y:bs.y,vx:Math.cos(a)*150,vy:Math.sin(a)*150,t:5})}
else if(bs.n==2)bs.rush=1.3;else for(let i=0;i<4;i++)Z.push({x:bs.x+Math.cos(i*1.57)*55,y:bs.y+Math.sin(i*1.57)*55,r:10,kind:'fast',hp:10+wave*3,max:10+wave*3,sp:90,col:'#b8b86a',hit:0,ph:R()*9})}
if(bs.rush>0){bs.rush-=dt;if(bs.rush<.6){const a=Math.atan2(p.y-bs.y,p.x-bs.x);bs.x+=Math.cos(a)*330*dt;bs.y+=Math.sin(a)*330*dt}}}
fx.acid=fx.acid.filter(q=>{q.x+=q.vx*dt;q.y+=q.vy*dt;q.t-=dt;if(Math.hypot(q.x-p.x,q.y-p.y)<17){if(!(fx.escudo>0||fx.dios>0||fx.inv>0)){p.hp-=14*p.arm*Math.pow(1.07,Math.max(0,wave-10));shake=8}return false}return q.t>0});
for(const z of Z)if(z.spit){z.base=z.base||z.sp;const near=Math.hypot(z.x-p.x,z.y-p.y)<230&&z.x>10&&z.x<W-10&&z.y>10&&z.y<H-10;z.sp=near?0:z.base;z.sc=(z.sc??1)-dt;if(near&&z.sc<=0&&!(fx.hielo>0)){z.sc=2.2;const a=Math.atan2(p.y-z.y,p.x-z.x);fx.acid.push({x:z.x,y:z.y,vx:Math.cos(a)*170,vy:Math.sin(a)*170,t:3})}}
if(fx.gigante>0){fx.inv=Math.max(fx.inv||0,.1);Z.forEach(z=>{if(Math.hypot(z.x-p.x,z.y-p.y)<z.r+40){hurt(z,(200+z.hp)*dt*4);shake=5}})}
if(fx.laser>0){const a=now*3.5;Z.forEach(z=>{const dx=z.x-p.x,dy=z.y-p.y;if(Math.abs(dx*Math.sin(a)-dy*Math.cos(a))<z.r+8)hurt(z,(150+z.hp*3)*dt)})}
if(fx.clon>0&&(fx.ct=(fx.ct||0)-dt)<=0&&Z.length){fx.ct=p.rate;for(const k of[-60,60]){const o={x:p.x+k,y:p.y},a=Math.atan2(Z[0].y-o.y,Z[0].x-o.x);B.push({x:o.x,y:o.y,vx:Math.cos(a)*560,vy:Math.sin(a)*560,n:p.pierce,seen:new Set})}}
for(const b of B){const ox=b.x,oy=b.y;b.x+=b.vx*dt;b.y+=b.vy*dt;for(const z of Z){if(b.dead||z.hp<=0||b.seen.has(z))continue;const dx=b.x-ox,dy=b.y-oy,L2=dx*dx+dy*dy||1;let tt=((z.x-ox)*dx+(z.y-oy)*dy)/L2;tt=Math.max(0,Math.min(1,tt));if(Math.hypot(z.x-(ox+dx*tt),z.y-(oy+dy*tt))>z.r+4)continue;b.seen.add(z);if(runR)rogueHit(z);else hurt(z,p.dmg*(fx.furia>0?3:1)*(R()<p.crit?3:1));if(p.kb&&!z.boss){z.x+=b.vx/560*p.kb;z.y+=b.vy/560*p.kb}
if(b.boom){blood(b.x,b.y,'#ff9a2e',14);shake=4;Z.forEach(o=>{if(Math.hypot(o.x-b.x,o.y-b.y)<60)hurt(o,p.dmg)})}
if(b.n--<=0)b.dead=1}}
if(fx.sierra>0)for(let i=0;i<3;i++){const a=now*5+i*TAU/3,X=p.x+Math.cos(a)*55,Y=p.y+Math.sin(a)*55;Z.forEach(z=>{if(Math.hypot(z.x-X,z.y-Y)<z.r+12)hurt(z,160*dt)})}
B=B.filter(b=>!b.dead&&b.x>0&&b.x<W&&b.y>0&&b.y<H);Z=Z.filter(z=>z.hp>0);
for(const z of Z){z.hit-=dt;if(fx.hielo>0)continue;const target=z.sapper&&siege()?loc():p,a=Math.atan2(target.y-z.y,target.x-z.x),w=Math.sin(now*4+z.ph)*(z.sapper?.16:.50);const slow=underLamp(z)?(z.sapper?.80:z.boss?.84:.55):1;const hitLamp=z.sapper&&siege()&&Math.hypot(z.x-target.x,z.y-target.y)<28;if(hitLamp){lamp.guard.hp=Math.max(0,lamp.guard.hp-8*dt);lamp.guard.hit=.18}else{z.x+=Math.cos(a+w)*z.sp*dt*slow;z.y+=Math.sin(a+w)*z.sp*dt*slow;}
if(Math.hypot(p.x-z.x,p.y-z.y)<z.r+11){if(!(fx.escudo>0||fx.dios>0||fx.inv>0)){p.hp-=(z.boss?55:18+Math.min(wave*1.2,18))*(underLamp(p)?.82:1)*(runR&&runR.diff==='pesadilla'?1.25:1)*p.arm*Math.pow(1.07,Math.max(0,wave-10))*dt;shake=6}}}
interactLamp();if(runR)tickRogue(dt);D=D.filter(d=>{if(Math.hypot(d.x-p.x,d.y-p.y)<28){take(d.k);return false}return true});
if(p.hp<=0||(siege()&&lamp.guard.hp<=0)){lose()}
else if(!left&&!Z.length&&wrapEncounter()){return;}
else if(!left&&!Z.length){if(runR){rogueClear();return}if(lamp&&wave>=DAWN&&lamp.installed===3){win();return}state='up';p.hp=Math.min(p.max,p.hp+8);screen('Oleada superada','Elige una mejora.',[...UP].sort(()=>R()-.5).slice(0,3).map(([l,f])=>[l,()=>{f();next()}]))}}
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
home();
requestAnimationFrame(loop);
