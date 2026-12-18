/* Última farola · expedition.js — Modo principal: kits, contratos, taller y oleadas.
   Scripts clásicos cargados en orden desde index.html: comparten
   el ámbito global, sin build ni dependencias. */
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

