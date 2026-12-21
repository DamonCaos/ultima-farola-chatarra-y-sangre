import { BOMB_WAVES, bombHandsBusy, bombOpen, hideBombPanel, showBombPanel } from './bomb';
import { sfx, unlockAudio } from './audio';
import { sting } from './music';
import { snapCamera, viewZoom, worldSize } from './camera';
import { confirmLeave, runSummary, settingsScreen } from './menus';
import { GAIT, frameIndex, lungePose, poseFor, spriteScale } from './anim';
import {
  SOLDIER_FOOT,
  SOLDIER_H,
  SOLDIER_W,
  type SoldierInput,
  drawSoldier,
  soldierTip,
  solveSoldier,
} from './soldier';
import { SHOP, SV, blood, th } from './classic';
import { beginEncounter, clearHints, showEncounter, showNextHint, siege } from './core';
import {
  META,
  configureKit,
  takeLegacy,
  home,
  logScreen,
  mark,
  newRun,
  nightRoad,
  placeFuse,
  rank,
  rehomeBomb,
  rogueBegin,
  rogueQuit,
  rogueCount,
  rogueDash,
  restoreRun,
} from './expedition';
import { ACT_NAMES, ACT_WAVES, actOf, romanAct } from './campaign';
import { benchReady, benchStart, drillReady, drillStart } from './bench';
import { HELL_ROCK, hellGround, parkGround } from './scenery';
import { artSize, drawDevourer, drawGardener } from './bossart';
import { DEVOURER, clearBossFx, eclipseLevel, scaleBossFx } from './bosses';
import { dropRun, loadRun, markLeft, type RunSave } from './runsave';
import { menuScene } from './menubg';
import { fadeFromBlack, teachWave } from './render';
import { CU, G, S, SAVE_V, SIEGE_COUNT, TAU, c, db, menu, pz, s, storeSave, xo, xu } from './state';
import type { BombDrill, GameMode, KitId, Difficulty, MenuOption, Vec, Zombie } from './types';

/* ===== Sprites (assets/sprites) =====
   Rediseño arcade lateral: escenario, farola, cajas, chatarra y
   caravana ilustrados oscuros; zombis en pixel art lateral mirando
   a la derecha, con frames de verdad recortados de la hoja (sufijo
   -ms). El soldado ya no es una hoja: se dibuja desde su esqueleto
   en soldier.ts y gira entero hacia donde apunta. Un sprite lateral solo mira a
   izquierda/derecha, así que la dirección en arena se lee con
   volteo horizontal según la componente x, inclinación y escala
   según la componente y (profundidad ±8 %, anim.ts) y orden de
   dibujo por y en render.ts: quien está delante tapa a quien
   está detrás. Nada de rotación completa: no se tumban. */
