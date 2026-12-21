import { sfx, sfxAt } from './audio';
import { sting } from './music';
import { critSound, killSound } from './soundscape';
import { OPTS } from './settings';
import { fx, fxOn } from './fxbus';
import { BOSS_FURY } from './boss';
import { hint, siege, siegeEntry } from './core';
import { home, prestigeDamage, rank, rogueEnemy, rogueKill } from './expedition';
import { playerMuzzle, screen } from './sprites';
import { G, R, SIEGE_COUNT, TAU, loadSave, menu, s, storeSave } from './state';
import type { MenuOption, ShopItem, ClassicSave, Vec, Zombie } from './types';

/* ===== Variantes clásicas: mejoras entre oleadas, powerups, tienda ===== */
export const UP: [string, () => void][] = [
  ['Gatillo rápido: +18 % de cadencia', () => (G.p.rate *= 0.85)],
  ['Balas pesadas: +5 de daño', () => (G.p.dmg += 5)],
  ['Cañón extra: un proyectil más', () => G.p.shots++],
  ['Zapatillas: +10 % de velocidad', () => (G.p.sp *= 1.1)],
  [
    'Botiquín: +20 de vida máxima y curas todo',
    () => {
      G.p.max += 20;
      G.p.hp = G.p.max;
    },
  ],
  ['Perforación: atraviesas un zombi más', () => G.p.pierce++],
  ['Vampiro: cada baja te cura 1', () => G.p.vamp++],
  ['Blindaje: recibes un 15 % menos de daño', () => (G.p.arm *= 0.85)],
  ['Regeneración: +1 de vida por segundo', () => G.p.regen++],
  ['Crítico: +12 % de probabilidad de daño triple', () => (G.p.crit += 0.12)],
  ['Suerte: caen más orbes', () => (G.p.luck += 0.04)],
  ['Alquimia: los powerups duran un 30 % más', () => (G.p.dur *= 1.3)],
  ['Granadero: cada 8 disparos, uno explosivo', () => G.p.gren++],
  ['Retroceso: tus balas empujan', () => (G.p.kb += 9)],
  ['Cadáveres bomba: tus víctimas pueden explotar', () => G.p.boom++],
  ['Gemelo fantasma: disparas también por la espalda', () => G.p.twin++],
  ['Motosierra eterna: tres sierras giran siempre contigo', () => (G.p.saw = 1)],
  ['Tormenta: cada pocos segundos, balas en todas direcciones', () => G.p.storm++],
  [
    'Pacto maldito: daño x2, pero pierdes un 30 % de vida máxima',
    () => {
      G.p.dmg *= 2;
      G.p.max = Math.ceil(G.p.max * 0.7);
      G.p.hp = Math.min(G.p.hp, G.p.max);
    },
  ],
];
export const PW: Record<string, [string, string, number]> = {
  mini: ['Minigun', '#ffb13b', 8],
  fuego: ['Balas explosivas', '#ff5d3b', 9],
  sierra: ['Sierras orbitales', '#dfe6ff', 10],
  hielo: ['Tiempo congelado', '#6fd8ff', 5],
  nova: ['Lluvia de balas', '#d58bff', 7],
  bomba: ['Bombazo', '#fff36b', 0],
  vida: ['Botiquín', '#5dff8a', 0],
  escudo: ['Escudo', '#4d8dff', 8],
  rayo: ['Rayo en cadena', '#b9f2ff', 9],
  furia: ['Furia: daño x3', '#ff2d75', 8],
  turbo: ['Turbo', '#c8ff3b', 8],
  torreta: ['Torreta', '#c9a27a', 12],
  empuje: ['Onda expansiva', '#ffffff', 0],
  iman: ['Imán de orbes', '#ff8ad8', 10],
  agujero: ['Agujero negro', '#9b5cff', 6],
  meteoro: ['Lluvia de meteoritos', '#ff7a1a', 8],
  dios: ['MODO DIOS', '#ffe600', 7],
  laser: ['Láser giratorio', '#ff2020', 7],
  gigante: ['Gigante aplastador', '#ffa94d', 7],
  clon: ['Escuadrón de clones', '#66ffe0', 9],
};
export const MIN: Record<string, number> = { agujero: 4, meteoro: 7, dios: 11 };
export function pool() {
  return Object.keys(PW).filter((k) => !(MIN[k] > G.wave));
}
export function th() {
  return (((G.wave - 1) / 10) | 0) % 3;
}
/* Obstáculos en caché: se llamaba a obs() por cada bala y cada zombi
   en cada fotograma y creaba arrays nuevos cada vez. Solo cambian con
   el tamaño de pantalla, el modo (con o sin farola) y el tema. */
