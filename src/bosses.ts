/* ===== Jefes del parque (oleada 20) y del infierno (oleada 30) =====
   El Capataz (boss.ts) es el jefe 1. Estos dos van de menos a más:

   El Jardinero (2). Fase 1: tijeretazo en cono con aviso si te acercas
   y siembra de espinos (charcos que frenan y pinchan) donde estás y a
   tu alrededor. A media vida florece (fase 2): suma tres hileras de
   raíces telegrafiadas que, al brotar, lo dejan enraizado y expuesto,
   y hace brotar plantones de los espinos.

   El Devorador de luz (3), jefe final. Entra con presentación y sale
   del suelo cerca de ti. Fase 1, hambre: va a la farola y se la come;
   dispárale mientras come para que la suelte y quede expuesto, y
   esquiva sus anillos de sombra (siempre con hueco). Fase 2, brasas
   (dos tercios): te persigue, llueve fuego avisado, dispara espirales
   y llama a un coro de muertos desde la lava. Fase 3, eclipse (un
   tercio): la noche se cierra, gira espirales de cuatro brazos y abre
   las fauces para tragarte (te arrastra; sal del círculo); tras cada
   mordisco queda expuesto. Al morir estalla en luz, la horda arde y
   amanece.

   Una sola acción a la vez y todo con aviso, como el Capataz. Los
   efectos respetan REDUCED (sin destellos ni giros en el estallido),
   OPTS.lite (menos partículas, como blood()) y la sacudida (G.shake
   pasa por OPTS.shake al dibujar). */
import { FIRE_BASE, dawnSky, fireColumn, fireball, glow, shadowOrb, starburst } from './bossart';
import { TUNE, actOf } from './campaign';
import { hint } from './core';
import { hurt } from './classic';
import { lightFloor, loc, zombieHpFor } from './expedition';
import { OPTS } from './settings';
import { sfx, sfxAt } from './audio';
import { G, R, REDUCED, TAU, x } from './state';
import type { Zombie } from './types';

const nightmare = () => G.runR?.diff === 'pesadilla';
const shielded = () => G.fx.escudo > 0 || G.fx.dios > 0 || G.fx.inv > 0;

/* Ajustes de los dos jefes: aquí se equilibran sus patrones. Los
   daños de esta tabla se multiplican por TUNE.bite del acto (×1,5 el
   Jardinero, ×2 el Devorador) y su vida por TUNE.boss (campaign.ts):
   la curva del prestigio. Con ella, el Jardinero dura minuto y medio
   y castiga quedarse lejos; el Devorador, unos tres, y sin mucho
   prestigio te mata en cualquier fase. */
export const GARDENER = {
  sp: 72,
  snipRange: 175, // alcance del cono del tijeretazo
  snipHalf: 0.85, // medio ángulo del cono (~49°)
  snipWind: 0.65,
  snipWindNightmare: 0.55,
  snipDamage: 34,
  snipCd: 2.5,
  // Zancada: si lo mantienes lejos, marca un carril, salta hacia ti y
  // corta al caer con un aviso más corto.
  lungeWind: 0.6,
  lungeSpeed: 540,
  lungeMax: 400,
  lungeStop: 125, // cae a esta distancia de ti: el cono te alcanza
  lungeLand: 0.45,
  lungeCd: 4, // entre zancadas (×0,8 en flor)
  lungeDamage: 22, // si el salto te pilla en el carril
  sowCd: 4,
  sowSpots: 3, // 5 en flor
  seedFlight: 0.85,
  patchR: 46,
  patchLife: 8.5,
  patchSlow: 0.55, // velocidad del jugador dentro de los espinos
  patchDps: 15,
  rootWind: 0.9,
  rootLen: 560,
  rootHalf: 18,
  rootDamage: 38,
  rootCd: 4.6,
  exposed: 1.8,
  sproutCd: 6.5,
  sprouts: 6,
};
export const DEVOURER = {
  sp: 62,
  intro: 2.6,
  feedRange: 64,
  feedDrain: 8, // energía de farola por segundo mientras come
  feedFloor: 6,
  staggerFrac: 0.045, // vida que hay que quitarle mientras come para que suelte
  exposed: 1.4,
  ringCd: 2.7,
  ringN: 22,
  ringGap: 3, // orbes que faltan en cada anillo: el hueco (~50°)
  orbSpeed: 150,
  orbR: 8,
  orbDamage: 11,
  rainCd: 3.6,
  rainN: 10,
  rainR: 48,
  rainWarn: 0.85,
  rainDamage: 30,
  spiralCd: 2.4,
  choirCd: 7,
  choir: 8,
  spiralTime: 4.6,
  mawTime: 1.35,
  biteR: 105,
  pullR: 360,
  pull: 115,
  biteDamage: 50,
  eclipseDrain: 40,
  biteExposed: 1.8,
  // En el eclipse, mientras gira las espirales, también llueve y canta.
  eclipseRain: 7,
  eclipseRainCd: 4.5,
  eclipseChoir: 6,
  eclipseChoirCd: 9,
};

/* ---------- Peligros vivos (solo durante la pelea) ---------- */
interface Orb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  live: boolean;
}
interface Patch {
  x: number;
  y: number;
  t: number;
  max: number;
}
interface Seed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
}
interface Flame {
  x: number;
  y: number;
  t: number; // cuenta atrás del aviso; negativo: llamarada
}
interface Roots {
  x: number;
  y: number;
  a: number;
  t: number; // aviso restante; negativo: ya brotaron
  hit: boolean;
}
// Pool de orbes: no se crean objetos por fotograma.
const orbs: Orb[] = [];
const ORB_MAX = 260;
const patches: Patch[] = [];
const seeds: Seed[] = [];
const flames: Flame[] = [];
let roots: Roots | null = null;
let card: { t: number; max: number; title: string; sub: string } | null = null;
let death: { x: number; y: number; t: number } | null = null;
let eclipse = 0;
let dawn = -1; // -1: no hay amanecer; 0-1 mientras amanece
const DAWN_TIME = 4.5;
const DEATH_TIME = 1.6;

export function clearBossFx() {
  for (const o of orbs) o.live = false;
  patches.length = 0;
  seeds.length = 0;
  flames.length = 0;
  roots = null;
  card = null;
  death = null;
  eclipse = 0;
  dawn = -1;
}
/* Para los tests y el diagnóstico. */
/* Intensidad del eclipse (0-1) para el arte del Devorador. */
export function eclipseLevel() {
  return eclipse;
}
/* Resumen de los peligros vivos, para los tests y el diagnóstico. */
export function bossFxState() {
  return {
    orbs: orbs.filter((o) => o.live).length,
    patches: patches.length,
    seeds: seeds.length,
    flames: flames.length,
    roots: !!roots,
    eclipse,
    dawn,
    death: !!death,
    card: !!card,
  };
}
/* Los peligros vivos tal cual (sin copiar), para los tests y el
   simulador de equilibrio. Solo lectura y fuera del bucle de juego. */
