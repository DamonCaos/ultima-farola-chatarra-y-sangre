import { OPTS, audioOut } from './settings';
import { snapCamera, worldSize } from './camera';
import { confirmLeave, runSummary, settingsScreen } from './menus';
import { GAIT, frameIndex, lungePose, poseFor, spriteScale } from './anim';
import { SHOP, SV, blood, th } from './classic';
import { beginEncounter, circle, clearHints, showEncounter, showNextHint, siege } from './core';
import {
  configureKit,
  home,
  logScreen,
  newRun,
  nightRoad,
  placeFuse,
  rank,
  rogueBegin,
  rogueCount,
  rogueDash,
} from './expedition';
import { fadeFromBlack, teachWave } from './render';
import { CU, G, R, S, SAVE_V, SIEGE_COUNT, TAU, c, db, menu, pz, s, storeSave, x, xo, xu } from './state';
import type { GameMode, KitId, Difficulty, MenuOption, Vec, Zombie } from './types';

/* ===== Sprites (assets/sprites) =====
   Rediseño arcade lateral: escenario, farola, cajas, chatarra y
   caravana ilustrados oscuros; personaje y zombis en pixel art
   lateral mirando a la derecha, con frames de verdad recortados
   de la hoja (sufijo -ms). Un sprite lateral solo mira a
   izquierda/derecha, así que la dirección en arena se lee con
   volteo horizontal según la componente x, inclinación y escala
   según la componente y (profundidad ±8 %, anim.ts) y orden de
   dibujo por y en render.ts: quien está delante tapa a quien
   está detrás. Nada de rotación completa: no se tumban. Los
   sets anteriores (ilustrado y pixel tres cuartos) quedan en el
   repo por si se revierte. */
const MS: Record<string, number> = {
  player: 3,
  zom: 4,
  'zom-fast': 4,
  'zom-brute': 3,
  'zom-spit': 3,
  'zom-dimmer': 4,
};
export const IMG: Record<string, HTMLImageElement> = {};
const KEY = new WeakMap<object, string>();
// Solo lo que se dibuja: los sets anteriores (sin sufijo y -px)
// siguen en public/ por si se revierte, pero ya no se descargan.
for (const k of ['lamp', 'cart', 'road', 'crate', 'bush', 'rock', 'junk']) {
  IMG[k] = new Image();
  IMG[k].src = 'assets/sprites/' + k + '.png';
  KEY.set(IMG[k], k);
}
for (const [k, n] of Object.entries(MS))
  for (let i = 0; i < n; i++) {
    IMG[k + '-ms' + i] = new Image();
    IMG[k + '-ms' + i].src = 'assets/sprites/' + k + '-ms' + i + '.png';
    KEY.set(IMG[k + '-ms' + i], k + '-ms' + i);
  }
