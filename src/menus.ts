// Pantallas de menú que no son de una partida concreta: ajustes.
import { OPTS, saveOpts } from './settings';
import { beep, screen } from './sprites';
import { G } from './state';

const VOL_STEPS = [0, 0.25, 0.5, 0.75, 1];
const SHAKE_STEPS: [number, string][] = [
  [1, 'Normal'],
  [0.5, 'Suave'],
  [0, 'Desactivada'],
];

function nextOf<T>(list: T[], cur: T) {
  const i = list.indexOf(cur);
  return list[(i + 1) % list.length];
}

export function volumeLabel(v: number) {
  return v <= 0 ? 'Silencio' : Math.round(v * 100) + ' %';
}

/* Ajustes: cada botón rota su valor, se guarda al momento y la
   pantalla se refresca sin animación (mismo título). */
export function settingsScreen(back: () => void) {
  G.state = G.state === 'pause' ? 'pause' : 'menu';
  const shakeName = (SHAKE_STEPS.find(([v]) => v === OPTS.shake) || SHAKE_STEPS[0])[1];
  screen('Ajustes', 'Se guardan en este dispositivo.', [
    [
      'Volumen · ' + volumeLabel(OPTS.vol),
      () => {
        OPTS.vol = nextOf(VOL_STEPS, OPTS.vol) ?? 0.75;
        saveOpts();
        beep(660, 0.12, 'triangle', 0.1);
        settingsScreen(back);
      },
    ],
    [
      'Sacudida de cámara · ' + shakeName,
      () => {
        OPTS.shake =
          nextOf(
            SHAKE_STEPS.map(([v]) => v),
            OPTS.shake,
          ) ?? 1;
        saveOpts();
        settingsScreen(back);
      },
    ],
    [
      'Efectos · ' + (OPTS.lite ? 'Reducidos: menos partículas y destellos' : 'Completos'),
      () => {
        OPTS.lite = !OPTS.lite;
        saveOpts();
        settingsScreen(back);
      },
    ],
    ['Volver', back, 'aux'],
  ]);
}
