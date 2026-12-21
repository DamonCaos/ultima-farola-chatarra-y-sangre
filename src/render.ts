import { tickGamepad } from './gamepad';
import { OPTS } from './settings';
import { decayShake, depthScale, shakeOffset, spriteScale } from './anim';
import { inView, updateCamera } from './camera';
import { fxOn } from './fxbus';
import { PW, obs, th } from './classic';
import { circle, drawEncounter, drawWeather, hint } from './core';
import { logEvent } from './diag';
import {
  drawLampFloor,
  drawLampGlow,
  drawLampSigns,
  lampSpec,
  home,
  loc,
  logScreen,
  paintRogue,
  renderHUD,
} from './expedition';
import { BOSS_NAMES } from './campaign';
import { update } from './loop';
import { tickMusic } from './music';
import {
  CORPSE_TIME,
  IMG,
  bodySpec,
  drawSpec,
  layerTransform,
  play,
  playerMuzzle,
  screen,
  tinted,
  zombieSpec,
} from './sprites';
import { HELL_ROCK } from './scenery';
import { BOSS_RING, bossBarInfo, drawBossAir, drawBossCard, drawBossGround, drawBossSky } from './bosses';
import type { ActorSpec } from './sprites';
import { G, R, S, TAU, db, hud, useLayer, x, xo, xu } from './state';
import type { Zombie } from './types';

/* ===== Legibilidad: qué es cada zombi, qué amenaza y qué toca aprender ===== */
export const KIND: Record<string, { c: string; w: number }> = {
  fast: { c: '#ffd23b', w: 2.5 },
  brute: { c: '#b388ff', w: 4 },
  spit: { c: '#69f06e', w: 2.5 },
  sapper: { c: '#ff5a3c', w: 3 },
  boss: { c: '#ff3b30', w: 5 },
  dimmer: { c: '#7f8fff', w: 3 },
};
/* Radio de la gota del escupidor: 4 en reposo, 8 justo antes de
   escupir. Con tope duro: si sc llegara negativo (el bug de la
   mancha verde creciente), el radio no pasa de 8. */
