/* Última farola · loop.js — Bucle de juego con delta-time.
   Scripts clásicos cargados en orden desde index.html: comparten
   el ámbito global, sin build ni dependencias. */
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
