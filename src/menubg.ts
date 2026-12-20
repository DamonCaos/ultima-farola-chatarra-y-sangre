/* Fondo vivo de los menús de inicio: la farola que parpadea, niebla,
   polillas (luciérnagas en el parque, brasas en el infierno) y
   siluetas de zombis que pasan a lo lejos. Un canvas propio bajo
   #menu que solo corre con el menú a la vista y sin partida detrás
   (G.p vacío); al jugar se funde y se para.

   Para el móvil: a 30 Hz y a escala min(dpr, 1,5); lo fijo (cielo,
   ciudad, halo, cono de luz, niebla) se hornea al cambiar de tamaño o
   de escenario y cada fotograma solo se estampa con drawImage, sin
   degradados ni objetos nuevos. Bichos y caminantes viven en arrays
   fijos. Azar propio: no consume R(). Con movimiento reducido, un
   fotograma quieto; con efectos reducidos, menos bichos, menos
   caminantes y la farola sin parpadeo. */
import { META } from './expedition';
import { OPTS } from './settings';
import { IMG, tinted } from './sprites';
import { REDUCED, menu } from './state';

const HZ = 30;
const BUGS = 12;
const WALKERS = 4;

/* Escenario según hasta dónde has llegado: calle, parque o infierno.
   Cada vez que se enciende sale uno de los ya vistos. */
const THEMES = [
  {
    sky: ['#03050b', '#0b1424', '#16243a'],
    ground: ['#070b13', '#020307'],
    far: '#0b1320',
    near: '#05080f',
    fog: '139,163,184',
    glow: '255,196,120',
    bug: '255,236,200',
    lit: '#6b4a2a',
    rim: '#5a7896',
    walkers: ['zom', 'zom', 'zom-fast', 'zom-brute'],
  },
  {
    sky: ['#020807', '#08181a', '#10282a'],
    ground: ['#061009', '#010402'],
    far: '#08161a',
    near: '#030a08',
    fog: '140,184,158',
    glow: '255,206,130',
    bug: '214,255,120',
    lit: '#5a4a26',
    rim: '#4c7a62',
    walkers: ['zom', 'zom-fast', 'zom-spit', 'zom-brute'],
  },
  {
    sky: ['#070103', '#1c0507', '#3a0d0a'],
    ground: ['#120405', '#040102'],
    far: '#1a0607',
    near: '#090203',
    fog: '196,92,64',
    glow: '255,168,96',
    bug: '255,150,70',
    lit: '#7a3a1c',
    rim: '#a8432a',
    walkers: ['zom-dimmer', 'zom-brute', 'zom-fast', 'zom-dimmer'],
  },
];
const FRAMES: Record<string, number> = {
  zom: 4,
  'zom-fast': 4,
  'zom-brute': 3,
  'zom-spit': 3,
  'zom-dimmer': 4,
};

/* Azar propio (mulberry32), aparte del de la partida y del sonido. */
let seed = 0x5eed1e55;
function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const cv = document.createElement('canvas');
cv.id = 'menu-bg';
cv.setAttribute('aria-hidden', 'true');
cv.style.display = 'none';
document.body.insertBefore(cv, menu);
const x = cv.getContext('2d');

type Walker = {
  x: number;
  y: number;
  v: number;
  s: number;
  d: number;
  ph: number;
  kind: string;
  wait: number;
};
type Bug = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  w: number;
  r: number;
  ph: number;
  life: number;
};
const walkers: Walker[] = [];
for (let i = 0; i < WALKERS; i++) walkers.push({ x: 0, y: 0, v: 0, s: 0, d: 1, ph: 0, kind: 'zom', wait: 0 });
const bugs: Bug[] = [];
for (let i = 0; i < BUGS; i++) bugs.push({ x: 0, y: 0, vx: 0, vy: 0, a: 0, w: 0, r: 0, ph: 0, life: 0 });