export function spitMarkerRadius(sc: number | undefined) {
  const s = sc ?? 1;
  return 4 + Math.min(4, Math.max(0, (0.45 - s) * 9));
}
export function kindMarker(z: Zombie, part: 'ring' | 'icon') {
  const k = (z.boss || 0) >= 2 ? { c: BOSS_RING[z.boss!], w: 5 } : KIND[z.kind];
  if (!k && !z.spit) return;
  x.save();
  if (k && part === 'ring') {
    // Anillo a los pies: los sprites pixel van de pie, el círculo
    // marca dónde pisa cada amenaza sin cruzarle el cuerpo.
    const rr = z.r + 4 + (z.kind === 'sapper' ? Math.sin(G.now * 9) * 1.5 : 0),
      fy = z.y + z.r * 0.95;
    x.strokeStyle = 'rgba(2,5,12,.72)';
    x.lineWidth = k.w + 3;
    x.beginPath();
    x.ellipse(z.x, fy, rr, rr * 0.42, 0, 0, TAU);
    x.stroke();
    x.globalAlpha = z.kind === 'sapper' ? 0.65 + 0.35 * Math.sin(G.now * 9) : 0.95;
    x.strokeStyle = k.c;
    x.lineWidth = k.w;
    x.shadowColor = k.c;
    x.shadowBlur = z.kind === 'boss' || z.kind === 'dimmer' ? 10 : 5;
    x.beginPath();
    x.ellipse(z.x, fy, rr, rr * 0.42, 0, 0, TAU);
    x.stroke();
    x.shadowBlur = 0;
    x.globalAlpha = 1;
  }
  // Iconos sobre la cabeza: en la capa de efectos, encima de todo,
  // para que ningún zombi de delante los tape.
  if (part === 'ring') {
    x.restore();
    return;
  }
  const iy = z.y + z.r * 0.95 - z.r * 4.5 * spriteScale(z.y) - 12; // sobre la cabeza, con la escala de profundidad
  if (z.kind === 'fast') {
    // galones hacia ti: viene rápido
    const a = Math.atan2(G.p.y - z.y, G.p.x - z.x);
    x.translate(z.x, iy);
    x.rotate(a);
    x.strokeStyle = '#ffd23b';
    x.lineWidth = 2.5;
    x.lineCap = 'round';
    for (const o of [-5, 1]) {
      x.beginPath();
      x.moveTo(o, -5);
      x.lineTo(o + 5, 0);
      x.lineTo(o, 5);
      x.stroke();
    }
  } else if (z.kind === 'brute') {
    // barra de vida: lo que queda por tumbar
    const w = 40;
    x.fillStyle = 'rgba(2,5,12,.82)';
    x.fillRect(z.x - w / 2 - 1, iy - 4, w + 2, 8);
    x.fillStyle = '#5e3a99';
    x.fillRect(z.x - w / 2, iy - 3, w, 6);
    x.fillStyle = '#c4a6ff';
    x.fillRect(z.x - w / 2, iy - 3, w * Math.max(0, z.hp / (z.max || z.hp)), 6);
    x.fillStyle = 'rgba(255,255,255,.35)';
    x.fillRect(z.x - w / 2, iy - 3, w * Math.max(0, z.hp / (z.max || z.hp)), 2);
  } else if (z.kind === 'sapper') {
    // aviso: va a por el poste
    x.fillStyle = '#ff5a3c';
    x.beginPath();
    x.moveTo(z.x, iy - 9);
    x.lineTo(z.x + 9, iy + 6);
    x.lineTo(z.x - 9, iy + 6);
    x.closePath();
    x.fill();
    x.fillStyle = '#fff';
    x.font = '900 11px system-ui';
    x.textAlign = 'center';
    x.fillText('!', z.x, iy + 4);
  } else if (z.kind === 'dimmer') {
    // luna índigo; si canaliza, haz hacia la farola
    if (z.channel) {
      const l = loc();
      x.save();
      x.globalAlpha = 0.35 + 0.25 * Math.sin(G.now * 10);
      x.strokeStyle = '#7f8fff';
      x.lineWidth = 2;
      x.setLineDash([6, 8]);
      x.beginPath();
      x.moveTo(z.x, z.y);
      x.lineTo(l.x, l.y - 78);
      x.stroke();
      x.setLineDash([]);
      x.restore();
    }
    x.fillStyle = '#aebaff';
    x.beginPath();
    x.arc(z.x, iy + 1, 7, 0, TAU);
    x.fill();
    x.fillStyle = '#141a2e';
    x.beginPath();
    x.arc(z.x + 3.5, iy - 1, 6, 0, TAU);
    x.fill();
  } else if (z.kind === 'boss') {
    // corona de púas girando, más rápida y caliente en furia
    if (z.bossState === 'exposed') {
      x.font = '900 12px system-ui';
      x.textAlign = 'center';
      x.fillStyle = '#ffd23b';
      x.shadowColor = '#ffd23b';
      x.shadowBlur = 8;
      x.fillText('¡EXPUESTO!', z.x, iy - 4);
      x.shadowBlur = 0;
    } else if (z.bossState === 'windup' || z.bossState === 'roar') {
      x.font = '900 20px system-ui';
      x.textAlign = 'center';
      x.fillStyle = '#ff4a3d';
      x.shadowColor = '#ff4a3d';
      x.shadowBlur = 10;
      x.fillText('!', z.x, iy - 2);
      x.shadowBlur = 0;
    }
    x.translate(z.x, z.y + z.r * 0.95);
    x.scale(1, 0.42);
    x.rotate(G.now * (z.enraged ? 2.6 : 1.2));
    x.fillStyle = z.enraged ? '#ff6a2a' : '#ff3b30';
    x.globalAlpha = 0.85;
    for (let i = 0; i < 8; i++) {
      x.rotate(TAU / 8);
      x.beginPath();
      x.moveTo(z.r + 7, -5);
      x.lineTo(z.r + 16, 0);
      x.lineTo(z.r + 7, 5);
      x.closePath();
      x.fill();
    }
    x.globalAlpha = 1;
  }
  if (z.spit) {
    // gota verde; crece justo antes de escupir, con tope
    const r = spitMarkerRadius(z.sc),
      dx = z.kind === 'spit' ? 0 : 13;
    x.fillStyle = '#69f06e';
    x.beginPath();
    x.arc(z.x + dx, iy + 2, r, 0, TAU);
    x.fill();
    x.beginPath();
    x.moveTo(z.x + dx - r * 0.7, iy + 1);
    x.lineTo(z.x + dx, iy - r - 4);
    x.lineTo(z.x + dx + r * 0.7, iy + 1);
    x.closePath();
    x.fill();
  }
  x.restore();
}
export function teachWave() {
  if (G.wave === 1) {
    if (G.runR)
      hint('scrap', 'La luz es tu vida', 'Recoge chatarra para recargar la luz y mejorar tus habilidades.');
    else if (G.lamp)
      hint(
        'fuse',
        'El fusible',
        'Sigue el indicador azul, recoge el fusible y tráelo a la farola para encenderla.',
      );
    hint(
      'move',
      'Muévete y dispara solo',
      'Muévete con el dedo o con WASD. Tu arma dispara sola al zombi más cercano: tu trabajo es posicionarte y esquivar.',
    );
    if (!G.runR && !G.lamp)
      hint(
        'dash',
        'Esquiva',
        'Pulsa ⚡ o Espacio para esquivar. Si esquivas rozando a un zombi, es esquiva perfecta y tiene premio.',
      );
  }
  if (G.wave === 2) {
    if (G.runR && G.runR.kit === 'coil')
      hint('kit', 'Bobina', 'Cada esquiva carga la farola. Al llenarla, descarga rayos sobre la horda.');
    else {
      hint(
        'dash',
        'Esquiva',
        'Pulsa ⚡ o Espacio para esquivar. Si esquivas rozando a un zombi, es esquiva perfecta y tiene premio.',
      );
      if (G.runR && G.runR.kit === 'marks')
        hint(
          'kit',
          'Piromante',
          'Tus críticos marcan al zombi: el marcado explota al morir y daña a los de alrededor.',
        );
      if (G.runR && G.runR.kit === 'drone')
        hint('kit', 'Chatarrero', 'Tu dron recoge la chatarra por ti y entra en sobrecarga con ella.');
      if (G.runR && G.runR.kit === 'keeper')
        hint(
          'kit',
          'Farolero',
          'Tu luz llega más lejos que la de nadie. Esquiva junto a los zombis para alimentar la farola.',
        );
    }
  }
}
/* Texto con contorno oscuro: se lee sobre la luz de la farola y
   sobre el asfalto sin depender del color de fondo. */
