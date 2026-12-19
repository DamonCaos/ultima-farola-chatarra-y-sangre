/* ===== Arte procedural de los jefes del parque y del infierno =====
   Como el soldado, no son hojas de sprites: se dibujan en código en un
   lienzo propio una sola vez por fotograma (G.now), y sprites.ts lo
   envuelve en un ActorSpec dinámico. Coordenadas de dibujo en píxeles
   del mundo con los pies en (0, 0) y la y hacia abajo; el lienzo va a
   RES píxeles por píxel de mundo para que no se vea borroso con dpr 2.

   - El Jardinero: guarda de parque muerto, encorvado, cubierto de musgo
     y enredaderas, con un sombrero de paja que domina la silueta vista
     desde arriba y unas tijeras de podar enormes que apuntan a donde
     mira. En su segunda fase florece.
   - El Devorador de luz: una sombra que flota, con capa hecha jirones,
     corona de cuernos y unas fauces que brillan con la luz que se ha
     comido. En el eclipse le sale una corona de luz detrás. */
import { G } from './state';

const TAU = Math.PI * 2;
const RES = 1.5;
/* El arte se redibuja a 30 Hz: el jefe se mueve a 60 con el sprite y la
   pose apenas cambia entre dos fotogramas. Medido en emulación de móvil,
   redibujar a cada fotograma costaba unos 8 fps con el Jardinero. */
const ART_HZ = 30;
const artTick = () => Math.floor(G.now * ART_HZ);

export interface GardenerPose {
  face: number; // ángulo de pantalla hacia donde mira
  gait: number; // fase del paso
  amt: number; // cuánto anda (0-1)
  open: number; // apertura de las tijeras (0-1)
  glow: number; // aviso de tijeretazo o raíces (0-1)
  bloom: number; // floración de la fase 2 (0-1)
  rooted: number; // enraizado y expuesto (0-1)
}
export interface DevourerPose {
  face: number;
  feed: number; // alimentándose de la farola (0-1)
  maw: number; // fauces abiertas para devorar (0-1)
  reach: number; // garras estiradas (0-1)
  eclipse: number; // corona del eclipse (0-1)
  rage: number; // fase 2-3: brasas en los ojos y en la capa (0-1)
}

/* Lienzo propio por jefe, redibujado como mucho una vez por G.now. */
class Easel {
  cv: HTMLCanvasElement | null = null;
  g: CanvasRenderingContext2D | null = null;
  stamp = -1;
  constructor(
    readonly w: number,
    readonly h: number,
    readonly foot: number,
  ) {}
  begin(): CanvasRenderingContext2D | null {
    if (!this.cv) {
      this.cv = document.createElement('canvas');
      this.cv.width = Math.round(this.w * RES);
      this.cv.height = Math.round(this.h * RES);
      this.g = this.cv.getContext('2d');
    }
    const g = this.g;
    if (!g || !g.fillRect) return null;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    g.setTransform(RES, 0, 0, RES, (this.w / 2) * RES, (this.h - this.foot) * RES);
    return g;
  }
}
const GARDENER_ART = new Easel(210, 230, 16);
const DEVOURER_ART = new Easel(300, 320, 18);
/* Tamaño en el mundo del lienzo de cada jefe (2 y 3) y alto de los pies. */
export function artSize(boss: number) {
  const e = boss === 3 ? DEVOURER_ART : GARDENER_ART;
  return { w: e.w, h: e.h, foot: e.foot };
}

function ell(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  col: string,
  rot = 0,
) {
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
  g.fill();
}
function line(
  g: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
  col: string,
) {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}
/* Tinte sobre lo dibujado (impacto, expuesto, hielo), como tinted(). */
function tintOver(g: CanvasRenderingContext2D, col: string) {
  if (!col) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = col;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.globalCompositeOperation = 'source-over';
}
/* ---------- Brillos y fuego precocinados ----------
   Lienzos que se pintan una sola vez y luego se estampan con drawImage
   escalado y globalAlpha: ni el arte de los jefes ni sus efectos crean
   degradados nuevos en cada fotograma. */