let obsCache: { key: string; list: { x: number; y: number; r: number }[] } | null = null;
export function obs() {
  const key = G.W + 'x' + G.H + '/' + G.VW + 'x' + G.VH + (G.lamp ? 'L' : 'C') + th();
  if (!obsCache || obsCache.key !== key) obsCache = { key, list: computeObs() };
  return obsCache.list;
}
function computeObs() {
  if (G.lamp)
    return [
      [0.2, 0.32],
      [0.8, 0.32],
      [0.5, 0.7],
      [0.23, 0.76],
      [0.79, 0.72],
    ].map(([a, b]) => ({ x: a * G.W, y: b * G.H, r: Math.min(24, G.VW * 0.046, G.VH * 0.065) }));
  return [
    [
      [0.2, 0.25],
      [0.8, 0.28],
      [0.5, 0.64],
      [0.18, 0.76],
      [0.82, 0.72],
    ],
    [
      [0.5, 0.3],
      [0.2, 0.45],
      [0.8, 0.45],
      [0.35, 0.75],
      [0.65, 0.75],
    ],
    [
      [0.25, 0.3],
      [0.75, 0.3],
      [0.25, 0.7],
      [0.75, 0.7],
      [0.5, 0.2],
    ],
  ][th()].map(([a, b]) => ({ x: a * G.W, y: b * G.H, r: 24 }));
}
export function los(x1: number, y1: number, x2: number, y2: number) {
  for (const o of obs()) {
    const dx = x2 - x1,
      dy = y2 - y1,
      L2 = dx * dx + dy * dy || 1;
    let t = ((o.x - x1) * dx + (o.y - y1) * dy) / L2;
    t = Math.max(0, Math.min(1, t));
    if (Math.hypot(o.x - (x1 + dx * t), o.y - (y1 + dy * t)) < o.r * 0.92) return false;
  }
  return true;
}
export function block(e: Vec, r: number, slide: number) {
  for (const o of obs()) {
    const dx = e.x - o.x,
      dy = e.y - o.y,
      d = Math.hypot(dx, dy) || 1,
      m = o.r + r;
    if (d < m) {
      e.x = o.x + (dx / d) * m - (dy / d) * slide;
      e.y = o.y + (dy / d) * m + (dx / d) * slide;
    }
  }
}
export const SHOP: ShopItem[] = [
  ['dmg', 'Daño +2', 10, 6, () => (G.p.dmg += 2)],
  ['rate', 'Cadencia +5 %', 12, 5, () => (G.p.rate *= 0.95)],
  [
    'hp',
    'Vida máxima +15',
    8,
    6,
    () => {
      G.p.max += 15;
      G.p.hp = G.p.max;
    },
  ],
  ['sp', 'Velocidad +4 %', 10, 3, () => (G.p.sp *= 1.04)],
  ['arm', 'Blindaje +6 %', 20, 3, () => (G.p.arm *= 0.94)],
  ['dur', 'Powerups 10 % más largos', 20, 3, () => (G.p.dur *= 1.1)],
  ['luck', 'Más orbes al matar', 25, 3, () => (G.p.luck += 0.02)],
  ['vamp', 'Vampiro: cada baja cura 1', 180, 1, () => G.p.vamp++],
  ['shot', 'Cañón extra', 250, 1, () => G.p.shots++],
];
export const CLASSIC_KEY = 'farolaS';
/* Lo mínimo para dar por bueno el guardado de las variantes clásicas
   (también al importar una copia, progress.ts). */
