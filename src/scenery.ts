/* ===== Suelos procedurales del parque y del infierno =====
   La calle ya era procedural (nightRoad, expedition.ts); el parque y
   el infierno eran la baldosa de asfalto con un velo verde o rojo.
   Ahora cada acto tiene su suelo dibujado a mano en código:

   - El parque: césped segado de noche, setos en los bordes, sendero de
     grava que cruza hasta una plazuela adoquinada bajo la farola,
     bancos, parterres, hojas caídas y charcos.
   - El infierno: roca quemada con grietas de brasa, ríos de lava en
     los bordes, un círculo de runas chamuscado bajo la farola, huesos,
     ceniza y ascuas.

   Se dibuja una sola vez por acto (y al girar el móvil) en el canvas
   del suelo. Usa su propio generador con semilla en vez de R(): no
   gasta el azar del juego y el mismo tamaño de mundo da el mismo
   dibujo. Las grietas del centro son tenues a propósito: el suelo no
   debe confundirse con zonas de peligro (ácido, fuego del jefe). */
const TAU = Math.PI * 2;

export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;
type Sprite = HTMLImageElement | HTMLCanvasElement;

function disc(g: Ctx, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
function blob(g: Ctx, x: number, y: number, rx: number, ry: number, inner: string, outer: string) {
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  disc(g, 0, 0, rx);
  g.restore();
}
/* Ruido de puntos agrupado por color: un fillStyle por tanda. */
function specks(
  g: Ctx,
  rand: () => number,
  w: number,
  h: number,
  n: number,
  col: string,
  sw: number,
  sh: number,
) {
  g.fillStyle = col;
  for (let i = 0; i < n; i++) g.fillRect(rand() * w, rand() * h, 1 + rand() * sw, 1 + rand() * sh);
}
/* Traza una polilínea muestreada de una función y la repinta con
   varios grosores y colores, del más ancho al más fino. */
function strokeLayers(g: Ctx, pts: number[], layers: [number, string][]) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [lw, col] of layers) {
    g.lineWidth = lw;
    g.strokeStyle = col;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke();
  }
}
function decorate(
  g: Ctx,
  rand: () => number,
  img: Sprite | undefined,
  n: number,
  size: number,
  place: () => [number, number],
) {
  if (!img || !img.width) return;
  for (let i = 0; i < n; i++) {
    const [px, py] = place(),
      w = size * (0.8 + rand() * 0.4),
      h = (w * img.height) / img.width;
    g.save();
    g.translate(px, py);
    g.rotate((rand() - 0.5) * 0.24);
    g.scale(rand() < 0.5 ? -1 : 1, 1);
    g.shadowColor = '#000a';
    g.shadowBlur = 8;
    g.shadowOffsetY = 5;
    g.drawImage(img, -w / 2, -h / 2, w, h);
    g.restore();
  }
}