const MS: Record<string, number> = {
  zom: 4,
  'zom-fast': 4,
  'zom-brute': 3,
  'zom-spit': 3,
  'zom-dimmer': 4,
};
export const IMG: Record<string, HTMLImageElement> = {};
const KEY = new WeakMap<object, string>();
// Solo lo que se dibuja (los sets anteriores están en el historial).
for (const k of ['lamp', 'cart', 'crate', 'bush', 'rock', 'junk']) {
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
const TINT = new Map<HTMLImageElement | HTMLCanvasElement, Record<string, HTMLCanvasElement>>();
export function tinted<T extends HTMLImageElement | HTMLCanvasElement>(
  i: T,
  col: string,
): T | HTMLCanvasElement {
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
function zombieFrame(z: Zombie) {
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
/* Lo que tarda un zombi en salir del suelo cuando nace a la vista. */
export const RISE_TIME = 0.6;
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
  // Parte visible al salir del suelo (0-1); con Phaser recorta el sprite.
  rise?: number;
  // Lienzo que cambia cada fotograma (el soldado): hay que refrescarlo.
  dynamic?: boolean;
  pre: Prim[];
  post: Prim[];
}
/* Clave estable de textura para Phaser (imagen original o teñida). */
export function texKey(img: object) {
  return KEY.get(img) || '';
}
/* Un lienzo horneado una vez (que no cambia) como textura con nombre. */
export function bakedTex(c: HTMLCanvasElement, key: string) {
  KEY.set(c, key);
  return c;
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
  if ((z.boss || 0) >= 2) return actBossSpec(z, col, dead);
  const i = zombieFrame(z);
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
  // Los que salen del suelo (con Phaser) no se funden: emergen.
  const alpha =
    dead >= 0 ? corpseAlpha(dead) : !z.rise && (z.born ?? 1) < 0.3 ? Math.max(0, (z.born || 0) / 0.3) : 1;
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
  // Saliendo del suelo: fracción visible; arranca y asienta suave,
  // como quien trepa fuera de la tierra.
  if (dead < 0 && z.rise && (z.born || 0) < RISE_TIME) {
    const k = Math.max(0, (z.born || 0) / RISE_TIME);
    s.rise = Math.max(0.12, k * k * (3 - 2 * k));
  }
  // Impacto: destello blanco que se funde sobre el sprite, no una
  // silueta blanca plana que borraba al zombi.
  if (hitK > 0 && dead < 0) s.flash = { img: tinted(i, '#ffffff') as HTMLCanvasElement, a: hitK * 0.45 };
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
/* Jefes de acto (bosses.ts): lienzo procedural de bossart.ts por
   fotograma, como el soldado. Los tintes (impacto, expuesto, hielo)
   se pintan encima en el propio lienzo. */
function actBossSpec(z: Zombie, col: string, dead: number): ActorSpec | null {
  // El Devorador no deja cadáver: estalla en luz (bosses.ts).
  if (dead >= 0 && z.boss === 3) return null;
  const hitK = dead < 0 ? Math.max(0, Math.min(1, z.hit / 0.13)) : 0,
    overlay =
      hitK > 0
        ? 'rgba(255,255,255,' + (hitK * 0.2).toFixed(2) + ')'
        : dead >= 0
          ? 'rgba(20,10,14,.3)'
          : col || (z.bossState === 'exposed' ? 'rgba(255,196,80,.32)' : ''),
    face = z.face ?? Math.atan2(G.p.y - z.y, G.p.x - z.x),
    st = z.bossState,
    T = Math.max(0, z.bossT || 0);
  let img: HTMLCanvasElement | null;
  // Poses reutilizadas: nada de objetos nuevos por fotograma.
  if (z.boss === 2) {
    if (dead >= 0) img = drawGardener(GARDENER_REST, overlay);
    else {
      const p = GARDENER_POSE;
      p.face = face;
      p.gait = z.gait || 0;
      p.amt = z.gaitAmt || 0;
      p.open =
        st === 'snipwind' || st === 'lunge' ? 1 : st === 'recover' ? 0 : 0.15 + 0.1 * Math.sin(G.now * 3);
      p.glow =
        st === 'snipwind' || st === 'rootwind' || st === 'lungewind' ? 0.5 + 0.5 * Math.sin(G.now * 18) : 0;
      p.bloom = z.phase === 2 ? (st === 'bloom' ? 1 - T / 1.2 : 1) : 0;
      p.rooted = z.phase === 2 && (st === 'exposed' || st === 'roots') ? 1 : 0;
      img = drawGardener(p, overlay);
    }
  } else {
    const p = DEVOURER_POSE;
    p.face = face;
    p.feed = st === 'feed' ? 1 : 0;
    p.maw = st === 'maw' ? 1 - T / DEVOURER.mawTime : st === 'exposed' && z.phase === 3 ? 0.4 : 0;
    p.reach = st === 'maw' ? 1 : 0.3 + 0.3 * Math.sin(G.now * 2.2);
    p.eclipse = z.phase === 3 ? eclipseLevel() : 0;
    p.rage = (z.phase || 1) >= 2 ? 1 : 0;
    img = drawDevourer(p, overlay);
  }
  if (!img) return null;
  if (!KEY.has(img)) KEY.set(img, z.boss === 3 ? 'boss-devourer' : 'boss-gardener');
  const size = artSize(z.boss || 2),
    k = spriteScale(z.y),
    fy = z.y + z.r * 0.95,
    fall = dead >= 0 ? corpseFall(dead) : 0;
  const s: ActorSpec = {
    img,
    pixel: false,
    dynamic: dead < 0,
    x: z.x,
    y: fy + size.foot * k,
    w: size.w * k,
    h: size.h * k,
    rot: fall * 1.3,
    sx: 1,
    sy: 1,
    alpha: dead >= 0 ? corpseAlpha(dead) : 1,
    depth: dead >= 0 ? -1e6 + fy : fy,
    pre: [
      {
        t: 'ellipse',
        x: z.x + 3,
        y: fy,
        rx: z.r * (z.boss === 3 ? 1.5 : 1.3) * k,
        ry: z.r * 0.5,
        c: z.boss === 3 ? 0x0a0414 : 0,
        a: z.boss === 3 ? 0.6 : 0.45,
      },
    ],
    post: [],
  };
  // El Devorador sale del suelo despacio en su presentación.
  if (dead < 0 && z.boss === 3 && z.rise && (z.born || 0) < 2.2) {
    const r = Math.max(0, (z.born || 0) / 2.2);
    s.rise = Math.max(0.08, r * r * (3 - 2 * r));
  }
  return s;
}
const GARDENER_REST = { face: 0, gait: 0, amt: 0, open: 0, glow: 0, bloom: 1, rooted: 0 };
const GARDENER_POSE = { ...GARDENER_REST };
const DEVOURER_POSE = { face: 0, feed: 0, maw: 0, reach: 0, eclipse: 0, rage: 0 };
/* El soldado (soldier.ts) se dibuja cada fotograma desde su
   esqueleto: entrada común para el sprite y para la punta del rifle. */
function soldierInput(va: number): SoldierInput {
  return {
    aim: va,
    mvx: G.p.mvx || 0,
    mvy: G.p.mvy || 0,
    gait: G.p.gait || 0,
    amt: G.p.gaitAmt || 0,
    // Retroceso: máximo justo al disparar y se recupera enseguida.
    recoil: G.p.rate ? Math.max(0, Math.min(1, (G.p.cd - G.p.rate * 0.55) / (G.p.rate * 0.45))) : 0,
    t: G.now,
  };
}
/* Escala del soldado en pantalla: radio, profundidad y Mini. */
function soldierScale(o: Vec, r: number) {
  return (r / 15) * spriteScale(o.y) * (G.fx.mini > 0 ? 1.1 : 1);
}
/* Dónde está la punta del rifle de verdad, para que el fogonazo,
   los casquillos, la linterna y las balas nazcan del arma. `hz` es
   la altura del cañón sobre la línea de tiro lógica: las balas se
   pintan esa altura por encima de donde colisionan. */
export function playerMuzzle(r = 15) {
  const va = G.p.va ?? G.p.a;
  solveSoldier(soldierInput(va));
  const k = soldierScale(G.p, r),
    t = soldierTip(k),
    fy = G.p.y + r * 0.95;
  return {
    x: G.p.x + t.x,
    y: fy + t.y,
    hz: t.lift - r * 0.95,
    va,
  };
}
export function bodySpec(o: Vec, a: number, r: number, alpha = 1): ActorSpec | null {
  const va = o === G.p ? (G.p.va ?? a) : a;
  const img = drawSoldier(soldierInput(va), G.fx.mini > 0 ? 'rgba(255,177,59,.35)' : '');
  if (!img) return null;
  if (!KEY.has(img)) KEY.set(img, 'soldier');
  const k = soldierScale(o, r),
    fy = o.y + r * 0.95;
  return {
    img,
    pixel: true,
    dynamic: true,
    x: o.x,
    y: fy + SOLDIER_FOOT * k,
    w: SOLDIER_W * k,
    h: SOLDIER_H * k,
    rot: 0,
    sx: 1,
    sy: 1,
    alpha,
    depth: fy,
    pre: [
      {
        t: 'ellipse',
        x: o.x + 1,
        y: fy,
        rx: r * 1.0 * spriteScale(o.y),
        ry: r * 0.42,
        c: 0,
        a: 0.42,
      },
    ],
    post: [],
  };
}
/* Resolución del suelo: la del dpr (por el zoom de la vista), sin pasar de 4096 px de lado
   (límite de textura de muchas GPU móviles) ahora que es el mundo
   entero y no solo la pantalla. */
export function groundRes() {
  return Math.min(Math.min(2, devicePixelRatio || 1) * G.zoom, 4096 / Math.max(G.W, G.H, 1));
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
  if (th() === 1) {
    parkGround(s, G.W, G.H, IMG.bush);
    return;
  }
  hellGround(s, G.W, G.H, IMG.rock.width ? tinted(IMG.rock, HELL_ROCK) : undefined);
}
Promise.all(Object.values(IMG).map((i) => i.decode()))
  .then(ground)
  .catch(() => {});
/* Escala de las capas de canvas a píxeles físicos, la misma con la que
   size() les dio tamaño. Hay que reaplicarla cada fotograma: asignar
   width o height a un canvas devuelve su contexto a la identidad, y eso
   lo hace Phaser al redimensionar las texturas de capa cuando se gira el
   móvil (y el navegador al perder el contexto en segundo plano). Sin
   ella, todo se pintaba a media escala en el cuarto superior izquierdo
   y el resto de la capa no se limpiaba nunca. */
let layerDpr = 1;
export function layerTransform() {
  xo.setTransform(layerDpr, 0, 0, layerDpr, 0, 0);
  xu.setTransform(layerDpr, 0, 0, layerDpr, 0, 0);
}
export function size() {
  const d = Math.min(2, devicePixelRatio || 1),
    z = viewZoom(innerWidth, innerHeight),
    oldW = G.W,
    oldH = G.H;
  // La vista se mide en px de mundo: con zoom, una pantalla grande ve
  // lo mismo que una de 1280×800 y lo pinta más grande (camera.ts).
  G.zoom = z;
  G.VW = innerWidth / z;
  G.VH = innerHeight / z;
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
    // Los peligros de los jefes escalan igual; la bomba va pegada a la
    // farola, que está siempre en el centro, y vuelve a su lado.
    scaleBossFx(G.W / oldW, G.H / oldH);
    rehomeBomb(oldW);
  }
  c.width = CU.width = innerWidth * d;
  c.height = CU.height = innerHeight * d;
  c.style.width = innerWidth + 'px';
  c.style.height = innerHeight + 'px';
  layerDpr = d * z;
  layerTransform();
  ground();
  snapCamera();
}
// El resize lo escuchan engine.ts (Phaser) o el respaldo de main.ts.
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
  const rest = l.slice(i + 3),
    lock = rest.indexOf(' 🔒 ');
  d.textContent = lock < 0 ? rest : rest.slice(0, lock);
  b.append(t, d);
  // Lo que va tras el candado (el coste de desbloquear) es una pastilla.
  if (lock >= 0) {
    const c = document.createElement('span');
    c.className = 'chip';
    c.textContent = rest.slice(lock + 1);
    b.append(c);
  }
}
let lastScreen = '';
/* Opciones de la última pantalla: los tests y el simulador de
   expediciones (tools/) pulsan botones con ellas sin DOM. */
let lastOpts: MenuOption[] = [];
export function menuOptions() {
  return lastOpts;
}
/* Transiciones entre pantallas. La vieja se copia en una capa
   fantasma (#menu-out) que sale hacia un lado mientras la nueva entra
   por el otro; al volver al juego, la capa se funde con su fondo.
   screen() sigue siendo síncrona y los botones, hijos directos de
   #menu: la capa es solo un dibujo, sin eventos. */
const ghost = document.createElement('div');
ghost.id = 'menu-out';
ghost.setAttribute('aria-hidden', 'true');
ghost.style.display = 'none';
document.body.append(ghost);
let ghostRun = 0;
function clearGhost() {
  ghost.style.display = 'none';
  ghost.className = '';
  ghost.textContent = '';
}
ghost.onanimationend = (e) => {
  if (e.target === ghost) clearGhost();
};
function ghostOut(kind: 'fwd' | 'back' | 'game') {
  ghost.className = '';
  ghost.innerHTML = menu.innerHTML;
  if (menu.hasAttribute('data-live')) ghost.setAttribute('data-live', '');
  else ghost.removeAttribute('data-live');
  ghost.style.display = 'grid';
  ghost.scrollTop = menu.scrollTop;
  void ghost.offsetWidth; // reinicia la animación
  ghost.className = kind;
  // Por si la animación no llega a terminar (pestaña oculta).
  const run = ++ghostRun;
  if (typeof setTimeout == 'function') setTimeout(() => run === ghostRun && clearGhost(), 800);
}

/* El toque que está cambiando de pantalla: si va hacia atrás, y si ya
   ha sonado o animado (un toque puede encadenar varias pantallas).
   Solo los toques suenan: lo que cambia solo (fin de oleada, derrota)
   ya tiene su sonido de juego. */
const BACK = /^(Volver|No, volver|Salir|Guardar y salir)/;
let tap: { back: boolean; sounded: boolean; moved: boolean } | null = null;
/* Al llegar desde el juego (fin de oleada, caer, pausa), el dedo que
   esquivaba con ⚡ o movía el joystick puede caer justo donde aparece un
   botón: los toques de los primeros 400 ms no cuentan, para no pulsar
   «Volver a tirar» o una mejora sin querer. Sin reloj (Node), sin espera. */
const ARRIVE_QUIET = 400;
let quietUntil = 0;
const hasClock = () => typeof performance !== 'undefined';
function tapped(label: string, f: () => void) {
  return () => {
    if (quietUntil && hasClock() && performance.now() < quietUntil) return;
    tap = { back: BACK.test(label), sounded: false, moved: false };
    try {
      f();
    } finally {
      tap = null;
    }
  };
}
/* Para un botón que toca su propio sonido (la muestra del volumen
   del juego): así no suena además el del menú. */
export function tapMadeSound() {
  if (tap) tap.sounded = true;
}
function tapSound(name: 'uiNext' | 'uiBack' | 'uiTap' | 'uiGo') {
  if (!tap || tap.sounded) return;
  tap.sounded = true;
  sfx(name);
}

/* Clases de una opción (tercer elemento de MenuOption), además de
   'aux' (secundaria): 'half' ocupa media fila y 'mini' es un botón
   pequeño (también a media fila); 'sect' no es un botón sino el título
   de una sección, y no cuenta en menuOptions(). */
const SECT = /(^| )sect( |$)/,
  HALF = /(^| )(half|mini)( |$)/;
/* Título de la pantalla de menú que se ve ('' si no hay ninguna). */
export function screenShown() {
  return menu.style.display === 'grid' ? lastScreen : '';
}
export function screen(title: string, text: string, opts: MenuOption[], extra?: HTMLElement) {
  lastOpts = opts.filter((o) => !SECT.test(o[2] || ''));
  // Pantalla nueva: desde el juego entra con fundido escalonado; desde
  // otra pantalla, la vieja sale por un lado y la nueva entra por el
  // otro. Si es la misma que se refresca (comprar en el taller), sin
  // animación, salvo que el mismo toque ya la esté animando.
  const shown = menu.style.display === 'grid';
  const fresh = title !== lastScreen || !shown;
  if (!shown && G.p && hasClock()) quietUntil = performance.now() + ARRIVE_QUIET;
  const back = !!tap?.back;
  tapSound(fresh ? (back ? 'uiBack' : 'uiNext') : 'uiTap');
  let cls = '';
  if (fresh) {
    cls = !shown ? 'enter' : back ? 'slide back' : 'slide';
    if (shown && !tap?.moved) ghostOut(back ? 'back' : 'fwd');
    if (tap) tap.moved = true;
  } else if (tap?.moved) cls = menu.className;
  lastScreen = title;
  pz.style.display = 'none';
  menu.style.display = 'grid';
  db.hidden = true;
  menu.textContent = '';
  menu.className = cls;
  // Sin partida detrás (inicio y lo que cuelga de él), fondo vivo; con
  // partida, el menú vuelve a ser opaco y deja ver el juego congelado.
  const live = !G.p;
  menuScene(live);
  if (live) menu.setAttribute('data-live', '');
  else menu.removeAttribute('data-live');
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
  // Algo más bajo el texto: el recuento del final de la expedición.
  if (extra) menu.append(extra);
  // Las medias filas se reparten a izquierda y derecha de la rejilla
  // (style.css); una opción entera o una sección vuelve a la izquierda.
  let right = false;
  opts.forEach(([l, f, c]) => {
    if (c && SECT.test(c)) {
      const d = document.createElement('div');
      d.className = c;
      d.textContent = l;
      menu.append(d);
      right = false;
      return;
    }
    const b = document.createElement('button');
    buttonLabel(b, l);
    if (c) b.className = c;
    if (c && HALF.test(c)) {
      b.style.gridColumn = right ? '3' : '2';
      right = !right;
    } else right = false;
    b.onclick = tapped(l, f);
    menu.append(b);
  });
  if (cls) {
    // Desde el juego, escalón amplio; entre pantallas, corto y tras
    // un instante para que la vieja haya empezado a irse.
    const [base, step] = cls === 'enter' ? [0, 38] : [60, 24];
    Array.from(menu.children).forEach((el, i) => {
      (el as HTMLElement).style.animationDelay = base + Math.min(i, 9) * step + 'ms';
    });
  }
}
/* Botón deshabilitado: no recibe toques (pointer-events: none en el
   CSS, que no todos los navegadores le mandan eventos), así que el
   toque llega a #menu y se busca debajo. Suena «bloqueado» y tiembla. */
export function denyAt(x: number, y: number) {
  const list = menu.querySelectorAll('button');
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (!b.disabled) continue;
    const r = b.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    sfx('uiDeny');
    b.className = b.className.replace(/\s*nope/g, '');
    void b.offsetWidth;
    b.className += ' nope';
    return true;
  }
  return false;
}
menu.addEventListener('pointerdown', (e) => {
  if (e.target === menu) denyAt(e.clientX, e.clientY);
});
export function play() {
  // Botón que lleva al juego: sonido de arranque y el menú se funde.
  tapSound('uiGo');
  if (menu.style.display === 'grid') ghostOut('game');
  menu.style.display = 'none';
  menuScene(false);
  pz.style.display = 'block';
  db.hidden = false;
  G.joy = null;
  G.keys = {};
  G.state = 'play';
  // Se pausó con la bomba abierta (pauseAway): el panel vuelve.
  if (bombOpen()) showBombPanel();
  showNextHint();
}
export function pauseScreen() {
  G.state = 'pause';
  const restart = () =>
    G.runR?.bench
      ? benchStart(G.runR.bench)
      : G.runR?.drill
        ? drillStart(G.runR.drill.tier, G.runR.drill.puzzle)
        : G.runR
          ? start('rogue', 0, G.runR.kit, G.runR.practice, G.runR.diff, undefined, G.runR.night)
          : start(G.mode, G.trial ? G.wave : 0);
  // Dejar la expedición cobra como caer (rogueQuit); las variantes
  // clásicas siguen yendo directas.
  const leave = (then?: () => void) => () => (G.runR ? rogueQuit(then) : (then || home)());
  screen('Pausa', runSummary(), [
    ['Seguir', play],
    ['Reiniciar', () => confirmLeave(leave(restart), pauseScreen)],
    ['Ajustes · sonido, sacudida y efectos', () => settingsScreen(pauseScreen), 'aux'],
    ['Registro de errores', () => logScreen(pauseScreen), 'aux'],
    // En la expedición, si ya hay taller guardado, se puede salir y
    // continuar luego (repitiendo esta oleada con la vida y la luz de
    // ahora, markLeft) o abandonarla del todo.
    // El banco de jefes no es la expedición guardada: no la ofrece.
    ...((G.runR && !G.runR.bench && !G.runR.drill && loadRun()
      ? [
          [
            'Salir y continuar luego · repetirás la oleada con tu vida y tu luz',
            () => {
              markLeft();
              home();
            },
            'aux',
          ],
          ['Abandonar la expedición', () => confirmLeave(leave(), pauseScreen), 'aux'],
        ]
      : [['Volver al inicio', () => confirmLeave(leave(), pauseScreen), 'aux']]) as MenuOption[]),
  ]);
}
/* Pausa que pide el jugador (II, P o Esc, Start): con el panel de la
   bomba abierto no la hay, el reloj no para mientras piensas. */
