/* ===== El soldado, dibujado desde cero =====
   Un muñeco articulado en 3D (pies, rodillas, caderas, torso,
   mochila, hombros, codos, manos, cabeza, bufanda y rifle)
   proyectado a la vista 3/4 del juego y pintado en pixel art en un
   lienzo pequeño cada fotograma.
   - Gira entero hacia donde apunta: el rifle es parte del modelo y
     su cañón, proyectado, va exactamente en la línea de tiro.
   - Las piernas andan hacia donde se mueve, también de espaldas o
     de lado, con apoyos que coinciden con el polvo de los pasos.
   - La punta del rifle es un punto del modelo: de ahí salen el
     fogonazo, los casquillos, la linterna y las balas.
   Ejes del modelo: X al este, Y al sur (hacia la cámara), Z arriba;
   origen en el suelo, entre los pies. */
import { G } from './state';

/* Vista 3/4: el suelo se acorta (KY) y la altura casi no (KZ). */
const KY = 0.6,
  KZ = 0.8;
/* Lienzo: px por unidad del modelo y márgenes en unidades. */
export const SOLDIER_PX = 1.5;
const UX = 48,
  UT = 70,
  UB = 16;
export const SOLDIER_W = UX * 2,
  SOLDIER_H = UT + UB,
  SOLDIER_FOOT = UB;
/* Medidas (unidades): una unidad ≈ un px de pantalla a escala 1. */
const THIGH = 17,
  SHIN = 17,
  UPPER = 13,
  FORE = 13,
  HIP = 31.5,
  RIFLE_Z = 18.5, // sobre la cadera
  TIP_U = 34; // punta del cañón, delante del pecho
/* Media zancada a plena marcha. El ciclo de GAIT.player (anim.ts)
   se mide en estas mismas unidades para que los pies no patinen. */
export const HALF_STRIDE = 16;

type P3 = [number, number, number];
const v3 = (): P3 => [0, 0, 0];

/* Paleta: [base, luz, sombra]. */
type Tone = readonly [string, string, string];
const OUT = '#15120e';
const PANTS: Tone = ['#5b5436', '#787049', '#3e3a25'];
const VEST: Tone = ['#4c5a2d', '#67783e', '#343f1e'];
const SKIN: Tone = ['#d49a64', '#efbd88', '#a06f45'];
const GLOVE: Tone = ['#3b2d20', '#5c4733', '#261c13'];
const BOOT: Tone = ['#2b2520', '#463a30', '#1b1714'];
const HELM: Tone = ['#56612f', '#768545', '#3a4220'];
const PACK: Tone = ['#6b5a3a', '#8a7650', '#4a3e27'];
const GUN: Tone = ['#2b2e34', '#4e545e', '#18191d'];
const SCARF: Tone = ['#df5f29', '#ff8d4c', '#a53f19'];

/* ----- Pose resuelta (articulaciones reutilizadas entre fotogramas) ----- */
const J = {
  footL: v3(),
  footR: v3(),
  toeL: v3(),
  toeR: v3(),
  kneeL: v3(),
  kneeR: v3(),
  hipL: v3(),
  hipR: v3(),
  shL: v3(),
  shR: v3(),
  elL: v3(),
  elR: v3(),
  handL: v3(),
  handR: v3(),
  head: v3(),
  neck: v3(),
  rifleA: v3(),
  rifleB: v3(),
  tip: v3(),
  scarf0: v3(),
  scarf1: v3(),
  scarf2: v3(),
};
const S = {
  c: 1, // facing en el modelo
  s: 0,
  hipZ: HIP,
  ox: 0, // desplazamiento del torso (inclinación)
  oy: 0,
  rk: 0, // retroceso 0-1
  rz: 0, // altura del rifle
};
const tmp = v3(),
  tmp2 = v3();