export function bossHazards() {
  return { orbs, patches, flames, roots, seeds };
}
/* Al girar el móvil el mundo cambia de tamaño y size() (sprites.ts)
   escala las posiciones de todo lo que hay en él: los peligros de los
   jefes viven aquí y escalan igual, para que sigan donde los dejó el
   jefe respecto a él y al jugador. Las velocidades no cambian. */
export function scaleBossFx(kx: number, ky: number) {
  for (const o of orbs) {
    if (!o.live) continue;
    o.x *= kx;
    o.y *= ky;
  }
  for (const p of patches) {
    p.x *= kx;
    p.y *= ky;
  }
  for (const s of seeds) {
    s.x0 *= kx;
    s.y0 *= ky;
    s.x1 *= kx;
    s.y1 *= ky;
  }
  for (const f of flames) {
    f.x *= kx;
    f.y *= ky;
  }
  if (roots) {
    roots.x *= kx;
    roots.y *= ky;
  }
  if (death) {
    death.x *= kx;
    death.y *= ky;
  }
}
function fire(x0: number, y0: number, a: number, sp: number) {
  let o = orbs.find((q) => !q.live);
  if (!o) {
    if (orbs.length >= ORB_MAX) return;
    o = { x: 0, y: 0, vx: 0, vy: 0, t: 0, live: false };
    orbs.push(o);
  }
  o.x = x0;
  o.y = y0;
  o.vx = Math.cos(a) * sp;
  o.vy = Math.sin(a) * sp;
  o.t = 7;
  o.live = true;
}
/* Daño de los ataques del jefe vivo según su acto (TUNE.bite). */
const bite = () => TUNE.bite[Math.max(1, Math.min(3, (G.runR && G.runR.bench) || actOf(G.wave))) - 1];
function hitPlayer(dmg: number, shake: number, push = 0, a = 0) {
  if (shielded()) return false;
  G.p.hp -= dmg * bite() * G.p.arm * (nightmare() ? 1.25 : 1);
  G.fx.inv = Math.max(G.fx.inv || 0, 0.6);
  G.shake = Math.max(G.shake, shake);
  if (push) {
    G.p.x = Math.max(14, Math.min(G.W - 14, G.p.x + Math.cos(a) * push));
    G.p.y = Math.max(14, Math.min(G.H - 14, G.p.y + Math.sin(a) * push));
  }
  return true;
}
function puff(x0: number, y0: number, n: number, col: string, sp = 60) {
  if (OPTS.lite) n = Math.ceil(n * 0.4);
  const room = Math.max(0, 420 - G.F.length);
  for (let i = 0; i < Math.min(n, room); i++) {
    const a = R() * TAU,
      v = sp * (0.4 + R() * 0.8);
    G.F.push({ x: x0, y: y0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, t: 0.5 + R() * 0.5, col });
  }
}
function flashScreen(k: number) {
  if (!REDUCED) G.flash = Math.max(G.flash, k);
}
function summon(n: number, at: (i: number) => [number, number], fast: number, col: string, shirt: string) {
  const base = zombieHpFor(G.wave, G.runR?.diff);
  for (let i = 0; i < n; i++) {
    const [sx, sy] = at(i),
      isFast = i < fast,
      hp = base * (isFast ? 0.45 : 0.65);
    G.Z.push({
      x: Math.max(16, Math.min(G.W - 16, sx)),
      y: Math.max(16, Math.min(G.H - 16, sy)),
      r: isFast ? 11 : 13,
      kind: isFast ? 'fast' : 'normal',
      hp,
      max: hp,
      sp: (isFast ? 118 : 76) * (nightmare() ? 1.08 : 1),
      col,
      shirt,
      hit: 0,
      ph: R() * 9,
    });
  }
}

/* ---------- Aparición ---------- */
export function initActBoss(z: Zombie, act: number) {
  z.bossState = act === 3 ? 'intro' : 'idle';
  z.bossT = act === 3 ? DEVOURER.intro : 0;
  z.phase = 1;
  z.bx = {
    a: 2,
    b: 3.5,
    c: 99,
    d: 99,
    e: 99,
    fed: 0,
    last: z.hp,
    spin: 0,
    dir: 1,
    burst: 0,
    len: 0,
    wind: 1,
  };
  if (act === 2) {
    z.sp = GARDENER.sp;
    z.col = '#5f8f3e';
    z.r = 34;
    hint(
      'gardener',
      'El Jardinero',
      'Corta en cono delante de él tras un aviso verde. Si te alejas, marca un carril en el suelo, salta hacia ti y corta al caer: sal del carril y del cono. Siembra espinos que frenan y pinchan.',
    );
  } else {
    z.sp = DEVOURER.sp;
    z.col = '#2a1640';
    z.r = 44;
    // Sale del suelo cerca de ti, del lado contrario a la farola.
    const l = loc(),
      a = Math.atan2(G.p.y - l.y, G.p.x - l.x);
    z.x = Math.max(70, Math.min(G.W - 70, G.p.x + Math.cos(a) * 240));
    z.y = Math.max(90, Math.min(G.H - 60, G.p.y + Math.sin(a) * 240));
    z.born = undefined;
    card = { t: 0, max: 3.4, title: 'EL DEVORADOR DE LUZ', sub: 'Jefe final · viene a comerse la farola' };
    // El cartel manda: fuera cualquier aviso que siguiera en pantalla.
    if (G.fx.msg) G.fx.msg.t = 0;
    if (G.lamp) G.lamp.energy = Math.max(lightFloor(), G.lamp.energy - 10);
    flashScreen(0.35);
    G.shake = Math.max(G.shake, 14);
    sfxAt('devourerArrive', z.x, z.y);
  }
}

/* ¿Mueve el bucle al jefe hacia ti, o lo mueve su patrón? */
export function bossHolds(z: Zombie) {
  return !!z.boss && !!z.bossState && z.bossState !== 'idle';
}
/* Multiplicador de velocidad del jugador (espinos del Jardinero). */
export function playerSpeedMult() {
  for (const p of patches)
    if (Math.hypot(G.p.x - p.x, G.p.y - p.y) < GARDENER.patchR) return GARDENER.patchSlow;
  return 1;
}
/* Mientras amanece la oleada no se cierra: la animación se ve entera. */
export function dawnPending() {
  return dawn >= 0 && dawn < 1;
}

/* ---------- Bucle ---------- */
export function tickActBoss(dt: number) {
  tickHazards(dt);
  if (card) {
    card.t += dt;
    if (card.t >= card.max) card = null;
  }
  if (death) {
    death.t += dt;
    if (death.t >= DEATH_TIME) death = null;
  }
  if (dawn >= 0 && dawn < 1) {
    dawn = Math.min(1, dawn + dt / DAWN_TIME);
    eclipse = Math.max(0, eclipse - dt);
  }
  const z = G.Z.find((o) => (o.boss || 0) >= 2 && o.hp > 0);
  if (!z) return false;
  if (G.fx.hielo > 0) return true;
  const m = z.bx!;
  if (z.boss === 2) tickGardener(z, dt, m);
  else tickDevourer(z, dt, m);
  m.last = z.hp;
  return true;
}