export function pause() {
  if (G.state != 'play' || G.modal || bombOpen()) return;
  sfx('uiOpen');
  pauseScreen();
}
/* Pausa porque el juego deja de verse (la app pasa a segundo plano, se
   bloquea el móvil, otra ventana): esta sí, también con la bomba
   abierta, o el reloj seguiría corriendo sin que lo veas. El panel se
   aparta (sus botones no deben responder en pausa) y play() lo
   devuelve al seguir. */
function pauseAway() {
  if (G.state != 'play' || G.modal) return;
  if (bombOpen()) hideBombPanel();
  sfx('uiOpen');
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
  if (G.state != 'play' || G.modal || G.fx.dcd > 0 || bombHandsBusy()) return;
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
  // Pies ligeros (prestigio) acorta la espera un 12 % por rango.
  G.fx.dcd = G.fx.dmax = G.runR
    ? Math.max(0.6, 3 - (G.runR.kit === 'coil' ? 0.85 : 0) - 0.46 * rank('dash')) *
      (1 - 0.12 * mark('esquiva'))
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
  sfx('dash');
}
db.onpointerdown = (e) => {
  e.preventDefault();
  dash();
};
/* Dejar de ver el juego pausa y apunta la vida y la luz en la partida
   guardada (markLeft): el móvil puede cerrar la app en segundo plano,
   y cerrarla no debe librarte de una muerte a punto de llegar. */
