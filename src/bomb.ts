// Las bombas de la expedición (oleadas 4 y 14): un temporizador que
// nunca se pausa mientras juegas, ni dentro ni fuera del minijuego.
//
// Diseño de Javi: aparece una bomba junto a la farola; al acercarte
// se abre a pantalla completa el panel de cables y el mundo sigue
// corriendo detrás: los zombis se acercan y pueden dañarte inmóvil
// (con las manos en los cables no te mueves ni disparas). Un aviso
// de exclamación crece cuando se acercan y el botón «Volver a
// luchar» siempre está visible: sales, limpias la zona y reentras
// acercándote de nuevo, con el progreso del puzle intacto.
//
// El reloj es tiempo de juego: baja en el campo y en el panel por
// igual (tickBomb se llama desde tickRogue dentro de update, que
// sigue corriendo con el panel abierto porque el estado sigue
// siendo 'play' y no hay modal). Solo se congela con el resto del
// juego: pausa explícita (bloqueada con el panel abierto), avisos
// emergentes de primera vez y pestaña oculta.
import { fx, fxOn } from './fxbus';
import { OPTS, audioOut, noise } from './settings';
import { G, R, REDUCED } from './state';
import type { Bomb } from './types';

/* Dos bombas por expedición, en la oleada 4 de los dos primeros
   actos: la de la calle (4 cables) y la del parque (5 cables, más
   difícil y mejor pagada). Cada tabla va por escalón (tier). */
export const BOMB_WAVES = [4, 14];
export const BOMB_SCRAP = [14, 28];
export const BOMB_FICHAS = [1, 2];
export const BOMB_BLAST_DAMAGE = [34, 50];
/* Con 90 s en vez de 60, el error sube de 5 a 8 s en la misma
   proporción: si no, probar cables al azar salía más barato que
   pensar. */
export const BOMB_ERROR_PENALTY = 8;
export const BOMB_BLAST_HP_FLOOR = 12;
export const BOMB_BLAST_LIGHT = 55;
export const BOMB_LIGHT_FLOOR = 16;

/* Escalón de la bomba de una oleada: 0, 1 o -1 si no hay bomba. */
export function bombTier(wave: number) {
  return BOMB_WAVES.indexOf(wave);
}
export function bombTime(diff: string) {
  return diff === 'pesadilla' ? 75 : 90;
}
export function wireCount(tier: number) {
  return tier > 0 ? 5 : 4;
}

/* Los cables: color + símbolo, para que el orden se lea también sin
   distinguir colores. La bomba de 4 cables usa los cuatro primeros. */
export const WIRES = [
  { name: 'rojo', symbol: '☾', color: '#ff5a4d' },
  { name: 'ámbar', symbol: '✦', color: '#ffb35c' },
  { name: 'cian', symbol: '⚙', color: '#8ff9f3' },
  { name: 'violeta', symbol: '☠', color: '#d7a4ff' },
  { name: 'verde', symbol: '✚', color: '#86f59a' },
] as const;

export function shuffledOrder(rand: () => number = R, n = 4): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function spawnBomb(x: number, y: number, diff: string, tier = 0): Bomb {
  const total = bombTime(diff);
  return {
    x,
    y,
    tier,
    t: total,
    total,
    order: shuffledOrder(R, wireCount(tier)),
    cut: 0,
    open: false,
    armed: true,
    beepT: 0,
    threat: Infinity,
    dripT: 4,
  };
}

export function bombActive(): Bomb | null {
  return G.runR?.bomb ?? null;
}
/* La oleada de la bomba no se completa con ella activa, aunque no
   queden zombis ni refuerzos: ni taller ni oleada 5 hasta
   desactivarla o que explote. loop.ts lo usa como puerta. */
export function bombBlocksWaveClear(): boolean {
  return !!G.runR?.bomb;
}

export function bombOpen(): boolean {
  return !!G.runR?.bomb?.open;
}

/* Distancia al zombi vivo más cercano: alimenta el aviso
   «¡Se acercan!» del panel. Sin zombis, Infinity. */
export function nearestThreat(): number {
  let best = Infinity;
  for (const z of G.Z) {
    if (z.hp <= 0) continue;
    const d = Math.hypot(z.x - G.p.x, z.y - G.p.y);
    if (d < best) best = d;
  }
  return best;
}

/* Nivel del aviso según cercanía: 0 tranquilo, 1 se acercan,
   2 encima. Los umbrales dejan tiempo de salir y pelear. */
export function threatLevel(dist: number): 0 | 1 | 2 {
  return dist < 110 ? 2 : dist < 240 ? 1 : 0;
}

/* Pitido propio por el bus de audio común (settings.ts), sin
   pasar por beep() de sprites.ts para no crear otro ciclo de
   imports: bomb.ts solo depende de state, settings y fxbus. */