function tickHazards(dt: number) {
  for (const o of orbs) {
    if (!o.live) continue;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    o.t -= dt;
    if (o.t <= 0 || o.x < -40 || o.x > G.W + 40 || o.y < -40 || o.y > G.H + 40) {
      o.live = false;
      continue;
    }
    if (G.p && Math.hypot(o.x - G.p.x, o.y - G.p.y) < DEVOURER.orbR + 10) {
      o.live = false;
      hitPlayer(DEVOURER.orbDamage, 5);
    }
  }
  for (let i = seeds.length - 1; i >= 0; i--) {
    const s = seeds[i];
    s.t += dt / GARDENER.seedFlight;
    if (s.t >= 1) {
      seeds.splice(i, 1);
      patches.push({ x: s.x1, y: s.y1, t: 0, max: GARDENER.patchLife + (nightmare() ? 1.5 : 0) });
      if (patches.length > 8) patches.shift();
      puff(s.x1, s.y1, 6, '#5c8a3a99', 50);
    }
  }
  for (let i = patches.length - 1; i >= 0; i--) {
    const p = patches[i];
    p.t += dt;
    if (p.t >= p.max) patches.splice(i, 1);
  }
  if (G.p && !shielded())
    for (const p of patches)
      if (Math.hypot(G.p.x - p.x, G.p.y - p.y) < GARDENER.patchR) {
        G.p.hp -= GARDENER.patchDps * bite() * G.p.arm * dt;
        break;
      }
  for (let i = flames.length - 1; i >= 0; i--) {
    const f = flames[i],
      was = f.t;
    f.t -= dt;
    if (was > 0 && f.t <= 0) {
      if (G.p && Math.hypot(G.p.x - f.x, G.p.y - f.y) < DEVOURER.rainR + 8) hitPlayer(DEVOURER.rainDamage, 8);
      puff(f.x, f.y, 10, '#ff8a2acc', 110);
      G.shake = Math.max(G.shake, 4);
    }
    if (f.t < -0.45) flames.splice(i, 1);
  }
  if (roots) {
    const was = roots.t;
    roots.t -= dt;
    if (was > 0 && roots.t <= 0) {
      G.shake = Math.max(G.shake, 9);
      sfx('gardenerRoots');
      for (const k of [-0.38, 0, 0.38]) {
        const a = roots.a + k;
        if (
          !roots.hit &&
          G.p &&
          onLine(G.p.x, G.p.y, roots.x, roots.y, a, GARDENER.rootLen, GARDENER.rootHalf + 10)
        ) {
          roots.hit = true;
          hitPlayer(GARDENER.rootDamage, 10);
        }
        for (let d = 60; d < GARDENER.rootLen; d += 90)
          puff(roots.x + Math.cos(a) * d, roots.y + Math.sin(a) * d, 2, '#6b4a2a99', 50);
      }
    }
    if (roots.t < -1.1) roots = null;
  }
}
function onLine(px: number, py: number, x0: number, y0: number, a: number, len: number, half: number) {
  const dx = px - x0,
    dy = py - y0,
    along = dx * Math.cos(a) + dy * Math.sin(a),
    across = -dx * Math.sin(a) + dy * Math.cos(a);
  return along > 0 && along < len && Math.abs(across) < half;
}
function angleGap(a: number, b: number) {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

type Mem = NonNullable<Zombie['bx']>;

function tickGardener(z: Zombie, dt: number, m: Mem) {
  const toP = Math.atan2(G.p.y - z.y, G.p.x - z.x),
    dist = Math.hypot(G.p.x - z.x, G.p.y - z.y),
    two = z.phase === 2;
  if (!two && z.hp <= z.max * 0.5) {
    z.phase = 2;
    z.enraged = true;
    z.sp *= 1.18;
    z.bossState = 'bloom';
    z.bossT = 1.2;
    m.c = 2; // raíces
    m.d = 4; // brotes
    G.fx.msg = { t: 2.2, n: '¡EL JARDINERO FLORECE!', col: '#c8ff7a' };
    G.shake = Math.max(G.shake, 12);
    flashScreen(0.18);
    puff(z.x, z.y - 70, 26, '#ff9ac3cc', 140);
    sfxAt('gardenerBloom', z.x, z.y);
    hint(
      'gardener-bloom',
      'El Jardinero florece',
      'A media vida suma raíces: tres hileras marcadas en el suelo que brotan tras el aviso. Sal de las líneas. Al brotar, se queda enraizado unos segundos y recibe daño extra. Los espinos frenan y pinchan: no luches dentro.',
    );
  }
  m.a -= dt; // tijeretazo
  m.b -= dt; // siembra
  if (two) {
    m.c -= dt;
    m.d -= dt;
  }
  switch (z.bossState) {
    case 'snipwind': {
      if (z.bossT > 0.25) z.chargeA = toP;
      z.face = z.chargeA;
      if ((z.bossT -= dt) <= 0) {
        const a = z.chargeA || 0;
        if (dist < GARDENER.snipRange + 11 && angleGap(toP, a) < GARDENER.snipHalf)
          hitPlayer(GARDENER.snipDamage, 12, 120, toP);
        puff(z.x + Math.cos(a) * 70, z.y + Math.sin(a) * 70, 12, '#7fbf5acc', 120);
        G.shake = Math.max(G.shake, 6);
        sfxAt('gardenerSnip', z.x, z.y);
        z.bossState = 'recover';
        z.bossT = 0.45;
        m.a = (m.len > 0 ? GARDENER.lungeCd : GARDENER.snipCd) * (two ? 0.8 : 1);
        m.len = 0;
      }
      break;
    }
    case 'lungewind':
      // Sigue al jugador hasta el último cuarto de segundo y fija el carril.
      if (z.bossT > 0.25) {
        z.chargeA = toP;
        m.len = Math.max(40, Math.min(GARDENER.lungeMax, dist - GARDENER.lungeStop));
      }
      z.face = z.chargeA;
      if ((z.bossT -= dt) <= 0) {
        z.bossState = 'lunge';
        z.bossT = m.len / GARDENER.lungeSpeed;
        z.chargeHit = false;
        G.shake = Math.max(G.shake, 4);
        sfxAt('gardenerLunge', z.x, z.y);
      }
      break;
    case 'lunge': {
      // Avanza lo que queda del salto como mucho: cae donde marcó el carril.
      const a = z.chargeA || 0,
        step = Math.min(dt, Math.max(0, z.bossT)) * GARDENER.lungeSpeed;
      z.face = a;
      z.x = Math.max(z.r, Math.min(G.W - z.r, z.x + Math.cos(a) * step));
      z.y = Math.max(z.r, Math.min(G.H - z.r, z.y + Math.sin(a) * step));
      if (!z.chargeHit && Math.hypot(G.p.x - z.x, G.p.y - z.y) < z.r + 14)
        z.chargeHit = hitPlayer(GARDENER.lungeDamage, 10, 110, a);
      if ((z.bossT -= dt) <= 0) {
        puff(z.x, z.y + z.r * 0.8, 14, '#6b5a3a99', 90);
        G.shake = Math.max(G.shake, 7);
        z.bossState = 'snipwind';
        z.bossT = m.wind = GARDENER.lungeLand;
        z.chargeA = Math.atan2(G.p.y - z.y, G.p.x - z.x);
      }
      break;
    }
    case 'sow':
      z.face = toP;
      if ((z.bossT -= dt) <= 0) {
        const lead = 0.6,
          tx = G.p.x + (G.p.mvx || 0) * lead,
          ty = G.p.y + (G.p.mvy || 0) * lead,
          hx = z.x + Math.cos(toP) * 40,
          hy = z.y - 40;
        const spots: [number, number][] = [[tx, ty]];
        for (let i = 1; i < (two ? GARDENER.sowSpots + 2 : GARDENER.sowSpots); i++) {
          const a = R() * TAU,
            d = 70 + R() * 70;
          spots.push([G.p.x + Math.cos(a) * d, G.p.y + Math.sin(a) * d]);
        }
        for (const [sx, sy] of spots)
          seeds.push({
            x0: hx,
            y0: hy,
            x1: Math.max(30, Math.min(G.W - 30, sx)),
            y1: Math.max(30, Math.min(G.H - 30, sy)),
            t: 0,
          });
        sfxAt('gardenerSeeds', z.x, z.y);
        z.bossState = 'idle';
        m.b = two ? GARDENER.sowCd * 0.85 : GARDENER.sowCd;
      }
      break;
    case 'rootwind':
      z.face = z.chargeA;
      if ((z.bossT -= dt) <= 0) {
        z.bossState = 'roots';
        z.bossT = 0.5;
      }
      break;
    case 'roots':
      if ((z.bossT -= dt) <= 0) {
        z.bossState = 'exposed';
        z.bossT = GARDENER.exposed;
        G.fx.msg = { t: 1.6, n: '¡JARDINERO ENRAIZADO!', col: '#ffd23b' };
        sfxAt('bossExposed', z.x, z.y);
      }
      break;
    case 'bloom':
    case 'recover':
    case 'exposed':
      z.face = toP;
      if ((z.bossT -= dt) <= 0) z.bossState = 'idle';
      break;
    default:
      z.face = toP;
      if (two && m.c <= 0 && dist < 620) {
        z.bossState = 'rootwind';
        z.bossT = GARDENER.rootWind * (nightmare() ? 0.85 : 1);
        z.chargeA = toP;
        roots = { x: z.x, y: z.y, a: toP, t: z.bossT, hit: false };
        m.c = GARDENER.rootCd;
        sfxAt('gardenerRootsWind', z.x, z.y);
      } else if (m.a <= 0 && dist < GARDENER.snipRange + 40) {
        z.bossState = 'snipwind';
        z.bossT = m.wind = nightmare() ? GARDENER.snipWindNightmare : GARDENER.snipWind;
        z.chargeA = toP;
        sfxAt('gardenerSnipWind', z.x, z.y);
      } else if (m.a <= 0 && dist < 640) {
        // Zancada: lejos de las tijeras, salta hacia ti.
        z.bossState = 'lungewind';
        z.bossT = m.wind = GARDENER.lungeWind * (nightmare() ? 0.85 : 1);
        z.chargeA = toP;
        m.len = Math.min(GARDENER.lungeMax, dist - GARDENER.lungeStop);
        sfxAt('gardenerLungeWind', z.x, z.y);
      } else if (m.b <= 0) {
        z.bossState = 'sow';
        z.bossT = 0.55;
      } else if (two && m.d <= 0 && G.Z.length < 36) {
        m.d = GARDENER.sproutCd;
        const from = patches.length ? patches : null;
        summon(
          GARDENER.sprouts,
          (i) =>
            from
              ? [from[i % from.length].x + (R() - 0.5) * 30, from[i % from.length].y + (R() - 0.5) * 30]
              : [z.x + Math.cos((i * TAU) / 4) * 90, z.y + Math.sin((i * TAU) / 4) * 90],
          2,
          '#6fa04a',
          '#3d5a2a',
        );
        G.fx.msg = { t: 1.4, n: '¡Brotan plantones!', col: '#c8ff7a' };
      }
  }
}

function ring(z: Zombie, m: Mem) {
  const n = DEVOURER.ringN,
    gap = (R() * n) | 0;
  for (let i = 0; i < n; i++) {
    const k = (i - gap + n) % n;
    if (k < DEVOURER.ringGap) continue;
    fire(z.x, z.y - 30, (i * TAU) / n + m.spin, DEVOURER.orbSpeed);
  }
  m.spin += 0.17;
  sfxAt('devourerRing', z.x, z.y);
}
function rain(n: number) {
  for (let i = 0; i < n; i++) {
    const a = R() * TAU,
      d = i === 0 ? 0 : 60 + R() * 200;
    flames.push({
      x: Math.max(30, Math.min(G.W - 30, G.p.x + Math.cos(a) * d)),
      y: Math.max(30, Math.min(G.H - 30, G.p.y + Math.sin(a) * d)),
      t: DEVOURER.rainWarn * (nightmare() ? 0.85 : 1) + i * 0.06,
    });
  }
  sfx('devourerRain');
}
function choir(n: number) {
  if (G.Z.length >= 36) return;
  summon(
    n,
    (i) => [i % 2 ? G.W - 30 - R() * 40 : 30 + R() * 40, G.H * (0.15 + R() * 0.7)],
    Math.floor(n / 3),
    '#c0503a',
    '#3a1410',
  );
  G.fx.msg = { t: 1.4, n: '¡El coro sale de la lava!', col: '#ff8a5c' };
}

function tickDevourer(z: Zombie, dt: number, m: Mem) {
  const l = loc(),
    toP = Math.atan2(G.p.y - z.y, G.p.x - z.x),
    toL = Math.atan2(l.y - z.y, l.x - z.x),
    dl = Math.hypot(l.x - z.x, l.y - z.y);
  // Cambios de fase: a dos tercios arde y a un tercio, eclipse.
  if (z.phase === 1 && z.hp <= z.max * 0.66 && z.bossState !== 'intro') {
    z.phase = 2;
    z.enraged = true;
    z.sp *= 1.2;
    z.bossState = 'howl';
    z.bossT = 1.4;
    m.a = 1.5; // lluvia
    m.b = 2.6; // espiral
    m.c = 6; // coro
    G.fx.msg = { t: 2.2, n: '¡EL DEVORADOR ARDE!', col: '#ff8a3d' };
    G.shake = Math.max(G.shake, 14);
    flashScreen(0.25);
    puff(z.x, z.y - 90, 30, '#ff7a2acc', 160);
    sfxAt('devourerBurn', z.x, z.y);
    hint(
      'devourer-fire',
      'El Devorador arde',
      'Ahora te persigue. Los círculos naranjas son lluvia de fuego: sal antes de que caiga. Las espirales de sombra tienen huecos: muévete con ellas. Del borde de lava sale su coro de muertos.',
    );
  } else if (z.phase === 2 && z.hp <= z.max * 0.33) {
    z.phase = 3;
    z.bossState = 'eclipse';
    z.bossT = 1.8;
    m.a = 6;
    m.c = 9;
    if (G.lamp) G.lamp.energy = Math.max(10, G.lamp.energy - DEVOURER.eclipseDrain);
    G.fx.msg = { t: 2.4, n: '¡ECLIPSE!', col: '#d8c4ff' };
    G.shake = Math.max(G.shake, 16);
    flashScreen(0.4);
    sfxAt('devourerEclipse', z.x, z.y);
    hint(
      'devourer-eclipse',
      'Eclipse',
      'El Devorador se traga la noche. Gira espirales de cuatro brazos: muévete en el mismo sentido que giran. Cuando abre las fauces te arrastra hacia él: sal del círculo rojo antes del mordisco. Después queda expuesto.',
    );
  }
  if (z.phase === 3) eclipse = Math.min(1, eclipse + dt / 1.5);
  if (z.phase >= 2) {
    m.a -= dt;
    m.c -= dt;
    if (z.phase === 2) m.b -= dt;
  } else m.b -= dt;
  // Espiral en curso: emite por tandas, no todo de golpe.
  if (m.e < 99) {
    m.e -= dt;
    m.spin += dt * (z.phase === 3 ? 1.7 : 2.4) * m.dir;
    if (m.e <= 0) m.e = 99;
    else if ((m.burst -= dt) <= 0) {
      m.burst = z.phase === 3 ? 0.15 : 0.06;
      const arms = z.phase === 3 ? 4 : 2;
      for (let k = 0; k < arms; k++) fire(z.x, z.y - 30, m.spin + (k * TAU) / arms, DEVOURER.orbSpeed * 0.9);
    }
  }
  switch (z.bossState) {
    case 'intro':
      z.face = toP;
      if ((z.bossT -= dt) <= 0) {
        z.bossState = 'stalk';
        hint(
          'devourer',
          'El Devorador de luz',
          'Va a por la farola y se la come. Dispárale mientras come: si le haces daño suficiente, la suelta y queda expuesto. Esquiva sus anillos de sombra por el hueco.',
        );
      }
      break;
    case 'stalk': {
      z.face = toL;
      const v = z.sp * dt * (G.lamp ? 1 : 0);
      z.x += Math.cos(toL) * v;
      z.y += Math.sin(toL) * v;
      if (dl < DEVOURER.feedRange) {
        z.bossState = 'feed';
        m.fed = 0;
        G.fx.msg = { t: 1.8, n: '¡Se está comiendo la luz!', col: '#d8c4ff' };
      }
      if (m.b <= 0) {
        ring(z, m);
        m.b = DEVOURER.ringCd;
      }
      break;
    }
    case 'feed':
      z.face = Math.PI / 2;
      if (G.lamp) G.lamp.energy = Math.max(DEVOURER.feedFloor, G.lamp.energy - DEVOURER.feedDrain * dt);
      m.fed += Math.max(0, m.last - z.hp);
      if (m.b <= 0) {
        ring(z, m);
        m.b = DEVOURER.ringCd;
      }
      if (m.fed >= z.max * DEVOURER.staggerFrac) {
        z.bossState = 'stagger';
        z.bossT = 0.45;
        z.chargeA = Math.atan2(G.p.y - l.y, G.p.x - l.x) + Math.PI;
        G.fx.msg = { t: 1.6, n: '¡SUELTA LA LUZ!', col: '#ffd23b' };
        G.shake = Math.max(G.shake, 10);
        puff(z.x, z.y - 90, 16, '#fff0c0cc', 130);
        sfxAt('devourerRelease', z.x, z.y);
      }
      break;
    case 'stagger': {
      const a = z.chargeA || 0;
      z.x = Math.max(z.r, Math.min(G.W - z.r, z.x + Math.cos(a) * 320 * dt));
      z.y = Math.max(z.r, Math.min(G.H - z.r, z.y + Math.sin(a) * 320 * dt));
      if ((z.bossT -= dt) <= 0) {
        z.bossState = 'exposed';
        z.bossT = DEVOURER.exposed;
      }
      break;
    }
    case 'howl':
    case 'eclipse':
      z.face = toP;
      if ((z.bossT -= dt) <= 0) {
        z.bossState = z.phase === 3 ? 'spiral' : 'idle';
        if (z.phase === 3) startSpiral(z, m);
      }
      break;
    case 'spiral': {
      z.face = toP;
      const v = z.sp * 0.5 * dt;
      z.x += Math.cos(toP) * v;
      z.y += Math.sin(toP) * v;
      if ((z.bossT -= dt) <= 0) {
        z.bossState = 'maw';
        z.bossT = DEVOURER.mawTime * (nightmare() ? 0.88 : 1);
        m.e = 99;
        G.fx.msg = { t: 1.3, n: '¡ABRE LAS FAUCES!', col: '#ff6a5a' };
        sfxAt('devourerMaw', z.x, z.y);
      }
      break;
    }
    case 'maw': {
      z.face = toP;
      const d = Math.hypot(G.p.x - z.x, G.p.y - z.y);
      if (d < DEVOURER.pullR && d > 1 && !shielded()) {
        const k = DEVOURER.pull * dt;
        G.p.x -= ((G.p.x - z.x) / d) * k;
        G.p.y -= ((G.p.y - z.y) / d) * k;
      }
      if ((z.bossT -= dt) <= 0) {
        if (d < DEVOURER.biteR + 11) hitPlayer(DEVOURER.biteDamage, 16, 90, toP);
        G.shake = Math.max(G.shake, 12);
        flashScreen(0.12);
        puff(z.x, z.y - 40, 20, '#c9b8ffcc', 150);
        sfxAt('devourerBite', z.x, z.y);
        z.bossState = 'exposed';
        z.bossT = DEVOURER.biteExposed;
      }
      break;
    }
    case 'exposed':
    case 'recover':
      z.face = toP;
      if ((z.bossT -= dt) <= 0) {
        if (z.phase === 1) z.bossState = 'stalk';
        else if (z.phase === 3) {
          z.bossState = 'spiral';
          startSpiral(z, m);
        } else z.bossState = 'idle';
      }
      break;
    default:
      // Fase 2: te persigue (lo mueve el bucle) y elige una acción.
      z.face = toP;
      if (m.a <= 0) {
        rain(DEVOURER.rainN);
        m.a = DEVOURER.rainCd;
      } else if (m.b <= 0) {
        m.e = 0.8;
        m.dir = -m.dir;
        m.b = DEVOURER.spiralCd;
      } else if (m.c <= 0) {
        choir(DEVOURER.choir);
        m.c = DEVOURER.choirCd;
      }
  }
  // En el eclipse también llueve fuego y canta el coro.
  if (z.phase === 3 && z.bossState === 'spiral') {
    if (m.a <= 0) {
      rain(DEVOURER.eclipseRain);
      m.a = DEVOURER.eclipseRainCd;
    }
    if (m.c <= 0) {
      choir(DEVOURER.eclipseChoir);
      m.c = DEVOURER.eclipseChoirCd;
    }
  }
}
function startSpiral(z: Zombie, m: Mem) {
  z.bossT = DEVOURER.spiralTime;
  m.e = DEVOURER.spiralTime - 0.3;
  m.dir = -m.dir; // alterna el sentido de giro
}

/* Al caer un jefe de acto. El Devorador: estallido de luz, la horda
   arde, se acaba la oleada y amanece. */
export function actBossDown(z: Zombie) {
  for (const o of orbs) o.live = false;
  seeds.length = 0;
  patches.length = 0;
  roots = null;
  flames.length = 0;
  if (z.boss === 2) {
    G.fx.msg = { t: 2.4, n: '¡EL JARDINERO CAE!', col: '#c8ff7a' };
    puff(z.x, z.y - 60, 30, '#ff9ac3cc', 160);
    return;
  }
  death = { x: z.x, y: z.y - 90, t: 0 };
  dawn = 0;
  G.left = 0;
  for (const o of G.Z) if (o !== z && o.hp > 0) hurt(o, o.hp + 1);
  G.fx.stop = Math.max(G.fx.stop || 0, 0.35);
  G.shake = Math.max(G.shake, 18);
  flashScreen(0.6);
  G.fx.msg = { t: 3, n: 'EL DEVORADOR CAE', col: '#fff0c0' };
  sfxAt('devourerDown', z.x, z.y);
}

/* ---------- Dibujo ---------- */
const pulse = (f: number) => 0.5 + 0.5 * Math.sin(G.now * f);

/* A ras de suelo (capa «under»): avisos y charcos. */
export function drawBossGround() {
  const z = G.Z.find((o) => (o.boss || 0) >= 2 && o.hp > 0);
  x.save();
  // Espinos: zarzas con púas, se encogen al final.
  for (const p of patches) {
    const k = Math.min(1, p.t / 0.3) * Math.min(1, (p.max - p.t) / 0.6),
      r = GARDENER.patchR * k;
    if (r <= 1) continue;
    x.fillStyle = 'rgba(30,50,18,.55)';
    x.beginPath();
    x.ellipse(p.x, p.y, r, r * 0.6, 0, 0, TAU);
    x.fill();
    x.strokeStyle = '#4c6a2a';
    x.lineWidth = 2.5;
    x.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = (i * TAU) / 9 + p.x,
        rr = r * (0.3 + ((i * 7) % 5) * 0.14);
      x.moveTo(p.x, p.y);
      x.quadraticCurveTo(
        p.x + Math.cos(a + 0.6) * rr * 0.6,
        p.y + Math.sin(a + 0.6) * rr * 0.36,
        p.x + Math.cos(a) * rr,
        p.y + Math.sin(a) * rr * 0.6,
      );
    }
    x.stroke();
    x.fillStyle = '#c9d98a';
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12 + p.y,
        rr = r * (0.35 + ((i * 3) % 4) * 0.16);
      x.fillRect(p.x + Math.cos(a) * rr - 1, p.y + Math.sin(a) * rr * 0.6 - 1, 2, 2);
    }
    x.strokeStyle = 'rgba(160,220,90,' + (0.25 + 0.2 * pulse(4)) + ')';
    x.lineWidth = 1.5;
    x.beginPath();
    x.ellipse(p.x, p.y, r, r * 0.6, 0, 0, TAU);
    x.stroke();
  }
  // Dónde caerán las semillas.
  for (const s of seeds) {
    x.strokeStyle = 'rgba(200,255,120,' + (0.35 + 0.4 * s.t) + ')';
    x.lineWidth = 2;
    x.setLineDash([6, 6]);
    x.beginPath();
    x.ellipse(
      s.x1,
      s.y1,
      GARDENER.patchR * (0.6 + 0.4 * s.t),
      GARDENER.patchR * 0.6 * (0.6 + 0.4 * s.t),
      0,
      0,
      TAU,
    );
    x.stroke();
    x.setLineDash([]);
  }
  // Cono del tijeretazo.
  // Carril de la zancada: se llena hasta el salto.
  if (z && z.boss === 2 && z.bossState === 'lungewind') {
    const m = z.bx,
      k = 1 - Math.max(0, (z.bossT || 0) / m.wind),
      w = z.r + 14;
    x.save();
    x.translate(z.x, z.y);
    x.rotate(z.chargeA || 0);
    x.fillStyle = 'rgba(200,255,120,' + (0.08 + 0.1 * pulse(12)) + ')';
    x.fillRect(0, -w, m.len, w * 2);
    x.fillStyle = 'rgba(230,255,170,.26)';
    x.fillRect(0, -w, m.len * k, w * 2);
    x.strokeStyle = 'rgba(220,255,150,.9)';
    x.lineWidth = 2;
    x.setLineDash([12, 8]);
    x.strokeRect(0, -w, m.len, w * 2);
    x.setLineDash([]);
    x.restore();
  }
  if (z && z.boss === 2 && z.bossState === 'snipwind') {
    const a = z.chargeA || 0,
      total = z.bx.wind,
      k = 1 - Math.max(0, (z.bossT || 0) / total);
    x.fillStyle = 'rgba(200,255,120,' + (0.1 + 0.18 * k) + ')';
    x.beginPath();
    x.moveTo(z.x, z.y);
    x.arc(z.x, z.y, GARDENER.snipRange, a - GARDENER.snipHalf, a + GARDENER.snipHalf);
    x.closePath();
    x.fill();
    x.fillStyle = 'rgba(230,255,170,.28)';
    x.beginPath();
    x.moveTo(z.x, z.y);
    x.arc(z.x, z.y, GARDENER.snipRange * k, a - GARDENER.snipHalf, a + GARDENER.snipHalf);
    x.closePath();
    x.fill();
    x.strokeStyle = 'rgba(220,255,150,.9)';
    x.lineWidth = 2;
    x.setLineDash([10, 7]);
    x.beginPath();
    x.moveTo(z.x, z.y);
    x.arc(z.x, z.y, GARDENER.snipRange, a - GARDENER.snipHalf, a + GARDENER.snipHalf);
    x.closePath();
    x.stroke();
    x.setLineDash([]);
  }
  // Raíces: aviso que se llena desde el jefe y luego las raíces.
  if (roots) {
    const total = GARDENER.rootWind,
      fill = roots.t > 0 ? 1 - roots.t / total : 1;
    for (const kk of [-0.38, 0, 0.38]) {
      const a = roots.a + kk;
      x.save();
      x.translate(roots.x, roots.y);
      x.rotate(a);
      if (roots.t > 0) {
        x.fillStyle = 'rgba(255,170,60,' + (0.1 + 0.1 * pulse(14)) + ')';
        x.fillRect(0, -GARDENER.rootHalf, GARDENER.rootLen, GARDENER.rootHalf * 2);
        x.fillStyle = 'rgba(255,200,90,.3)';
        x.fillRect(0, -GARDENER.rootHalf, GARDENER.rootLen * fill, GARDENER.rootHalf * 2);
        x.strokeStyle = 'rgba(255,190,90,.85)';
        x.lineWidth = 2;
        x.setLineDash([12, 8]);
        x.strokeRect(0, -GARDENER.rootHalf, GARDENER.rootLen, GARDENER.rootHalf * 2);
        x.setLineDash([]);
      } else {
        const fade = Math.max(0, 1 + roots.t / 1.1);
        x.globalAlpha = fade;
        // Tierra levantada, raíz gruesa con brillo y púas claras.
        x.fillStyle = 'rgba(20,10,4,.55)';
        x.fillRect(16, -GARDENER.rootHalf * 0.8, GARDENER.rootLen - 16, GARDENER.rootHalf * 1.6);
        x.strokeStyle = '#1e1008';
        x.lineWidth = 14;
        x.lineCap = 'round';
        x.lineJoin = 'round';
        x.beginPath();
        x.moveTo(20, 0);
        for (let d = 20; d <= GARDENER.rootLen; d += 24) x.lineTo(d, Math.sin(d * 0.09 + kk * 9) * 7);
        x.stroke();
        x.strokeStyle = '#7a4a22';
        x.lineWidth = 8;
        x.stroke();
        x.strokeStyle = '#c08a4e';
        x.lineWidth = 2.5;
        x.stroke();
        x.fillStyle = '#ead2a0';
        for (let d = 50; d < GARDENER.rootLen; d += 40) {
          const yy = Math.sin(d * 0.09 + kk * 9) * 7;
          x.beginPath();
          x.moveTo(d - 7, yy);
          x.lineTo(d, yy - 22 - ((d * 3) % 9));
          x.lineTo(d + 7, yy);
          x.fill();
        }
        x.globalAlpha = 1;
      }
      x.restore();
    }
  }
  // Lluvia de fuego: el resplandor crece y el anillo se cierra hasta
  // que cae; después queda una quemadura que se apaga.
  const R0 = DEVOURER.rainR,
    ember = glow('fire');
  for (const f of flames) {
    if (f.t > 0) {
      const k = 1 - Math.min(1, f.t / DEVOURER.rainWarn);
      if (ember) {
        x.globalAlpha = 0.25 + 0.45 * k;
        x.drawImage(ember, f.x - R0, f.y - R0 * 0.6, R0 * 2, R0 * 1.2);
        x.globalAlpha = 1;
      }
      x.fillStyle = 'rgba(30,6,2,.35)';
      x.beginPath();
      x.ellipse(f.x, f.y, R0, R0 * 0.6, 0, 0, TAU);
      x.fill();
      x.strokeStyle = 'rgba(255,150,60,' + (0.6 + 0.35 * pulse(16)) + ')';
      x.lineWidth = 2;
      x.stroke();
      // Anillo que se cierra: cuando toca el centro, cae.
      const rr = R0 * (1.6 - 0.6 * k);
      x.strokeStyle = 'rgba(255,200,110,' + 0.35 * (1 - k) + ')';
      x.lineWidth = 1.5;
      x.beginPath();
      x.ellipse(f.x, f.y, rr, rr * 0.6, 0, 0, TAU);
      x.stroke();
      // Runa: seis marcas que giran.
      x.strokeStyle = 'rgba(255,210,130,.75)';
      x.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = G.now * 2.4 + (i * TAU) / 6;
        x.beginPath();
        x.moveTo(f.x + Math.cos(a) * R0 * 0.7, f.y + Math.sin(a) * R0 * 0.42);
        x.lineTo(f.x + Math.cos(a) * R0 * 0.9, f.y + Math.sin(a) * R0 * 0.54);
        x.stroke();
      }
    } else {
      const k = -f.t / 0.45;
      x.fillStyle = 'rgba(30,8,2,' + 0.55 * (1 - k) + ')';
      x.beginPath();
      x.ellipse(f.x, f.y, R0, R0 * 0.6, 0, 0, TAU);
      x.fill();
      x.strokeStyle = 'rgba(255,110,40,' + 0.6 * (1 - k) + ')';
      x.lineWidth = 2;
      x.stroke();
    }
  }
  // Fauces: círculo del mordisco y anillo de arrastre.
  if (z && z.boss === 3 && z.bossState === 'maw') {
    const k = 1 - Math.max(0, (z.bossT || 0) / DEVOURER.mawTime);
    x.strokeStyle = 'rgba(200,170,255,' + (0.25 + 0.2 * pulse(6)) + ')';
    x.lineWidth = 2;
    x.setLineDash([8, 10]);
    x.lineDashOffset = -G.now * 60;
    x.beginPath();
    x.ellipse(z.x, z.y, DEVOURER.pullR, DEVOURER.pullR * 0.6, 0, 0, TAU);
    x.stroke();
    x.setLineDash([]);
    x.lineDashOffset = 0;
    x.fillStyle = 'rgba(255,50,60,' + (0.12 + 0.22 * k) + ')';
    x.beginPath();
    x.ellipse(z.x, z.y, DEVOURER.biteR, DEVOURER.biteR * 0.6, 0, 0, TAU);
    x.fill();
    x.strokeStyle = 'rgba(255,90,90,.95)';
    x.lineWidth = 3;
    x.beginPath();
    x.ellipse(z.x, z.y, DEVOURER.biteR, DEVOURER.biteR * 0.6, 0, 0, TAU);
    x.stroke();
  }
  // Rastro de la farola mientras come: un hilo de luz hacia su boca.
  if (z && z.boss === 3 && z.bossState === 'feed') {
    const l = loc();
    x.strokeStyle = 'rgba(255,230,170,' + (0.35 + 0.3 * pulse(9)) + ')';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(l.x, l.y - 78);
    x.quadraticCurveTo((l.x + z.x) / 2, Math.min(l.y, z.y) - 120, z.x, z.y - 120);
    x.stroke();
  }
  x.restore();
}

