// Pantallas de menú que no son de una partida concreta: ajustes.
import { VERSION, canFullscreen, isFullscreen, toggleFullscreen } from './app';
import { legacyInfo } from './eternal';
import { backupScreen } from './progress';
import { canPromptInstall, framed, promptInstall, runningInstalled } from './pwa';
import { REC, type SfxName, applyVolumes, loadRecordings, sfx, soundsRecorded } from './audio';
import { type MusicPreview, type Sting, musicPreview, previewTrack, sting } from './music';
import { OPTS, saveOpts } from './settings';
import { screen, screenShown, tapMadeSound } from './sprites';
import {
  COMMON,
  KITS,
  META,
  SPECIAL,
  evolutionList,
  pips,
  rank,
  perm,
  legacy,
  resetProgress,
  stakeNow,
} from './expedition';
import { ACT_WAVES } from './campaign';
import { runXp } from './prestige';
import { G, menu } from './state';
import musicCredits from '../public/assets/music/CREDITOS.md?raw';
import sfxCredits from '../public/assets/sfx/CREDITOS.md?raw';
import type { MenuOption } from './types';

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

/* Resumen de la línea «Sonido» de Ajustes. */
function soundSummary() {
  if (OPTS.vol <= 0) return 'Silencio';
  return (
    'general ' +
    volumeLabel(OPTS.vol) +
    ', juego ' +
    volumeLabel(OPTS.sfx) +
    ', música ' +
    volumeLabel(OPTS.music) +
    ', menús ' +
    volumeLabel(OPTS.ui)
  );
}

/* Sonido: un volumen general y uno por canal, y si los efectos son
   grabados o sintetizados. Cada botón rota su valor, se guarda y se
   aplica al momento; el toque del menú ya suena con el volumen nuevo y
   el del juego toca una muestra. */
export function soundScreen(back: () => void) {
  const turn = (key: 'vol' | 'sfx' | 'ui' | 'music', fallback: number, after?: () => void) => () => {
    OPTS[key] = nextOf(VOL_STEPS, OPTS[key]) ?? fallback;
    saveOpts();
    applyVolumes();
    after?.();
    soundScreen(back);
  };
  screen('Sonido', 'El volumen general manda sobre los demás.', [
    ['Volumen general · ' + volumeLabel(OPTS.vol), turn('vol', 0.75)],
    [
      'Juego · ' + volumeLabel(OPTS.sfx),
      turn('sfx', 1, () => {
        tapMadeSound();
        sfx('dash');
      }),
      'half',
    ],
    ['Música · ' + volumeLabel(OPTS.music), turn('music', 1), 'half'],
    ['Menús · ' + volumeLabel(OPTS.ui), turn('ui', 1), 'half'],
    [
      'Tipo de sonido · ' + (OPTS.rec ? 'Grabados' : 'Sintetizados'),
      () => {
        flipRec();
        tapMadeSound();
        sfx('zHit');
        soundScreen(back);
      },
      'half',
    ],
    ['Probar sonidos · cada efecto', () => soundTestScreen(() => soundScreen(back)), 'aux half'],
    ['Probar música · actos y ambiente', () => musicTestScreen(() => soundScreen(back)), 'aux half'],
    ['Volver', back, 'aux'],
  ]);
}

/* Probar sonidos: cada grupo toca su siguiente efecto en cada toque,
   para oírlos en el móvil sin tener que provocarlos jugando. */