/* Local (u adelante, v a la derecha, z arriba) → modelo. */
function W(o: P3, u: number, v: number, z: number) {
  o[0] = u * S.c - v * S.s;
  o[1] = u * S.s + v * S.c;
  o[2] = z;
  return o;
}
/* Rodilla o codo: dos huesos de A a B, doblados hacia `hint`. */
function ik(out: P3, a: P3, b: P3, l1: number, l2: number, hx: number, hy: number, hz: number) {
  let dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  let d = Math.hypot(dx, dy, dz) || 1e-6;
  const max = (l1 + l2) * 0.999;
  if (d > max) {
    // No llega: se estira y el extremo se queda donde alcanza.
    const k = max / d;
    b[0] = a[0] + dx * k;
    b[1] = a[1] + dy * k;
    b[2] = a[2] + dz * k;
    dx *= k;
    dy *= k;
    dz *= k;
    d = max;
  }
  dx /= d;
  dy /= d;
  dz /= d;
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  // Dirección de doblez: la pista sin su componente a lo largo.
  const dot = hx * dx + hy * dy + hz * dz;
  let px = hx - dx * dot,
    py = hy - dy * dot,
    pz = hz - dz * dot;
  const pl = Math.hypot(px, py, pz) || 1;
  px /= pl;
  py /= pl;
  pz /= pl;
  out[0] = a[0] + dx * along + px * h;
  out[1] = a[1] + dy * along + py * h;
  out[2] = a[2] + dz * along + pz * h;
}

export interface SoldierInput {
  aim: number; // ángulo de tiro en pantalla
  mvx: number; // velocidad suavizada en pantalla
  mvy: number;
  gait: number; // fase del paso (anim.ts)
  amt: number; // amplitud del paso 0-1
  recoil: number; // 0-1, justo tras disparar
  t: number;
}