export function validClassic(d: Record<string, unknown>) {
  return !!d && Number.isFinite(d.pts) && Number.isFinite(d.n) && !!d.lv && typeof d.lv === 'object';
}
export function loadClassic(): ClassicSave {
  const base = { pts: 0, n: 0, lv: {} };
  const d = loadSave<ClassicSave & Record<string, unknown>>(CLASSIC_KEY, null, validClassic);
  if (!d) return base;
  const lv: Record<string, number> = {};
  for (const [id, , , max] of SHOP) lv[id] = Math.max(0, Math.min(max, Math.floor(d.lv[id]) || 0));
  return { pts: Math.max(0, Math.floor(d.pts)), n: Math.max(0, Math.floor(d.n)), lv };
}
export const SV: ClassicSave = loadClassic();
export function save() {
  storeSave(CLASSIC_KEY, SV);
}
export function shop() {
  const items: [string, () => void, boolean][] = SHOP.map(([id, l, base, max]) => {
    const n = SV.lv[id] || 0,
      cost = Math.round(base * Math.pow(1.8, n));
    return [
      n >= max ? `${l} (al máximo)` : `${l} · ${cost} pts (${n}/${max})`,
      () => {
        if (n < max && SV.pts >= cost) {
          SV.pts -= cost;
          SV.lv[id] = n + 1;
          save();
          const t = menu.scrollTop;
          shop();
          menu.scrollTop = t;
        }
      },
      n < max && SV.pts < cost,
    ];
  });
  screen('Tienda', `Tienes ${SV.pts} puntos. Prestigio ★${SV.n}.`, [
    ['Volver al inicio', home],
    ...items.map((i): MenuOption => [i[0], i[1]]),
  ]);
  items.forEach((it, i) => {
    if (it[2]) menu.querySelectorAll('button')[i + 1].style.opacity = '.45';
  });
}
export function take(k: string) {
  const [n, col, t] = PW[k];
  G.fx.msg = { t: 1.6, n, col };
  sfx('power');
  if (k == 'bomba') {
    G.flash = 0.5;
    G.shake = 16;
    G.Z.forEach((z) => hurt(z, z.boss ? 200 : 9999));
    sfx('powerBomb');
  } else if (k == 'empuje') {
    G.flash = 0.25;
    G.Z.forEach((z) => {
      const a = Math.atan2(z.y - G.p.y, z.x - G.p.x);
      z.x += Math.cos(a) * 220;
      z.y += Math.sin(a) * 220;
      hurt(z, G.p.dmg * 2);
    });
  } else if (k == 'vida') G.p.hp = Math.min(G.p.max, G.p.hp + 30);
  else {
    (G.fx as unknown as Record<string, number>)[k] = t * G.p.dur;
    if (k == 'torreta') G.fx.pos = { x: G.p.x, y: G.p.y };
    if (k == 'agujero') G.fx.hole = { x: G.W / 2, y: G.H / 2 };
  }
}
/* Partículas: sin dirección salen en todas direcciones; con dir
   (ángulo del impacto) salen en abanico hacia donde iba la bala,
   que es como se lee un balazo. Vida y velocidad con variación. */
export function blood(X: number, Y: number, col: string, n: number, dir?: number) {
  if (OPTS.lite) n = Math.ceil(n * 0.4); // efectos reducidos
  const room = Math.max(0, 420 - G.F.length);
  for (let i = 0; i < Math.min(n, room); i++) {
    if (dir === undefined) {
      G.F.push({ x: X, y: Y, vx: (R() - 0.5) * 260, vy: (R() - 0.5) * 260, t: 0.3 + R() * 0.18, col });
    } else {
      const a = dir + (R() - 0.5) * 1.3,
        v = 90 + R() * 230;
      G.F.push({ x: X, y: Y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t: 0.28 + R() * 0.2, col });
    }
  }
}
/* Mancha en el suelo (canvas del escenario): núcleo irregular de
   elipses solapadas, gotas alargadas en la dirección del impacto y
   alguna salpicadura suelta. Antes eran 9 círculos planos iguales. */
export function splat(X: number, Y: number, size: number, dir: number) {
  const g = s;
  g.save();
  g.translate(X, Y);
  g.fillStyle = 'rgba(58,6,12,.42)';
  for (let i = 0; i < 5; i++) {
    const a = R() * TAU,
      d = R() * size * 0.35;
    g.beginPath();
    g.ellipse(
      Math.cos(a) * d,
      Math.sin(a) * d * 0.6,
      size * (0.35 + R() * 0.3),
      size * (0.2 + R() * 0.2),
      R() * Math.PI,
      0,
      TAU,
    );
    g.fill();
  }
  g.fillStyle = 'rgba(74,8,14,.5)';
  for (let i = 0; i < 7; i++) {
    const a = dir + (R() - 0.5) * 1.1,
      d = size * (0.6 + R() * 1.5),
      r = 1 + R() * size * 0.12;
    g.save();
    g.translate(Math.cos(a) * d, Math.sin(a) * d * 0.7);
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, 0, r * (1.6 + R() * 1.6), r, 0, 0, TAU);
    g.fill();
    g.restore();
  }
  g.fillStyle = 'rgba(40,4,8,.35)';
  for (let i = 0; i < 3; i++) {
    const a = R() * TAU,
      d = size * (1 + R() * 1.2);
    g.beginPath();
    g.arc(Math.cos(a) * d, Math.sin(a) * d * 0.7, 0.8 + R() * 1.4, 0, TAU);
    g.fill();
  }
  g.restore();
}
/* Orbes de mejora escasos: cada uno es un momento, no rutina.
   Bajas necesarias por orbe (antes 3-4): 8 en oleada 1, 11 en la 6
   y 14 en la 12, con +0/+2 aleatorio al recalcular. */
