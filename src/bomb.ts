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
import type { Bomb, BombPuzzle, BombRule, BombRuleKind } from './types';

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
// El panel se abre a menos de BOMB_OPEN px y, tras cerrarlo, vuelve a
// poder abrirse al pasar de BOMB_REARM.
export const BOMB_OPEN = 48;
export const BOMB_REARM = 64;
// «La farola parpadea»: volver a verla cuesta esto (la primera, gratis).
export const BOMB_REPLAY_COST = 3;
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

/* ===== Enigmas =====
   Cada bomba trae uno al azar, sin repetir en la misma expedición.
   Ninguno enseña el orden tal cual: hay que deducirlo. */
export const PUZZLES: BombPuzzle[] = ['rules', 'liar', 'flash'];
export const PUZZLE_INFO: Record<BombPuzzle, [string, string]> = {
  rules: [
    'Las reglas',
    'Esta bomba no dice el orden: da unas reglas sobre los símbolos y solo un orden las cumple todas. Dedúcelo y corta.',
  ],
  liar: [
    'El cable que miente',
    'La bomba trae el orden escrito, pero dos cables llevan el símbolo cambiado. La carcasa dice si fiarte del color o del símbolo, y si se corta tal cual, al revés o saltándose un cable. Léela antes de cortar.',
  ],
  flash: [
    'La farola parpadea',
    'La farola enseña el orden, símbolo a símbolo, en cuanto la tienes en pantalla. El panel no lo muestra: míralo y recuérdalo. Mientras parpadea puedes moverte y pelear. Desde el panel puedes hacer que parpadee otra vez: la primera es gratis y las demás cuestan ' +
      BOMB_REPLAY_COST +
      ' s.',
  ],
};

/* --- Las reglas ---
   Del orden secreto se sacan todas las reglas verdaderas y se van
   eligiendo al azar las que descartan órdenes, hasta que solo queda
   uno; luego se quitan las que sobran. Con 4 cables salen 3 reglas y
   con 5, 4: se comprueba a fuerza bruta (24 o 120 órdenes) que la
   solución es única y que todas hacen falta. */
const PERMS: number[][][] = [];
function perms(n: number): number[][] {
  if (PERMS[n]) return PERMS[n];
  const out: number[][] = [];
  const go = (head: number[], rest: number[]) => {
    if (!rest.length) out.push(head);
    rest.forEach((v, i) =>
      go(
        [...head, v],
        rest.filter((_, j) => j !== i),
      ),
    );
  };
  go(
    [],
    Array.from({ length: n }, (_, i) => i),
  );
  return (PERMS[n] = out);
}
/* order: símbolos por puesto (el primero, el segundo…). */
export function ruleHolds(r: BombRule, order: number[]): boolean {
  const n = order.length,
    pa = order.indexOf(r.a),
    pb = r.b >= 0 ? order.indexOf(r.b) : -1;
  switch (r.k) {
    case 'before':
      return pa < pb;
    case 'next':
      return pb === pa + 1;
    case 'apart':
      return Math.abs(pa - pb) > 1;
    case 'gap':
      return Math.abs(pa - pb) === 2;
    case 'middle':
      return pa > 0 && pa < n - 1;
    case 'edge':
      return pa === 0 || pa === n - 1;
    case 'notFirst':
      return pa > 0;
    case 'notLast':
      return pa < n - 1;
  }
}
export function ruleSolutions(rules: BombRule[], n: number): number[][] {
  return perms(n).filter((o) => rules.every((r) => ruleHolds(r, o)));
}
const SOLO: BombRuleKind[] = ['middle', 'edge', 'notFirst', 'notLast'];
const PAIR: BombRuleKind[] = ['before', 'next', 'apart', 'gap'];
function trueRules(order: number[]): BombRule[] {
  const n = order.length,
    out: BombRule[] = [];
  for (let a = 0; a < n; a++) {
    for (const k of SOLO) if (ruleHolds({ k, a, b: -1 }, order)) out.push({ k, a, b: -1 });
    for (let b = 0; b < n; b++) {
      // «No van seguidos» y «hay justo uno entre» son simétricas.
      if (a === b) continue;
      for (const k of PAIR) {
        if ((k === 'apart' || k === 'gap') && b < a) continue;
        if (ruleHolds({ k, a, b }, order)) out.push({ k, a, b });
      }
    }
  }
  return out;
}
export function makeRules(order: number[], rand: () => number = R): BombRule[] {
  const n = order.length,
    want = n > 4 ? 4 : 3,
    pool = trueRules(order);
  let best: BombRule[] = [];
  for (let tries = 0; tries < 80; tries++) {
    shuffle(pool, rand);
    let left = perms(n),
      chosen: BombRule[] = [];
    for (const r of pool) {
      const next = left.filter((o) => ruleHolds(r, o));
      if (next.length < left.length) {
        chosen.push(r);
        left = next;
        if (left.length === 1) break;
      }
    }
    for (let i = chosen.length - 1; i >= 0; i--) {
      const without = chosen.filter((_, j) => j !== i);
      if (ruleSolutions(without, n).length === 1) chosen = without;
    }
    // Variedad: nada de tres reglas del mismo tipo.
    const kinds = new Set(chosen.map((r) => r.k)).size;
    if (chosen.length === want && kinds >= Math.min(3, want)) return chosen;
    if (!best.length || Math.abs(chosen.length - want) < Math.abs(best.length - want)) best = chosen;
  }
  return best;
}
/* Texto de una regla en trozos: los números son símbolos (WIRES),
   para pintarlos con su color en el panel. */
