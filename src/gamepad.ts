// Mando (Gamepad API, distribución estándar: Xbox, PlayStation, Steam
// Deck…). El navegador no avisa de los botones: hay que mirarlos en
// cada fotograma, y eso hace tickGamepad() desde tick() (render.ts).
//
//   En partida: stick izquierdo o cruceta para moverse, A, RB o RT para
//   esquivar, Start para pausar.
//   En menús y en el panel de la bomba: cruceta o stick para cambiar de
//   botón, A para pulsarlo, B para volver (en la pausa, seguir) y Start
//   para seguir desde la pausa. Con un aviso abierto, A o Start lo cierran.
//
// Sin mando conectado no hace nada (ni siquiera pide la lista). Con él,
// getGamepads() devuelve cada vez una lista nueva (es del navegador, no
// se puede evitar); lo demás es fijo: estado previo de los botones en
// un Uint8Array y el vector de movimiento en G.pad.
import { unlockAudio } from './audio';
import { bombHandsBusy, bombOpen, closeBomb } from './bomb';
import { confirmHint } from './core';
import { moveMenuFocus } from './menus';
import { dash, pause, play } from './sprites';
import { G, menu } from './state';

const A = 0,
  B = 1,
  RB = 5,
  RT = 7,
  START = 9,
  UP = 12,
  DOWN = 13,
  LEFT = 14,
  RIGHT = 15;
// Zona muerta del stick: por debajo, quieto (los sticks gastados derivan).
const DEAD = 0.25;
// Repetición al mantener una dirección en un menú: espera y ritmo.
const REPEAT_WAIT = 0.38,
  REPEAT_EVERY = 0.14;

let pads = 0;
const prev = new Uint8Array(17);
let navDir = 0,
  navT = 0;

if (typeof addEventListener === 'function') {
  addEventListener('gamepadconnected', () => pads++);
  addEventListener('gamepaddisconnected', () => {
    pads = Math.max(0, pads - 1);
    if (!pads) G.pad.x = G.pad.y = 0;
  });
  // Con el ratón o el dedo, fuera el foco marcado del mando.
  addEventListener('pointerdown', () => padFocus(false));
}
/* Marca (clase pad en body) para que el botón con el foco se vea. */
function padFocus(on: boolean) {
  const cl = document.body?.classList;
  if (cl && typeof cl.toggle === 'function') cl.toggle('pad', on);
}

function firstPad(): Gamepad | null {
  const list = navigator.getGamepads();
  for (let i = 0; i < list.length; i++) {
    const g = list[i];
    if (g && g.connected) return g;
  }
  return null;
}

/* Botones visibles del panel de la bomba (cables, repetir, volver; o la
   barra de «Luchar» mientras la farola parpadea). */
function bombButtons() {
  const root = document.getElementById('bomb-panel');
  return root
    ? Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(
        (b) => !b.disabled && b.offsetParent,
      )
    : [];
}
function moveBombFocus(dir: 1 | -1) {
  const list = bombButtons();
  if (!list.length) return;
  const i = list.indexOf(document.activeElement as HTMLButtonElement);
  list[i < 0 ? 0 : (i + dir + list.length) % list.length].focus();
}
/* Pulsa el botón con el foco; sin ninguno, pone el foco en el primero. */
function pressFocused(inBomb: boolean) {
  const f = document.activeElement as HTMLButtonElement | null;
  const root = inBomb ? document.getElementById('bomb-panel') : menu;
  if (f && f.tagName === 'BUTTON' && root?.contains(f)) f.click();
  else if (inBomb) moveBombFocus(1);
  else moveMenuFocus(1);
}
/* B en un menú: el botón de volver de la pantalla, si lo hay. */
function pressBack() {
  const back = Array.from(menu.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
    /^(Volver|No, volver|Salir)/.test(b.textContent || ''),
  );
  back?.click();
}

export function tickGamepad(dt: number) {
  if (!pads || typeof navigator === 'undefined' || !navigator.getGamepads) return;
  const gp = firstPad();
  if (!gp) {
    G.pad.x = G.pad.y = 0;
    return;
  }
  const b = gp.buttons;
  const held = (i: number) => (b[i] && b[i].pressed ? 1 : 0);
  const hit = (i: number) => held(i) === 1 && prev[i] === 0;
  let any = false;
  for (let i = 0; i < prev.length; i++) if (hit(i)) any = true;

  // Dirección: stick con zona muerta, reescalado para que el borde de
  // la zona sea 0; la cruceta manda si se pulsa.
  let x = gp.axes[0] || 0,
    y = gp.axes[1] || 0;
  const mag = Math.hypot(x, y);
  if (mag < DEAD) x = y = 0;
  else {
    const k = Math.min(1, (mag - DEAD) / (1 - DEAD)) / mag;
    x *= k;
    y *= k;
  }
  if (held(LEFT)) x = -1;
  else if (held(RIGHT)) x = 1;
  if (held(UP)) y = -1;
  else if (held(DOWN)) y = 1;

  if (any) {
    // El primer botón cuenta como el primer toque para el sonido
    // (donde el navegador lo admite) y marca el foco de los menús.
    unlockAudio();
    padFocus(true);
  }

  const inBomb = G.state === 'play' && bombOpen() && bombHandsBusy();
  const moving = G.state === 'play' && !G.modal && !inBomb;
  G.pad.x = moving ? x : 0;
  G.pad.y = moving ? y : 0;

  if (G.modal) {
    if (hit(A) || hit(START)) confirmHint();
  } else if (G.state === 'play') {
    if (hit(START)) pause();
    else if (bombOpen()) {
      if (hit(B)) closeBomb();
      else if (inBomb && hit(A)) pressFocused(true);
    } else if (hit(A) || hit(RB) || hit(RT)) dash();
  } else if (G.state === 'pause' && (hit(START) || hit(B))) play();
  else if (hit(A)) pressFocused(false);
  else if (hit(B)) pressBack();

  // Navegar menús y el panel de la bomba: un paso al pulsar y, si se
  // mantiene, se repite.
  const navigating = !moving && !G.modal && (G.state !== 'play' || inBomb);
  const dir = !navigating ? 0 : Math.abs(y) >= 0.5 ? Math.sign(y) : Math.abs(x) >= 0.5 ? Math.sign(x) : 0;
  if (dir !== navDir) {
    navDir = dir;
    navT = REPEAT_WAIT;
    if (dir) step(dir as 1 | -1, inBomb);
  } else if (dir) {
    navT -= dt;
    if (navT <= 0) {
      navT = REPEAT_EVERY;
      step(dir as 1 | -1, inBomb);
    }
  }

  for (let i = 0; i < prev.length; i++) prev[i] = held(i);
}
function step(dir: 1 | -1, inBomb: boolean) {
  padFocus(true);
  if (inBomb) moveBombFocus(dir);
  else moveMenuFocus(dir);
}