export function orbNeedFor(wave: number) {
  return 8 + Math.floor(wave / 2);
}
export function expectedOrbsFor(wave: number, waveSize: number) {
  return waveSize / (orbNeedFor(wave) + 1);
}
export function hurt(z: Zombie, d: number, crit = false) {
  if (z.hp <= 0) return;
  if (z.boss && z.bossState === 'exposed') d *= BOSS_FURY.exposedDamageMult; // expuesto tras fallar la carga (boss.ts)
  if (G.runR) d *= prestigeDamage(z); // Mano dura y Cazajefes (prestigio)
  z.hp -= d;
  z.hit = 0.13;
  blood(z.x, z.y - z.r * 1.1, '#a3121c', 3, z.hitA);
  if (crit) critSound(z);
  if (z.hp <= 0) {
    G.dead.push({ z, t: 0 });
    if (fxOn()) {
      fx({ t: 'kill', z, crit });
      if (z.boss) fx({ t: 'punch', k: 0.05 });
      else if (crit) fx({ t: 'punch', k: 0.018 });
    }
    G.stats.kills++;
    if (G.dead.length > 40) G.dead.shift();
    if (z.boss) {
      G.fx.stop = Math.max(G.fx.stop || 0, 0.18);
      G.shake = Math.max(G.shake, 12);
      G.flash = Math.max(G.flash, 0.25);
      sfx('bossDown');
      sting('bossDown');
    }
    G.score += Math.round(z.r);
    if (G.p.vamp) G.p.hp = Math.min(G.p.max, G.p.hp + G.p.vamp);
    splat(z.x, z.y + z.r * 0.6, z.r * 1.1, z.hitA ?? R() * TAU);
    blood(z.x, z.y - z.r * 1.1, '#8e0f19', 8, z.hitA);
    blood(z.x, z.y - z.r * 1.1, z.col, 3);
    killSound(z);
    if (G.p.boom && R() < 0.25 * G.p.boom) {
      blood(z.x, z.y, '#ff9a2e', 25);
      sfxAt('boom', z.x, z.y);
      if (fxOn()) fx({ t: 'punch', k: 0.03 });
      G.Z.forEach((o) => {
        if (Math.hypot(o.x - z.x, o.y - z.y) < 75) hurt(o, 20 + G.wave * 5);
      });
    }
    if (G.runR) rogueKill(z);
    if (!z.drip) G.p.kc += R() < G.p.luck * 3 ? 2 : 1;
    if (z.boss || G.p.kc >= G.p.need) {
      G.p.kc = 0;
      G.p.need = orbNeedFor(G.wave) + (R() < 0.5 ? 0 : 2);
      const k = pool();
      // Un poco hacia ti: la chatarra cae justo donde murió y, como
      // las dos cuentas de bajas suelen coincidir, el orbe quedaba debajo.
      const toP = Math.atan2(G.p.y - z.y, G.p.x - z.x);
      G.D.push({
        x: Math.max(20, Math.min(G.W - 20, z.x + Math.cos(toP) * 30)),
        y: Math.max(20, Math.min(G.H - 20, z.y + Math.sin(toP) * 30)),
        k: !z.boss && R() < 0.18 ? 'vida' : k[(R() * k.length) | 0],
      });
      G.D = G.D.slice(-8);
    }
  }
}
/* Vida base clásica, en línea con la expedición: oleada 1 ~29,
   oleada 6 ~61, oleada 12 ~130 con el escalado tardío. */