type Paint = (g: CanvasRenderingContext2D, w: number, h: number) => void;
const baked = new Map<string, HTMLCanvasElement | null>();
function bake(key: string, w: number, h: number, paint: Paint): HTMLCanvasElement | null {
  let cv = baked.get(key);
  if (cv !== undefined) return cv;
  cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  if (g && g.fillRect) paint(g, w, h);
  else cv = null;
  baked.set(key, cv);
  return cv;
}
function radial(stops: [number, string][], inner = 0): Paint {
  return (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, (inner * w) / 2, w / 2, h / 2, w / 2);
    for (const [o, c] of stops) gr.addColorStop(o, c);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  };
}
/* Lengua de fuego: gota que sube desde la base. */
function tongue(g: CanvasRenderingContext2D, cx: number, base: number, w: number, h: number, col: string) {
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(cx - w, base);
  g.quadraticCurveTo(cx - w * 1.1, base - h * 0.55, cx, base - h);
  g.quadraticCurveTo(cx + w * 1.1, base - h * 0.55, cx + w, base);
  g.quadraticCurveTo(cx, base + w * 0.7, cx - w, base);
  g.fill();
}
export type Glow = 'warm' | 'violet' | 'fire' | 'maw';
const GLOWS: Record<Glow, [number, string][]> = {
  warm: [
    [0, 'rgba(255,255,240,1)'],
    [1, 'rgba(255,200,120,0)'],
  ],
  violet: [
    [0, 'rgba(150,100,255,1)'],
    [1, 'rgba(150,100,255,0)'],
  ],
  fire: [
    [0, 'rgba(255,250,220,1)'],
    [0.3, 'rgba(255,190,80,.9)'],
    [0.65, 'rgba(255,100,30,.35)'],
    [1, 'rgba(200,40,10,0)'],
  ],
  maw: [
    [0, 'rgba(255,250,230,1)'],
    [0.45, 'rgba(255,190,90,.8)'],
    [1, 'rgba(255,120,40,0)'],
  ],
};
/* Halo redondo de 128 px que se escala al radio que haga falta. */
export function glow(kind: Glow) {
  return bake('glow-' + kind, 128, 128, radial(GLOWS[kind]));
}
/* Columna de fuego de la lluvia del Devorador: 128×160 con la base
   en (64, 140). Capas de lenguas de rojo a blanco sobre un resplandor. */
export const FIRE_BASE = 140;
export function fireColumn() {
  return bake('fire-column', 128, 160, (g) => {
    g.save();
    g.translate(64, FIRE_BASE);
    g.scale(1, 0.45);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 62);
    gr.addColorStop(0, 'rgba(255,170,70,.9)');
    gr.addColorStop(1, 'rgba(255,80,20,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 62, 0, TAU);
    g.fill();
    g.restore();
    const layers: [string, number, [number, number][]][] = [
      [
        'rgba(190,40,18,.9)',
        16,
        [
          [-36, 64],
          [-22, 100],
          [-7, 128],
          [8, 116],
          [23, 92],
          [36, 62],
        ],
      ],
      [
        '#ff7a1e',
        13,
        [
          [-24, 78],
          [-9, 108],
          [6, 102],
          [21, 72],
        ],
      ],
      [
        '#ffc24a',
        10,
        [
          [-12, 68],
          [3, 84],
          [14, 60],
        ],
      ],
      ['#fff2c4', 8, [[1, 46]]],
    ];
    for (const [col, w, list] of layers) for (const [dx, h] of list) tongue(g, 64 + dx, FIRE_BASE, w, h, col);
  });
}
/* Bola de fuego que cae, con estela hacia arriba: 32×96, centro de
   la bola en (16, 80). */
export function fireball() {
  return bake('fireball', 32, 96, (g) => {
    const trail = g.createLinearGradient(0, 0, 0, 80);
    trail.addColorStop(0, 'rgba(255,120,40,0)');
    trail.addColorStop(1, 'rgba(255,170,70,.75)');
    g.fillStyle = trail;
    g.beginPath();
    g.moveTo(16, 0);
    g.lineTo(25, 80);
    g.lineTo(7, 80);
    g.closePath();
    g.fill();
    const gr = g.createRadialGradient(16, 80, 0, 16, 80, 16);
    for (const [o, c] of GLOWS.fire) gr.addColorStop(o, c);
    g.fillStyle = gr;
    g.fillRect(0, 64, 32, 32);
  });
}
/* Rayo de luz en cuña, de 256×32: estrecho a la izquierda y se
   desvanece hacia la derecha. */