/* Calcula todas las articulaciones para esta pose. */
export function solveSoldier(p: SoldierInput) {
  // El ángulo de pantalla se deshace de la vista: así el cañón
  // proyectado queda exactamente sobre la línea de tiro.
  const f = Math.atan2(Math.sin(p.aim) / KY, Math.cos(p.aim));
  S.c = Math.cos(f);
  S.s = Math.sin(f);
  const amt = p.amt,
    ph = p.gait,
    rk = p.recoil;
  S.rk = rk;
  // Dirección de la marcha en el modelo (o el frente, si no anda).
  let mx = p.mvx,
    my = p.mvy / KY;
  const ml = Math.hypot(mx, my);
  if (ml > 4) {
    mx /= ml;
    my /= ml;
  } else {
    mx = S.c;
    my = S.s;
  }
  // Cadera: baja con las piernas abiertas, sube al cruzarlas;
  // quieto, rodillas flexionadas y respiración.
  const cph = Math.cos(ph);
  S.hipZ = HIP - 1.2 * (1 - amt) - amt * 2.6 * cph * cph + 0.35 * Math.sin(p.t * 2.3) * (1 - amt);
  // Torso: se inclina hacia la marcha y hacia atrás con el retroceso.
  const fwd = mx * S.c + my * S.s;
  S.ox = mx * 3.2 * amt * (0.6 + 0.4 * Math.max(0, fwd)) - S.c * 2.4 * rk;
  S.oy = my * 3.2 * amt * (0.6 + 0.4 * Math.max(0, fwd)) - S.s * 2.4 * rk;
  const hz = S.hipZ;

  // Pies: en guardia (pie izquierdo delante) o en marcha.
  const st = HALF_STRIDE * amt,
    lift = 7 * amt;
  for (const side of [-1, 1] as const) {
    const pp = ph + (side < 0 ? 0 : Math.PI);
    const off = -st * Math.cos(pp),
      up = lift * Math.max(0, Math.sin(pp));
    const bu = (side < 0 ? 4.5 : -4) * (1 - amt),
      bv = side * (5 + 0.8 * (1 - amt));
    const foot = side < 0 ? J.footL : J.footR,
      toe = side < 0 ? J.toeL : J.toeR;
    W(foot, bu, bv, 2 + up);
    foot[0] += mx * off;
    foot[1] += my * off;
    // La punta mira al frente (o a la marcha si avanza), y se
    // levanta un poco en el aire.
    const ta = amt > 0.3 && fwd > -0.2 ? Math.atan2(my, mx) : Math.atan2(S.s, S.c) + side * 0.25;
    toe[0] = foot[0] + Math.cos(ta) * 7;
    toe[1] = foot[1] + Math.sin(ta) * 7;
    toe[2] = foot[2] + up * 0.25;
    const hip = side < 0 ? J.hipL : J.hipR;
    W(hip, 0, side * 5.5, hz);
    hip[0] += S.ox * 0.25;
    hip[1] += S.oy * 0.25;
    ik(side < 0 ? J.kneeL : J.kneeR, hip, foot, THIGH, SHIN, S.c, S.s, 0.15);
  }

  // Hombros, cabeza y cuello sobre el torso inclinado.
  const breathe = 0.4 * Math.sin(p.t * 2.3);
  for (const side of [-1, 1] as const) {
    const sh = side < 0 ? J.shL : J.shR;
    W(sh, 0.5, side * 9.5, hz + 20.5 + breathe);
    sh[0] += S.ox;
    sh[1] += S.oy;
  }
  W(J.neck, 0.5, 0, hz + 23.5 + breathe);
  J.neck[0] += S.ox;
  J.neck[1] += S.oy;
  W(J.head, 1.5 - rk * 0.8, 0, hz + 32 + breathe);
  J.head[0] += S.ox * 1.1;
  J.head[1] += S.oy * 1.1;

  // Rifle: horizontal a la altura del hombro, en el eje del cuerpo;
  // retrocede y sube un pelo al disparar.
  S.rz = hz + RIFLE_Z + breathe;
  const back = 3 * rk;
  W(J.rifleA, -6 - back, 1.5, S.rz);
  W(J.rifleB, TIP_U - back, 1.5, S.rz + 1.6 * rk);
  for (const q of [J.rifleA, J.rifleB]) {
    q[0] += S.ox;
    q[1] += S.oy;
  }
  J.tip[0] = J.rifleB[0];
  J.tip[1] = J.rifleB[1];
  J.tip[2] = J.rifleB[2];
  // Manos sobre el arma: empuñadura y guardamanos.
  W(J.handR, 8 - back, 1.5, S.rz - 2);
  W(J.handL, 20 - back, 1.5, S.rz - 1.8);
  for (const q of [J.handR, J.handL]) {
    q[0] += S.ox;
    q[1] += S.oy;
  }
  // Codos hacia fuera y abajo.
  W(tmp, -0.2, 1, 0);
  ik(J.elR, J.shR, J.handR, UPPER, FORE, tmp[0], tmp[1], -0.8);
  W(tmp, 0.1, -1, 0);
  ik(J.elL, J.shL, J.handL, UPPER, FORE, tmp[0], tmp[1], -0.9);

  // Bufanda: nudo en la nuca y cola que ondea contra la marcha.
  W(J.scarf0, -5, 0, hz + 23);
  J.scarf0[0] += S.ox;
  J.scarf0[1] += S.oy;
  // Cuelga a la espalda; al correr hacia delante se levanta y ondea
  // (de espaldas, la marcha no la echa sobre la cabeza).
  const flow = Math.min(1, ml / 120) * amt * Math.max(0, 0.3 + 0.7 * fwd);
  let bx = -S.c,
    by = -S.s;
  const bl = Math.hypot(bx, by) || 1;
  bx /= bl;
  by /= bl;
  const wv = Math.sin(p.t * (6 + 8 * flow)),
    wv2 = Math.sin(p.t * (6 + 8 * flow) + 1.3);
  const sx = -by,
    sy = bx; // perpendicular a la cola
  J.scarf1[0] = J.scarf0[0] + bx * (1.5 + 3 * flow) + sx * wv * (0.4 + flow);
  J.scarf1[1] = J.scarf0[1] + by * (1.5 + 3 * flow) + sy * wv * (0.4 + flow);
  J.scarf1[2] = J.scarf0[2] - 5 + 2.5 * flow;
  J.scarf2[0] = J.scarf1[0] + bx * (1 + 3.5 * flow) + sx * wv2 * (0.6 + 1.4 * flow);
  J.scarf2[1] = J.scarf1[1] + by * (1 + 3.5 * flow) + sy * wv2 * (0.6 + 1.4 * flow);
  J.scarf2[2] = J.scarf1[2] - 5 + 2.5 * flow;
}

/* Punta del cañón en px de pantalla respecto al origen (pies),
   a escala `k`, y su altura sobre el suelo. */
export function soldierTip(k: number) {
  const t = J.tip;
  return { x: t[0] * k, y: (t[1] * KY - t[2] * KZ) * k, lift: t[2] * KZ * k };
}

/* ----- Dibujo ----- */
let cv: HTMLCanvasElement | null = null,
  g: CanvasRenderingContext2D | null = null;
const px = (q: P3) => (UX + q[0]) * SOLDIER_PX,
  py = (q: P3) => (UT + q[1] * KY - q[2] * KZ) * SOLDIER_PX;
const OL = 1.1 * SOLDIER_PX; // grosor del contorno