const SOUND_TEST: [string, [SfxName, string][]][] = [
  [
    'Disparos',
    [
      ['shot', 'variantes clásicas'],
      ['shotFire', 'Piromante'],
      ['shotCoil', 'Bobina'],
      ['shotScrap', 'Chatarrero'],
      ['shotLamp', 'Farolero'],
    ],
  ],
  [
    'Zombis',
    [
      ['zHit', 'impacto'],
      ['crit', 'crítico'],
      ['kill', 'baja'],
      ['killBig', 'baja de un bruto'],
      ['killSpit', 'baja de un escupidor'],
      ['killDimmer', 'baja de un Apagador'],
      ['groan', 'gruñido'],
      ['groanBig', 'gruñido de bruto'],
      ['gurgle', 'escupidor'],
      ['whisper', 'Apagador'],
      ['emerge', 'sale del suelo'],
      ['spit', 'escupitajo'],
      ['dimmerDrain', 'Apagador drenando la farola'],
    ],
  ],
  [
    'Tú',
    [
      ['hurt', 'daño'],
      ['acidHit', 'ácido'],
      ['heart', 'latido con poca vida'],
      ['dash', 'esquiva'],
      ['death', 'caída'],
    ],
  ],
  [
    'Oleadas y farola',
    [
      ['waveStart', 'empieza la oleada'],
      ['actStart', 'empieza un acto'],
      ['waveClear', 'oleada superada'],
      ['lampOut', 'la farola se apaga'],
      ['boom', 'explosión'],
    ],
  ],
  [
    'El Capataz',
    [
      ['bossArrive', 'llega'],
      ['foremanRoar', 'ruge'],
      ['foremanWindup', 'prepara la carga'],
      ['foremanCharge', 'carga'],
      ['foremanSlam', 'golpe'],
      ['foremanCrash', 'choca'],
      ['foremanRage', 'furia'],
    ],
  ],
  [
    'El Jardinero',
    [
      ['gardenerBloom', 'florece'],
      ['gardenerRootsWind', 'raíces bajo tierra'],
      ['gardenerRoots', 'raíces'],
      ['gardenerSnipWind', 'abre las tijeras'],
      ['gardenerSnip', 'tijeretazo'],
      ['gardenerLunge', 'embestida'],
      ['gardenerSeeds', 'semillas'],
    ],
  ],
  [
    'El Devorador',
    [
      ['devourerArrive', 'llega'],
      ['devourerRing', 'anillo'],
      ['devourerRain', 'lluvia de fuego'],
      ['devourerBurn', 'llamas'],
      ['devourerEclipse', 'eclipse'],
      ['devourerMaw', 'abre las fauces'],
      ['devourerBite', 'mordisco'],
      ['devourerDown', 'cae'],
    ],
  ],
];
const testAt = SOUND_TEST.map(() => 0);
let lastTest: [SfxName, string] | null = null;

function recLabel() {
  return OPTS.rec ? 'Grabados (muestras libres)' : 'Sintetizados';
}

function flipRec() {
  OPTS.rec = !OPTS.rec;
  saveOpts();
  if (OPTS.rec) void loadRecordings();
}

/* Lo que acaba de sonar, y cómo: así se comparan las dos versiones. */
function testLine(name: SfxName, label: string) {
  const how = soundsRecorded(name)
    ? 'grabado'
    : !OPTS.rec
      ? 'sintetizado'
      : REC[name]
        ? 'sintetizado (la grabación aún no ha cargado)'
        : 'sintetizado (no tiene grabación)';
  return label + ', ' + how;
}

export function soundTestScreen(back: () => void, playing = '') {
  const muted = OPTS.vol <= 0 || OPTS.sfx <= 0;
  screen(
    'Probar sonidos',
    muted
      ? 'El sonido del juego está en silencio: súbelo en la pantalla anterior.'
      : playing
        ? 'Suena: ' + playing + '.'
        : 'Cada toque en un grupo suena su siguiente efecto.',
    [
      ...SOUND_TEST.map(([group, list], g): MenuOption => {
        const [, next] = list[testAt[g]];
        return [
          group + ' · siguiente: ' + next,
          () => {
            const [name, label] = list[testAt[g]];
            testAt[g] = (testAt[g] + 1) % list.length;
            lastTest = [name, label + ' (' + group + ')'];
            tapMadeSound();
            sfx(name);
            soundTestScreen(back, testLine(...lastTest));
          },
        ];
      }),
      // Cambia de versión y repite lo último: la misma cosa, de las dos maneras.
      [
        'Tipo de sonido · ' + recLabel() + ': toca para cambiar' + (lastTest ? ' y repetir' : ''),
        () => {
          flipRec();
          if (!lastTest) return soundTestScreen(back);
          tapMadeSound();
          sfx(lastTest[0]);
          soundTestScreen(back, testLine(...lastTest));
        },
        'aux',
      ],
      ['Volver', back, 'aux'],
    ],
  );
}