function lightRay() {
  return bake('light-ray', 256, 32, (g) => {
    const gr = g.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, 'rgba(255,246,214,1)');
    gr.addColorStop(0.4, 'rgba(255,214,140,.6)');
    gr.addColorStop(1, 'rgba(255,180,100,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, 15);
    g.lineTo(256, 0);
    g.lineTo(256, 32);
    g.lineTo(0, 17);
    g.closePath();
    g.fill();
  });
}
/* Cielo del amanecer de 64×128 que se estira a la vista: degradado
   cálido de arriba abajo y el sol asomando por el borde de arriba. Su
   intensidad la pone globalAlpha. */
export function dawnSky() {
  return bake('dawn-sky', 64, 128, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,196,110,.55)');
    gr.addColorStop(0.45, 'rgba(255,130,90,.26)');
    gr.addColorStop(1, 'rgba(130,100,180,.12)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 128);
    // El sol se suma a la luz del cielo, como en la capa 'lighter'.
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(32, 17);
    g.scale(1, 1.1);
    const sun = g.createRadialGradient(0, 0, 0, 0, 0, 64);
    sun.addColorStop(0, 'rgba(255,255,240,.45)');
    sun.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = sun;
    g.fillRect(-64, -20, 128, 120);
    g.restore();
  });
}
/* Orbe de sombra del Devorador, de 32×32: halo violeta, núcleo negro y
   borde claro. Un drawImage por orbe en vez de tres trazados. */
export function shadowOrb(r: number) {
  return bake('shadow-orb', 32, 32, (g) => {
    const k = 32 / 2 / (r + 6);
    g.translate(16, 16);
    g.scale(k, k);
    g.fillStyle = 'rgba(150,100,255,.28)';
    g.beginPath();
    g.arc(0, 0, r + 5, 0, TAU);
    g.fill();
    g.fillStyle = '#0c0614';
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
    g.strokeStyle = '#e2d4ff';
    g.lineWidth = 1.6;
    g.stroke();
  });
}
/* Estallido de luz: catorce rayos en cuña ya colocados en un lienzo de
   512×512 con el centro en medio. Se estampa girado y escalado. */
export function starburst() {
  return bake('starburst', 512, 512, (g) => {
    const ray = lightRay();
    if (!ray) return;
    g.translate(256, 256);
    for (let i = 0; i < 14; i++) {
      const w = 0.06 + (i % 3) * 0.03;
      g.save();
      g.rotate((i * TAU) / 14 + i * 0.37);
      g.drawImage(ray, 0, -256 * w, 256, 512 * w);
      g.restore();
    }
  });
}
/* Corona del eclipse: anillo de 280 px de diámetro (radio interior 50). */
function eclipseHalo() {
  return bake(
    'eclipse-halo',
    280,
    280,
    radial(
      [
        [0, 'rgba(255,255,255,0)'],
        [0.35, 'rgba(236,220,255,.85)'],
        [0.55, 'rgba(160,110,255,.45)'],
        [1, 'rgba(90,40,200,0)'],
      ],
      50 / 140,
    ),
  );
}
/* Degradados fijos del arte, creados una sola vez con el contexto del
   lienzo de cada jefe; los que dependen de la pose se dibujan en
   coordenadas locales (translate) para poder reutilizarlos. */
const GRAD: Record<string, CanvasGradient> = {};
function grad(
  g: CanvasRenderingContext2D,
  key: string,
  mk: (g: CanvasRenderingContext2D) => CanvasGradient,
  stops: [number, string][],
) {
  let gr = GRAD[key];
  if (!gr) {
    gr = GRAD[key] = mk(g);
    for (const [o, c] of stops) gr.addColorStop(o, c);
  }
  return gr;
}
function stamp(
  g: CanvasRenderingContext2D,
  img: HTMLCanvasElement | null,
  cx: number,
  cy: number,
  rx: number,
  ry = rx,
) {
  if (img) g.drawImage(img, cx - rx, cy - ry, rx * 2, ry * 2);
}

/* Flor de cinco pétalos. */
function flower(g: CanvasRenderingContext2D, x: number, y: number, r: number, petal: string, heart: string) {
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5;
    ell(g, x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.5, r * 0.5, r * 0.4, petal, a);
  }
  ell(g, x, y, r * 0.32, r * 0.28, heart);
}