let on = false,
  raf = 0,
  last = 0,
  acc = 0,
  t = 0,
  theme = 0,
  frames = 0,
  hideRun = 0;
// Medidas en px CSS, recalculadas al cambiar de tamaño.
let W = 0,
  H = 0,
  K = 1,
  horizon = 0,
  lampX = 0,
  lampTop = 0,
  lampK = 1,
  headX = 0,
  headY = 0,
  baseY = 0;
// Parpadeo: intensidad actual, ráfaga en curso y cuándo la siguiente.
let lit = 1,
  burst = 0,
  nextBurst = 3,
  nextJump = 0;
// Capas horneadas.
let back: HTMLCanvasElement | null = null,
  backLit: HTMLCanvasElement | null = null,
  fog: HTMLCanvasElement | null = null,
  halo: HTMLCanvasElement | null = null,
  dot: HTMLCanvasElement | null = null,
  cone: HTMLCanvasElement | null = null,
  bakedTheme = -1,
  since = 0;
// Frames de cada caminante, sin componer la clave en cada fotograma.
const frameImgs: Record<string, HTMLImageElement[]> = {};

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
function ready(i: HTMLImageElement | undefined) {
  return !!i && i.complete !== false && i.naturalWidth > 0;
}

/* ===== Capas fijas ===== */
function bakeBack(th: (typeof THEMES)[number]) {
  const c = canvas(W * K, H * K),
    g = c.getContext('2d');
  if (!g) return c;
  g.scale(K, K);
  let gr = g.createLinearGradient(0, 0, 0, horizon);
  gr.addColorStop(0, th.sky[0]);
  gr.addColorStop(0.6, th.sky[1]);
  gr.addColorStop(1, th.sky[2]);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, horizon + 1);
  // Estrellas (calle y parque) o un cielo de rescoldos (infierno).
  if (theme < 2)
    for (let i = 0; i < 70; i++) {
      g.globalAlpha = 0.15 + rand() * 0.45;
      g.fillStyle = '#dfe8ff';
      const s = rand() < 0.15 ? 1.6 : 1;
      g.fillRect(rand() * W, rand() * horizon * 0.75, s, s);
    }
  else
    for (let i = 0; i < 40; i++) {
      g.globalAlpha = 0.08 + rand() * 0.2;
      g.fillStyle = '#ff7a3c';
      g.fillRect(rand() * W, horizon * (0.3 + rand() * 0.7), 1.2, 1.2);
    }
  g.globalAlpha = 1;
  // Luna (calle y parque), a la izquierda, lejos de la farola.
  if (theme < 2) {
    const mx = W * 0.12,
      my = H * 0.12,
      mr = Math.min(W, H) * 0.026;
    gr = g.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 4.5);
    gr.addColorStop(0, 'rgba(190,210,235,.16)');
    gr.addColorStop(1, 'rgba(190,210,235,0)');
    g.fillStyle = gr;
    g.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
    g.fillStyle = '#c9d6e6';
    g.globalAlpha = 0.5;
    g.beginPath();
    g.arc(mx, my, mr, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }
  // Bruma en el horizonte, para separar la silueta del cielo.
  gr = g.createLinearGradient(0, horizon - H * 0.12, 0, horizon);
  gr.addColorStop(0, 'rgba(' + th.fog + ',0)');
  gr.addColorStop(1, 'rgba(' + th.fog + ',.13)');
  g.fillStyle = gr;
  g.fillRect(0, horizon - H * 0.12, W, H * 0.12);
  skyline(g, th.far, H * 0.07, H * 0.2, false);
  skyline(g, th.near, H * 0.04, H * 0.14, true);
  // Suelo.
  gr = g.createLinearGradient(0, horizon, 0, H);
  gr.addColorStop(0, th.ground[0]);
  gr.addColorStop(1, th.ground[1]);
  g.fillStyle = gr;
  g.fillRect(0, horizon, W, H - horizon);
  // Viñeta: bordes oscuros para que el texto del menú se lea.
  gr = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.3, W / 2, H * 0.45, Math.max(W, H) * 0.75);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  return c;
}
/* Siluetas del horizonte: edificios con alguna ventana, copas de
   árboles o rocas con grietas encendidas, según el escenario. */