export function ruleParts(r: BombRule): (string | number)[] {
  switch (r.k) {
    case 'before':
      return [r.a, ' va antes que ', r.b];
    case 'next':
      return [r.b, ' va justo después de ', r.a];
    case 'apart':
      return [r.a, ' y ', r.b, ' no van seguidos'];
    case 'gap':
      return ['Entre ', r.a, ' y ', r.b, ' hay justo un cable'];
    case 'middle':
      return [r.a, ' no va ni primero ni último'];
    case 'edge':
      return [r.a, ' va primero o último'];
    case 'notFirst':
      return [r.a, ' no va primero'];
    case 'notLast':
      return [r.a, ' no va último'];
  }
}
export function ruleText(r: BombRule) {
  return ruleParts(r)
    .map((p) => (typeof p === 'number' ? WIRES[p].symbol : p))
    .join('');
}

/* --- El cable que miente ---
   Dos cables se intercambian el símbolo. El orden escrito usa las
   parejas de siempre (☾ rojo, ✦ ámbar…), así que en esos dos cables
   el color señala a uno y el símbolo al otro: la carcasa dice de cuál
   fiarse. Copiar sin leerla falla justo ahí. Además, la carcasa puede
   pedir cortarlo al revés o no cortar el cable que parpadea; la bomba
   del parque siempre trae uno de esos dos giros. */
export function makeLiar(n: number, tier: number, rand: () => number = R) {
  const faces = Array.from({ length: n }, (_, i) => i),
    a = Math.floor(rand() * n);
  let b = Math.floor(rand() * (n - 1));
  if (b >= a) b++;
  [faces[a], faces[b]] = [faces[b], faces[a]];
  const trust: Bomb['trust'] = rand() < 0.5 ? 'color' : 'symbol',
    twists: Bomb['twist'][] = tier > 0 ? ['reverse', 'skip'] : ['written', 'reverse', 'skip'],
    twist = twists[Math.floor(rand() * twists.length)],
    chips = shuffledOrder(rand, n),
    flicker = twist === 'skip' ? Math.floor(rand() * n) : -1;
  // Cable al que señala cada pareja escrita según la regla.
  let order = chips.map((k) => (trust === 'color' ? k : faces.indexOf(k)));
  if (twist === 'reverse') order.reverse();
  if (twist === 'skip') order = order.filter((c) => c !== flicker);
  return { faces, chips, trust, twist, flicker, order };
}
export function trustText(trust: Bomb['trust']) {
  return trust === 'color' ? 'Fíate del COLOR, no del símbolo' : 'Fíate del SÍMBOLO, no del color';
}
export function twistText(twist: Bomb['twist']) {
  return twist === 'written'
    ? 'Corta en el orden escrito'
    : twist === 'reverse'
      ? 'Al revés: del último al primero'
      : REDUCED
        ? 'El cable de borde a rayas no se corta'
        : 'El cable que parpadea no se corta';
}

/* --- La farola parpadea ---
   La secuencia se ve sobre la farola, en el mundo (la pinta
   paintRogue con flashIndex/flashAlpha), nunca en el panel. La
   primera vez espera a que la farola esté en pantalla; repetirla
   desde el panel es gratis una vez y luego cuesta 3 s, y mientras
   parpadea el panel se aparta para dejarla ver. */