/* ---------- El Jardinero ---------- */
const FLOWERS: [number, number, string][] = [
  [-22, -100, '#ff7a9c'],
  [18, -112, '#ffd35a'],
  [-8, -78, '#f4f0e6'],
  [26, -84, '#ff7a9c'],
  [-30, -118, '#c78cff'],
  [4, -124, '#ffd35a'],
  [-14, -62, '#ff9a6a'],
  [30, -64, '#f4f0e6'],
];
export function drawGardener(p: GardenerPose, overlay: string): HTMLCanvasElement | null {
  if (GARDENER_ART.stamp === artTick() && GARDENER_ART.cv) return GARDENER_ART.cv;
  const g = GARDENER_ART.begin();
  if (!g) return null;
  GARDENER_ART.stamp = artTick();
  const t = G.now,
    fx = Math.cos(p.face),
    fy = Math.sin(p.face),
    flip = fx < 0 ? -1 : 1,
    // Dirección de las tijeras en el espacio volteado (mira a la derecha).
    sa = Math.atan2(fy * 0.62, Math.abs(fx)),
    dx = Math.cos(sa),
    dy = Math.sin(sa),
    step = Math.sin(p.gait),
    bob = -Math.abs(step) * 3 * p.amt + Math.sin(t * 1.6) * 1.2;
  g.save();
  g.scale(flip, 1);
  // Raíces que lo clavan al suelo cuando está expuesto.
  if (p.rooted > 0) {
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.05 + (i / 6) * 0.9),
        len = (26 + (i % 3) * 10) * p.rooted;
      line(g, 0, -4, Math.cos(a) * len * 1.4, -Math.sin(a) * len * 0.2 + 6, 4 - (i % 2), '#4a3018');
      line(g, 0, -4, Math.cos(a) * len * 1.4, -Math.sin(a) * len * 0.2 + 6, 1.4, '#7a5530');
    }
  }
  // Piernas: botas y pantalón, alternando con el paso.
  for (const s of [-1, 1]) {
    const k = step * s * 9 * p.amt;
    line(g, s * 13, -54 + bob, s * 12 + k, -8, 15, '#1d2116');
    ell(g, s * 12 + k + 4, -5, 11, 6, '#120f0b');
  }
  // Brazo de atrás (izquierdo en el dibujo).
  const shoulder = { x: 6, y: -108 + bob },
    hand = { x: shoulder.x + dx * 40, y: shoulder.y + 22 + dy * 34 };
  const shearsBehind = fy < -0.35;
  if (shearsBehind) shears(g, p, hand, dx, dy, sa);
  line(g, -18, -104 + bob, hand.x - 6, hand.y + 4, 12, '#24301b');
  // Abrigo encorvado.
  g.beginPath();
  g.moveTo(-34, -40 + bob);
  g.bezierCurveTo(-44, -76, -40, -116, -16, -124 + bob);
  g.bezierCurveTo(4, -130 + bob, 30, -124 + bob, 36, -108 + bob);
  g.bezierCurveTo(42, -88, 40, -58, 32, -40 + bob);
  g.lineTo(22, -34 + bob);
  g.lineTo(12, -42 + bob);
  g.lineTo(0, -32 + bob);
  g.lineTo(-10, -42 + bob);
  g.lineTo(-22, -33 + bob);
  g.closePath();
  g.fillStyle = grad(g, 'coat', (c) => c.createLinearGradient(-40, -120, 40, -40), [
    [0, '#53663a'],
    [0.5, '#34452a'],
    [1, '#1f2a18'],
  ]);
  g.fill();
  g.strokeStyle = 'rgba(10,14,6,.8)';
  g.lineWidth = 2;
  g.stroke();
  // Musgo y enredaderas.
  ell(g, -20, -96 + bob, 12, 8, 'rgba(110,150,60,.55)', 0.4);
  ell(g, 18, -70 + bob, 10, 7, 'rgba(110,150,60,.45)', -0.3);
  ell(g, -8, -56 + bob, 8, 5, 'rgba(90,130,50,.5)');
  g.strokeStyle = '#2e6a2a';
  g.lineWidth = 3;
  g.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const y0 = -112 + i * 26 + bob;
    g.beginPath();
    g.moveTo(-38, y0 + 10);
    g.bezierCurveTo(-14, y0 - 8 + Math.sin(t + i) * 3, 12, y0 + 16, 38, y0 + 2);
    g.stroke();
    for (let k = 0; k < 4; k++) ell(g, -26 + k * 18, y0 + 4 + (k % 2 ? 6 : -2), 4, 2.2, '#5c9c3e', k);
  }
  // Brazo de delante y tijeras.
  if (!shearsBehind) shears(g, p, hand, dx, dy, sa);
  line(g, shoulder.x, shoulder.y, hand.x, hand.y, 13, '#3a4b2b');
  ell(g, hand.x, hand.y, 7, 6, '#8f9a7a');
  // Cabeza bajo el sombrero de paja: lo que mejor se lee desde arriba.
  const hx = 4 + dx * 6,
    hy = -128 + bob + dy * 3;
  ell(g, hx, hy, 15, 13, '#97a283');
  const eyeG = 0.6 + 0.4 * Math.max(p.glow, p.bloom),
    ex = hx + dx * 5;
  ell(g, ex - 5, hy + 1, 3.4, 2.6, 'rgba(182,255,106,' + eyeG * 0.35 + ')');
  ell(g, ex + 5, hy + 1, 3.4, 2.6, 'rgba(182,255,106,' + eyeG * 0.35 + ')');
  ell(g, ex - 5, hy + 1, 1.7, 1.4, '#d9ff9a');
  ell(g, ex + 5, hy + 1, 1.7, 1.4, '#d9ff9a');
  ell(g, hx + 2, hy - 7, 44, 15, 'rgba(0,0,0,.35)');
  ell(g, hx, hy - 10, 44, 15, '#7d6531');
  g.save();
  g.translate(hx, hy);
  g.fillStyle = grad(g, 'brim', (c) => c.createRadialGradient(-8, -16, 4, 0, -10, 46), [
    [0, '#c7a65e'],
    [1, '#6a5427'],
  ]);
  g.beginPath();
  g.ellipse(0, -11, 42, 14, 0, 0, TAU);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(70,52,20,.6)';
  g.lineWidth = 1;
  for (let r = 18; r < 42; r += 6) {
    g.beginPath();
    g.ellipse(hx, hy - 11, r, r / 3, 0, 0, TAU);
    g.stroke();
  }
  // Paja deshilachada en el borde.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    line(
      g,
      hx + Math.cos(a) * 40,
      hy - 11 + Math.sin(a) * 13,
      hx + Math.cos(a) * 47,
      hy - 10 + Math.sin(a) * 16,
      1.3,
      '#b5944c',
    );
  }
  ell(g, hx, hy - 20, 22, 13, '#8c7135');
  ell(g, hx - 5, hy - 24, 13, 7, '#c4a35d');
  g.fillStyle = '#3a2614';
  g.fillRect(hx - 22, hy - 18, 44, 4);
  // Floración de la fase 2.
  if (p.bloom > 0) {
    for (let i = 0; i < FLOWERS.length; i++) {
      const [fxp, fyp, col] = FLOWERS[i],
        k = Math.max(0, Math.min(1, p.bloom * 1.6 - i * 0.08));
      if (k > 0) flower(g, fxp, fyp + bob, 6.5 * k, col, '#ffe27a');
    }
    flower(g, hx + 18, hy - 22, 7 * p.bloom, '#ff7a9c', '#ffe27a');
    // Esporas que flotan alrededor.
    for (let i = 0; i < 6; i++) {
      const a = t * 0.9 + (i * TAU) / 6,
        r = 46 + Math.sin(t * 2 + i) * 6;
      ell(
        g,
        Math.cos(a) * r,
        -84 + Math.sin(a) * r * 0.5,
        2.4,
        2.4,
        'rgba(200,255,140,' + 0.55 * p.bloom + ')',
      );
    }
  }
  g.restore();
  tintOver(g, overlay);
  return GARDENER_ART.cv;
}
function shears(
  g: CanvasRenderingContext2D,
  p: GardenerPose,
  hand: { x: number; y: number },
  dx: number,
  dy: number,
  sa: number,
) {
  const px = hand.x + dx * 16,
    py = hand.y + dy * 16;
  // Mangos de madera desde las manos hasta el eje.
  line(g, hand.x - dy * 6, hand.y + dx * 6, px, py, 6, '#5a3a1e');
  line(g, hand.x + dy * 6, hand.y - dx * 6, px, py, 6, '#6b4626');
  const half = 0.05 + p.open * 0.42;
  for (const s of [-1, 1]) {
    const a = sa + s * half,
      len = 72,
      bx = Math.cos(a),
      by = Math.sin(a);
    if (p.glow > 0) {
      g.globalAlpha = 0.25 + 0.5 * p.glow;
      line(g, px, py, px + bx * len, py + by * len, 11, '#c8ff7a');
      g.globalAlpha = 1;
    }
    g.save();
    g.translate(px, py);
    g.beginPath();
    g.moveTo(-by * 5 * s, bx * 5 * s);
    g.lineTo(bx * len, by * len);
    g.lineTo(by * 4 * s + bx * 8, -bx * 4 * s + by * 8);
    g.closePath();
    g.fillStyle = grad(g, 'steel', (c) => c.createLinearGradient(0, -6, 0, 6), [
      [0, '#e2e8ec'],
      [1, '#6d7a82'],
    ]);
    g.fill();
    g.strokeStyle = 'rgba(20,24,28,.8)';
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  }
  ell(g, px, py, 4.5, 4.5, '#2a2f33');
  ell(g, px - 1, py - 1, 1.8, 1.8, '#c9d1d6');
}