/* Probar música: cada pieza en sus tres intensidades, los golpes
   musicales y el ambiente de cada acto, sin tener que llegar a ellos
   jugando. Mientras se está aquí manda lo elegido; al salir vuelve lo
   que toque según la partida. Con la música grabada, dice qué pista
   suena, y «Tipo de sonido» cambia a la generada para compararlas. */
const MUSIC_TEST: [string, MusicPreview][] = [
  ['tema del menú', { act: 0, heat: 0, boss: false }],
  ['la calle, tranquila', { act: 1, heat: 0.2, boss: false }],
  ['la calle, con la horda encima', { act: 1, heat: 0.95, boss: false }],
  ['la calle, contra el Capataz', { act: 1, heat: 0.95, boss: true }],
  ['el parque, tranquilo', { act: 2, heat: 0.2, boss: false }],
  ['el parque, con la horda encima', { act: 2, heat: 0.95, boss: false }],
  ['el parque, contra el Jardinero', { act: 2, heat: 0.95, boss: true }],
  ['el infierno, tranquilo', { act: 3, heat: 0.2, boss: false }],
  ['el infierno, con la horda encima', { act: 3, heat: 0.95, boss: false }],
  ['el infierno, contra el Devorador', { act: 3, heat: 0.95, boss: true }],
  ['el taller, entre oleadas', { act: 1, heat: 0, boss: false, rest: true }],
];
const STING_TEST: [Sting, string][] = [
  ['wave', 'empieza la oleada'],
  ['act', 'empieza un acto'],
  ['clear', 'oleada superada'],
  ['boss', 'llega un jefe'],
  ['bossDown', 'cae un jefe'],
  ['death', 'caes'],
  ['win', 'amanece: victoria'],
];
const AMB_TEST: [string, MusicPreview][] = [
  ['la calle', { act: 1, heat: 0, boss: false, quiet: true }],
  ['el parque', { act: 2, heat: 0, boss: false, quiet: true }],
  ['el infierno', { act: 3, heat: 0, boss: false, quiet: true }],
];
const musicAt = [0, 0, 0];
let musicPiece: MusicPreview = MUSIC_TEST[0][1];
let musicSaid: (() => string) | null = null; // lo que suena, rehecho al cambiar de tipo

/* Una pieza y, si suena grabada, la pista. */
function pieceLine(i: number) {
  const t = previewTrack(MUSIC_TEST[i][1]);
  return MUSIC_TEST[i][0] + (t ? ' (' + t + ')' : '');
}

export function musicTestScreen(back: () => void, playing = '') {
  const leave = () => {
    musicPreview(null);
    back();
  };
  const noMusic = OPTS.vol <= 0 || OPTS.music <= 0,
    noWorld = OPTS.vol <= 0 || OPTS.sfx <= 0;
  const next = (
    g: number,
    count: number,
    label: (i: number) => string,
    act: (i: number) => void,
    said = label,
  ): MenuOption => [
    ['Pieza', 'Golpes musicales', 'Ambiente'][g] + ' · siguiente: ' + label(musicAt[g]),
    () => {
      const i = musicAt[g];
      musicAt[g] = (i + 1) % count;
      act(i);
      tapMadeSound();
      musicSaid = () => said(i);
      musicTestScreen(back, said(i));
    },
  ];
  screen(
    'Probar música',
    noMusic
      ? 'La música está en silencio: súbela en la pantalla anterior.'
      : playing
        ? 'Suena: ' +
          playing +
          '.' +
          (noWorld ? ' El ambiente va con el volumen del juego, que está en silencio.' : '')
        : 'Cada toque suena lo siguiente. Al salir vuelve la música que toque.',
    [
      next(
        0,
        MUSIC_TEST.length,
        (i) => MUSIC_TEST[i][0],
        (i) => musicPreview((musicPiece = MUSIC_TEST[i][1])),
        pieceLine,
      ),
      next(
        1,
        STING_TEST.length,
        (i) => STING_TEST[i][1],
        (i) => {
          // El golpe suena en la tonalidad de la pieza que se está oyendo.
          musicPreview(musicPiece.act ? musicPiece : MUSIC_TEST[1][1]);
          sting(STING_TEST[i][0]);
        },
      ),
      next(
        2,
        AMB_TEST.length,
        (i) => AMB_TEST[i][0],
        (i) => musicPreview(AMB_TEST[i][1]),
      ),
      [
        'Tipo de sonido · ' + recLabel() + ': toca para cambiar',
        () => {
          flipRec();
          musicTestScreen(back, musicSaid && playing ? musicSaid() : '');
        },
        'aux',
      ],
      ['Volver · a la música del juego', leave, 'aux'],
    ],
  );
}