const FLASH_LEAD = 0.6,
  FLASH_ON = 0.8,
  FLASH_STEP = 1.1;
// Una nota por cable, para recordar también de oído.
const FLASH_NOTES = [392, 494, 587, 659, 784];
export function flashLength(bomb: Bomb) {
  return FLASH_LEAD + bomb.order.length * FLASH_STEP;
}
/* Puesto del símbolo que enseña ahora la farola, o -1. */
export function flashIndex(bomb: Bomb): number {
  if (bomb.puzzle !== 'flash' || bomb.flashT < FLASH_LEAD) return -1;
  const s = bomb.flashT - FLASH_LEAD,
    i = Math.floor(s / FLASH_STEP);
  return i < bomb.order.length && s - i * FLASH_STEP < FLASH_ON ? i : -1;
}
/* Símbolos ya enseñados en este parpadeo (para los puntos de avance). */
export function flashShown(bomb: Bomb): number {
  if (bomb.puzzle !== 'flash' || bomb.flashT < FLASH_LEAD) return 0;
  return Math.min(bomb.order.length, Math.floor((bomb.flashT - FLASH_LEAD) / FLASH_STEP) + 1);
}
/* Entrada y salida suaves de cada símbolo. */
export function flashAlpha(bomb: Bomb): number {
  if (flashIndex(bomb) < 0) return 0;
  const u = (bomb.flashT - FLASH_LEAD) % FLASH_STEP;
  return Math.max(0, Math.min(1, u / 0.12, (FLASH_ON - u) / 0.12));
}
/* Que la farola parpadee otra vez, desde el panel. */
export function replayFlash(): 'free' | 'paid' | 'none' {
  const bomb = bombActive();
  if (!bomb || bomb.puzzle !== 'flash' || !bomb.open || bomb.flashT >= 0) return 'none';
  const cost = bomb.replays > 0 ? BOMB_REPLAY_COST : 0;
  bomb.replays++;
  bomb.t = Math.max(0, bomb.t - cost);
  bomb.flashWait = false;
  bomb.flashT = 0;
  bomb.flashI = -1;
  feedback.textContent = cost ? '💡 −' + cost + ' s por volver a verla' : '';
  if (bomb.t <= 0) explodeBomb();
  else paintPanel(bomb);
  return cost ? 'paid' : 'free';
}