type Part = { key: number; draw: () => void };
const parts: Part[] = [];
function add(key: number, draw: () => void) {
  parts.push({ key, draw });
}

function capsule(a: P3, b: P3, w: number, t: Tone) {
  const ctx = g!;
  const ax = px(a),
    ay = py(a),
    bx = px(b),
    by = py(b),
    W2 = w * SOLDIER_PX;
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = W2 + OL * 2;
  line(ax, ay, bx, by);
  ctx.strokeStyle = t[0];
  ctx.lineWidth = W2;
  line(ax, ay, bx, by);
  // Sombra abajo-derecha y luz arriba-izquierda: volumen.
  const o = W2 * 0.2;
  ctx.lineWidth = W2 * 0.42;
  ctx.strokeStyle = t[2];
  line(ax + o, ay + o, bx + o, by + o);
  ctx.strokeStyle = t[1];
  line(ax - o, ay - o, bx - o, by - o);
}
function line(ax: number, ay: number, bx: number, by: number) {
  const ctx = g!;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
}
function ball(q: P3, r: number, t: Tone) {
  const ctx = g!,
    x = px(q),
    y = py(q),
    R = r * SOLDIER_PX;
  ctx.fillStyle = OUT;
  disc(x, y, R + OL);
  ctx.fillStyle = t[2];
  disc(x, y, R);
  ctx.fillStyle = t[0];
  disc(x - R * 0.12, y - R * 0.14, R * 0.82);
  ctx.fillStyle = t[1];
  disc(x - R * 0.36, y - R * 0.4, R * 0.34);
}
function disc(x: number, y: number, r: number) {
  const ctx = g!;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/* Caja orientada con el cuerpo: (u0..u1, v0..v1, z0..z1) en local,
   más un desplazamiento. Pinta solo las caras que ve la cámara, con
   luz desde arriba a la izquierda, y el contorno por fuera. */
const BOX = Array.from({ length: 8 }, v3);
const BX = new Float64Array(8),
  BY = new Float64Array(8);
const FACES = [
  [4, 5, 6, 7, 0, 0, 1], // arriba
  [1, 2, 6, 5, 1, 0, 0], // +u (frente)
  [0, 3, 7, 4, -1, 0, 0], // -u
  [2, 3, 7, 6, 0, 1, 0], // +v
  [0, 1, 5, 4, 0, -1, 0], // -v
];
function boxAt(
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  z0: number,
  z1: number,
  ox: number,
  oy: number,
) {
  const us = [u0, u1, u1, u0],
    vs = [v0, v0, v1, v1];
  for (let i = 0; i < 8; i++) {
    W(BOX[i], us[i & 3], vs[i & 3], i < 4 ? z0 : z1);
    BOX[i][0] += ox;
    BOX[i][1] += oy;
    BX[i] = px(BOX[i]);
    BY[i] = py(BOX[i]);
  }
  // Clave de profundidad: el sur del centro.
  return (BOX[0][1] + BOX[6][1]) / 2;
}
function drawBox(t: Tone) {
  const ctx = g!;
  // Contorno: casco convexo engordado.
  hull();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = OL * 2;
  ctx.fillStyle = OUT;
  ctx.fill();
  ctx.stroke();
  for (const f of FACES) {
    // Normal de la cara en el modelo.
    const [nu, nv] = [f[4], f[5]];
    const nx = nu * S.c - nv * S.s,
      ny = nu * S.s + nv * S.c,
      nz = f[6];
    if (ny * KZ + nz * KY <= 0.01) continue; // de espaldas a la cámara
    const lit = nz > 0 ? 2 : -nx * 0.8 + ny * 0.3;
    ctx.fillStyle = lit > 0.6 ? t[1] : lit > -0.25 ? t[0] : t[2];
    ctx.beginPath();
    for (let i = 0; i < 4; i++) ctx.lineTo(BX[f[i]], BY[f[i]]);
    ctx.closePath();
    ctx.fill();
  }
}
const HULL: number[] = [];
function hull() {
  // Envolvente convexa de los 8 vértices proyectados (cadena monótona).
  const idx = HULL;
  idx.length = 0;
  const order = [0, 1, 2, 3, 4, 5, 6, 7].sort((a, b) => BX[a] - BX[b] || BY[a] - BY[b]);
  const cross = (o: number, a: number, b: number) =>
    (BX[a] - BX[o]) * (BY[b] - BY[o]) - (BY[a] - BY[o]) * (BX[b] - BX[o]);
  const lower: number[] = [],
    upper: number[] = [];
  for (const i of order) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop();
    lower.push(i);
  }
  for (let j = order.length - 1; j >= 0; j--) {
    const i = order[j];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop();
    upper.push(i);
  }
  lower.pop();
  upper.pop();
  const ctx = g!;
  ctx.beginPath();
  for (const i of lower.concat(upper)) ctx.lineTo(BX[i], BY[i]);
  ctx.closePath();
}