function skyline(g: CanvasRenderingContext2D, col: string, lo: number, hi: number, near: boolean) {
  g.fillStyle = col;
  let px = -10 - rand() * 30;
  while (px < W + 10) {
    if (theme === 0) {
      const w = 26 + rand() * 54,
        h = lo + rand() * (hi - lo);
      g.fillStyle = col;
      g.fillRect(px, horizon - h, w, h + 1);
      if (rand() < 0.35) g.fillRect(px + w * 0.3, horizon - h - 8, 3, 8); // antena
      if (near)
        for (let i = 0; i < 3; i++)
          if (rand() < 0.3) {
            g.fillStyle = rand() < 0.5 ? 'rgba(255,190,110,.55)' : 'rgba(255,214,150,.3)';
            g.fillRect(px + 5 + rand() * (w - 12), horizon - h + 6 + rand() * (h - 14), 3, 4);
          }
      px += w + (rand() < 0.25 ? 6 + rand() * 18 : 0);
    } else if (theme === 1) {
      const r = (lo + rand() * (hi - lo)) * 0.45;
      g.beginPath();
      g.arc(px, horizon - r * 1.1, r, 0, Math.PI * 2);
      g.arc(px + r * 0.7, horizon - r * 0.7, r * 0.8, 0, Math.PI * 2);
      g.fill();
      g.fillRect(px - 2, horizon - r * 0.6, 4, r * 0.6 + 1);
      px += r * (1.1 + rand() * 0.9);
    } else {
      const w = 50 + rand() * 90,
        h = (lo + rand() * (hi - lo)) * (rand() < 0.3 ? 1.3 : 0.8);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(px, horizon + 1);
      g.lineTo(px + w * (0.3 + rand() * 0.2), horizon - h);
      g.lineTo(px + w * 0.6, horizon - h * (0.45 + rand() * 0.3));
      g.lineTo(px + w * 0.8, horizon - h * (0.6 + rand() * 0.3));
      g.lineTo(px + w, horizon + 1);
      g.fill();
      if (near && rand() < 0.4) {
        g.strokeStyle = 'rgba(255,110,50,.35)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(px + w * 0.45, horizon - h * 0.7);
        g.lineTo(px + w * 0.52, horizon - h * 0.35);
        g.lineTo(px + w * 0.47, horizon);
        g.stroke();
      }
      px += w * (0.75 + rand() * 0.45);
    }
  }
}
/* Banda de niebla que se repite en horizontal: manchas suaves que se
   envuelven por los bordes para que el mosaico no tenga costura. */
function bakeFog(th: (typeof THEMES)[number]) {
  const fw = 512,
    fh = 96,
    c = canvas(fw, fh),
    g = c.getContext('2d');
  if (!g) return c;
  // Manchas alargadas (elipses) que no tocan los bordes de arriba y
  // de abajo: así la banda no tiene cantos rectos.
  for (let i = 0; i < 40; i++) {
    const bx = rand() * fw,
      by = fh * (0.3 + rand() * 0.4),
      r = Math.min(12 + rand() * 34, Math.min(by, fh - by) * 0.98),
      a = (0.06 + rand() * 0.08).toFixed(3);
    for (let ox = -fw; ox <= fw; ox += fw) {
      g.save();
      g.translate(bx + ox, by);
      g.scale(2.4, 1);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, 'rgba(' + th.fog + ',' + a + ')');
      gr.addColorStop(1, 'rgba(' + th.fog + ',0)');
      g.fillStyle = gr;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.restore();
    }
  }
  return c;
}
function bakeRadial(size: number, rgb: string, stops: [number, number][]) {
  const c = canvas(size, size),
    g = c.getContext('2d');
  if (!g) return c;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, a] of stops) gr.addColorStop(o, 'rgba(' + rgb + ',' + a + ')');
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}
/* Cono de luz de la farola al suelo: un trapecio que se apaga hacia
   abajo y hacia los lados. */