/* Ajustes: cada botón rota su valor, se guarda al momento y la
   pantalla se refresca sin animación (mismo título). */
/* Ajustes abiertos y a dónde vuelven, para rehacer la línea de
   pantalla completa si cambia por fuera (Esc, F11 o la tecla F). */
let settingsBack: (() => void) | null = null;
if (typeof document !== 'undefined' && document.addEventListener)
  document.addEventListener('fullscreenchange', () => {
    if (settingsBack && screenShown() === 'Ajustes') settingsScreen(settingsBack);
  });

export function settingsScreen(back: () => void) {
  G.state = G.state === 'pause' ? 'pause' : 'menu';
  settingsBack = back;
  const shakeName = (SHAKE_STEPS.find(([v]) => v === OPTS.shake) || SHAKE_STEPS[0])[1];
  screen('Ajustes', 'Se guardan en este dispositivo. Versión ' + VERSION + '.', [
    ['Sonido · ' + soundSummary(), () => soundScreen(() => settingsScreen(back))],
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
    // Fuera de la app instalada: instalarla (o cómo, donde el navegador
    // no tiene aviso propio).
    ...(!runningInstalled()
      ? [
          [
            'Instalar como app · sin conexión y en su propia ventana',
            () =>
              canPromptInstall()
                ? promptInstall().then((ok) => (ok ? settingsScreen(back) : undefined))
                : installScreen(() => settingsScreen(back)),
          ] as MenuOption,
        ]
      : []),
    // Solo donde el navegador la permite (en el iPhone, no). La línea
    // se rehace al cambiar (escuchador de arriba).
    ...(canFullscreen()
      ? [
          [
            'Pantalla completa · ' + (isFullscreen() ? 'Activada' : 'Desactivada') + ' (tecla F)',
            () => {
              sfx('uiTap');
              tapMadeSound();
              void toggleFullscreen();
            },
          ] as MenuOption,
        ]
      : []),
    // Solo desde el inicio: a media partida, en la pausa, no se ofrece.
    ...(G.state === 'menu'
      ? [
          [
            'Copia de seguridad · guardar o cargar el progreso',
            () => backupScreen(() => settingsScreen(back)),
            'aux',
          ] as MenuOption,
          [
            'Borrar progreso · empezar de cero (los ajustes se quedan)',
            () => resetScreen(back),
            'aux',
          ] as MenuOption,
        ]
      : []),
    ['Volver', back, 'aux'],
  ]);
}

const count = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);
/* Confirmación de borrar progreso: dice lo que se pierde con sus
   números y deja «No» como primera opción. */