/* Cara: un disco pegado al frente de la cabeza, proyectado con sus
   dos ejes (de perfil se ve de canto; de espaldas, no se ve). */
function face(q: P3) {
  const ctx = g!;
  // Como en el pixel art de tres cuartos, la cara se gira un poco
  // hacia la cámara: de perfil aún se le ven las gafas.
  let fc = S.c,
    fs = S.s + 0.5;
  const fl = Math.hypot(fc, fs) || 1;
  fc /= fl;
  fs /= fl;
  if (fs < 0.02) return; // de espaldas
  const r = 5.6;
  tmp[0] = q[0] + fc * 6.4;
  tmp[1] = q[1] + fs * 6.4;
  tmp[2] = q[2] - 1.6;
  const cx = px(tmp),
    cy = py(tmp);
  // Ejes del disco: lateral (v) y vertical (z), en px.
  const ax = -fs * r * SOLDIER_PX,
    ay = fc * r * KY * SOLDIER_PX,
    bx = 0,
    by = -r * KZ * SOLDIER_PX;
  ctx.save();
  ctx.transform(ax, ay, bx, by, cx, cy);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fillStyle = SKIN[0];
  ctx.fill();
  ctx.clip();
  // Mentón en sombra y mejilla con luz.
  ctx.fillStyle = SKIN[2];
  ctx.fillRect(-1, -1, 2, 0.55);
  ctx.fillStyle = SKIN[1];
  ctx.fillRect(-0.9, -0.2, 0.55, 0.5);
  // Gafas de visión: la banda y dos cristales ámbar que brillan.
  ctx.fillStyle = '#1c1a17';
  ctx.fillRect(-1, 0.1, 2, 0.62);
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(-0.72, 0.2, 0.55, 0.4);
  ctx.fillRect(0.17, 0.2, 0.55, 0.4);
  ctx.fillStyle = '#fff1bf';
  ctx.fillRect(-0.62, 0.38, 0.2, 0.16);
  ctx.fillRect(0.27, 0.38, 0.2, 0.16);
  ctx.restore();
}
/* Casco: bóveda más ancha que la cabeza y visera sobre la cara. */
function helmet(q: P3) {
  const ctx = g!;
  tmp2[0] = q[0] - S.c * 0.6;
  tmp2[1] = q[1] - S.s * 0.6;
  tmp2[2] = q[2] + 2.2;
  ball(tmp2, 8.7, HELM);
  // Borde del casco: una elipse horizontal (en el suelo se acorta).
  const cx = px(tmp2),
    cy = py(tmp2) + 3.2 * KZ * SOLDIER_PX;
  ctx.strokeStyle = HELM[2];
  ctx.lineWidth = 1.6 * SOLDIER_PX;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 9.4 * SOLDIER_PX, 9.4 * KY * SOLDIER_PX, 0, 0.1, Math.PI - 0.1);
  ctx.stroke();
  // Linterna frontal del casco (la «farola» que lleva encima).
  const front = S.s * KZ;
  if (front > -0.5) {
    tmp[0] = tmp2[0] + S.c * 8.6;
    tmp[1] = tmp2[1] + S.s * 8.6;
    tmp[2] = tmp2[2] + 1.5;
    ctx.fillStyle = OUT;
    disc(px(tmp), py(tmp), 2.4 * SOLDIER_PX);
    ctx.fillStyle = '#ffcf6a';
    disc(px(tmp), py(tmp), 1.5 * SOLDIER_PX);
  }
}

/* Rifle: culata, cajón, cargador, guardamanos, cañón y mira, como
   cajas orientadas con el cuerpo (de perfil, de frente o de
   espaldas se ve como lo que es). */
const RV = 1.5; // el rifle va un pelo a la derecha del eje
/* [u0, u1, v0, v1, z0, z1] respecto al rifle; atrás y delante se
   ordenan por separado (de frente, la culata queda tras la cara y
   el cañón delante de todo). */