const TINT = new Map<HTMLImageElement, Record<string, HTMLCanvasElement>>();
export function tinted(i: HTMLImageElement, col: string) {
  if (!col) return i;
  let m = TINT.get(i);
  if (!m) TINT.set(i, (m = {}));
  if (!m[col]) {
    const t = document.createElement('canvas');
    t.width = i.width;
    t.height = i.height;
    const g = t.getContext('2d');
    g.drawImage(i, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = col;
    g.fillRect(0, 0, t.width, t.height);
    m[col] = t;
    KEY.set(t, texKey(i) + '|' + col);
  }
  return m[col];
}
/* Frame según tipo y fase del paso. El escupidor reserva sus
   frames 1-2 para escupir (orbe y chorro); el Capataz es el
   blindado a escala mayor y el que va al poste, el normal. */
function zombieFrame(z: Zombie, dead = false) {
  const base =
    z.kind === 'boss' || z.kind === 'brute'
      ? 'zom-brute'
      : z.kind === 'fast'
        ? 'zom-fast'
        : z.kind === 'dimmer'
          ? 'zom-dimmer'
          : z.kind === 'spit' || (z.spit && z.kind === 'normal')
            ? 'zom-spit'
            : 'zom';
  if (dead && z.shownFrame && IMG[z.shownFrame]) return IMG[z.shownFrame];
  if (base === 'zom-spit' && (z.atkAmt || 0) > 0.3) return IMG[base + '-ms' + ((z.sc ?? 1) < 0.45 ? 2 : 1)];
  return IMG[base + '-ms' + frameIndex(z.gait || 0, MS[base], z.gaitAmt || 0)];
}
/* Volteo según dirección horizontal real (velocidad suavizada);
   si va casi en vertical manda el objetivo, con histéresis para
   que no parpadee al cruzar el eje. */
const flipFor = (mvx: number | undefined, va: number) =>
  Math.abs(mvx || 0) > 9
    ? (mvx || 0) < 0
      ? -1
      : 1
    : Math.cos(va) < -0.18
      ? -1
      : Math.cos(va) > 0.18
        ? 1
        : (mvx || 0) < 0
          ? -1
          : 1;
/* Duración de la caída de un zombi abatido y cuánto tarda en fundirse. */
export const CORPSE_TIME = 0.85;
export function corpseFall(t: number) {
  const k = Math.min(1, t / 0.26);
  return 1 - Math.pow(1 - k, 3); // ease-out: cae rápido y asienta
}
export function corpseAlpha(t: number) {
  const k = Math.max(0, Math.min(1, (t - 0.38) / (CORPSE_TIME - 0.38)));
  return 1 - k * k * (3 - 2 * k);
}
/* ===== Actores como datos =====
   Cada personaje, zombi, cadáver u obstáculo se describe con un
   ActorSpec: imagen, pies, tamaño, giro, escala, transparencia,
   profundidad y formas sueltas (sombra, ojos, cañón). Con Phaser,
   engine.ts lo convierte en sprites y gráficos ordenados por
   profundidad; sin Phaser, drawSpec lo pinta en el canvas igual. */
/* Animaciones nativas de Phaser con los frames que existen: el
   jugador tiene 2 de avance y 1 de guardia agachado apuntando; el
   zombi normal, 4 de avance. No hay frames de daño, muerte ni
   disparo: esos estados siguen con el destello, la sacudida y la
   caída que se aplican al sprite. frameRate = frames por ciclo ×
   ciclos por segundo a la velocidad de referencia (ref / zancada),
   y speed escala con la velocidad real: el paso no patina. */
export type AnimKey = 'player-walk' | 'player-guard' | 'zom-walk' | 'zom-idle';
export const ANIMS: Record<AnimKey, { frames: string[]; frameRate: number }> = {
  'player-walk': { frames: ['player-ms0', 'player-ms1'], frameRate: (2 * 150) / 104 },
  'player-guard': { frames: ['player-ms2'], frameRate: 1 },
  'zom-walk': { frames: ['zom-ms0', 'zom-ms1', 'zom-ms2', 'zom-ms3'], frameRate: (4 * 70) / 66 },
  'zom-idle': { frames: ['zom-ms0'], frameRate: 1 },
};
/* Qué animación toca a una entidad: andando o quieta, ritmo según su
   velocidad (0,25-2 veces el de referencia) y frame de arranque según
   su fase de paso, para que dos zombis iguales no vayan sincronizados. */
export function animFor(kind: 'player' | 'normal', e: { gait?: number; gaitAmt?: number; spd?: number }) {
  const g = GAIT[kind],
    moving = (e.gaitAmt || 0) > (kind === 'player' ? 0.18 : 0.12),
    key: AnimKey =
      kind === 'player' ? (moving ? 'player-walk' : 'player-guard') : moving ? 'zom-walk' : 'zom-idle';
  const n = ANIMS[key].frames.length;
  return {
    key,
    speed: moving ? Math.max(0.25, Math.min(2, (e.spd || 0) / g.ref)) : 1,
    start: frameIndex(e.gait || 0, n, 1),
  };
}
export type Prim =
  | { t: 'ellipse'; x: number; y: number; rx: number; ry: number; c: number; a: number; rot?: number }
  | { t: 'circle'; x: number; y: number; r: number; c: number; a: number }
  | { t: 'ring'; x: number; y: number; r: number; c: number; a: number; w: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; c: number; a: number; w: number };
export interface ActorSpec {
  img: HTMLImageElement | HTMLCanvasElement;
  pixel: boolean;
  // Pies (ancla abajo-centro), tamaño en px del mundo, giro y escala extra.
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  sx: number;
  sy: number;
  alpha: number;
  depth: number;
  flash?: { img: HTMLCanvasElement; a: number };
  // Animación nativa de Phaser (solo jugador y zombi normal, sin
  // tinte): clave, ritmo relativo y frame con el que arranca. Sin
  // Phaser se ignora y manda img, elegida por la fase del paso.
  anim?: { key: AnimKey; speed: number; start: number };
  // Entidad dueña (jugador o zombi): con Phaser conserva su sprite.
  owner?: object;
  pre: Prim[];
  post: Prim[];
}
/* Clave estable de textura para Phaser (imagen original o teñida). */
export function texKey(img: object) {
  return KEY.get(img) || '';
}
const rgba = (c: number, a: number) =>
  'rgba(' + (c >> 16) + ',' + ((c >> 8) & 255) + ',' + (c & 255) + ',' + a + ')';
function drawPrim(g: CanvasRenderingContext2D, p: Prim, alpha: number) {
  g.globalAlpha = alpha;
  g.beginPath();
  if (p.t === 'ellipse') {
    g.fillStyle = rgba(p.c, p.a);
    g.ellipse(p.x, p.y, Math.max(0, p.rx), Math.max(0, p.ry), p.rot || 0, 0, TAU);
    g.fill();
  } else if (p.t === 'circle') {
    g.fillStyle = rgba(p.c, p.a);
    g.arc(p.x, p.y, p.r, 0, TAU);
    g.fill();
  } else {
    g.strokeStyle = rgba(p.c, p.a);
    g.lineWidth = p.w;
    g.lineCap = 'round';
    if (p.t === 'ring') g.arc(p.x, p.y, p.r, 0, TAU);
    else {
      g.moveTo(p.x1, p.y1);
      g.lineTo(p.x2, p.y2);
    }
    g.stroke();
  }
}
export function drawSpec(g: CanvasRenderingContext2D, s: ActorSpec) {
  g.save();
  const base = g.globalAlpha * s.alpha;
  for (const p of s.pre) drawPrim(g, p, base);
  g.globalAlpha = base;
  g.save();
  g.translate(s.x, s.y);
  g.rotate(s.rot);
  g.scale(s.sx, s.sy);
  g.imageSmoothingEnabled = !s.pixel;
  g.drawImage(s.img, -s.w / 2, -s.h, s.w, s.h);
  if (s.flash) {
    g.globalAlpha = base * s.flash.a;
    g.globalCompositeOperation = 'lighter';
    g.drawImage(s.flash.img, -s.w / 2, -s.h, s.w, s.h);
  }
  g.restore();
  for (const p of s.post) drawPrim(g, p, base);
  g.restore();
}
/* Punto local del sprite (tras girar y escalar) en coordenadas del mundo. */
function local(s: ActorSpec, lx: number, ly: number) {
  const ax = lx * s.sx,
    ay = ly * s.sy,
    c = Math.cos(s.rot),
    n = Math.sin(s.rot);
  return { x: s.x + ax * c - ay * n, y: s.y + ax * n + ay * c };
}
export function zombieSpec(z: Zombie, col: string, dead = -1): ActorSpec | null {
  const i = zombieFrame(z, dead >= 0);
  if (!i || !i.complete || !i.width) return null;
  const g = GAIT[z.kind],
    frozen = G.fx.hielo > 0,
    pose = poseFor(z, g, frozen ? 0 : G.now, z.ph);
  const k = Math.min(1.8, z.r / 13),
    va = z.va ?? Math.atan2(G.p.y - z.y, G.p.x - z.x);
  const depth = spriteScale(z.y);
  const lunge = lungePose(z.atkT || 0) * g.lunge * (z.atkAmt || 0) * k;
  const hitK = Math.max(0, Math.min(1, z.hit / 0.13)),
    hitA = z.hitA ?? va;
  const flip = flipFor(z.mvx, va);
  const fall = dead >= 0 ? corpseFall(dead) : 0;
  // Abatido: se funde; los que nacen a la vista (llamada del Capataz) entran fundiéndose.
  const alpha = dead >= 0 ? corpseAlpha(dead) : (z.born ?? 1) < 0.3 ? Math.max(0, (z.born || 0) / 0.3) : 1;
  const fx = z.x,
    fy = z.y + z.r * 0.95;
  const pulse = z.channel ? 1 + 0.02 * Math.sin(G.now * 10) : 1;
  const h = Math.round(z.r * 4.5 * pulse * depth),
    w = Math.round((h * i.width) / i.height);
  // Componente y: hacia la cámara se aplasta un pelo y baja;
  // alejándose se estira. Es la tercera vía de dirección.
  const vyK = Math.max(-1, Math.min(1, (z.mvy || 0) / g.ref));
  const ox = Math.round(pose.sway * 0.5 * k + Math.cos(va) * lunge + Math.cos(hitA) * 3 * hitK),
    oy = Math.round(Math.sin(va) * lunge * 0.6 + Math.sin(hitA) * 2 * hitK + pose.bob * 0.6 * k + vyK * 2);
  // Abatido: se desploma hacia donde iba la bala, girando sobre los pies.
  const rot =
    pose.roll * 0.4 +
    Math.max(-0.1, Math.min(0.1, ((z.mvx || 0) / g.ref) * 0.1)) * flip +
    (fall > 0 ? (Math.cos(hitA) >= 0 ? 1 : -1) * fall * 1.42 : 0);
  const s: ActorSpec = {
    img: tinted(i, dead >= 0 ? 'rgba(20,10,14,.22)' : col),
    pixel: true,
    x: fx + ox,
    y: fy + oy,
    w,
    h,
    rot,
    sx: flip * pose.scaleW * (1 + 0.05 * hitK),
    sy:
      pose.scaleH *
      (1 - 0.07 * hitK) *
      (1 - vyK * 0.035) *
      (1 + 0.02 * (z.atkAmt || 0) * Math.max(0, lungePose(z.atkT || 0))),
    alpha,
    depth: dead >= 0 ? -1e6 + fy : fy,
    owner: z,
    pre: [
      {
        t: 'ellipse',
        x: fx + 2,
        y: fy,
        rx: z.r * 1.05 * pose.shadow * depth,
        ry: z.r * 0.4 * pose.shadow,
        c: 0,
        a: pose.shadowA,
      },
    ],
    post: [],
  };
  // Impacto: destello blanco que se funde sobre el sprite, no una
  // silueta blanca plana que borraba al zombi.
  if (hitK > 0 && dead < 0) s.flash = { img: tinted(i, '#ffffff') as HTMLCanvasElement, a: hitK * 0.45 };
  // Zombi normal vivo y sin tinte: animación nativa de Phaser.
  if (dead < 0 && !col && z.kind === 'normal' && !z.spit) s.anim = animFor('normal', z);
  // Ojos brillantes en furia: dos brasas que se leen en la horda.
  if (z.boss && z.enraged)
    for (const ex of [w * 0.1 - 4, w * 0.1 + 5]) {
      const e = local(s, ex, -h * 0.8);
      s.post.push({ t: 'circle', x: e.x, y: e.y, r: 5.5, c: 0xff5a2a, a: 0.35 });
      s.post.push({ t: 'circle', x: e.x, y: e.y, r: 2.6, c: 0xffd23b, a: 1 });
    }
  if (z.hit > 0 && dead < 0)
    s.post.push({ t: 'ring', x: z.x, y: z.y, r: z.r + 7, c: 0xffffff, a: hitK * 0.35, w: 2 });
  return s;
}
export function zombie(z: Zombie, col: string, dead = -1) {
  const s = zombieSpec(z, col, dead);
  if (s) drawSpec(x, s);
}
/* Dónde está el cañón de verdad: sale del sprite volteado y se
   desplaza hacia la dirección real del disparo, para que el
   fogonazo y el cono de linterna nazcan del arma y no del
   centro del personaje. */
export function playerMuzzle(r = 15) {
  const va = G.p.va ?? G.p.a,
    flip = Math.cos(va) < 0 ? -1 : 1,
    depth = spriteScale(G.p.y);
  const h = r * 4.5 * depth,
    feet = G.p.y + r * 0.95;
  return {
    x: G.p.x + flip * h * 0.42 * Math.abs(Math.cos(va)) + Math.cos(va) * 10,
    y: feet - h * 0.66 + Math.sin(va) * h * 0.3,
    flip,
    depth,
    h,
    va,
  };
}
export function bodySpec(o: Vec, a: number, r: number, alpha = 1): ActorSpec | null {
  const pose = poseFor(G.p, GAIT.player, G.now, 0),
    k = r / 15,
    va = o === G.p ? (G.p.va ?? a) : a;
  const depth = spriteScale(o.y);
  // En movimiento, frames de avance; quieto apuntando, la pose
  // agachada de tiro de la hoja. Apunta él, no solo la linterna.
  const moving = (G.p.gaitAmt || 0) > 0.18;
  const i = IMG['player-ms' + (moving ? frameIndex(G.p.gait || 0, 2, G.p.gaitAmt || 0) : 2)];
  if (!i || !i.width) return null;
  const flip = Math.cos(va) < 0 ? -1 : 1,
    aimY = Math.sin(va);
  const fy = o.y + r * 0.95;
  const h = Math.round(r * 4.5 * (G.fx.mini > 0 ? 1.1 : 1) * depth),
    w = Math.round((h * i.width) / i.height);
  const s: ActorSpec = {
    img: tinted(i, G.fx.mini > 0 ? 'rgba(255,177,59,.35)' : ''),
    pixel: true,
    x: o.x + Math.round(pose.sway * 0.5 * k),
    y: fy + Math.round(pose.bob * 0.6 * k + aimY * 2),
    w,
    h,
    // El torso se inclina hacia donde apunta en vertical y el
    // cuerpo se aplasta/estira: arriba se estira, abajo se agacha.
    rot:
      pose.roll * 0.4 +
      flip * aimY * 0.07 +
      Math.max(-0.08, Math.min(0.08, ((G.p.mvx || 0) / 150) * 0.08)) * flip,
    sx: flip * pose.scaleW,
    sy: pose.scaleH * (1 - aimY * 0.045),
    alpha,
    depth: fy,
    owner: o === G.p ? o : undefined,
    pre: [
      {
        t: 'ellipse',
        x: o.x + 2,
        y: fy,
        rx: r * 1.05 * pose.shadow * depth,
        ry: r * 0.42 * pose.shadow,
        c: 0,
        a: pose.shadowA,
      },
    ],
    post: [],
  };
  // Jugador sin tinte (no los clones): animación nativa de Phaser.
  if (o === G.p && !(G.fx.mini > 0)) s.anim = animFor('player', G.p);
  // Cañón orientado: cuando el objetivo cae arriba/abajo, el
  // rifle del sprite (horizontal) no basta; se dibuja el cañón
  // girado hacia el disparo desde las manos.
  if (o === G.p && Math.abs(aimY) > 0.32) {
    const m = playerMuzzle(r),
      hx = o.x + flip * h * 0.18,
      hy = fy - h * 0.62,
      ga = Math.min(1, (Math.abs(aimY) - 0.32) * 2.2);
    s.post.push({ t: 'line', x1: hx, y1: hy, x2: m.x, y2: m.y, c: 0x14161c, a: ga, w: 6 });
    s.post.push({ t: 'line', x1: hx, y1: hy - 1, x2: m.x, y2: m.y - 1, c: 0x3a4152, a: ga, w: 2.4 });
  }
  return s;
}
export function body(o: Vec, a: number, r: number) {
  const s = bodySpec(o, a, r);
  if (s) drawSpec(x, s);
}
/* Resolución del suelo: la del dpr, sin pasar de 4096 px de lado
   (límite de textura de muchas GPU móviles) ahora que es el mundo
   entero y no solo la pantalla. */
export function groundRes() {
  return Math.min(Math.min(2, devicePixelRatio || 1), 4096 / Math.max(G.W, G.H, 1));
}
export function ground() {
  const res = groundRes();
  S.width = Math.round(G.W * res);
  S.height = Math.round(G.H * res);
  s.setTransform(res, 0, 0, res, 0, 0);
  G.groundV++;
  if (th() === 0) {
    nightRoad();
    return;
  }
  if (!IMG.road.width) {
    s.fillStyle = '#4a4a4a';
    s.fillRect(0, 0, G.W, G.H);
  } else {
    for (let X = 0; X < G.W; X += 64) for (let Y = 0; Y < G.H; Y += 64) s.drawImage(IMG.road, X, Y);
  }
  s.fillStyle = '#0004';
  for (let i = 0; i < (G.W * G.H) / 120; i++) s.fillRect(R() * G.W, R() * G.H, 1 + R() * 3, 1 + R() * 3);
  if (th()) {
    s.fillStyle = th() == 1 ? '#2f7a3599' : '#8a100c77';
    s.fillRect(0, 0, G.W, G.H);
  } else {
    s.fillStyle = '#d9c27a66';
    for (let j = 0; j < G.H; j += 70) s.fillRect(G.W / 2 - 4, j, 8, 36);
  }
  for (const [n, q, z] of [
    ['bush', 6, 64],
    ['rock', 8, 52],
    ['junk', 8, 58],
  ] as [string, number, number][])
    for (let i = 0; i < q; i++) {
      const m = IMG[n];
      if (!m.width) continue;
      const w = z,
        h = (z * m.height) / m.width;
      s.save();
      s.translate(R() < 0.5 ? R() * G.W * 0.25 : G.W - R() * G.W * 0.25, R() * G.H);
      s.rotate((R() - 0.5) * 0.24);
      s.scale(R() < 0.5 ? -1 : 1, 1);
      s.shadowColor = '#000a';
      s.shadowBlur = 8;
      s.shadowOffsetY = 5;
      s.drawImage(m, -w / 2, -h / 2, w, h);
      s.restore();
    }
}
IMG.road.onload = () => {};
Promise.all(Object.values(IMG).map((i) => i.decode()))
  .then(ground)
  .catch(() => {});
export function size() {
  const d = Math.min(2, devicePixelRatio || 1),
    oldW = G.W,
    oldH = G.H;
  G.VW = innerWidth;
  G.VH = innerHeight;
  const world = worldSize(G.VW, G.VH);
  G.W = world.w;
  G.H = world.h;
  if (oldW && oldH && G.p) {
    const seen = new Set();
    for (const o of [
      G.p,
      ...G.Z,
      ...G.B,
      ...G.F,
      ...G.D,
      ...(G.fx.acid || []),
      G.fx.pos,
      G.fx.hole,
      G.runR?.caravan,
      ...(G.runR?.drops || []),
      ...(G.runR?.debt || []),
    ]) {
      if (!o || seen.has(o)) continue;
      seen.add(o);
      o.x *= G.W / oldW;
      o.y *= G.H / oldH;
    }
  }
  c.width = CU.width = G.VW * d;
  c.height = CU.height = G.VH * d;
  c.style.width = G.VW + 'px';
  c.style.height = G.VH + 'px';
  xo.setTransform(d, 0, 0, d, 0, 0);
  xu.setTransform(d, 0, 0, d, 0, 0);
  ground();
  snapCamera();
}
// El resize lo escuchan engine.ts (Phaser) o el respaldo de main.ts.
export function beep(f: number, t: number, type: OscillatorType, v: number) {
  const out = audioOut();
  if (!G.ac || !out || OPTS.vol <= 0) return;
  f *= 0.93 + R() * 0.14;
  const o = G.ac.createOscillator(),
    g = G.ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, G.ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(f / 3, G.ac.currentTime + t);
  g.gain.setValueAtTime(v, G.ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, G.ac.currentTime + t);
  o.connect(g).connect(out);
  o.start();
  o.stop(G.ac.currentTime + t);
}
export function best(v?: number) {
  try {
    if (v != null) {
      storeSave('farola2', { best: Math.max(0, Math.floor(v)) });
      return v;
    }
    const raw = localStorage.getItem('farola2');
    if (raw == null) return 0;
    const n = Number(raw); // formato original: número pelado
    if (Number.isFinite(n)) return Math.max(0, n);
    const d = JSON.parse(raw);
    return d && d.v === SAVE_V && Number.isFinite(d.best) ? Math.max(0, d.best) : 0;
  } catch (e) {
    return 0;
  }
}
/* Etiqueta de botón en dos niveles: lo que hay antes del primer
   « · » es el nombre y el resto, la descripción en pequeño. */
function buttonLabel(b: HTMLButtonElement, l: string) {
  const i = l.indexOf(' · ');
  if (i < 0) {
    b.textContent = l;
    return;
  }
  const t = document.createElement('span');
  t.className = 'bt';
  t.textContent = l.slice(0, i);
  const d = document.createElement('span');
  d.className = 'bd';
  d.textContent = l.slice(i + 3);
  b.append(t, d);
}
let lastScreen = '';
export function screen(title: string, text: string, opts: MenuOption[]) {
  // Pantalla nueva: entra con fundido escalonado. Si es la misma que
  // se refresca (comprar en el taller o la tienda), sin animación.
  const fresh = title !== lastScreen || menu.style.display !== 'flex';
  lastScreen = title;
  pz.style.display = 'none';
  menu.style.display = 'flex';
  db.hidden = true;
  menu.textContent = '';
  menu.className = fresh ? 'enter' : '';
  const k = document.createElement('div');
  k.className = 'kicker';
  k.textContent = 'Última farola // Chatarra y sangre';
  menu.append(k);
  const h = document.createElement('h1');
  title.split('<br>').forEach((part, i) => {
    if (i) h.append(document.createElement('br'));
    h.append(document.createTextNode(part));
  });
  menu.append(h);
  const pe = document.createElement('p');
  pe.textContent = text;
  menu.append(pe);
  opts.forEach(([l, f, cls]) => {
    const b = document.createElement('button');
    buttonLabel(b, l);
    if (cls) b.className = cls;
    b.onclick = f;
    menu.append(b);
  });
  if (fresh)
    Array.from(menu.children).forEach((el, i) => {
      (el as HTMLElement).style.animationDelay = Math.min(i, 9) * 38 + 'ms';
    });
}
export function play() {
  menu.style.display = 'none';
  pz.style.display = 'block';
  db.hidden = false;
  G.joy = null;
  G.keys = {};
  G.state = 'play';
  showNextHint();
}
export function pauseScreen() {
  G.state = 'pause';
  const restart = () =>
    G.runR
      ? start('rogue', 0, G.runR.kit, G.runR.practice, G.runR.diff)
      : start(G.mode, G.trial ? G.wave : 0);
  screen('Pausa', runSummary(), [
    ['Seguir', play],
    ['Reiniciar', () => confirmLeave(restart, pauseScreen)],
    ['Ajustes · volumen, sacudida y efectos', () => settingsScreen(pauseScreen), 'aux'],
    ['Registro de errores', () => logScreen(pauseScreen), 'aux'],
    ['Volver al inicio', () => confirmLeave(home, pauseScreen), 'aux'],
  ]);
}
export function pause() {
  if (G.state != 'play' || G.modal) return;
  pauseScreen();
}
pz.onclick = pause;
/* Dirección de la esquiva. Si te mueves, hacia donde vas. Si estás
   quieto, antes salía hacia donde apuntabas, que es justo hacia el
   zombi; ahora sale en sentido contrario a la amenaza cercana
   (ponderada por cercanía) y, sin nadie cerca, hacia donde apuntas. */
export function dashAngle() {
  if (G.p.mx || G.p.my) return Math.atan2(G.p.my, G.p.mx);
  let ax = 0,
    ay = 0;
  for (const z of G.Z) {
    if (z.hp <= 0) continue;
    const dx = G.p.x - z.x,
      dy = G.p.y - z.y,
      d = Math.hypot(dx, dy) || 1;
    if (d > 240) continue;
    const w = 1 / (d * d);
    ax += dx * w;
    ay += dy * w;
  }
  if (ax || ay) return Math.atan2(ay, ax);
  return G.p.a + Math.PI;
}
export function dash() {
  if (G.state != 'play' || G.modal || G.fx.dcd > 0) return;
  const a = dashAngle(),
    ox = G.p.x,
    oy = G.p.y;
  const near = G.Z.filter((z) => z.hp > 0 && Math.hypot(z.x - G.p.x, z.y - G.p.y) < 80).length;
  blood(G.p.x, G.p.y, '#9fd0ff', 16);
  G.p.x = Math.max(14, Math.min(G.W - 14, G.p.x + Math.cos(a) * 120));
  G.p.y = Math.max(14, Math.min(G.H - 14, G.p.y + Math.sin(a) * 120));
  G.fx.trail = G.fx.trail || [];
  for (let i = 0; i <= 8; i++)
    G.fx.trail.push({ x: ox + ((G.p.x - ox) * i) / 8, y: oy + ((G.p.y - oy) * i) / 8, t: 0.34 });
  G.fx.dcd = G.fx.dmax = G.runR
    ? Math.max(0.7, 3 - (G.runR.kit === 'coil' ? 0.85 : 0) - 0.46 * rank('dash'))
    : 3;
  G.fx.inv = 0.5;
  if (near > 0) {
    G.fx.inv = 0.7;
    G.fx.stop = Math.max(G.fx.stop || 0, 0.05);
    G.fx.msg = { t: 1, n: '¡Esquiva perfecta!', col: '#9fd0ff' };
    if (G.runR) {
      const gain = Math.min(3, near);
      G.runR.scrap += gain;
      G.fx.msg.n = '¡Esquiva perfecta! +' + gain + ' ⚙';
    } else G.score += 25;
  }
  if (G.runR) rogueDash(near);
  beep(600, 0.15, 'triangle', 0.08);
}
db.onpointerdown = (e) => {
  e.preventDefault();
  dash();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
export function start(
  kind: GameMode = 'mission',
  scene: number = 0,
  kit: KitId = 'marks',
  practice: boolean = false,
  diff?: Difficulty,
) {
  G.mode = kind;
  G.trial = !!scene;
  G.runR = kind === 'rogue' ? newRun(kit, practice, diff) : null;
  if (G.runR) G.diffSel = G.runR.diff;
  G.lamp =
    kind === 'mission' || kind === 'rogue'
      ? { energy: 100, installed: 0, carry: false, fuse: null, serial: 0, out: false }
      : null;
  G.shake = G.flash = G.now = 0;
  G.lastHUD = '';
  G.taught = new Set();
  clearHints();
  try {
    G.ac = G.ac || new AudioContext();
    void G.ac.resume();
  } catch {
    /* sin audio */
  }
  G.p = {
    x: G.W / 2,
    y: G.H / 2,
    hp: 100,
    max: 100,
    sp: 165,
    rate: 0.42,
    dmg: 11,
    shots: 1,
    pierce: 0,
    cd: 0,
    a: 0,
    vamp: 0,
    arm: 1,
    regen: 0,
    crit: 0,
    luck: 0,
    dur: 1,
    gren: 0,
    kb: 0,
    n: 0,
    boom: 0,
    twin: 0,
    saw: 0,
    storm: 0,
    kc: 0,
    need: 8,
    mx: 0,
    my: 0,
  };
  G.Z = [];
  G.dead = [];
  G.stats = { kills: 0, time: 0 };
  G.F = [];
  G.D = [];
  G.fx = { dcd: 0, dmax: 3, inv: 0, trail: [], stop: 0, flank: null };
  if (G.runR) configureKit();
  else
    SHOP.forEach((s) => {
      for (let i = 0; i < (SV.lv[s[0]] || 0); i++) s[4]();
    });
  G.wave = scene ? scene - 1 : 0;
  G.score = 0;
  if (scene) {
    G.lamp.installed = scene === 3 ? 1 : 3;
    G.p.dmg = scene === 3 ? 17 : 24;
    G.p.rate = 0.32;
    if (scene === 6) {
      G.p.shots = 2;
      G.p.hp = G.p.max = 125;
    }
  }
  ground();
  fadeFromBlack();
  snapCamera();
  next();
}
export function next() {
  G.p.vamp = Math.min(G.p.vamp, 2);
  G.p.regen = Math.min(G.p.regen, 3);
  G.p.arm = Math.max(G.p.arm, 0.55);
  G.p.shots = Math.min(G.p.shots, 5);
  G.p.rate = Math.max(G.p.rate, 0.15);
  G.p.dur = Math.min(G.p.dur, 1.6);
  G.p.storm = Math.min(G.p.storm, 2);
  G.p.twin = Math.min(G.p.twin, 2);
  G.p.boom = Math.min(G.p.boom, 2);
  G.p.crit = Math.min(G.p.crit, G.runR ? 0.62 : 0.36);
  G.p.pierce = Math.min(G.p.pierce, 4);
  G.wave++;
  if (G.lamp) {
    beginEncounter();
    if (G.runR) rogueBegin();
    else placeFuse();
  }
  if (G.wave % 10 == 1) {
    ground();
    if (G.wave > 1) G.fx.msg = { t: 2.5, n: ['La calle', 'El parque', 'El infierno'][th()], col: '#ffd27a' };
  }
  G.left = G.runR ? rogueCount() : siege() ? SIEGE_COUNT : 8 + G.wave * 3;
  G.spawnT = 0;
  G.B = [];
  G.fx.acid = [];
  if (G.runR || !showEncounter()) play();
  teachWave();
}