export function resetScreen(back: () => void) {
  const P = META.prestige,
    perms = Object.values(META.perm).reduce((a, b) => a + b, 0),
    kits = Object.values(META.opened).filter(Boolean).length - 1;
  screen(
    '¿Borrar todo el progreso?',
    'Se pierde para siempre: ' +
      count(META.bank, 'ficha', 'fichas') +
      ', ' +
      count(perms, 'rango', 'rangos') +
      ' de potenciadores eternos, ' +
      count(kits, 'kit desbloqueado', 'kits desbloqueados') +
      ', el prestigio (nivel ' +
      P.lvl +
      '), el récord, las victorias y las noches, la expedición guardada y los puntos de las variantes clásicas. Los ajustes se quedan. No se puede deshacer.',
    [
      ['No, volver', () => settingsScreen(back)],
      [
        'Sí, borrarlo todo',
        () => {
          resetProgress();
          screen('Progreso borrado', 'Empiezas de cero, como la primera vez. Suerte ahí fuera.', [
            ['Volver al inicio', back],
          ]);
        },
        'aux',
      ],
    ],
  );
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

/* Confirmación antes de dejar la partida en curso. La expedición
   cobra como al caer (rogueQuit en expedition.ts): se dice cuánto. */
export function confirmLeave(action: () => void, back: () => void) {
  const q = G.runR,
    pays = !!q && !q.practice && !q.bench && !q.drill,
    stake = pays ? stakeNow() : 0,
    xp = pays ? runXp(q.cleared, ACT_WAVES) : 0,
    gain = [stake ? stake + ' fichas' : '', xp ? xp + ' XP' : ''].filter(Boolean).join(' y ');
  screen(
    '¿Abandonar?',
    pays
      ? 'Se acaba la expedición' +
          (gain ? ' y cobras como si cayeras: ' + gain + '.' : '. Aún no has ganado nada que cobrar.')
      : 'Se pierde la partida en curso.',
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
  if (next !== i) sfx('uiTick');
  buttons[next].focus();
}

/* Créditos: cada pieza de música y cada pack de sonidos sale de los
   CREDITOS.md que acompañan a los ficheros (los mismos que escriben
   tools/musica.py y tools/muestras.py), así no hay dos listas que
   mantener. Se meten en el bundle como texto: sin red ni fetch, así
   que se ven también sin conexión. */
export function creditList(md: string) {
  const out: string[] = [];
  for (const line of md.split('\n')) {
    const m = /^- .*?«([^»]+)», de ([^:]+):/.exec(line);
    if (m) out.push('«' + m[1] + '», de ' + m[2].trim());
  }
  return out;
}
export function creditsScreen(back: () => void) {
  G.state = G.state === 'pause' ? 'pause' : 'menu';
  const box = document.createElement('div');
  box.className = 'credits';
  const phaser = (window as unknown as { Phaser?: { VERSION?: string } }).Phaser?.VERSION;
  const section = (title: string, lines: string[]) => {
    const h = document.createElement('h2');
    h.textContent = title;
    const ul = document.createElement('ul');
    for (const l of lines) {
      const li = document.createElement('li');
      li.textContent = l;
      ul.append(li);
    }
    box.append(h, ul);
  };
  section('Motor y letra', [
    'Phaser ' +
      (phaser || '3') +
      ', © 2024 Richard Davey y Phaser Studio Inc. Licencia MIT (vendor/phaser-LICENSE.md).',
    'Big Shoulders Display, para los títulos. SIL Open Font License 1.1 (assets/fonts/OFL.txt).',
    'Hecho con TypeScript y Vite.',
  ]);
  section('Música · dominio público (CC0)', creditList(musicCredits));
  section('Sonidos · dominio público (CC0)', creditList(sfxCredits));
  screen(
    'Créditos',
    'Última farola · Chatarra y sangre, versión ' +
      VERSION +
      '.\nDe dónde sale cada fichero, en assets/music/CREDITOS.md y assets/sfx/CREDITOS.md.',
    [['Volver', back, 'aux']],
    box,
  );
}

/* Cómo instalar el juego donde el navegador no lo ofrece con un botón
   propio (Safari, o Chrome antes de que avise). */
export function installScreen(back: () => void) {
  if (framed()) {
    screen(
      'Instalar como app',
      'Aquí el juego va dentro de otra página (como la prueba en claude.ai), y el navegador solo instala la página de fuera: desde aquí no se puede.\n\n' +
        'Ábrelo en su propia dirección, damoncaos.github.io/ultima-farola-chatarra-y-sangre, e instálalo desde allí.',
      [['Volver', back, 'aux']],
    );
    return;
  }
  screen(
    'Instalar como app',
    'Instalado, el juego se abre en su propia ventana o a pantalla completa, con su icono, y funciona sin conexión. Según dónde juegues:\n\n' +
      '• PC con Chrome o Edge: el botón de instalar de la barra de direcciones, o menú › Instalar.\n' +
      '• Android con Chrome: menú ⋮ › Añadir a pantalla de inicio › Instalar.\n' +
      '• iPhone o iPad con Safari: botón Compartir › Añadir a pantalla de inicio.\n' +
      '• Firefox en el PC no instala apps web: usa Chrome o Edge.\n\n' +
      'En el iPhone la app guarda aparte de Safari: pasa tu progreso con Ajustes › Copia de seguridad.',
    [['Volver', back, 'aux']],
  );
}