function bakeCone(rgb: string) {
  const w = 256,
    h = 256,
    c = canvas(w, h),
    g = c.getContext('2d');
  if (!g) return c;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, 'rgba(' + rgb + ',.34)');
  gr.addColorStop(0.7, 'rgba(' + rgb + ',.1)');
  gr.addColorStop(1, 'rgba(' + rgb + ',0)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(w * 0.42, 0);
  g.lineTo(w * 0.58, 0);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.fill();
  return c;
}

/* La base con la luz de la farola encendida (charco, cono y halo)
   sumada encima. El parpadeo mezcla esta y la oscura, y fuera de las
   ráfagas solo se estampa esta: una sola copia de pantalla completa. */
function bakeLit(base: HTMLCanvasElement) {
  const c = canvas(base.width, base.height),
    g = c.getContext('2d');
  if (!g || !halo || !cone) return c;
  g.drawImage(base, 0, 0);
  g.scale(K, K);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.55;
  const pw = 300 * lampK,
    ph = 64 * lampK;
  g.drawImage(halo, lampX - pw / 2, baseY - ph * 0.62, pw, ph);
  g.globalAlpha = 0.75;
  const top = headY + 18 * lampK,
    ch = baseY - top,
    cw = ch * 1.5;
  g.drawImage(cone, lampX - cw / 2, top, cw, ch);
  const r = 210 * lampK;
  g.globalAlpha = 0.85;
  g.drawImage(halo, headX - r, headY - r, r * 2, r * 2);
  return c;
}

/* Medidas y capas. La farola va a la derecha: en el móvil, pegada al
   borde; en pantallas anchas, a un lado de la columna del menú. */
function layout() {
  const w = innerWidth || 1,
    h = innerHeight || 1,
    // Escala 1: todo es suave (niebla, halos) o pixel art ampliado, y
    // en el móvil cada píxel de más se paga en cada fotograma.
    k = 1;
  // Se mira en cada fotograma: solo números, sin crear nada.
  if (w === W && h === H && k === K && theme === bakedTheme) return;
  bakedTheme = theme;
  W = w;
  H = h;
  K = k;
  cv.width = Math.round(w * k);
  cv.height = Math.round(h * k);
  horizon = Math.round(h * 0.7);
  const lampH = Math.max(200, Math.min(h * 0.56, 470));
  lampK = lampH / 256;
  baseY = h * 0.96;
  lampTop = baseY - lampH;
  lampX = w < 700 ? w * 0.84 : w / 2 + Math.min(w * 0.32, 360);
  // Centro de los cristales en el sprite (69×256): fila ~62.
  headX = lampX;
  headY = lampTop + 62 * lampK;
  const th = THEMES[theme];
  seed = 0x5eed1e55 + theme * 7919;
  back = bakeBack(th);
  fog = bakeFog(th);
  halo = bakeRadial(256, th.glow, [
    [0, 0.5],
    [0.25, 0.2],
    [0.6, 0.06],
    [1, 0],
  ]);
  dot = bakeRadial(32, th.bug, [
    [0, 1],
    [0.3, 0.5],
    [1, 0],
  ]);
  cone = bakeCone(th.glow);
  backLit = bakeLit(back);
  for (const kind in FRAMES) {
    frameImgs[kind] = [];
    for (let i = 0; i < FRAMES[kind]; i++) frameImgs[kind].push(IMG[kind + '-ms' + i]);
  }
  seed = (Date.now() | 0) ^ 0x9e3779b9;
  for (let i = 0; i < WALKERS; i++) spawnWalker(walkers[i], i, true);
  for (let i = 0; i < BUGS; i++) spawnBug(bugs[i], true);
}