/* ---------- El parque ---------- */
export function parkGround(g: Ctx, w: number, h: number, bush?: Sprite) {
  const rand = seeded(w * 7919 + h * 104729 + 1),
    lx = w * 0.5,
    ly = h * 0.49,
    edge = w * 0.105,
    plaza = Math.min(w, h) * 0.15;
  // Césped de noche con bandas de siega.
  const base = g.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#11271c');
  base.addColorStop(0.5, '#183323');
  base.addColorStop(1, '#0c1d17');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(190,255,200,.035)';
  for (let y = 0; y < h; y += 96) g.fillRect(0, y, w, 48);
  const blades = Math.min(9000, (w * h) / 110);
  specks(g, rand, w, h, blades * 0.45, 'rgba(70,130,80,.22)', 1, 4);
  specks(g, rand, w, h, blades * 0.35, 'rgba(4,14,8,.4)', 1, 3);
  specks(g, rand, w, h, blades * 0.2, 'rgba(150,200,140,.1)', 1, 3);
  // Sombras de copas de árboles fuera de cuadro.
  for (let i = 0; i < 9; i++) {
    const side = i % 2,
      r = 70 + rand() * 120;
    blob(
      g,
      side ? w - edge - rand() * w * 0.12 : edge + rand() * w * 0.12,
      rand() * h,
      r,
      r * 0.8,
      'rgba(1,8,4,.42)',
      'rgba(1,8,4,0)',
    );
  }
  // Sendero de grava: uno que baja serpenteando y otro que cruza,
  // los dos rectos al llegar a la plazuela de la farola.
  const ph = rand() * TAU,
    ph2 = rand() * TAU,
    down: number[] = [],
    across: number[] = [];
  for (let y = -40; y <= h + 40; y += 14) {
    const env = Math.min(1, Math.abs(y - ly) / (plaza * 1.6));
    down.push(lx + Math.sin((y / h) * TAU * 0.9 + ph) * w * 0.09 * env, y);
  }
  for (let x = edge * 0.5; x <= w - edge * 0.5; x += 14) {
    const env = Math.min(1, Math.abs(x - lx) / (plaza * 1.6));
    across.push(x, ly + plaza * 0.35 + Math.sin((x / w) * TAU * 0.75 + ph2) * h * 0.06 * env);
  }
  const pw = Math.max(34, Math.min(56, w * 0.045));
  for (const pts of [down, across])
    strokeLayers(g, pts, [
      [pw + 12, 'rgba(6,12,8,.55)'],
      [pw + 4, '#3d3c33'],
      [pw, '#5a574a'],
    ]);
  // Granos de grava a lo largo del sendero.
  for (const pts of [down, across])
    for (let i = 0; i < pts.length - 2; i += 2) {
      const ax = pts[i],
        ay = pts[i + 1],
        dx = pts[i + 2] - ax,
        dy = pts[i + 3] - ay,
        len = Math.hypot(dx, dy) || 1,
        nx = -dy / len,
        ny = dx / len;
      for (let k = 0; k < 9; k++) {
        const t = rand(),
          off = (rand() - 0.5) * pw * 0.9;
        g.fillStyle = k % 3 ? 'rgba(150,145,120,.35)' : 'rgba(20,20,16,.45)';
        g.fillRect(ax + dx * t + nx * off, ay + dy * t + ny * off, 1.5 + rand() * 1.5, 1.5 + rand());
      }
    }
  // Plazuela adoquinada en anillos bajo la farola.
  g.fillStyle = 'rgba(6,12,8,.6)';
  disc(g, lx, ly, plaza + 9);
  g.fillStyle = '#4a4a44';
  disc(g, lx, ly, plaza);
  for (let r = 12; r < plaza - 6; r += 13) {
    const n = Math.max(6, Math.floor((TAU * r) / 17)),
      off = rand() * TAU;
    for (let i = 0; i < n; i++) {
      const a = off + (i * TAU) / n,
        v = 64 + Math.floor(rand() * 30);
      g.save();
      g.translate(lx + Math.cos(a) * r, ly + Math.sin(a) * r);
      g.rotate(a + Math.PI / 2);
      g.fillStyle = 'rgb(' + v + ',' + v + ',' + (v - 6) + ')';
      g.fillRect(-6.5, -5, 13, 10);
      g.fillStyle = 'rgba(255,255,240,.08)';
      g.fillRect(-6.5, -5, 13, 2);
      g.restore();
    }
  }
  g.strokeStyle = '#2b2b27';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(lx, ly, plaza - 2, 0, TAU);
  g.stroke();
  g.strokeStyle = 'rgba(220,220,200,.12)';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(lx, ly, plaza - 5, 0, TAU);
  g.stroke();
  // Bancos mirando a la farola, en el borde de la plazuela.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2 + (rand() - 0.5) * 0.2,
      r = plaza + 26;
    g.save();
    g.translate(lx + Math.cos(a) * r, ly + Math.sin(a) * r);
    g.rotate(a + Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,.45)';
    g.fillRect(-19, -4, 40, 15);
    g.fillStyle = '#20160f';
    g.fillRect(-18, -7, 3, 15);
    g.fillRect(15, -7, 3, 15);
    for (let k = 0; k < 3; k++) {
      g.fillStyle = k === 1 ? '#6a4a2e' : '#5a3d25';
      g.fillRect(-20, -7 + k * 4.5, 40, 3.4);
    }
    g.fillStyle = 'rgba(255,220,170,.14)';
    g.fillRect(-20, -7, 40, 1);
    g.restore();
  }
  // Parterres con flores apagadas por la noche.
  const flowers = ['#b0475a', '#c9a640', '#7a5ab0', '#d8d0c0'];
  for (let i = 0; i < 7; i++) {
    const side = i % 2,
      cx = side ? w - edge - 30 - rand() * w * 0.1 : edge + 30 + rand() * w * 0.1,
      cy = h * (0.08 + rand() * 0.84);
    blob(g, cx, cy, 34, 20, 'rgba(36,24,14,.75)', 'rgba(36,24,14,0)');
    for (let k = 0; k < 16; k++) {
      g.fillStyle = flowers[(i + k) % flowers.length];
      g.globalAlpha = 0.55 + rand() * 0.35;
      disc(g, cx + (rand() - 0.5) * 50, cy + (rand() - 0.5) * 24, 1.6 + rand() * 1.6);
    }
    g.globalAlpha = 1;
  }
  // Hojas caídas.
  const leaves = ['rgba(150,80,30,.55)', 'rgba(120,96,40,.5)', 'rgba(90,40,24,.55)'];
  for (let i = 0; i < Math.min(220, (w * h) / 6000); i++) {
    g.save();
    g.translate(rand() * w, rand() * h);
    g.rotate(rand() * TAU);
    g.fillStyle = leaves[i % 3];
    g.beginPath();
    g.ellipse(0, 0, 3 + rand() * 2.5, 1.4 + rand(), 0, 0, TAU);
    g.fill();
    g.restore();
  }
  // Charcos con reflejo frío.
  for (let i = 0; i < 5; i++) {
    const rx = 20 + rand() * 46;
    blob(
      g,
      edge + w * 0.08 + rand() * (w - edge * 2 - w * 0.16),
      rand() * h,
      rx,
      rx * (0.28 + rand() * 0.2),
      'rgba(140,190,230,.2)',
      'rgba(90,130,160,0)',
    );
  }
  // Setos en los bordes, con el canto hacia el césped abombado.
  for (const side of [0, 1]) {
    const x0 = side ? w - edge : 0,
      inner = side ? x0 : edge,
      dir = side ? -1 : 1;
    g.fillStyle = '#081509';
    g.fillRect(x0, 0, edge, h);
    // Sombra que el seto echa sobre el césped.
    const shade = g.createLinearGradient(inner, 0, inner + dir * 26, 0);
    shade.addColorStop(0, 'rgba(0,6,2,.55)');
    shade.addColorStop(1, 'rgba(0,6,2,0)');
    g.fillStyle = shade;
    g.fillRect(side ? inner - 26 : inner, 0, 26, h);
    // Matas de hoja en rejilla desordenada: sombra, cuerpo y brillo
    // arriba a la izquierda, como el resto de la luz del juego.
    const greens = ['#10301a', '#14381f', '#0d2916', '#173f22'];
    for (let y = -12; y < h + 16; y += 13)
      for (let k = 0; k < edge + 10; k += 15) {
        const cx = (side ? inner + 4 : inner - 4) - dir * (k + (rand() - 0.5) * 6),
          cy = y + (rand() - 0.5) * 7,
          r = 8 + rand() * 6;
        g.fillStyle = 'rgba(0,0,0,.35)';
        disc(g, cx + 2, cy + 4, r);
        g.fillStyle = greens[(rand() * greens.length) | 0];
        disc(g, cx, cy, r);
        g.fillStyle = 'rgba(120,180,110,.16)';
        disc(g, cx - r * 0.3, cy - r * 0.35, r * 0.5);
      }
    g.save();
    g.translate(x0, 0);
    specks(g, rand, edge, h, (edge * h) / 90, 'rgba(150,210,130,.16)', 2, 2);
    g.restore();
  }
  decorate(g, rand, bush, 6, 60, () => [
    rand() < 0.5 ? edge + 40 + rand() * w * 0.12 : w - edge - 40 - rand() * w * 0.12,
    rand() * h,
  ]);
}