export function outlinedText(t: string, X: number, Y: number, fill: string, font: string, w: number = 3.5) {
  x.font = font;
  x.textAlign = 'center';
  x.lineJoin = 'round';
  x.lineWidth = w;
  x.strokeStyle = 'rgba(2,5,12,.85)';
  x.strokeText(t, X, Y);
  x.fillStyle = fill;
  x.fillText(t, X, Y);
}
/* Escala de entrada con rebote corto: el texto aparece un pelo
   grande y se asienta en ~0,15 s. age = segundos desde que salió. */
export function popScale(age: number) {
  const k = Math.max(0, 1 - age / 0.16);
  return 1 + 0.42 * k * k;
}
/* Powerups: se dibujaban antes de la capa de noche (quedaban
   apagados) y debajo de la chatarra, que a menudo cae en el mismo
   sitio. Ahora brillan por encima y la etiqueta no se sale del borde. */
export function drawPowerups() {
  for (const d of G.D) {
    const [n, col] = PW[d.k];
    const pr = 11 + Math.sin(G.now * 6) * 2;
    x.save();
    x.globalCompositeOperation = 'lighter';
    const halo = x.createRadialGradient(d.x, d.y, 0, d.x, d.y, 34);
    halo.addColorStop(0, col + '88');
    halo.addColorStop(1, col + '00');
    circle(x, d.x, d.y, 34, halo);
    x.restore();
    x.shadowBlur = 16;
    x.shadowColor = col;
    circle(x, d.x, d.y, pr, col);
    x.shadowBlur = 0;
    circle(x, d.x - 3, d.y - 3, pr * 0.38, '#ffffffcc');
    x.strokeStyle = col;
    x.globalAlpha = 0.55 + 0.35 * Math.sin(G.now * 6);
    x.lineWidth = 1.5;
    x.beginPath();
    x.arc(d.x, d.y, pr + 6, 0, TAU);
    x.stroke();
    x.globalAlpha = 1;
    x.font = '700 12px system-ui';
    const tw = x.measureText(n).width / 2 + 6;
    outlinedText(
      n,
      Math.max(G.view.x + tw, Math.min(G.view.x + G.VW - tw, d.x)),
      d.y - 24,
      '#fff',
      '700 12px system-ui',
    );
  }
}
export function drawOverlays() {
  // Capa de pantalla: lo que está en el mundo se pasa a la ventana.
  const vx = G.view.x,
    vy = G.view.y;
  const edgeX = (wx: number) => Math.max(20, Math.min(G.VW - 20, wx - vx)),
    edgeY = (wy: number) => Math.max(76, Math.min(G.VH - 20, wy - vy));
  // La farola fuera de la vista: flecha ámbar en el borde que apunta
  // hacia ella (el mapa ya es más grande que la pantalla).
  if (G.lamp) {
    const l = loc();
    if (!inView(l.x, l.y - 30, -16)) {
      const cx = edgeX(l.x),
        cy = edgeY(l.y),
        a = Math.atan2(l.y - (vy + cy), l.x - (vx + cx));
      x.save();
      x.globalAlpha = 0.82;
      circle(x, cx, cy, 15, 'rgba(10,16,30,.85)');
      x.strokeStyle = '#ffca76';
      x.lineWidth = 2;
      x.beginPath();
      x.arc(cx, cy, 15, 0, TAU);
      x.stroke();
      x.translate(cx, cy);
      x.rotate(a);
      x.fillStyle = '#ffca76';
      x.beginPath();
      x.moveTo(9, 0);
      x.lineTo(-5, -7);
      x.lineTo(-2, 0);
      x.lineTo(-5, 7);
      x.closePath();
      x.fill();
      x.restore();
    }
  }
  // Amenaza a la farola fuera de la vista: indicador en el borde.
  for (const z of G.Z) {
    const threat = z.sapper || z.kind === 'dimmer';
    if (!threat || inView(z.x, z.y, 10)) continue;
    const cx = edgeX(z.x),
      cy = edgeY(z.y);
    x.save();
    x.globalAlpha = 0.7 + 0.3 * Math.sin(G.now * 9);
    circle(x, cx, cy, 13, z.kind === 'dimmer' ? '#7f8fff' : '#ff5a3c');
    x.fillStyle = '#fff';
    x.font = '900 14px system-ui';
    x.textAlign = 'center';
    x.fillText(z.kind === 'dimmer' ? '☾' : '!', cx, cy + 5);
    x.restore();
  }
  // La bomba fuera de la vista: indicador rojo con la cuenta atrás.
  const bomb = G.runR?.bomb;
  if (bomb && !inView(bomb.x, bomb.y, 10)) {
    const cx = edgeX(bomb.x),
      cy = edgeY(bomb.y);
    x.save();
    x.globalAlpha = 0.78 + 0.22 * Math.sin(G.now * 9);
    circle(x, cx, cy, 16, '#8f1d12');
    x.strokeStyle = '#ff8a5c';
    x.lineWidth = 2;
    x.beginPath();
    x.arc(cx, cy, 16, 0, TAU);
    x.stroke();
    x.fillStyle = '#fff';
    x.font = '900 12px system-ui';
    x.textAlign = 'center';
    x.fillText('💣' + Math.max(0, Math.ceil(bomb.t)), cx, cy + 4);
    x.restore();
  }
  if (G.fx.flank) {
    x.save();
    x.globalAlpha = 0.55 + 0.45 * Math.sin(G.now * 12);
    x.fillStyle = '#ff5a3c';
    const cx = G.VW / 2,
      cy = G.VH / 2;
    for (const [tx, ty, a] of [
      [cx, 26, Math.PI / 2],
      [cx, G.VH - 26, -Math.PI / 2],
      [22, cy, 0],
      [G.VW - 22, cy, Math.PI],
    ]) {
      x.save();
      x.translate(tx, ty);
      x.rotate(a);
      x.beginPath();
      x.moveTo(12, 0);
      x.lineTo(-8, -10);
      x.lineTo(-8, 10);
      x.closePath();
      x.fill();
      x.restore();
    }
    x.restore();
  }
  // Recarga de esquiva alrededor del jugador.
  if (G.fx.dcd > 0) {
    x.save();
    x.strokeStyle = '#9fd0ffb8';
    x.lineWidth = 3;
    x.beginPath();
    x.arc(
      G.p.x - vx,
      G.p.y - vy,
      21,
      -Math.PI / 2,
      -Math.PI / 2 + TAU * Math.max(0, 1 - G.fx.dcd / (G.fx.dmax || 3)),
    );
    x.stroke();
    x.restore();
  }
  // Vida baja: viñeta roja que respira.
  const ratio = G.p.hp / G.p.max;
  if (ratio < 0.3) {
    const a = (0.3 - ratio) * 1.5 * (0.72 + 0.28 * Math.sin(G.now * 6));
    const g = x.createRadialGradient(
      G.VW / 2,
      G.VH / 2,
      Math.min(G.VW, G.VH) * 0.34,
      G.VW / 2,
      G.VH / 2,
      Math.max(G.VW, G.VH) * 0.72,
    );
    g.addColorStop(0, 'rgba(200,20,20,0)');
    g.addColorStop(1, 'rgba(200,20,20,' + a + ')');
    x.fillStyle = g;
    x.fillRect(0, 0, G.VW, G.VH);
  }
}
/* Fundido desde negro al empezar partida, por reloj real: así sigue
   aunque el primer aviso emergente congele el tiempo de juego. */