/* ===== Lo que se mueve ===== */
function spawnWalker(z: Walker, i: number, first: boolean) {
  const th = THEMES[theme];
  // Carriles fijos por índice (de lejos a cerca): el orden de dibujo
  // ya es de atrás adelante sin ordenar.
  const lane = i / (WALKERS - 1);
  z.s = 0.34 + lane * 0.5 + rand() * 0.06;
  z.y = horizon + (H * 0.9 - horizon) * (0.12 + lane * 0.88);
  z.d = rand() < 0.5 ? 1 : -1;
  z.v = (9 + rand() * 9) * (0.6 + z.s);
  z.kind = th.walkers[(rand() * th.walkers.length) | 0];
  z.ph = rand() * 4;
  const pad = 70 * z.s;
  z.x = first ? rand() * W : z.d > 0 ? -pad : W + pad;
  z.wait = first ? 0 : 1 + rand() * 5;
}
function spawnBug(b: Bug, first: boolean) {
  b.ph = rand() * 6.283;
  b.life = 0;
  if (theme === 0) {
    // Polillas: órbitas apretadas y nerviosas alrededor de los cristales.
    b.a = rand() * 6.283;
    b.w = (1.4 + rand() * 2.2) * (rand() < 0.5 ? -1 : 1);
    b.r = 12 + rand() * 46 * lampK;
  } else if (theme === 1) {
    // Luciérnagas: deambulan por el prado y se encienden a ratos.
    b.x = rand() * W;
    b.y = horizon + rand() * (H - horizon) * 0.9 - H * 0.05;
    b.vx = (rand() - 0.5) * 14;
    b.vy = (rand() - 0.5) * 8;
    b.w = 0.6 + rand() * 1.2;
  } else {
    // Brasas: suben desde el suelo y se apagan.
    b.x = rand() * W;
    b.y = first ? horizon + rand() * (H - horizon) - rand() * H * 0.5 : H + 4;
    b.vx = (rand() - 0.5) * 10;
    b.vy = -(14 + rand() * 26);
    b.w = 2 + rand() * 3;
    b.r = 0.8 + rand() * 1.4;
  }
}
function step(dt: number) {
  t += dt;
  // Parpadeo: un leve temblor siempre y, de vez en cuando, una ráfaga
  // de saltos bruscos (como una bombilla que falla). Sin ráfagas con
  // efectos reducidos.
  if (burst > 0) {
    burst -= dt;
    nextJump -= dt;
    if (nextJump <= 0) {
      nextJump = 0.04 + rand() * 0.09;
      lit = rand() < 0.45 ? 0.2 + rand() * 0.25 : 0.85 + rand() * 0.15;
    }
    if (burst <= 0) lit = 1;
  } else {
    lit = 1;
    nextBurst -= dt;
    if (nextBurst <= 0 && !OPTS.lite) {
      burst = 0.18 + rand() * 0.55;
      nextBurst = 2.5 + rand() * 6;
    }
  }
  const nw = OPTS.lite ? 2 : WALKERS;
  for (let i = 0; i < nw; i++) {
    const z = walkers[i];
    if (z.wait > 0) {
      z.wait -= dt;
      continue;
    }
    z.x += z.d * z.v * dt;
    // El paso avanza con la distancia, como en la partida.
    z.ph += (z.v * dt) / (22 * z.s);
    if (z.x < -90 || z.x > W + 90) spawnWalker(z, i, false);
  }
  const nb = OPTS.lite ? BUGS >> 1 : BUGS;
  for (let i = 0; i < nb; i++) {
    const b = bugs[i];
    b.life += dt;
    if (theme === 0) {
      b.a += b.w * dt;
      b.ph += dt * 7;
    } else if (theme === 1) {
      b.vx += (rand() - 0.5) * 20 * dt;
      b.vy += (rand() - 0.5) * 14 * dt;
      b.vx *= 0.985;
      b.vy *= 0.985;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -10 || b.x > W + 10 || b.y < horizon - H * 0.1 || b.y > H + 10) spawnBug(b, true);
    } else {
      b.x += (b.vx + Math.sin(t * b.w + b.ph) * 8) * dt;
      b.y += b.vy * dt;
      if (b.y < H * 0.25 || b.life > 9) spawnBug(b, false);
    }
  }
}

