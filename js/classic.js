/* Última farola · classic.js — Variantes clásicas: mejoras, powerups y tienda.
   Scripts clásicos cargados en orden desde index.html: comparten
   el ámbito global, sin build ni dependencias. */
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