/* En el aire (capa «over»): orbes, semillas, estallido final. */
export function drawBossAir() {
  x.save();
  for (const s of seeds) {
    const px = s.x0 + (s.x1 - s.x0) * s.t,
      py = s.y0 + (s.y1 - s.y0) * s.t - Math.sin(s.t * Math.PI) * 90;
    x.fillStyle = '#3d2a14';
    x.beginPath();
    x.ellipse(px, py, 5, 4, s.t * 9, 0, TAU);
    x.fill();
    x.fillStyle = '#a8e06a';
    x.fillRect(px - 1, py - 4, 2, 3);
  }
  const orb = shadowOrb(DEVOURER.orbR),
    orbR = DEVOURER.orbR + 6;
  if (orb) for (const o of orbs) if (o.live) x.drawImage(orb, o.x - orbR, o.y - orbR, orbR * 2, orbR * 2);
  const col = fireColumn(),
    ball = fireball(),
    hot = glow('fire');
  for (const f of flames)
    if (f.t <= 0) {
      // Columna de fuego: sube de golpe, titila y se apaga.
      const k = Math.min(1, -f.t / 0.45),
        sw = (DEVOURER.rainR * 2.3) / 128,
        sx = sw * (1 + 0.08 * Math.sin(G.now * 40 + f.x)),
        sy = sw * (0.55 + 0.75 * Math.sin(Math.min(1, k * 2.5) * Math.PI * 0.5)) * (1 - 0.35 * k);
      x.globalAlpha = 1 - k * k;
      if (col) x.drawImage(col, f.x - 64 * sx, f.y - FIRE_BASE * sy, 128 * sx, 160 * sy);
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = 0.6 * (1 - k);
      if (hot) x.drawImage(hot, f.x - 70, f.y - 70 - 30 * sy, 140, 140);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
    } else if (f.t < 0.35 && ball) {
      // La bola de fuego cae en el último tramo del aviso.
      const h = (f.t / 0.35) * 260;
      x.drawImage(ball, f.x - 16, f.y - h - 80, 32, 96);
    }
  // Estallido del Devorador: rayos de luz que salen de su silueta.
  if (death) {
    const k = death.t / DEATH_TIME;
    const burst = starburst(),
      core = glow('warm');
    x.globalCompositeOperation = 'lighter';
    if (burst) {
      // Rayos dorados que giran despacio mientras se alargan.
      const len = 120 + k * 900;
      x.globalAlpha = (REDUCED ? 0.4 : 0.8) * (1 - k);
      x.save();
      x.translate(death.x, death.y);
      if (!REDUCED) x.rotate(k * 0.25);
      x.drawImage(burst, -len, -len, len * 2, len * 2);
      x.restore();
    }
    if (core) {
      const r = 60 + k * 240;
      x.globalAlpha = 1 - k;
      x.drawImage(core, death.x - r, death.y - r, r * 2, r * 2);
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
  }
  x.restore();
}

/* Cielo: oscuridad del eclipse (antes de la luz) y amanecer (con
   'lighter', después). En coordenadas del mundo, cubriendo la vista. */
export function drawBossSky(pass: 'dark' | 'light') {
  const vx = G.view.x - 20,
    vy = G.view.y - 20,
    vw = G.VW + 40,
    vh = G.VH + 40;
  if (pass === 'dark') {
    if (eclipse > 0) {
      x.fillStyle = 'rgba(6,0,14,' + 0.5 * eclipse + ')';
      x.fillRect(vx, vy, vw, vh);
    }
    return;
  }
  const z = G.Z.find((o) => o.boss === 3 && o.hp > 0);
  if (z) {
    // Halo para que se le vea en la oscuridad.
    const r = 130 + 60 * eclipse,
      halo = glow('violet');
    if (halo) {
      x.globalAlpha = 0.12 + 0.2 * eclipse;
      x.drawImage(halo, z.x - r, z.y - 110 - r, r * 2, r * 2);
      x.globalAlpha = 1;
    }
  }
  if (dawn > 0) {
    // Amanecer: cielo cálido de arriba abajo con el sol asomando por el
    // borde superior de la vista, en una sola pasada.
    const sky = dawnSky();
    if (sky) {
      x.globalAlpha = dawn * dawn * (3 - 2 * dawn);
      x.drawImage(sky, vx, vy, vw, vh);
      x.globalAlpha = 1;
    }
  }
}

/* Pantalla: franjas de cine y cartel de presentación del jefe final. */
export function drawBossCard() {
  if (!card) return;
  const k = card.t / card.max,
    inK = Math.min(1, card.t / 0.4),
    outK = Math.min(1, (card.max - card.t) / 0.5),
    a = Math.min(inK, outK),
    bar = G.VH * 0.09 * a;
  x.save();
  x.fillStyle = '#000';
  x.fillRect(0, 0, G.VW, bar);
  x.fillRect(0, G.VH - bar, G.VW, bar);
  x.globalAlpha = a;
  x.textAlign = 'center';
  let fs = 34;
  x.font = '900 ' + fs + 'px system-ui';
  while (x.measureText(card.title).width > G.VW - 30 && fs > 16) {
    fs -= 2;
    x.font = '900 ' + fs + 'px system-ui';
  }
  const y = G.VH * 0.3,
    spread = REDUCED ? 0 : (1 - inK) * 8;
  x.fillStyle = 'rgba(120,70,255,.6)';
  x.fillText(card.title, G.VW / 2 - spread, y + 2);
  x.fillStyle = 'rgba(255,90,50,.6)';
  x.fillText(card.title, G.VW / 2 + spread, y + 2);
  x.fillStyle = '#f4ecff';
  x.fillText(card.title, G.VW / 2, y);
  x.font = '700 13px system-ui';
  x.fillStyle = '#c9b8ff';
  x.fillText(card.sub, G.VW / 2, y + 24);
  x.fillStyle = 'rgba(201,184,255,.5)';
  x.fillRect(
    G.VW / 2 - 90 * (0.3 + 0.7 * Math.min(1, k * 3)),
    y + 34,
    180 * (0.3 + 0.7 * Math.min(1, k * 3)),
    1.5,
  );
  x.restore();
}

/* Barra de vida: nombre, estado y marcas de fase. */
export function bossBarInfo(z: Zombie) {
  if (z.boss === 2)
    return {
      state: z.bossState === 'exposed' ? 'ENRAIZADO' : z.phase === 2 ? 'EN FLOR' : '',
      marks: [0.5],
      from: z.phase === 2 ? '#7dff5a' : '#4fae3a',
      to: z.phase === 2 ? '#ff9ac3' : '#b8e07a',
    };
  if (z.boss === 3)
    return {
      state:
        z.bossState === 'exposed'
          ? 'EXPUESTO'
          : z.phase === 3
            ? 'ECLIPSE'
            : z.phase === 2
              ? 'BRASAS'
              : 'HAMBRE',
      marks: [0.66, 0.33],
      from: z.phase === 3 ? '#e2d4ff' : '#7a3cff',
      to: z.phase >= 2 ? '#ff8a3d' : '#c9a0ff',
    };
  return null;
}
/* Rótulo del HUD durante la pelea (null: no es un jefe de acto). */
export function bossTag(): string | null {
  const z = G.Z.find((o) => (o.boss || 0) >= 2 && o.hp > 0);
  if (!z) return null;
  if (z.boss === 2)
    return z.bossState === 'exposed'
      ? 'ENRAIZADO · Daño +50%: castígalo ahora'
      : z.phase === 2
        ? 'EN FLOR · Sal de las raíces y los espinos'
        : 'EL JARDINERO · Sal del cono de las tijeras';
  if (z.bossState === 'exposed') return 'EXPUESTO · Daño +50%: castígalo ahora';
  if (z.phase === 3) return 'ECLIPSE · Gira con las espirales y huye de las fauces';
  if (z.phase === 2) return 'BRASAS · Sal de los círculos de fuego';
  return z.bossState === 'feed'
    ? 'SE COME LA FAROLA · Dispárale para que la suelte'
    : 'EL DEVORADOR · Va a por la farola';
}
export const BOSS_RING: Record<number, string> = { 2: '#7dff5a', 3: '#b48cff' };