/* ===== Dibujo ===== */
function fogStrip(y: number, h: number, speed: number, alpha: number) {
  if (!fog) return;
  // Losas de ancho entero y sin solaparse: un solape pinta dos veces
  // la misma columna y se ve como una raya.
  const tw = Math.round(fog.width * (h / fog.height) * 1.6);
  let ox = Math.round((t * speed) % tw);
  if (ox > 0) ox -= tw;
  x.globalAlpha = alpha;
  for (let fx = ox; fx < W; fx += tw) x.drawImage(fog, fx, y - h / 2, tw, h);
}
function draw() {
  if (!x || !back || !backLit) return;
  const th = THEMES[theme];
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'source-over';
  x.globalAlpha = 1;
  if (lit >= 0.97) x.drawImage(backLit, 0, 0);
  else {
    x.drawImage(back, 0, 0);
    x.globalAlpha = lit;
    x.drawImage(backLit, 0, 0);
  }
  x.setTransform(K, 0, 0, K, 0, 0);
  fogStrip(horizon + H * 0.02, H * 0.17, 7, 0.9);
  // Caminantes: silueta oscura y, cerca de la farola, un borde cálido.
  const nw = OPTS.lite ? 2 : WALKERS;
  for (let i = 0; i < nw; i++) {
    const z = walkers[i];
    if (z.wait > 0) continue;
    const list = frameImgs[z.kind],
      img = list && list[(z.ph | 0) % list.length];
    if (!ready(img)) continue;
    const w = img.width * z.s,
      h = img.height * z.s,
      near = Math.max(0, 1 - Math.abs(z.x - lampX) / (190 * lampK)),
      // Los de lejos se funden con la niebla.
      fade = 0.55 + 0.45 * ((z.y - horizon) / (H * 0.9 - horizon));
    x.save();
    x.translate(z.x, z.y);
    if (z.d < 0) x.scale(-1, 1);
    // Contraluz de la luna (arriba a la izquierda): el mismo perfil
    // claro asomando por un lado, para que la silueta se lea sobre el
    // suelo oscuro.
    x.globalAlpha = fade * 0.6;
    x.drawImage(tinted(img, th.rim), -w / 2 - 1.5 * z.d, -h - 1, w, h);
    x.globalAlpha = fade;
    x.drawImage(tinted(img, th.near), -w / 2, -h, w, h);
    if (near > 0.05) {
      x.globalAlpha = near * 0.5 * lit * fade;
      x.drawImage(tinted(img, th.lit), -w / 2, -h, w, h);
    }
    x.restore();
  }
  // La farola: el sprite del juego; al fallar la bombilla se oscurece.
  const lamp = IMG.lamp;
  if (ready(lamp)) {
    const lw = lamp.width * lampK,
      lh = lamp.height * lampK;
    x.globalAlpha = 1;
    x.drawImage(lamp, lampX - lw / 2, lampTop, lw, lh);
    if (lit < 0.95) {
      x.globalAlpha = Math.min(0.8, (1 - lit) * 0.9);
      x.drawImage(tinted(lamp, '#05070c'), lampX - lw / 2, lampTop, lw, lh);
    }
  }
  // Brillo de los cristales, con un leve zumbido.
  x.globalCompositeOperation = 'lighter';
  if (halo) {
    const r = 67 * lampK;
    x.globalAlpha = 0.6 * lit * (0.93 + 0.07 * Math.sin(t * 9.1) * Math.sin(t * 3.7));
    x.drawImage(halo, headX - r, headY - r, r * 2, r * 2);
  }
  // Bichos.
  if (dot) {
    const nb = OPTS.lite ? BUGS >> 1 : BUGS;
    for (let i = 0; i < nb; i++) {
      const b = bugs[i];
      let bx: number, by: number, a: number, s: number;
      if (theme === 0) {
        bx = headX + Math.cos(b.a) * b.r;
        by = headY + Math.sin(b.a * 1.7 + b.ph * 0.1) * b.r * 0.7;
        // Aleteo: el tamaño tiembla; brillan más cerca de la luz.
        s = 5 + 2 * Math.sin(b.ph);
        a = (0.35 + 0.5 * Math.max(0, 1 - b.r / (60 * lampK))) * lit;
      } else if (theme === 1) {
        bx = b.x;
        by = b.y;
        const p = Math.sin(t * b.w + b.ph);
        a = p > 0 ? p * p * p : 0;
        s = 10;
      } else {
        bx = b.x;
        by = b.y;
        a = Math.max(0, 1 - b.life / 9) * (0.6 + 0.4 * Math.sin(t * 11 + b.ph));
        s = 4 + b.r * 2;
      }
      if (a <= 0.02) continue;
      x.globalAlpha = a;
      x.drawImage(dot, bx - s / 2, by - s / 2, s, s);
    }
  }
  x.globalCompositeOperation = 'source-over';
  // Niebla de delante, que tapa los pies de los caminantes cercanos.
  fogStrip(H * 0.92, H * 0.22, -11, 0.7);
  x.globalAlpha = 1;
  frames++;
}
function loop(now: number) {
  raf = 0;
  if (!on) return;
  raf = requestAnimationFrame(loop);
  if (!last) last = now;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  if (acc < 1 / HZ - 0.004) return;
  const d = Math.min(acc, 0.1);
  acc = 0;
  layout();
  step(d);
  draw();
}