function shuffle<T>(a: T[], rand: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* Enigma de una bomba nueva: uno que no haya salido en la expedición
   (used) o, si ya salieron todos, cualquiera. */
export function pickPuzzle(used: readonly string[] = [], rand: () => number = R): BombPuzzle {
  const fresh = PUZZLES.filter((k) => !used.includes(k)),
    from = fresh.length ? fresh : PUZZLES;
  return from[Math.floor(rand() * from.length)];
}

export function spawnBomb(
  x: number,
  y: number,
  diff: string,
  tier = 0,
  used: readonly string[] = [],
  puzzle: BombPuzzle = pickPuzzle(used),
): Bomb {
  const total = bombTime(diff),
    n = wireCount(tier),
    liar = puzzle === 'liar' ? makeLiar(n, tier) : null,
    faces = liar ? liar.faces : Array.from({ length: n }, (_, i) => i),
    order = liar ? liar.order : shuffledOrder(R, n);
  return {
    x,
    y,
    tier,
    puzzle,
    t: total,
    total,
    faces,
    order,
    rules: puzzle === 'rules' ? makeRules(order) : [],
    chips: liar ? liar.chips : [],
    trust: liar ? liar.trust : 'color',
    twist: liar ? liar.twist : 'written',
    flicker: liar ? liar.flicker : -1,
    flashT: -1,
    flashWait: puzzle === 'flash',
    flashI: -1,
    replays: 0,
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

/* Con el panel abierto tienes las manos en los cables: ni te mueves,
   ni disparas, ni esquivas. Mientras la farola parpadea el panel se
   aparta y quedas libre para pelear sin dejar de mirarla. */
export function bombHandsBusy(): boolean {
  const bomb = G.runR?.bomb;
  return !!bomb?.open && !(bomb.puzzle === 'flash' && bomb.flashT >= 0);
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
const intro = document.createElement('p');
intro.className = 'bomb-order';
// Pistas del enigma: se montan al abrir el panel, no en cada fotograma.
const clues = document.createElement('div');
clues.className = 'bomb-clues';
const feedback = document.createElement('p');
feedback.className = 'bomb-feedback';
feedback.setAttribute('aria-live', 'polite');
const wireRow = document.createElement('div');
wireRow.className = 'bomb-wires';
const wireSyms: HTMLSpanElement[] = [];
const wireButtons: HTMLButtonElement[] = WIRES.map((w, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'bomb-wire';
  b.style.cssText = '--wire:' + w.color;
  const sym = document.createElement('span');
  sym.className = 'bomb-wire-sym';
  const name = document.createElement('span');
  name.className = 'bomb-wire-name';
  name.textContent = w.name;
  b.append(sym, name);
  b.onclick = () => cutWire(i);
  wireRow.append(b);
  wireSyms.push(sym);
  return b;
});
const replayBtn = document.createElement('button');
replayBtn.type = 'button';
replayBtn.className = 'bomb-replay';
replayBtn.onclick = () => replayFlash();
const backBtn = document.createElement('button');
backBtn.type = 'button';
backBtn.id = 'bomb-back';
backBtn.textContent = '⚔ Volver a luchar';
backBtn.onclick = () => closeBomb();
card.append(title, clock, warn, intro, clues, wireRow, replayBtn, feedback, backBtn);
// Mientras la farola parpadea, el panel se aparta y solo queda esta
// barra arriba (con salida a luchar: el parpadeo sigue en el mundo).
const peekBar = document.createElement('div');
peekBar.className = 'bomb-peek';
const peekText = document.createElement('span');
peekText.textContent = '👀 Mira la farola y muévete';
const peekBack = document.createElement('button');
peekBack.type = 'button';
peekBack.textContent = '⚔ Luchar';
peekBack.onclick = () => closeBomb();
peekBar.append(peekText, peekBack);
panel.append(card, peekBar);
document.body.append(panel);

let lastClock = '';
let lastWarn = -1;
let lastCut = -1;
let lastReplays = -1;
let lastPeek: boolean | null = null;
// Huecos del avance en «La farola parpadea»: símbolo cortado o «?».
let slots: HTMLSpanElement[] = [];

/* Un símbolo con el color de su cable, para las pistas. */
function symbolSpan(k: number) {
  const el = document.createElement('span');
  el.className = 'bomb-sym';
  el.style.cssText = 'color:' + WIRES[k].color;
  el.textContent = WIRES[k].symbol;
  return el;
}
function textSpan(text: string) {
  const el = document.createElement('span');
  el.textContent = text;
  return el;
}

/* Lo fijo del panel para esta bomba: pistas y caras de los cables.
   Se llama al abrir, así no se toca el DOM en cada fotograma. */
function buildPanel(bomb: Bomb) {
  const n = wireCount(bomb.tier);
  wireRow.style.cssText = '--n:' + n;
  wireButtons.forEach((b, i) => {
    b.hidden = i >= n;
    if (i >= n) return;
    const face = WIRES[bomb.faces[i]].symbol;
    wireSyms[i].textContent = face;
    b.setAttribute('aria-label', 'Cortar cable ' + WIRES[i].name + ' ' + face);
  });
  clues.textContent = '';
  if (bomb.puzzle === 'rules') {
    intro.textContent = 'Solo un orden cumple todas las reglas:';
    for (const r of bomb.rules) {
      const line = document.createElement('div');
      line.className = 'bomb-rule';
      for (const part of ruleParts(r))
        line.append(typeof part === 'number' ? symbolSpan(part) : textSpan(part));
      clues.append(line);
    }
  } else if (bomb.puzzle === 'liar') {
    intro.textContent = 'Orden escrito en la bomba:';
    const row = document.createElement('div');
    row.className = 'bomb-chips';
    bomb.chips.forEach((k, i) => {
      if (i) {
        const arrow = textSpan('→');
        arrow.className = 'bomb-arrow';
        row.append(arrow);
      }
      const chip = document.createElement('span');
      chip.className = 'bomb-chip';
      const name = textSpan(WIRES[k].name);
      name.className = 'bomb-chip-name';
      chip.append(symbolSpan(k), name);
      row.append(chip);
    });
    const casing = document.createElement('div');
    casing.className = 'bomb-casing';
    casing.append(textSpan('▸ ' + trustText(bomb.trust)), textSpan('▸ ' + twistText(bomb.twist)));
    clues.append(row, casing);
  }
  slots = [];
  if (bomb.puzzle === 'flash') {
    intro.textContent = 'Corta en el orden en que parpadeó la farola:';
    const row = document.createElement('div');
    row.className = 'bomb-slots';
    for (let i = 0; i < bomb.order.length; i++) {
      const slot = textSpan('?');
      slot.className = 'bomb-slot';
      row.append(slot);
      slots.push(slot);
    }
    clues.append(row);
  }
  replayBtn.hidden = bomb.puzzle !== 'flash';
  lastCut = -1;
  lastReplays = -1;
  lastPeek = null;
}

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
  if (bomb.cut !== lastCut) {
    lastCut = bomb.cut;
    wireButtons.forEach((b, i) => {
      const done = bomb.order.slice(0, bomb.cut).includes(i);
      b.disabled = done;
      b.className = 'bomb-wire' + (done ? ' cut' : '') + (i === bomb.flicker ? ' flicker' : '');
    });
    slots.forEach((slot, i) => {
      const k = i < bomb.cut ? bomb.faces[bomb.order[i]] : -1;
      slot.textContent = k >= 0 ? WIRES[k].symbol : '?';
      slot.style.cssText = k >= 0 ? 'color:' + WIRES[k].color : '';
    });
  }
  if (bomb.puzzle === 'flash') {
    if (bomb.replays !== lastReplays) {
      lastReplays = bomb.replays;
      replayBtn.textContent =
        '💡 Que parpadee otra vez · ' + (bomb.replays ? '−' + BOMB_REPLAY_COST + ' s' : 'gratis');
    }
    const peek = bomb.flashT >= 0;
    if (peek !== lastPeek) {
      lastPeek = peek;
      panel.className = peek ? 'peek' : '';
    }
  }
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
  panel.className = '';
  buildPanel(bomb);
  paintPanel(bomb);
  panel.hidden = false;
  tone(880, 0.09, 'square', 0.05);
}

/* Salir a luchar: el progreso (bomb.cut) y el reloj quedan como
   están. Para reentrar hay que salir de encima de la bomba y volver
   (armed), así el panel no se reabre solo al cerrar. Basta un paso
   (BOMB_REARM): con la bomba pegada a la farola, pedir más obligaba a
   alejarse de la luz y el panel parecía no abrirse. */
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
    feedback.textContent = '✓ Cable cortado (' + bomb.cut + '/' + bomb.order.length + ')';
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
  if (q.drill) Object.assign(q.drill, { done: 'ok', left: Math.ceil(q.bomb.t), endT: 1.8 });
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
  if (q.drill) Object.assign(q.drill, { done: 'boom', left: 0, endT: 2.2 });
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
export function tickBomb(dt: number, lampSeen = true) {
  const bomb = bombActive();
  if (!bomb) return;
  bomb.t -= dt;
  let flashEnded = false;
  if (bomb.puzzle === 'flash') {
    if (bomb.flashWait && lampSeen) {
      bomb.flashWait = false;
      bomb.flashT = 0;
      bomb.flashI = -1;
    }
    if (bomb.flashT >= 0) {
      bomb.flashT += dt;
      const i = flashIndex(bomb);
      if (i >= 0 && i !== bomb.flashI) {
        bomb.flashI = i;
        tone(FLASH_NOTES[bomb.order[i]], 0.22, 'sine', 0.07);
      }
      if (bomb.flashT >= flashLength(bomb)) {
        bomb.flashT = -1;
        flashEnded = true;
      }
    }
  }
  bomb.threat = nearestThreat();
  bomb.beepT -= dt;
  if (bomb.beepT <= 0 && bomb.t > 0) {
    bomb.beepT = bomb.t > 30 ? 2 : bomb.t > 15 ? 1 : bomb.t > 7 ? 0.5 : 0.25;
    tone(bomb.t <= 7 ? 1240 : 980, 0.06, 'square', bomb.t <= 15 ? 0.07 : 0.04);
  }
  const dist = Math.hypot(G.p.x - bomb.x, G.p.y - bomb.y);
  if (!bomb.open) {
    if (dist > BOMB_REARM) bomb.armed = true;
    else if (bomb.armed && dist < BOMB_OPEN) openBomb();
  } else if (flashEnded && dist > BOMB_REARM) {
    // Acabado el parpadeo, el panel vuelve si sigues junto a la bomba;
    // si te has ido a pelear, se cierra como con «Luchar».
    closeBomb();
  }
  if (bomb.t <= 0) {
    explodeBomb();
    return;
  }
  if (bomb.open) paintPanel(bomb);
}