/* ---------- El Devorador de luz ---------- */
export function drawDevourer(p: DevourerPose, overlay: string): HTMLCanvasElement | null {
  if (DEVOURER_ART.stamp === artTick() && DEVOURER_ART.cv) return DEVOURER_ART.cv;
  const g = DEVOURER_ART.begin();
  if (!g) return null;
  DEVOURER_ART.stamp = artTick();
  const t = G.now,
    fx = Math.cos(p.face),
    fy = Math.sin(p.face),
    hover = -16 + Math.sin(t * 2) * 6,
    cy = -150 + hover; // centro de la capucha
  // Corona del eclipse: anillo de luz con rayos que giran.
  if (p.eclipse > 0) {
    const e = p.eclipse;
    g.globalAlpha = e;
    stamp(g, eclipseHalo(), 0, cy, 140);
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(240,230,255,' + 0.35 * e + ')';
    g.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      const a = t * 0.4 + (i * TAU) / 18,
        r1 = 64,
        r2 = 104 + ((i * 13) % 5) * 8 + Math.sin(t * 3 + i) * 6;
      g.beginPath();
      g.moveTo(Math.cos(a) * r1, cy + Math.sin(a) * r1);
      g.lineTo(Math.cos(a) * r2, cy + Math.sin(a) * r2);
      g.stroke();
    }
    ell(g, 0, cy, 62, 62, '#030106');
  }
  // Corona de cuernos detrás de la capucha.
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.32 + Math.sin(t * 0.7) * 0.05,
      len = 58 + (i % 2) * 18 - Math.abs(i - 3) * 4,
      bx = Math.cos(a),
      by = Math.sin(a),
      x0 = bx * 26,
      y0 = cy - 28 + by * 16;
    g.beginPath();
    g.moveTo(x0 - by * 7, y0 + bx * 7);
    g.quadraticCurveTo(x0 + bx * len * 0.6 + 8, y0 + by * len * 0.6, x0 + bx * len, y0 + by * len);
    g.lineTo(x0 + by * 7, y0 - bx * 7);
    g.closePath();
    g.fillStyle = '#0b0610';
    g.fill();
    ell(g, x0 + bx * len, y0 + by * len, 2.6, 2.6, p.rage > 0 ? '#ff5a2a' : '#7a3cff');
  }
  // Jirones de la capa colgando, mecidos.
  for (let i = 0; i < 11; i++) {
    const u = i / 10 - 0.5,
      x0 = u * 104,
      sway = Math.sin(t * 1.8 + i * 1.3) * 10,
      len = 70 + ((i * 7) % 4) * 10;
    for (const [w, col] of [
      [13, 'rgba(10,4,16,.9)'],
      [6, '#1c0f28'],
    ] as [number, string][]) {
      g.strokeStyle = col;
      g.lineWidth = w * (1 - Math.abs(u) * 0.6);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, -70 + hover);
      g.bezierCurveTo(
        x0 + sway,
        -40 + hover,
        x0 - sway,
        -20 + hover,
        x0 + sway * 0.6 + u * 20,
        -70 + hover + len,
      );
      g.stroke();
    }
    if (p.rage > 0 && i % 3 === 0)
      ell(g, x0 + sway * 0.6 + u * 20, -70 + hover + len, 3, 3, 'rgba(255,110,40,' + 0.7 * p.rage + ')');
  }
  // Cuerpo: capa alta con capucha en punta.
  g.beginPath();
  g.moveTo(-60, -60 + hover);
  g.bezierCurveTo(-70, -110 + hover, -58, -170 + hover, -34, -188 + hover);
  g.quadraticCurveTo(-10, -226 + hover, 6, -236 + hover);
  g.quadraticCurveTo(14, -214 + hover, 36, -188 + hover);
  g.bezierCurveTo(60, -170 + hover, 70, -110 + hover, 60, -60 + hover);
  g.quadraticCurveTo(0, -44 + hover, -60, -60 + hover);
  g.fillStyle = grad(g, 'cloak', (c) => c.createLinearGradient(-60, -230, 60, -50), [
    [0, '#22123a'],
    [0.5, '#110820'],
    [1, '#05020a'],
  ]);
  g.fill();
  g.strokeStyle = p.eclipse > 0 ? 'rgba(230,210,255,.8)' : 'rgba(120,70,255,.55)';
  g.lineWidth = 2;
  g.stroke();
  // Garras: brazos largos que salen hacia donde mira.
  for (const s of [-1, 1]) {
    const sx = s * 44,
      sy = -150 + hover,
      reach = 46 + p.reach * 40,
      ax = sx + (fx * 0.8 + s * 0.35) * reach,
      ay = sy + 30 + fy * reach * 0.6;
    line(g, sx, sy, ax, ay, 9, '#0b0611');
    for (let k = -1; k <= 1; k++) {
      const a = Math.atan2(ay - sy, ax - sx) + k * 0.35;
      line(g, ax, ay, ax + Math.cos(a) * 16, ay + Math.sin(a) * 16, 3, '#140b1e');
      ell(g, ax + Math.cos(a) * 16, ay + Math.sin(a) * 16, 1.4, 1.4, '#c9b8ff');
    }
  }
  // Rostro: vacío de la capucha con las fauces y los ojos.
  const facex = fx * 8,
    facey = cy + 8 + fy * 4;
  ell(g, facex, facey, 30, 34, '#020104');
  const mawR = 10 + p.maw * 12 + p.feed * 4;
  g.globalAlpha = Math.max(p.feed, p.maw, 0.25);
  stamp(g, glow('maw'), facex, facey + 10, mawR + 10, (mawR + 10) * 0.8);
  g.globalAlpha = 1;
  // Dientes alrededor de la boca.
  g.fillStyle = '#efe6d8';
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12,
      rx = mawR * 1.05,
      ry = mawR * 0.85,
      bx = facex + Math.cos(a) * rx,
      by = facey + 10 + Math.sin(a) * ry;
    g.beginPath();
    g.moveTo(bx + Math.cos(a + 0.2) * 3, by + Math.sin(a + 0.2) * 3);
    g.lineTo(bx - Math.cos(a) * 7, by - Math.sin(a) * 7);
    g.lineTo(bx + Math.cos(a - 0.2) * 3, by + Math.sin(a - 0.2) * 3);
    g.fill();
  }
  // Cinco ojos de brasa en arco sobre las fauces.
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (1.15 + i * 0.175),
      ex = facex + Math.cos(a) * 22,
      ey = facey - 2 + Math.sin(a) * 18,
      fl = 0.7 + 0.3 * Math.sin(t * 7 + i * 2);
    ell(g, ex, ey, 5, 4, 'rgba(255,80,30,' + 0.35 * fl + ')');
    ell(g, ex, ey, 2.2, 1.8, p.rage > 0 ? '#ffd27a' : '#ff6a3d');
  }
  tintOver(g, overlay);
  return DEVOURER_ART.cv;
}
