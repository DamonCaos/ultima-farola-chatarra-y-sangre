// Bus de efectos: la lógica avisa de momentos con impacto visual
// (muerte, disparo, paso, aparición, golpe fuerte) y quien dibuja los
// adorna. Con Phaser los recoge phaserfx.ts con partículas y tweens;
// sin Phaser (tests, respaldo) nadie escucha y no cuesta nada: las
// llamadas comprueban fxOn() antes de crear el evento. Solo efectos:
// ningún evento cambia vida, daño, posiciones ni tiempos de juego.
import type { Zombie } from './types';

export type FxEvent =
  // Zombi abatido; crit si el golpe final fue crítico.
  | { t: 'kill'; z: Zombie; crit: boolean }
  // Disparo del jugador: boca del arma y ángulo.
  | { t: 'shot'; x: number; y: number; a: number }
  // Apoyo de un pie: dónde, hacia dónde iba y si pisa fuerte.
  | { t: 'step'; x: number; y: number; vx: number; heavy: boolean }
  // Zombi que aparece a la vista (sale del suelo).
  | { t: 'spawn'; z: Zombie }
  // Golpe fuerte (explosión, crítico que mata, Capataz): tirón de zoom.
  | { t: 'punch'; k: number };

let listener: ((e: FxEvent) => void) | null = null;
export function onFx(fn: ((e: FxEvent) => void) | null) {
  listener = fn;
}
export function fxOn() {
  return listener !== null;
}
export function fx(e: FxEvent) {
  listener?.(e);
}