export function classicZombieHpFor(wave: number) {
  return (23 + wave * 6.4) * Math.pow(1.14, Math.max(0, wave - 10));
}
export function spawn() {
  const driver = siege() ? siegeEntry((G.runR ? G.runR.waveSize : SIEGE_COUNT) - G.left) : null,
    k = R();
  // Aparecen por los bordes, a la vista: la presión se lee mejor que llegando desde lejos.
  const edge = (R() * 4) | 0,
    f = R();
  let sx, sy;
  if (edge === 0) {
    sx = f * G.W;
    sy = -26;
  } else if (edge === 1) {
    sx = G.W + 26;
    sy = f * G.H;
  } else if (edge === 2) {
    sx = f * G.W;
    sy = G.H + 26;
  } else {
    sx = -26;
    sy = f * G.H;
  }
  const z: Zombie = {
    max: 0,
    x: sx,
    y: sy,
    r: 13,
    kind: 'normal',
    hp: classicZombieHpFor(G.wave),
    sp: 50 + Math.min(G.wave * 2.5, 35) + Math.min(Math.max(0, G.wave - 10) * 4, 70) + R() * 22,
    col: '#7f9e66',
    shirt: ['#4a5568', '#6b4f3a', '#3f5a55', '#5a3f52'][(R() * 4) | 0],
    hit: 0,
    ph: R() * 9,
  };
  if (G.wave > 2 && k < 0.18)
    Object.assign(z, {
      r: 10,
      kind: 'fast',
      hp: z.hp * 0.55,
      sp: z.sp * 1.7,
      col: '#b8b86a',
      shirt: '#7a2e2e',
    });
  else if (G.wave > 4 && k > 0.88)
    Object.assign(z, { r: 22, kind: 'brute', hp: z.hp * 3.4, sp: z.sp * 0.6, col: '#8d7a93' });
  if (!G.runR && G.wave % 5 == 0 && G.left == 1)
    Object.assign(z, {
      r: 40,
      kind: 'boss',
      hp: (420 + G.wave * 125) * Math.pow(1.14, Math.max(0, G.wave - 10)),
      sp: 60,
      col: '#b8544c',
      shirt: '#2a1518',
      boss: 1,
    });
  if (driver) {
    z.x = driver.x;
    z.y = driver.y;
    z.push = driver.push;
    if (driver.target)
      Object.assign(z, {
        sapper: true,
        kind: 'sapper',
        hp: 78 + driver.push * 20,
        sp: 80 + driver.push * 7,
        r: 15,
        col: '#b97563',
      });
  }
  if (G.runR) rogueEnemy(z);
  if (G.wave > (G.runR ? 5 : 7) && !z.boss && !z.sapper && R() < 0.15) {
    z.spit = 1;
    if (z.kind === 'normal') z.kind = 'spit';
  }
  z.max = z.hp;
  if (z.kind === 'fast')
    hint(
      't-fast',
      'El rápido',
      'Amarillo y pequeño: viene muy rápido, pero es frágil. No dejes que te cerque.',
    );
  else if (z.kind === 'brute')
    hint(
      't-brute',
      'El blindado',
      'Anillo violeta y barra de vida: aguanta mucho. Mantén la distancia mientras cae.',
    );
  else if (z.kind === 'sapper')
    hint(
      't-sapper',
      'Va a por el poste',
      'El de anillo rojo no viene a por ti: va a dañar la farola. Mátalo antes de que llegue.',
    );
  else if (z.kind === 'dimmer')
    hint(
      't-dimmer',
      'El Apagador',
      'Índigo con una luna: se planta a distancia y drena la luz de la farola. Mátalo primero o jugarás a oscuras.',
    );
  else if (z.kind === 'boss' && !G.runR)
    hint(
      't-boss',
      'El Capataz',
      'El grande de la corona roja: cuidado con su embestida y con lo que escupe.',
    );
  if (z.spit)
    hint(
      't-spit',
      'El escupidor',
      'Verde, con una gota sobre la cabeza: escupe ácido a distancia. No te quedes quieto.',
    );
  G.Z.push(z);
}
/* Disparo del soldado. Colisiona desde el jugador como siempre; solo
   el dibujo va a la altura del cañón y, si se da la boca del arma
   (disparo apuntado), no se ve hasta salir de ella. */
export function shoot(a: number, boom?: boolean, muzzle?: { x: number; y: number; hz: number }) {
  const hz = muzzle ? muzzle.hz : playerMuzzle(G.fx.gigante > 0 ? 38 : 15).hz;
  G.B.push({
    x: G.p.x + Math.cos(a) * 16,
    y: G.p.y + Math.sin(a) * 16,
    vx: Math.cos(a) * 560,
    vy: Math.sin(a) * 560,
    n: G.p.pierce,
    bounce: rank('rebound'),
    seen: new Set(),
    boom,
    hz,
    mx: muzzle?.x,
    my: muzzle ? muzzle.y + muzzle.hz : undefined,
  });
}
