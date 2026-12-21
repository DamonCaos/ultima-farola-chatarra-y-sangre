// Entrada de teclado y táctil, sin depender de quién la reciba: la
// escena de Phaser (engine.ts) le pasa sus eventos y, sin Phaser, los
// escuchadores del DOM de main.ts hacen lo mismo.
import { toggleFullscreen } from './app';
import { sfx } from './audio';
import { bombOpen } from './bomb';
import { confirmHint } from './core';
import { moveMenuFocus } from './menus';
import { dash, pause, play } from './sprites';
import { G } from './state';

type Key = { key: string; repeat?: boolean; preventDefault?: () => void; target?: EventTarget | null };

/* Escribiendo en un campo de texto (pegar una copia del progreso), las
   teclas son del campo: ni flechas de menú, ni F, ni movimiento. */
function typing(e: Key) {
  const t = e.target as { tagName?: string } | null | undefined;
  return !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT');
}

export function keyDown(e: Key) {
  if (typing(e)) return;
  const k = e.key.toLowerCase();
  // Con un aviso emergente abierto, Enter/Espacio confirman el OK y
  // nada más: el Espacio que confirma no debe disparar la esquiva.
  if (G.modal) {
    if (k == 'enter' || k == ' ') {
      e.preventDefault?.();
      if (!e.repeat) confirmHint();
    }
    return;
  }
  // Menús: flechas arriba/abajo recorren los botones; Enter o Espacio
  // pulsan el que tiene el foco (comportamiento nativo del botón).
  if (G.state != 'play' && (k == 'arrowdown' || k == 'arrowup')) {
    e.preventDefault?.();
    moveMenuFocus(k == 'arrowdown' ? 1 : -1);
    return;
  }
  // F: pantalla completa, en el juego y en los menús (el navegador
  // solo la concede desde una tecla o un toque, como esta).
  if (k == 'f') {
    if (!e.repeat) toggleFullscreen();
    return;
  }
  // En pausa, P o Esc siguen, también si se pausó con la bomba abierta
  // (al dejar de verse el juego); jugando, con el panel no hay pausa.
  if ((k == 'p' || k == 'escape') && (G.state == 'pause' || !bombOpen())) {
    if (e.repeat) return;
    if (G.state == 'pause') {
      sfx('uiGo');
      play();
    } else pause();
  } else if (k == ' ' && G.state == 'play') {
    e.preventDefault?.();
    if (!e.repeat) dash();
  } else G.keys[k] = 1;
}
export function keyUp(e: { key: string }) {
  G.keys[e.key.toLowerCase()] = 0;
}
/* Joystick virtual. Llega en px CSS de pantalla y se guarda en px de
   la capa de pantalla, que con el zoom de la vista (camera.ts) son px
   de mundo: así se pinta bajo el dedo y su radio crece con el zoom. */
export function pointerDown(id: number, px: number, py: number) {
  // Un segundo dedo no roba el joystick al primero.
  if (G.joy) return false;
  px /= G.zoom;
  py /= G.zoom;
  G.joy = { id, ox: px, oy: py, x: px, y: py };
  return true;
}
export function pointerMove(id: number, px: number, py: number) {
  if (G.joy && id == G.joy.id) {
    px /= G.zoom;
    py /= G.zoom;
    const dx = px - G.joy.ox,
      dy = py - G.joy.oy;
    const k = Math.min(1, 40 / (Math.hypot(dx, dy) || 1));
    G.joy.x = G.joy.ox + dx * k;
    G.joy.y = G.joy.oy + dy * k;
  }
}
export function pointerUp(id: number) {
  if (G.joy && id == G.joy.id) G.joy = null;
}
// Al cambiar de ventana con una tecla pulsada el keyup no llega:
// sin esto el personaje seguiría andando solo al volver.
export function releaseAll() {
  G.keys = {};
  G.joy = null;
}
