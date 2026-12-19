/* ===== Campaña de la expedición: tres actos de diez oleadas =====
   La calle (1-10), el parque (11-20) y el infierno (21-30). Cada acto
   acaba con su jefe y, tras los dos primeros, se decide si extraer el
   botín o seguir al siguiente. Seguir multiplica lo que se cobra al
   final, pero caer después de haber seguido cobra solo la mitad.

   No importa nada: lo usan el guardado (runsave.ts), el modo
   (expedition.ts), el bucle y el dibujo, y así no crea ciclos. */
export const ACT_WAVES = 10;
export const ACTS = 3;
export const CAMPAIGN_WAVES = ACT_WAVES * ACTS;
export const ACT_NAMES = ['La calle', 'El parque', 'El infierno'];
export const BOSS_NAMES = ['El Capataz', 'El Jardinero', 'El Devorador de luz'];
/* Multiplicador del botín según el acto en que se cobra: extraer tras
   el acto 1, tras el 2 o ganar el 3. */
export const ACT_PAYOUT = [1, 1.25, 1.5];
/* Parte de las fichas que se cobra al caer después de haber seguido
   tras un jefe. Antes de seguir, caer lo paga todo, como siempre. */
export const ONWARD_LOSS = 0.5;

/* Acto de una oleada: 1, 2 o 3. */
export function actOf(wave: number) {
  return Math.min(ACTS, Math.max(1, Math.ceil(wave / ACT_WAVES)));
}
/* Oleada dentro de su acto: 1 a 10. Los contratos (3, 6 y 9) y la
   caravana (8) se repiten en cada acto. */
export function actWave(wave: number) {
  return ((Math.max(1, wave) - 1) % ACT_WAVES) + 1;
}
/* ===== Amenaza =====
   La presión crece sola con la oleada: la vida de los zombis se
   multiplica en cada oleada por el crecimiento de su acto (growth).
   En la calle crece deprisa, para que sin prestigio se caiga hacia la
   oleada 7-8; en el parque y el infierno, más despacio, porque el
   taller ya no da más y solo el prestigio sigue sumando. Cada jefe
   multiplica su vida por boss[acto] y el daño de sus ataques por
   bite[acto]; siegeBite es lo que muerde un zapador al poste del
   asedio por segundo. Es un objeto para que los simuladores de tools/
   prueben valores sin recompilar; el juego no lo cambia. */
export const TUNE = { growth: [1.16, 1.13, 1.1], boss: [2.5, 3, 3], bite: [1.3, 1.5, 2], siegeBite: 6 };
export function threat(wave: number) {
  let k = 1;
  for (let w = 2; w <= wave; w++) k *= TUNE.growth[Math.min(TUNE.growth.length, actOf(w)) - 1];
  return k;
}
/* Oleadas de jefe: la última de cada acto. */
export function bossWave(wave: number) {
  return wave >= ACT_WAVES && wave <= CAMPAIGN_WAVES && wave % ACT_WAVES === 0;
}
export function romanAct(act: number) {
  return ['I', 'II', 'III'][act - 1] || String(act);
}