let fadeStart = -1;
export function fadeFromBlack() {
  fadeStart = typeof performance !== 'undefined' ? performance.now() : -1;
}
function drawFade() {
  if (fadeStart < 0) return;
  const a = 1 - (performance.now() - fadeStart) / 520;
  if (a <= 0) {
    fadeStart = -1;
    return;
  }
  x.fillStyle = 'rgba(4,7,14,' + a * a + ')';
  x.fillRect(0, 0, G.VW, G.VH);
}
let vigCache: { w: number; h: number; g: CanvasGradient } | null = null;
/* Dónde acaba el HUD (px CSS): la barra del jefe va debajo. En un móvil
   estrecho el HUD baja de fila y el objetivo («CAPATAZ EN FURIA…»)
   tapaba el nombre y la barra. Se mide cuando el HUD cambia de tamaño
   (ResizeObserver), no en cada fotograma. Sin él (Node), la altura de
   siempre. */
let hudBottom = 0;
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    let b = 0;
    for (let i = 0; i < hud.children.length; i++)
      b = Math.max(b, hud.children[i].getBoundingClientRect().bottom);
    hudBottom = b;
  }).observe(hud);
}
/* Borde de arriba de la barra del jefe (px de capa): 104 como siempre o,
   si el HUD baja más, justo debajo, con sitio para el nombre. */
