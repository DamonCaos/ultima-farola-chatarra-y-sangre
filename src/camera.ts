// Mundo más grande que la pantalla: la arena mide G.W × G.H y se ve
// una ventana de G.VW × G.VH que sigue al jugador. La cámara de Phaser
// (engine.ts) se coloca en G.view, la misma posición con la que se
// dibuja la capa de efectos, así suelo y efectos no se desfasan.
import { G } from './state';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* Acercamiento de la vista en pantallas grandes. Sin él, un monitor de
   1920×1080 veía casi el mapa entero y todo salía diminuto. Se toma
   como referencia una vista de 1280×800 (la del portátil donde se
   calibró el juego): si el lado corto de la ventana pasa de VIEW_SHORT
   px, se amplía para que se vea esa misma porción de mundo. El móvil
   (lado corto de 360 a 430 px) y los portátiles pequeños no cambian.
   Devuelve px CSS por px de mundo. */
export const VIEW_SHORT = 800;
export function viewZoom(w: number, h: number) {
  return clamp(Math.min(w, h) / VIEW_SHORT, 1, 3);
}

/* Tamaño del mundo para una pantalla: ~1,4-1,45 veces la ventana,
   con mínimos para que en móvil también haya mapa que recorrer. */
export function worldSize(vw: number, vh: number) {
  return { w: Math.round(Math.max(vw * 1.45, 820)), h: Math.round(Math.max(vh * 1.4, 900)) };
}
/* Dónde quiere estar la cámara: el jugador centrado, adelantando un
   poco la vista hacia donde se mueve, sin salirse del mundo. */
export function cameraTarget() {
  const p = G.p;
  const fx = p ? p.x + clamp((p.mvx || 0) * 0.22, -70, 70) : G.W / 2,
    fy = p ? p.y + clamp((p.mvy || 0) * 0.18, -55, 55) : G.H / 2;
  return {
    x: clamp(fx - G.VW / 2, 0, Math.max(0, G.W - G.VW)),
    y: clamp(fy - G.VH / 2, 0, Math.max(0, G.H - G.VH)),
  };
}
/* Seguimiento suave e independiente del framerate; snap la coloca
   de golpe (inicio de oleada, cambio de tamaño de ventana). */
export function updateCamera(dt: number, snap = false) {
  const t = cameraTarget(),
    k = snap ? 1 : 1 - Math.exp(-dt * 6.5);
  G.cam.x += (t.x - G.cam.x) * k;
  G.cam.y += (t.y - G.cam.y) * k;
}
export function snapCamera() {
  updateCamera(0, true);
  G.view.x = G.cam.x;
  G.view.y = G.cam.y;
}
/* ¿Se ve este punto (con margen) en la ventana actual? */
export function inView(px: number, py: number, margin = 0) {
  return (
    px >= G.view.x - margin &&
    px <= G.view.x + G.VW + margin &&
    py >= G.view.y - margin &&
    py <= G.view.y + G.VH + margin
  );
}
