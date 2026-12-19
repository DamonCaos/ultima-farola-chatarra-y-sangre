// Pantallas de menú que no son de una partida concreta: ajustes.
import { legacyInfo } from './eternal';
import { OPTS, saveOpts } from './settings';
import { beep, screen } from './sprites';
import { COMMON, KITS, SPECIAL, evolutionList, fichaMult, pips, rank, perm, legacy } from './expedition';
import { G, menu } from './state';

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

/* Línea de estadísticas del final de partida. */
export function formatTime(s: number) {
  const t = Math.max(0, Math.floor(s));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
export function statsLine() {
  const peak = G.runR?.kit === 'marks' && G.runR.peak > 1 ? ' · Mejor cadena ×' + G.runR.peak : '';
  return 'Bajas ' + G.stats.kills + ' · Tiempo ' + formatTime(G.stats.time) + peak;
}

/* Resumen de la partida para la pausa: con qué juegas ahora mismo. */
export function runSummary() {
  const q = G.runR;
  if (!q) return 'Oleada ' + G.wave + ' · ' + G.score + ' pts · ' + statsLine();
  const ups = [...SPECIAL[q.kit], ...COMMON]
    .filter(([key]) => rank(key) > 0)
    .map(([key, name, , , max]) => name + ' ' + pips(rank(key), max));
  const evos = evolutionList()
    .filter(([key]) => q.ev[key])
    .map(([, name]) => name);
  return (
    KITS[q.kit].name +
    (q.diff === 'pesadilla' ? ' · Pesadilla' : '') +
    ' · Oleada ' +
    G.wave +
    ' · ' +
    q.scrap +
    ' ⚙\n' +
    (evos.length ? 'Evoluciones: ' + evos.join(', ') + '\n' : '') +
    (ups.length ? 'Mejoras: ' + ups.join(' · ') + '\n' : 'Sin mejoras todavía\n') +
    (perm('second') ? '🕯 Segunda mecha: ' + (q.revived ? 'gastada' : 'lista') + '\n' : '') +
    (legacy() ? 'Legado: ' + legacyInfo(legacy())[1] + '\n' : '') +
    statsLine()
  );
}

/* Confirmación antes de perder la partida en curso. */
export function confirmLeave(action: () => void, back: () => void) {
  const q = G.runR,
    stake = q && !q.practice && q.earned > 0 ? Math.round(q.earned * fichaMult()) : 0;
  screen(
    '¿Abandonar?',
    'Se pierde la partida en curso' + (stake ? ' y las ' + stake + ' fichas en juego.' : '.'),
    [
      ['Seguir jugando', back],
      ['Abandonar', action, 'aux'],
    ],
  );
}

/* Navegación con teclado: mueve el foco al botón activo siguiente o
   anterior del menú (dando la vuelta); sin foco, empieza por el
   primero o el último. */
export function moveMenuFocus(dir: 1 | -1) {
  const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>('button')).filter((b) => !b.disabled);
  if (!buttons.length) return;
  const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next = i < 0 ? (dir > 0 ? 0 : buttons.length - 1) : (i + dir + buttons.length) % buttons.length;
  buttons[next].focus();
}