export function bossBarTop() {
  return Math.max(104, Math.ceil(hudBottom / G.zoom) + 18);
}
function vignette() {
  if (vigCache && vigCache.w === G.VW && vigCache.h === G.VH) return vigCache.g;
  const g = x.createRadialGradient(
    G.VW / 2,
    G.VH / 2,
    Math.min(G.VW, G.VH) * 0.42,
    G.VW / 2,
    G.VH / 2,
    Math.max(G.VW, G.VH) * 0.78,
  );
  g.addColorStop(0, 'rgba(2,4,10,0)');
  g.addColorStop(0.72, 'rgba(2,4,10,.14)');
  g.addColorStop(1, 'rgba(1,2,7,.52)');
  vigCache = { w: G.VW, h: G.VH, g };
  return g;
}
/* Caja, arbusto o roca del escenario como actor ordenado por y. */
export function obsSpec(o: { x: number; y: number; r: number }): ActorSpec | null {
  const raw = [IMG.crate, IMG.bush, IMG.rock][th()];
  if (!raw.width) return null;
  const m = th() === 2 ? tinted(raw, HELL_ROCK) : raw;
  const k = o.r / 24,
    h = 66 * k * depthScale(o.y - G.cam.y, G.VH),
    w = (h * m.width) / m.height;
  return {
    img: m,
    pixel: false,
    x: o.x,
    y: o.y + h / 2 - 4 * k,
    w,
    h,
    rot: 0,
    sx: 1,
    sy: 1,
    alpha: 1,
    depth: o.y + o.r,
    pre: [
      {
        t: 'ellipse',
        x: o.x + 5 * k,
        y: o.y + 24 * k,
        rx: Math.max(24 * k, w * 0.42),
        ry: 10 * k,
        c: 0,
        a: 0.48,
      },
    ],
    post: [
      {
        t: 'ellipse',
        x: o.x - 6 * k,
        y: o.y - 16 * k,
        rx: 17 * k,
        ry: 8 * k,
        c: 0xffd696,
        a: 0.1,
        rot: -0.5,
      },
    ],
  };
}
/* Dibuja en coordenadas de pantalla dentro de la pasada del mundo. */
function inScreen(fn: () => void) {
  x.save();
  x.translate(G.view.x, G.view.y);
  fn();
  x.restore();
}
export function draw(dt: number) {
  // Cámara: sigue al jugador; la sacudida se suma solo a la vista.
  updateCamera(dt);
  G.view.x = G.cam.x;
  G.view.y = G.cam.y;
  if (G.shake > 0 && OPTS.shake > 0) {
    const o = shakeOffset(G.now, G.shake * OPTS.shake);
    G.view.x += o.x;
    G.view.y += o.y;
  }
  if (G.shake > 0) G.shake = decayShake(G.shake, dt);
  const phaser = G.engine === 'phaser';
  layerTransform();
  // Capa de suelo. Con Phaser es una textura transparente sobre la
  // imagen del suelo del mundo; sin Phaser, el mismo canvas de todo.
  useLayer('under');
  if (phaser) x.clearRect(0, 0, G.VW, G.VH);
  x.save();
  x.translate(-G.view.x, -G.view.y);
  if (!phaser) x.drawImage(S, 0, 0, G.W, G.H);
  drawLampFloor();
  for (const q of G.fx.acid || []) circle(x, q.x, q.y, 7, '#9dff3b');
  for (const z of G.Z)
    if (z.rush > 0.6) {
      x.strokeStyle = '#ff3b30';
      x.lineWidth = 4;
      x.setLineDash([10, 8]);
      x.beginPath();
      x.moveTo(z.x, z.y);
      x.lineTo(G.p.x, G.p.y);
      x.stroke();
      x.setLineDash([]);
    }
  // Furia del Capataz: carril rojo de la carga telegrafiada (la
  // dirección se bloquea al final del aviso) y anillo del rugido.
  for (const z of G.Z)
    if (z.boss && z.bossState === 'windup') {
      const a = z.chargeA || 0,
        len = 300,
        w = z.r * 2,
        pulse = 0.16 + 0.1 * Math.sin(G.now * 16);
      x.save();
      x.translate(z.x, z.y);
      x.rotate(a);
      x.fillStyle = 'rgba(255,58,40,' + pulse + ')';
      x.fillRect(0, -w / 2, len, w);
      x.strokeStyle = 'rgba(255,90,60,.85)';
      x.lineWidth = 2;
      x.setLineDash([12, 8]);
      x.strokeRect(0, -w / 2, len, w);
      x.setLineDash([]);
      x.fillStyle = '#ff6a4d';
      x.beginPath();
      x.moveTo(len + 16, 0);
      x.lineTo(len - 8, -13);
      x.lineTo(len - 8, 13);
      x.closePath();
      x.fill();
      x.restore();
    } else if (z.boss && z.bossState === 'roar') {
      const k = Math.min(1, Math.max(0, 1 - Math.max(0, (z.bossT || 0) / 0.95)));
      x.save();
      x.globalAlpha = 0.75 * (1 - k) + 0.2;
      x.strokeStyle = '#ff8a5c';
      x.lineWidth = 4;
      x.beginPath();
      x.ellipse(z.x, z.y + z.r * 0.6, 40 + k * 190, (40 + k * 190) * 0.45, 0, 0, TAU);
      x.stroke();
      x.restore();
    }
  // Avisos y charcos de los jefes de acto (bosses.ts).
  drawBossGround();
  // Anillos de tipo a los pies: a ras de suelo, bajo los actores.
  for (const z of G.Z) kindMarker(z, 'ring');
  // Los powerups se pintan más abajo, por encima de la noche y de la chatarra.
  // Arena 2.5D: actores ordenados por la y de los pies; quien está
  // delante tapa a quien está detrás. Los abatidos van por debajo de
  // vivos y obstáculos (profundidad negativa en zombieSpec).
  const actors: ActorSpec[] = [];
  const add = (s: ActorSpec | null) => s && actors.push(s);
  // Con Phaser escuchando, los abatidos los anima phaserfx.ts con tweens.
  if (!fxOn()) for (const c of G.dead) add(zombieSpec(c.z, '', c.t));
  for (const o of obs()) add(obsSpec(o));
  add(lampSpec());
  for (const z of G.Z)
    add(
      zombieSpec(
        z,
        G.fx.hielo > 0
          ? 'rgba(140,220,255,.35)'
          : z.boss === 1 && z.bossState === 'exposed'
            ? 'rgba(255,196,80,.38)'
            : z.boss === 1 && z.enraged
              ? 'rgba(255,45,30,.36)'
              : z.kind === 'sapper'
                ? 'rgba(253,104,57,.45)'
                : '',
      ),
    );
  if (G.fx.clon > 0)
    for (const k of [-60, 60]) add(bodySpec({ x: G.p.x + k, y: G.p.y }, G.p.va ?? G.p.a, 14, 0.6));
  add(bodySpec(G.p, G.p.a, G.fx.gigante > 0 ? 38 : 15, G.fx.inv > 0 && Math.sin(G.now * 30) > 0 ? 0.55 : 1));
  actors.sort((a, b) => a.depth - b.depth);
  // Capa de efectos y luz: con Phaser, los actores son sprites entre
  // las dos capas (engine.ts); sin Phaser se pintan aquí, en orden.
  if (phaser) {
    G.actors = actors;
    x.restore();
    useLayer('over');
    x.clearRect(0, 0, G.VW, G.VH);
    x.save();
    x.translate(-G.view.x, -G.view.y);
  } else for (const a of actors) drawSpec(x, a);
  for (const c of G.dead) c.t += dt;
  G.dead = G.dead.filter((c) => c.t < CORPSE_TIME);
  if (G.fx.laser > 0) {
    const a = G.now * 3.5,
      L = G.W + G.H;
    x.lineWidth = 14;
    x.strokeStyle = '#ff202088';
    x.beginPath();
    x.moveTo(G.p.x - Math.cos(a) * L, G.p.y - Math.sin(a) * L);
    x.lineTo(G.p.x + Math.cos(a) * L, G.p.y + Math.sin(a) * L);
    x.stroke();
    x.lineWidth = 4;
    x.strokeStyle = '#fff';
    x.stroke();
  }
  if (G.fx.trail)
    for (const tr of G.fx.trail) {
      x.globalAlpha = Math.max(0, tr.t * 1.6);
      circle(x, tr.x, tr.y, 5 + tr.t * 24, '#9fd0ff');
    }
  const g = x.createRadialGradient(
    G.p.x,
    G.p.y,
    40,
    G.p.x,
    G.p.y,
    Math.max(260, Math.min(G.VW, G.VH) * 0.68),
  );
  g.addColorStop(0, '#ffd27a14');
  g.addColorStop(0.55, '#0a122600');
  g.addColorStop(0.82, G.lamp ? '#04081266' : '#04060eb8');
  g.addColorStop(1, G.lamp ? '#02050dcc' : '#02040af2');
  x.fillStyle = g;
  x.fillRect(G.view.x - 20, G.view.y - 20, G.VW + 40, G.VH + 40);
  inScreen(() => {
    x.fillStyle = vignette();
    x.fillRect(-20, -20, G.VW + 40, G.VH + 40);
  });
  drawBossSky('dark');
  x.globalCompositeOperation = 'lighter';
  drawLampGlow();
  drawBossSky('light');
  const muz = playerMuzzle(G.fx.gigante > 0 ? 38 : 15); // Linterna con bordes difuminados: cuñas apiladas de anchura
  // creciente (el centro suma más luz que los bordes) y caída suave
  // con la distancia. Antes era una sola cuña de bordes duros.
  const cone = x.createRadialGradient(muz.x, muz.y, 6, muz.x, muz.y, 280);
  cone.addColorStop(0, 'rgba(255,233,176,.034)');
  cone.addColorStop(0.45, 'rgba(255,233,176,.019)');
  cone.addColorStop(1, 'rgba(255,233,176,0)');
  x.fillStyle = cone;
  for (let i = 0; i < 10; i++) {
    const half = 0.1 + i * 0.042;
    x.beginPath();
    x.moveTo(muz.x, muz.y);
    x.arc(muz.x, muz.y, 280, muz.va - half, muz.va + half);
    x.closePath();
    x.fill();
  }
  if (G.p.cd > G.p.rate * 0.7) {
    // El cañón dibujado va sobre la línea de tiro: el fogonazo, también.
    const va = muz.va,
      mx = muz.x + Math.cos(va) * 6,
      my = muz.y + Math.sin(va) * 6;
    const mg = x.createRadialGradient(mx, my, 0, mx, my, 20);
    mg.addColorStop(0, 'rgba(255,246,214,.95)');
    mg.addColorStop(0.4, 'rgba(255,177,59,.55)');
    mg.addColorStop(1, 'rgba(255,177,59,0)');
    circle(x, mx, my, 20, mg);
    x.save();
    x.translate(mx, my);
    x.rotate(va);
    x.fillStyle = '#fff3cf';
    x.beginPath();
    x.moveTo(13, 0);
    x.lineTo(0, -4);
    x.lineTo(-7, 0);
    x.lineTo(0, 4);
    x.closePath();
    x.fill();
    x.restore();
  }
  for (const b of G.B) {
    // Las del soldado vuelan a la altura del cañón y no se ven hasta
    // salir de la boca del arma; la estela no pasa de ella.
    let t1 = 0.04,
      t2 = 0.028;
    if (b.mx !== undefined && b.my !== undefined) {
      const sp = Math.hypot(b.vx, b.vy) || 1,
        along = ((b.x - b.mx) * b.vx + (b.y - b.my) * b.vy) / sp;
      if (along <= 0) continue;
      t1 = Math.min(t1, along / sp);
      t2 = Math.min(t2, along / sp);
    }
    const bx = b.x,
      by = b.y - (b.hz || 0);
    x.lineCap = 'round';
    x.strokeStyle = b.boom ? '#ff6a2a55' : '#ffe7a044';
    x.lineWidth = b.boom ? 9 : 6;
    x.beginPath();
    x.moveTo(bx, by);
    x.lineTo(bx - b.vx * t1, by - b.vy * t1);
    x.stroke();
    x.strokeStyle = b.boom ? '#ff8a3c' : '#fff0bc';
    x.lineWidth = b.boom ? 4.5 : 2.4;
    x.beginPath();
    x.moveTo(bx, by);
    x.lineTo(bx - b.vx * t2, by - b.vy * t2);
    x.stroke();
  }
  x.globalCompositeOperation = 'source-over';
  drawLampSigns();
  drawBossAir();
  if (G.fx.sierra > 0)
    for (let i = 0; i < 3; i++) {
      const a = G.now * 5 + (i * TAU) / 3,
        X = G.p.x + Math.cos(a) * 55,
        Y = G.p.y + Math.sin(a) * 55;
      x.fillStyle = '#dfe6ff';
      x.beginPath();
      for (let j = 0; j < 16; j++) {
        const q = (j * TAU) / 16 + G.now * 20,
          r = j % 2 ? 8 : 14;
        x.lineTo(X + Math.cos(q) * r, Y + Math.sin(q) * r);
      }
      x.fill();
      circle(x, X, Y, 3, '#555');
    }
  if (G.fx.trail) G.fx.trail = G.fx.trail.filter((tr) => (tr.t -= dt) > 0);
  // Partículas como estelas a lo largo de su velocidad (con caída por
  // gravedad y rozamiento independientes del framerate); las lentas,
  // gota redonda. Antes eran puntos redondos iguales.
  x.lineCap = 'round';
  const drag = Math.pow(0.92, dt * 60);
  for (const f of G.F) {
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.vx *= drag;
    f.vy = f.vy * drag + 140 * dt;
    f.t -= dt;
    const life = Math.max(0, f.t),
      sz = 1.1 + 2.3 * life;
    x.globalAlpha = Math.max(0, Math.min(1, f.t * 2.6));
    const sp = Math.hypot(f.vx, f.vy);
    if (sp > 45) {
      x.strokeStyle = f.col;
      x.lineWidth = sz;
      x.beginPath();
      x.moveTo(f.x, f.y);
      x.lineTo(f.x - f.vx * 0.022, f.y - f.vy * 0.022);
      x.stroke();
    } else circle(x, f.x, f.y, sz * 0.6, f.col);
  }
  x.globalAlpha = 1;
  G.F = G.F.filter((f) => f.t > 0);
  if (G.fx.hielo > 0)
    inScreen(() => {
      x.fillStyle = '#6fd8ff22';
      x.fillRect(0, 0, G.VW, G.VH);
    });
  if (G.fx.agujero > 0) {
    const h = G.fx.hole;
    circle(x, h.x, h.y, 60, '#9b5cff44');
    circle(x, h.x, h.y, 24 + Math.sin(G.now * 12) * 4, '#05020c');
  }
  if (G.fx.dios > 0) {
    x.strokeStyle = `hsl(${(G.now * 400) % 360},100%,60%)`;
    x.lineWidth = 6;
    x.beginPath();
    x.arc(G.p.x, G.p.y, 32, 0, TAU);
    x.stroke();
  }
  if (G.fx.escudo > 0) {
    x.strokeStyle = '#4d8dff';
    x.lineWidth = 4;
    x.beginPath();
    x.arc(G.p.x, G.p.y, 26, 0, TAU);
    x.stroke();
  }
  if (G.fx.torreta > 0) {
    circle(x, G.fx.pos.x, G.fx.pos.y, 14, '#555b66');
    circle(x, G.fx.pos.x, G.fx.pos.y, 7, '#c9a27a');
  }
  if (G.fx.al > 0) {
    G.fx.al -= dt;
    x.strokeStyle = '#b9f2ff';
    x.lineWidth = 3;
    x.beginPath();
    G.fx.arc.forEach((o, i) => (i ? x.lineTo(o.x + R() * 8 - 4, o.y + R() * 8 - 4) : x.moveTo(o.x, o.y)));
    x.stroke();
  }
  for (const z of G.Z) kindMarker(z, 'icon');
  if (G.runR) paintRogue();
  else inScreen(drawWeather);
  drawEncounter();
  drawPowerups();
  x.restore();
  // Desde aquí, capa de pantalla: barra del jefe, mensajes, joystick.
  const bz = G.Z.find((z) => z.boss);
  if (bz) {
    const bw = G.VW * 0.7,
      bx = G.VW * 0.15,
      by = bossBarTop(),
      frac = Math.max(0, bz.hp) / (bz.max || (bz.max = bz.hp)),
      fury = !!bz.enraged,
      info = bossBarInfo(bz);
    x.fillStyle = 'rgba(2,5,12,.78)';
    x.fillRect(bx - 2, by, bw + 4, 13);
    x.fillStyle = fury ? '#6e0d06' : '#57150f';
    x.fillRect(bx, by + 2, bw, 9);
    const bg = x.createLinearGradient(bx, 0, bx + bw, 0);
    bg.addColorStop(0, info ? info.from : fury ? '#ff2d1e' : '#ff3b30');
    bg.addColorStop(1, info ? info.to : fury ? '#ffb02e' : '#ff8a5c');
    x.fillStyle = bg;
    x.fillRect(bx, by + 2, bw * frac, 9);
    x.fillStyle = 'rgba(255,255,255,.3)';
    x.fillRect(bx, by + 2, bw * frac, 3);
    // Marcas de fase: media vida en el Capataz y el Jardinero; dos
    // tercios y un tercio en el Devorador.
    x.fillStyle = '#fff';
    for (const mk of info ? info.marks : [0.5]) x.fillRect(bx + bw * mk - 1, by, 2, 13);
    x.strokeStyle = fury ? '#ff8a3d' : '#ff5d5d88';
    x.lineWidth = fury ? 2 : 1;
    x.strokeRect(bx - 2, by, bw + 4, 13);
    x.font = '900 11px system-ui';
    x.textAlign = 'center';
    x.fillStyle = fury ? '#ffc46b' : '#ffb0a0';
    const name = (BOSS_NAMES[(bz.boss || 1) - 1] || BOSS_NAMES[0]).toUpperCase(),
      state = info ? info.state : fury ? 'FURIA' : '';
    x.fillText(state ? name + ' · ' + state : name, G.VW / 2, by - 4);
  }
  drawBossCard();
  db.style.opacity = String(G.fx.dcd > 0 ? 0.35 : 1);
  if (G.flash > 0) {
    x.fillStyle = `rgba(255,250,210,${OPTS.lite ? G.flash * 0.25 : G.flash})`;
    x.fillRect(0, 0, G.VW, G.VH);
    G.flash -= dt;
  }
  if (G.fx.msg && G.fx.msg.t > 0) {
    const m = G.fx.msg;
    if (m.m === undefined || m.m < m.t) m.m = m.t;
    m.t -= dt;
    const age = m.m - m.t;
    // Entra con un pequeño rebote y sale fundiéndose y subiendo, en vez de aparecer y cortarse en seco.
    let fs = 30;
    x.font = '800 ' + fs + 'px system-ui';
    while (x.measureText(m.n).width > G.VW - 24 && fs > 15) {
      fs -= 2;
      x.font = '800 ' + fs + 'px system-ui';
    }
    const out = Math.max(0, Math.min(1, m.t / 0.3)),
      k = popScale(age);
    x.save();
    x.globalAlpha = Math.min(1, age / 0.1) * out;
    x.translate(G.VW / 2, G.VH * 0.25 - (1 - out) * 10);
    x.scale(k, k);
    x.shadowColor = m.col;
    x.shadowBlur = 18;
    outlinedText(m.n, 0, 0, m.col, '800 ' + fs + 'px system-ui', 6);
    x.restore();
  }
  if (G.joy) {
    circle(x, G.joy.ox, G.joy.oy, 40, '#ffffff22');
    circle(x, G.joy.x, G.joy.y, 18, '#ffffff55');
  }
  drawOverlays();
  drawFade();
  renderHUD();
}
/* Bucle a prueba de un frame malo: el siguiente frame se pide
   SIEMPRE primero y update/draw van en try/catch. Antes, si algo
   lanzaba, requestAnimationFrame nunca se llamaba y el juego se
   quedaba en standby sin mensaje. Ahora el error queda en el
   registro y el juego sigue; si se repite 3 veces seguidas, pausa
   con aviso y salida al registro o al inicio. */