const RIFLE_BACK = [
  [8.5, 12, -1.2, 1.2, -8, -2], // cargador (antes: cuelga debajo)
  [-6, 2, -1.5, 1.5, -3, 1.2], // culata
  [2, 15, -1.7, 1.7, -2.2, 2.6], // cajón
  [9, 13, -0.9, 0.9, 2.6, 4.2], // mira
];
const RIFLE_FRONT = [[15, 25, -1.5, 1.5, -1.6, 1.8]]; // guardamanos
function rifleBoxes(list: number[][]) {
  const back = 3 * S.rk,
    z = S.rz,
    up = 1.6 * S.rk;
  const tilt = (u: number) => (up * (u + 6)) / (TIP_U + 6);
  for (const [u0, u1, v0, v1, z0, z1] of list) {
    boxAt(u0 - back, u1 - back, RV + v0, RV + v1, z + z0 + tilt(u0), z + z1 + tilt(u1), S.ox, S.oy);
    drawBox(GUN);
  }
}
function rifleFront() {
  rifleBoxes(RIFLE_FRONT);
  // Cañón fino hasta la punta.
  const back = 3 * S.rk;
  W(tmp, 25 - back, RV, S.rz + 0.4 + (1.6 * S.rk * 31) / (TIP_U + 6));
  tmp[0] += S.ox;
  tmp[1] += S.oy;
  capsule(tmp, J.rifleB, 1.7, GUN);
}

/* Cola de la bufanda: tela que se estrecha hacia la punta. */
function scarfTail() {
  const ctx = g!;
  const pts = [J.scarf0, J.scarf1, J.scarf2],
    wd = [3.4, 2.6, 0.9];
  const X = pts.map(px),
    Y = pts.map(py);
  const L: number[] = [],
    R: number[] = [];
  for (let i = 0; i < 3; i++) {
    const j = Math.min(2, i + 1),
      k = Math.max(0, i - 1);
    let nx = -(Y[j] - Y[k]),
      ny = X[j] - X[k];
    const nl = Math.hypot(nx, ny) || 1;
    nx = (nx / nl) * wd[i] * SOLDIER_PX;
    ny = (ny / nl) * wd[i] * SOLDIER_PX;
    L.push(X[i] + nx, Y[i] + ny);
    R.push(X[i] - nx, Y[i] - ny);
  }
  ctx.beginPath();
  for (let i = 0; i < 3; i++) ctx.lineTo(L[i * 2], L[i * 2 + 1]);
  for (let i = 2; i >= 0; i--) ctx.lineTo(R[i * 2], R[i * 2 + 1]);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = OL * 2;
  ctx.stroke();
  ctx.fillStyle = SCARF[0];
  ctx.fill();
  ctx.strokeStyle = SCARF[2];
  ctx.lineWidth = 0.8 * SOLDIER_PX;
  line(X[0], Y[0], X[2], Y[2]);
}