function away() {
  markLeft();
  pauseAway();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) away();
});
// Cambiar de ventana (Alt+Tab en el PC, o tocar fuera del juego) no
// oculta la página, pero tampoco se está mirando: también pausa.
addEventListener('blur', away);
// Cerrar la pestaña o la ventana de la app.
addEventListener('pagehide', away);
export function start(
  kind: GameMode = 'mission',
  scene: number = 0,
  kit: KitId = 'marks',
  practice: boolean = false,
  diff?: Difficulty,
  resume?: RunSave,
  nightN: number = 0,
  bench: number = 0,
  drill: BombDrill | null = null,
) {
  // Empezar otra expedición (o reiniciarla) descarta la guardada;
  // continuar la guardada la vuelca al final, en vez de la oleada 1.
  // El banco de jefes (bench.ts) no la toca.
  if (kind === 'rogue' && !resume && !bench && !drill) dropRun();
  clearBossFx();
  G.mode = kind;
  G.trial = !!scene;
  G.runR = kind === 'rogue' ? newRun(kit, practice, diff, nightN) : null;
  if (G.runR && bench) G.runR.bench = bench;
  if (G.runR && drill) G.runR.drill = drill;
  if (G.runR) {
    G.diffSel = G.runR.diff;
    if (!practice) G.nightSel = G.runR.night;
  }
  G.lamp =
    kind === 'mission' || kind === 'rogue'
      ? { energy: 100, installed: 0, carry: false, fuse: null, serial: 0, out: false }
      : null;
  G.shake = G.flash = G.now = 0;
  G.lastHUD = '';
  // Lo ya visto en otras partidas no se vuelve a avisar.
  G.taught = new Set(META.taught);
  clearHints();
  unlockAudio();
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
  if (G.runR) {
    configureKit();
    // Un legado se gasta al empezar, no al continuar una guardada.
    if (!resume) takeLegacy();
  } else
    SHOP.forEach((s) => {
      for (let i = 0; i < (SV.lv[s[0]] || 0); i++) s[4]();
    });
  // El banco empieza en la oleada anterior al jefe: el suelo ya es el
  // de su acto.
  G.wave = scene ? scene - 1 : bench ? bench * ACT_WAVES - 1 : drill ? BOMB_WAVES[0] - 1 : 0;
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
  if (resume) restoreRun(resume);
  else if (bench) benchReady();
  else if (drill) drillReady();
  else next();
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
  // Con música, el aviso es un golpe musical en la tonalidad del acto.
  const actStart = G.wave % 10 == 1 && G.wave > 1;
  if (!sting(actStart ? 'act' : 'wave')) sfx(actStart ? 'actStart' : 'waveStart');
  if (G.lamp) {
    beginEncounter();
    if (G.runR) rogueBegin();
    else placeFuse();
  }
  if (G.wave % 10 == 1) {
    ground();
    if (G.wave > 1) {
      const place = ACT_NAMES[th()];
      G.fx.msg = {
        t: 2.5,
        n: G.runR ? 'Acto ' + romanAct(actOf(G.wave)) + ' · ' + place : place,
        col: '#ffd27a',
      };
    }
  }
  G.left = G.runR ? rogueCount() : siege() ? SIEGE_COUNT : 8 + G.wave * 3;
  G.spawnT = 0;
  G.B = [];
  G.fx.acid = [];
  if (G.runR || !showEncounter()) play();
  teachWave();
}