let frameErrors = 0,
  goodFrames = 0,
  lastFrameError = '';
/* Subpasos de simulación: el tiempo real del fotograma (hasta 0,1 s)
   se reparte en pasos de como mucho 1/60 s. Antes el paso tenía tope
   de 0,033 s y por debajo de 30 fps todo iba a cámara lenta; con
   pasos grandes, además, las balas rápidas podían saltarse enemigos.
   En pantallas de 120 Hz sigue siendo un paso por fotograma. */
export const STEP_MAX = 1 / 60;
export function frameSteps(frame: number) {
  const total = Math.min(0.1, Math.max(0, frame || 0));
  const n = Math.max(1, Math.ceil(total / STEP_MAX - 1e-9));
  return { n, dt: total / n, total };
}
/* Bucle de respaldo sin Phaser (tests o si Phaser no carga). */
export function loop(t: number) {
  requestAnimationFrame(loop);
  const dt = (t - G.last) / 1000;
  G.last = t;
  tick(dt);
}
/* Un fotograma: simula en subpasos y dibuja. Lo llama la escena de
   Phaser en cada update (engine.ts) o, sin Phaser, loop(). */
export function tick(frame: number) {
  const fs = frameSteps(frame);
  tickMusic();
  tickGamepad(fs.total);
  try {
    let frozen = false;
    for (let i = 0; i < fs.n && G.state == 'play' && !G.modal; i++) {
      if (G.fx && G.fx.stop > 0) {
        G.fx.stop -= fs.dt;
        frozen = true;
      } else {
        G.now += fs.dt;
        update(fs.dt);
      }
    }
    if (G.p) draw(G.state == 'pause' || G.modal || frozen ? 0 : fs.total);
    if (++goodFrames > 120) {
      goodFrames = 0;
      frameErrors = 0;
    }
  } catch (e) {
    goodFrames = 0;
    frameErrors++;
    const msg = e instanceof Error ? e.message : String(e);
    if (msg !== lastFrameError) {
      lastFrameError = msg;
      logEvent('error', 'Frame fallido en oleada ' + G.wave + ': ' + msg);
    }
    try {
      layerTransform();
      for (const g of [xo, xu]) {
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
      useLayer('over');
    } catch {
      /* canvas tocado */
    }
    if (frameErrors >= 3 && G.state == 'play') {
      frameErrors = 0;
      G.state = 'pause';
      screen(
        'Algo ha fallado',
        'Un error se ha repetido y el juego se ha pausado para no quedarse colgado. Ha quedado apuntado en el registro.',
        [
          [
            'Seguir jugando',
            () => {
              lastFrameError = '';
              play();
            },
          ],
          [
            'Ver registro de errores',
            () =>
              logScreen(() => {
                lastFrameError = '';
                play();
              }),
            'aux',
          ],
          ['Volver al inicio', home, 'aux'],
        ],
      );
    }
  }
}