/* Enciende o apaga el fondo. screen() lo enciende en las pantallas sin
   partida detrás y play() lo apaga; entra y sale con un fundido (CSS). */
export function menuScene(want: boolean, force?: number) {
  // force: escenario fijo, para capturas y tests (reenciende).
  if (force !== undefined && want && on) menuScene(false);
  if (want === on) return;
  on = want;
  hideRun++;
  if (want) {
    // Escenario: uno de los actos ya alcanzados.
    const reached = Math.min(2, Math.floor((META.best || 0) / 10));
    const pick = force ?? Math.floor(rand() * (reached + 1));
    theme = pick;
    cv.style.display = 'block';
    void cv.offsetWidth; // para que el fundido de entrada arranque
    cv.className = 'on';
    since = Date.now();
    layout();
    burst = 0;
    lit = 1;
    nextBurst = 1.5 + rand() * 3;
    step(0);
    draw();
    if (REDUCED) return;
    last = 0;
    acc = 0;
    if (!raf) raf = requestAnimationFrame(loop);
  } else {
    cv.className = '';
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    const run = hideRun;
    if (typeof setTimeout == 'function')
      setTimeout(() => run === hideRun && (cv.style.display = 'none'), 600);
  }
}
// Movimiento reducido: el fotograma quieto se rehace al girar.
addEventListener('resize', () => {
  if (on && REDUCED) {
    layout();
    draw();
  }
});
/* Ya tapa toda la pantalla (fundido de entrada terminado): el motor
   deja de pintar la escena del juego, que no se ve. */
export function menuSceneCovers() {
  return on && Date.now() - since > 700;
}
/* Para tests y diagnóstico. */
export function menuSceneState() {
  return { on, theme, frames, running: on && !REDUCED };
}