/* ---------- El infierno ---------- */
/* Tinte de las rocas en el infierno: las del juego son gris azulado. */
export const HELL_ROCK = 'rgba(90,22,10,.55)';
export function hellGround(g: Ctx, w: number, h: number, rock?: Sprite) {
  const rand = seeded(w * 15485863 + h * 32452843 + 2),
    lx = w * 0.5,
    ly = h * 0.49,
    edge = w * 0.105,
    ring = Math.min(w, h) * 0.16;
  // Roca quemada.
  const base = g.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#1d0c09');
  base.addColorStop(0.5, '#2a120d');
  base.addColorStop(1, '#130706');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const grain = Math.min(9000, (w * h) / 110);
  specks(g, rand, w, h, grain * 0.45, 'rgba(0,0,0,.35)', 3, 2);
  specks(g, rand, w, h, grain * 0.3, 'rgba(110,50,30,.14)', 2, 2);
  specks(g, rand, w, h, grain * 0.25, 'rgba(160,150,140,.07)', 1, 1);
  // Manchas de quemado.
  for (let i = 0; i < 10; i++) {
    const r = 40 + rand() * 90;
    blob(
      g,
      edge + rand() * (w - edge * 2),
      rand() * h,
      r,
      r * (0.5 + rand() * 0.3),
      'rgba(0,0,0,.45)',
      'rgba(0,0,0,0)',
    );
  }
  // Losas de basalto: grietas oscuras sin brillo.
  g.strokeStyle = 'rgba(0,0,0,.55)';
  g.lineWidth = 1.5;
  for (let i = 0; i < Math.min(60, (w * h) / 26000); i++) {
    let px = edge + rand() * (w - edge * 2),
      py = rand() * h;
    g.beginPath();
    g.moveTo(px, py);
    for (let j = 0; j < 5; j++) {
      px += (rand() - 0.5) * 60;
      py += (rand() - 0.5) * 60;
      g.lineTo(px, py);
    }
    g.stroke();
  }
  // Grietas de brasa, tenues, con alguna rama.
  const crack = (sx: number, sy: number, steps: number, ang: number, depth: number) => {
    const pts = [sx, sy];
    let px = sx,
      py = sy,
      a = ang;
    for (let j = 0; j < steps; j++) {
      a += (rand() - 0.5) * 0.9;
      const len = 14 + rand() * 18;
      px += Math.cos(a) * len;
      py += Math.sin(a) * len;
      pts.push(px, py);
      if (depth < 1 && rand() < 0.18)
        crack(px, py, 3 + Math.floor(rand() * 3), a + (rand() < 0.5 ? 1 : -1), depth + 1);
    }
    strokeLayers(g, pts, [
      [7, 'rgba(255,60,10,.07)'],
      [3.5, 'rgba(255,90,20,.22)'],
      [1.2, 'rgba(255,190,110,.42)'],
    ]);
  };
  for (let i = 0; i < 14; i++) {
    const cx = edge + 20 + rand() * (w - edge * 2 - 40),
      cy = rand() * h;
    // Lejos del círculo de la farola, para que se lea limpio.
    if (Math.hypot(cx - lx, cy - ly) < ring * 1.3) continue;
    crack(cx, cy, 5 + Math.floor(rand() * 5), rand() * TAU, 0);
  }
  // Círculo de runas chamuscado bajo la farola.
  blob(g, lx, ly, ring * 1.25, ring * 1.25, 'rgba(0,0,0,.5)', 'rgba(0,0,0,0)');
  g.lineCap = 'round';
  for (const [rr, lw, col] of [
    [ring, 12, 'rgba(10,2,1,.7)'],
    [ring, 2.5, 'rgba(255,80,20,.38)'],
    [ring * 0.72, 6, 'rgba(10,2,1,.6)'],
    [ring * 0.72, 1.5, 'rgba(255,110,40,.3)'],
  ] as [number, number, string][]) {
    g.lineWidth = lw;
    g.strokeStyle = col;
    g.beginPath();
    g.arc(lx, ly, rr, 0, TAU);
    g.stroke();
  }
  const runes = Math.max(12, Math.round(ring / 7)),
    mid = ring * 0.86;
  for (let i = 0; i < runes; i++) {
    const a = (i * TAU) / runes;
    g.save();
    g.translate(lx + Math.cos(a) * mid, ly + Math.sin(a) * mid);
    g.rotate(a + Math.PI / 2);
    const strokes: number[] = [];
    for (let k = 0; k < 3; k++)
      strokes.push((rand() - 0.5) * 9, (rand() - 0.5) * 12, (rand() - 0.5) * 9, (rand() - 0.5) * 12);
    for (const [lw, col] of [
      [3.2, 'rgba(10,2,1,.8)'],
      [1.3, 'rgba(255,120,50,.6)'],
    ] as [number, string][]) {
      g.lineWidth = lw;
      g.strokeStyle = col;
      g.beginPath();
      for (let k = 0; k < strokes.length; k += 4) {
        g.moveTo(strokes[k], strokes[k + 1]);
        g.lineTo(strokes[k + 2], strokes[k + 3]);
      }
      g.stroke();
    }
    g.restore();
  }
  // Huesos y calaveras.
  for (let i = 0; i < 16; i++) {
    const bx = edge + 24 + rand() * (w - edge * 2 - 48),
      by = rand() * h;
    if (Math.hypot(bx - lx, by - ly) < ring * 1.15) continue;
    g.save();
    g.translate(bx, by);
    g.rotate(rand() * TAU);
    g.fillStyle = 'rgba(0,0,0,.4)';
    g.fillRect(-8, -1, 18, 4);
    if (i % 4 === 0) {
      g.fillStyle = '#bfb2a0';
      disc(g, 0, 0, 5.5);
      g.fillRect(-3.2, 3, 6.4, 3.5);
      g.fillStyle = '#1a0a06';
      disc(g, -2, -0.5, 1.5);
      disc(g, 2, -0.5, 1.5);
    } else {
      g.fillStyle = '#a89a88';
      g.fillRect(-7, -1, 14, 2.2);
      disc(g, -7.5, -1.4, 1.8);
      disc(g, -7.5, 1.4, 1.8);
      disc(g, 7.5, -1.4, 1.8);
      disc(g, 7.5, 1.4, 1.8);
    }
    g.restore();
  }
  // Ascuas sueltas.
  specks(g, rand, w, h, Math.min(220, (w * h) / 6000), 'rgba(255,120,40,.5)', 1, 1);
  specks(g, rand, w, h, Math.min(90, (w * h) / 15000), 'rgba(255,210,140,.6)', 0.5, 0.5);
  // Ríos de lava en los bordes, con orilla y luz que se derrama hacia dentro.
  for (const side of [0, 1]) {
    const x0 = side ? w - edge : 0,
      inner = side ? x0 : edge,
      dir = side ? -1 : 1;
    const spill = g.createLinearGradient(inner, 0, inner + dir * w * 0.09, 0);
    spill.addColorStop(0, 'rgba(255,80,20,.2)');
    spill.addColorStop(1, 'rgba(255,80,20,0)');
    g.fillStyle = spill;
    g.fillRect(side ? inner - w * 0.09 : inner, 0, w * 0.09, h);
    g.fillStyle = '#180503';
    g.fillRect(x0, 0, edge, h);
    g.save();
    g.translate(x0, 0);
    specks(g, rand, edge, h, (edge * h) / 60, 'rgba(0,0,0,.5)', 3, 2);
    specks(g, rand, edge, h, (edge * h) / 260, 'rgba(255,110,40,.45)', 1, 1);
    g.restore();
    // El río va por la mitad exterior: la orilla de costra queda
    // entre la lava y la arena, y se lee como suelo pisable.
    const ph = rand() * TAU,
      pts: number[] = [],
      mid = side ? 0.64 : 0.36;
    for (let y = -30; y <= h + 30; y += 12) pts.push(x0 + edge * (mid + Math.sin(y * 0.011 + ph) * 0.09), y);
    strokeLayers(g, pts, [
      [edge * 0.7, '#2a0905'],
      [edge * 0.52, '#7d1806'],
      [edge * 0.38, '#d4400c'],
      [edge * 0.2, '#ff8a26'],
      [edge * 0.06, 'rgba(255,230,160,.75)'],
    ]);
    // Costras flotando.
    for (let k = 0; k < h / 60; k++) {
      const i = Math.floor(rand() * (pts.length / 2)) * 2,
        cx = pts[i] + (rand() - 0.5) * edge * 0.3,
        cy = pts[i + 1];
      g.fillStyle = 'rgba(40,10,5,.85)';
      g.beginPath();
      g.ellipse(cx, cy, 4 + rand() * edge * 0.09, 3 + rand() * 5, rand() * TAU, 0, TAU);
      g.fill();
    }
    // Orilla: roca oscura con canto encendido del lado de la lava.
    for (let y = -10; y < h + 20; y += 13) {
      const r = 7 + rand() * 6,
        cx = inner + dir * (r * 0.3);
      g.fillStyle = '#120403';
      disc(g, cx, y, r);
      g.fillStyle = 'rgba(255,100,30,.28)';
      disc(g, cx - dir * r * 0.35, y, r * 0.45);
    }
  }
  decorate(g, rand, rock, 6, 50, () => [
    rand() < 0.5 ? edge + 40 + rand() * w * 0.12 : w - edge - 40 - rand() * w * 0.12,
    rand() * h,
  ]);
}