function drawAll() {
  const ctx = g!;
  ctx.clearRect(0, 0, cv!.width, cv!.height);
  parts.length = 0;
  const y = (q: P3) => q[1];
  // Piernas: muslo, espinilla y bota.
  for (const side of [-1, 1] as const) {
    const hip = side < 0 ? J.hipL : J.hipR,
      knee = side < 0 ? J.kneeL : J.kneeR,
      foot = side < 0 ? J.footL : J.footR,
      toe = side < 0 ? J.toeL : J.toeR;
    add((y(hip) + y(foot)) / 2 - 1, () => {
      capsule(foot, knee, 6, PANTS);
      capsule(knee, hip, 7, PANTS);
      capsule(foot, toe, 5, BOOT);
    });
  }
  // Torso: chaleco como caja (estrecha en la cadera, ancha arriba).
  const hz = S.hipZ;
  add(S.oy * 0.6, () => {
    boxAt(-5.2, 5.2, -6.6, 6.6, hz - 2, hz + 9, S.ox * 0.35, S.oy * 0.35);
    drawBox(PANTS);
    boxAt(-5.6, 5.6, -9.6, 9.6, hz + 8, hz + 22, S.ox, S.oy);
    drawBox(VEST);
    // Cinturón y bolsillos del chaleco.
    boxAt(-5.4, 5.4, -7, 7, hz + 7, hz + 9.2, S.ox * 0.7, S.oy * 0.7);
    drawBox(GLOVE);
    // Bolsillos delanteros: solo si el pecho no está de espaldas.
    if (S.s > -0.15) {
      boxAt(5.2, 7, -7.5, -2.5, hz + 10, hz + 15, S.ox, S.oy);
      drawBox(VEST);
      boxAt(5.2, 7, 2.5, 7.5, hz + 10, hz + 15, S.ox, S.oy);
      drawBox(VEST);
    }
  });
  // Mochila a la espalda.
  {
    const key = boxAt(-11, -5.4, -7, 7, hz + 9, hz + 22, S.ox, S.oy);
    add(key, () => {
      boxAt(-11, -5.4, -7, 7, hz + 9, hz + 22, S.ox, S.oy);
      drawBox(PACK);
      boxAt(-12.2, -10.6, -5, 5, hz + 10, hz + 16, S.ox, S.oy);
      drawBox(PACK);
    });
  }
  // Brazos: hombro → codo → mano, con manga entera.
  for (const side of [-1, 1] as const) {
    const sh = side < 0 ? J.shL : J.shR,
      el = side < 0 ? J.elL : J.elR,
      hand = side < 0 ? J.handL : J.handR;
    add((y(sh) + y(el) + y(hand)) / 3 + 0.5, () => {
      capsule(sh, el, 5, PANTS);
      capsule(el, hand, 4.4, PANTS);
    });
  }
  // Rifle en dos mitades, cada una con su profundidad; las manos
  // siempre encima de su mitad: lo empuñan, no quedan debajo.
  const ra = J.rifleA,
    rb = J.rifleB,
    mid = (k: number) => ra[1] + (rb[1] - ra[1]) * k;
  const kBack = mid(0.25) + 0.3,
    kFront = mid(0.78) + 0.3;
  add(kBack, () => rifleBoxes(RIFLE_BACK));
  add(kFront, rifleFront);
  add(kBack + 0.05, () => ball(J.handR, 2.3, GLOVE));
  add(kFront + 0.05, () => ball(J.handL, 2.3, GLOVE));
  // Bufanda: nudo, aro al cuello y cola.
  add(y(J.scarf0), scarfTail);
  add(y(J.neck) + 0.2, () => {
    const cx = px(J.neck),
      cy = py(J.neck);
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 4.6 * SOLDIER_PX;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 6.2 * SOLDIER_PX, 6.2 * KY * SOLDIER_PX, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = SCARF[0];
    ctx.lineWidth = 2.6 * SOLDIER_PX;
    ctx.stroke();
    ctx.strokeStyle = SCARF[1];
    ctx.lineWidth = 1 * SOLDIER_PX;
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy - 0.6 * SOLDIER_PX,
      6.2 * SOLDIER_PX,
      6.2 * KY * SOLDIER_PX,
      0,
      Math.PI * 1.05,
      Math.PI * 1.6,
    );
    ctx.stroke();
  });
  // Cabeza: casco y cara (de frente, la cara está delante de la culata).
  add(y(J.head) + 0.4 + 6.4 * Math.max(0, S.s), () => {
    ball(J.head, 7.4, SKIN);
    helmet(J.head);
    face(J.head);
  });
  parts.sort((a, b) => a.key - b.key);
  for (const p of parts) p.draw();
}

let stamp = NaN;
/* Pinta la pose en su lienzo (una vez por fotograma aunque haya
   clones) y lo devuelve; null sin canvas (tests en Node). */
export function drawSoldier(p: SoldierInput, tint: string): HTMLCanvasElement | null {
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = Math.round(SOLDIER_W * SOLDIER_PX);
    cv.height = Math.round(SOLDIER_H * SOLDIER_PX);
    g = cv.getContext('2d', { willReadFrequently: true });
  }
  if (!g || !g.fillRect) return null;
  if (stamp === G.now) return cv;
  stamp = G.now;
  solveSoldier(p);
  drawAll();
  if (tint) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = tint;
    g.fillRect(0, 0, cv.width, cv.height);
    g.globalCompositeOperation = 'source-over';
  }
  crisp();
  return cv;
}
/* Bordes de pixel art: alfa todo o nada, sin halos difuminados. */
function crisp() {
  const ctx = g!;
  if (!ctx.getImageData) return;
  const im = ctx.getImageData(0, 0, cv!.width, cv!.height);
  if (!im || !im.data) return;
  const d = im.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 96 ? 0 : 255;
  ctx.putImageData(im, 0, 0);
}