function tone(freq: number, dur: number, type: OscillatorType, vol: number) {
  const out = audioOut();
  if (!G.ac || !out || OPTS.vol <= 0) return;
  const o = G.ac.createOscillator(),
    g = G.ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, G.ac.currentTime);
  g.gain.setValueAtTime(vol, G.ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, G.ac.currentTime + dur);
  o.connect(g).connect(out);
  o.start();
  o.stop(G.ac.currentTime + dur);
}

/* ===== Panel de cables (DOM, identidad ámbar/noche) =====
   Se crea una vez, como el modal de avisos de state.ts, y se
   muestra/oculta. No es un modal del juego: el estado sigue en
   'play' y update() continúa detrás. */
const panel = document.createElement('div');
panel.id = 'bomb-panel';
panel.hidden = true;
panel.setAttribute('role', 'dialog');
panel.setAttribute('aria-modal', 'false');
panel.setAttribute('aria-label', 'Desactivar la bomba');
const card = document.createElement('div');
card.className = 'bomb-card';
const title = document.createElement('h2');
title.textContent = '💣 Desactiva la bomba';
const clock = document.createElement('div');
clock.className = 'bomb-clock';
const warn = document.createElement('div');
warn.className = 'bomb-warn';
warn.setAttribute('aria-live', 'polite');
const orderLine = document.createElement('p');
orderLine.className = 'bomb-order';
const feedback = document.createElement('p');
feedback.className = 'bomb-feedback';
feedback.setAttribute('aria-live', 'polite');
const wireRow = document.createElement('div');
wireRow.className = 'bomb-wires';
const wireButtons: HTMLButtonElement[] = WIRES.map((w, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'bomb-wire';
  b.style.cssText = '--wire:' + w.color;
  b.setAttribute('aria-label', 'Cortar cable ' + w.name + ' ' + w.symbol);
  const sym = document.createElement('span');
  sym.className = 'bomb-wire-sym';
  sym.textContent = w.symbol;
  const name = document.createElement('span');
  name.className = 'bomb-wire-name';
  name.textContent = w.name;
  b.append(sym, name);
  b.onclick = () => cutWire(i);
  wireRow.append(b);
  return b;
});
const backBtn = document.createElement('button');
backBtn.type = 'button';
backBtn.id = 'bomb-back';
backBtn.textContent = '⚔ Volver a luchar';
backBtn.onclick = () => closeBomb();
card.append(title, clock, warn, orderLine, wireRow, feedback, backBtn);
panel.append(card);
document.body.append(panel);

let lastClock = '';
let lastWarn = -1;

function paintPanel(bomb: Bomb) {
  const secs = Math.max(0, Math.ceil(bomb.t));
  const clockText = '⏱ ' + secs + ' s';
  if (clockText !== lastClock) {
    lastClock = clockText;
    clock.textContent = clockText;
    clock.className = 'bomb-clock' + (bomb.t <= 15 ? ' urgent' : '');
  }
  const level = threatLevel(bomb.threat);
  if (level !== lastWarn) {
    lastWarn = level;
    warn.textContent = level === 2 ? '‼ ¡Los tienes encima! ‼' : level === 1 ? '❗ ¡Se acercan! ❗' : '';
    warn.className = 'bomb-warn level-' + level;
  }
  orderLine.textContent =
    'Corta en este orden: ' + bomb.order.map((w, i) => (i < bomb.cut ? '✓' : WIRES[w].symbol)).join('  →  ');
  const n = wireCount(bomb.tier);
  wireButtons.forEach((b, i) => {
    const done = bomb.order.slice(0, bomb.cut).includes(i);
    b.hidden = i >= n;
    b.disabled = done;
    b.className = 'bomb-wire' + (done ? ' cut' : '');
  });
}

export function openBomb() {
  const bomb = bombActive();
  if (!bomb || bomb.open) return;
  bomb.open = true;
  G.joy = null;
  G.keys = {};
  feedback.textContent = '';
  lastClock = '';
  lastWarn = -1;
  wireRow.style.cssText = '--n:' + wireCount(bomb.tier);
  paintPanel(bomb);
  panel.hidden = false;
  tone(880, 0.09, 'square', 0.05);
}

/* Salir a luchar: el progreso (bomb.cut) y el reloj quedan como
   están. Para reentrar hay que alejarse y volver a acercarse
   (armed), así el panel no se reabre solo al cerrar. */
export function closeBomb() {
  const bomb = bombActive();
  if (bomb) {
    bomb.open = false;
    bomb.armed = false;
  }
  panel.hidden = true;
}

export function hideBombPanel() {
  panel.hidden = true;
}

/* Cortar un cable. Acierto: avanza el progreso; con el último, bomba
   desactivada. Error: −8 s y aviso claro, sin perder progreso. */
