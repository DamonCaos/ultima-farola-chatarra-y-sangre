/* Última farola · sprites.js — Carga de sprites y tintes.
   Scripts clásicos cargados en orden desde index.html: comparten
   el ámbito global, sin build ni dependencias. */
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
addEventListener('resize',size); /* la llamada inicial va en render.js, cuando ya existen th() y home() */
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