export function cutWire(i: number): 'ok' | 'error' | 'done' | 'none' {
  const bomb = bombActive();
  if (!bomb || !bomb.open) return 'none';
  if (bomb.order[bomb.cut] === i) {
    bomb.cut++;
    tone(520 + bomb.cut * 140, 0.12, 'triangle', 0.09);
    if (bomb.cut >= bomb.order.length) {
      defuseBomb();
      return 'done';
    }
    feedback.textContent = '✓ Cable cortado. Siguiente: ' + WIRES[bomb.order[bomb.cut]].symbol;
    paintPanel(bomb);
    return 'ok';
  }
  bomb.t = Math.max(0, bomb.t - BOMB_ERROR_PENALTY);
  feedback.textContent = '✗ ¡Cable equivocado! −' + BOMB_ERROR_PENALTY + ' s';
  tone(160, 0.25, 'sawtooth', 0.11);
  if (!REDUCED) {
    card.className = 'bomb-card';
    void card.offsetWidth;
    card.className = 'bomb-card shake';
  }
  paintPanel(bomb);
  if (bomb.t <= 0) explodeBomb();
  return 'error';
}

export function defuseBomb() {
  const q = G.runR;
  if (!q?.bomb) return;
  const scrap = BOMB_SCRAP[q.bomb.tier] ?? BOMB_SCRAP[0],
    fichas = BOMB_FICHAS[q.bomb.tier] ?? BOMB_FICHAS[0];
  q.bomb = null;
  panel.hidden = true;
  q.scrap += scrap;
  q.earned += fichas;
  G.lamp.energy = 100;
  G.fx.msg = {
    t: 2.6,
    n:
      '¡Bomba desactivada! +' +
      scrap +
      ' ⚙ · +' +
      fichas +
      (fichas === 1 ? ' ficha' : ' fichas') +
      ' · luz al máximo',
    col: '#ffe08a',
  };
  tone(660, 0.16, 'triangle', 0.11);
  tone(880, 0.22, 'triangle', 0.11);
  tone(1320, 0.3, 'triangle', 0.09);
}

/* Explosión: castiga sin terminar la partida. Daño fuerte con
   suelo de vida (nunca mata de golpe: si estabas a 12 o menos no
   resta más), la luz cae con suelo, sacudida y tirón de zoom por
   el bus de efectos, y la oleada continúa. */
export function explodeBomb() {
  const q = G.runR;
  if (!q?.bomb) return;
  const bomb = q.bomb;
  q.bomb = null;
  panel.hidden = true;
  const blast = BOMB_BLAST_DAMAGE[bomb.tier] ?? BOMB_BLAST_DAMAGE[0],
    damage = Math.min(blast, Math.max(0, G.p.hp - BOMB_BLAST_HP_FLOOR));
  G.p.hp -= damage;
  G.lamp.energy = Math.max(BOMB_LIGHT_FLOOR, G.lamp.energy - BOMB_BLAST_LIGHT);
  G.shake = Math.max(G.shake, 16);
  G.flash = Math.max(G.flash, 0.4);
  G.fx.msg = { t: 2.6, n: '💥 ¡La bomba ha explotado! La farola titubea…', col: '#ff9c76' };
  noise(0.7, 0.3, 700);
  tone(55, 0.7, 'sine', 0.18);
  if (fxOn()) fx({ t: 'punch', k: 0.05 });
  for (let i = 0; i < 42; i++) {
    const a = R() * Math.PI * 2,
      sp = 60 + R() * 320;
    G.F.push({
      x: bomb.x,
      y: bomb.y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      t: 0.5 + R() * 0.7,
      col: i % 3 ? '#ffb35c' : '#ff5a3c',
    });
  }
}

/* El reloj de la bomba. Se llama desde tickRogue (dentro de
   update), así que baja igual en el campo y con el panel abierto:
   esa es la premisa. Pitidos que aceleran al acercarse el cero. */
export function tickBomb(dt: number) {
  const bomb = bombActive();
  if (!bomb) return;
  bomb.t -= dt;
  bomb.threat = nearestThreat();
  bomb.beepT -= dt;
  if (bomb.beepT <= 0 && bomb.t > 0) {
    bomb.beepT = bomb.t > 30 ? 2 : bomb.t > 15 ? 1 : bomb.t > 7 ? 0.5 : 0.25;
    tone(bomb.t <= 7 ? 1240 : 980, 0.06, 'square', bomb.t <= 15 ? 0.07 : 0.04);
  }
  const dist = Math.hypot(G.p.x - bomb.x, G.p.y - bomb.y);
  if (!bomb.open) {
    if (dist > 82) bomb.armed = true;
    else if (bomb.armed && dist < 48) openBomb();
  }
  if (bomb.t <= 0) {
    explodeBomb();
    return;
  }
  if (bomb.open) paintPanel(bomb);
}
