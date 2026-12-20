// Sonido del juego: un catálogo de efectos con nombre, sintetizados al
// momento con Web Audio. Muchos tienen además grabaciones CC0
// (public/assets/sfx, tabla REC) que suenan en su lugar si el jugador
// las quiere (OPTS.rec) y ya están cargadas; si no, el sintetizado.
//
// - sfx('nombre') toca un efecto de SFX. Los números de cada sonido
//   viven aquí, no repartidos por el código: para afinar uno basta con
//   tocar su línea.
// - Canales: juego ('sfx'), menús ('ui') y música ('music'), cada uno
//   con su volumen (OPTS), hacia un general con compresor para que los
//   golpes simultáneos no saturen.
// - Límite de voces: cada efecto tiene un máximo de copias sonando a la
//   vez y un hueco mínimo entre dos, y hay un tope global. Una cadencia
//   de disparo alta o veinte bajas de golpe no amontonan cientos de
//   nodos. Los huecos son tablas fijas: no se crea nada para llevar la
//   cuenta.
// - Mezcla: cada efecto tiene prioridad. Lo frecuente (disparos,
//   impactos, bajas) solo puede ocupar parte de las voces y se agacha
//   (ducking) cuando suena un golpe grande; así nunca tapa a un jefe ni
//   el aviso de que te están mordiendo. sfxAt() coloca el sonido en
//   estéreo según dónde pasa en pantalla y lo apaga si pasa fuera.
// - Azar propio (variación de tono y del ruido): no toca R(), así que el
//   sonido no cambia el azar de la partida.
// - El contexto se crea con el primer toque o tecla (los navegadores no
//   dejan sonar antes) y se suspende con la pestaña oculta.
import { OPTS } from './settings';
import { G } from './state';
import { tracksGesture } from './tracks';

export type Channel = 'sfx' | 'ui' | 'music';

/* Capas de un efecto, con los parámetros en el orden de las funciones
   de antes para poder compararlos:
   - sweep: oscilador que cae a un tercio de su tono, con ±7 % de
     variación (el beep de siempre);
   - tone: oscilador de tono fijo (los pitidos de la bomba);
   - glide: oscilador que va de f a f·to (sube si to > 1), con una
     variación pequeña;
   - noise: ruido blanco filtrado; en paso bajo, el filtro se cierra.
   at retrasa la capa (segundos): con él se encadenan notas dentro de un
   mismo efecto. atk es un ataque suave (segundos) en vez de empezar de
   golpe: para gruñidos, rugidos y oleajes. */
type Layer =
  | {
      k: 'osc';
      f: number;
      to: number;
      jit: number;
      t: number;
      w: OscillatorType;
      v: number;
      at: number;
      atk: number;
    }
  | {
      k: 'noise';
      t: number;
      v: number;
      f: number;
      filter: BiquadFilterType;
      q: number;
      at: number;
      atk: number;
    };

const osc = (
  f: number,
  to: number,
  jit: number,
  t: number,
  w: OscillatorType,
  v: number,
  at: number,
  atk: number,
): Layer => ({
  k: 'osc',
  f,
  to,
  jit,
  t,
  w,
  v,
  at,
  atk,
});
const sweep = (f: number, t: number, w: OscillatorType, v: number, at = 0) =>
  osc(f, 1 / 3, 0.07, t, w, v, at, 0);
const tone = (f: number, t: number, w: OscillatorType, v: number, at = 0, atk = 0) =>
  osc(f, 1, 0, t, w, v, at, atk);
const glide = (f: number, to: number, t: number, w: OscillatorType, v: number, at = 0, atk = 0) =>
  osc(f, to, 0.03, t, w, v, at, atk);
const noise = (
  t: number,
  v: number,
  f: number,
  filter: BiquadFilterType = 'lowpass',
  at = 0,
  atk = 0,
  q = 0,
): Layer => ({
  k: 'noise',
  t,
  v,
  f,
  filter,
  q,
  at,
  atk,
});

/* Prioridad: 0 lo frecuente (disparos, impactos, bajas, gruñidos), que
   solo usa parte de las voces y se agacha con los golpes grandes; 1 lo
   normal; 2 lo que no se puede perder (jefes, daño, bomba). */
type Prio = 0 | 1 | 2;
const PRIO_VOICES = [14, 20, 24];

interface Sound {
  bus: Channel;
  layers: Layer[];
  prio: Prio;
  duck: number; // cuánto agacha lo frecuente al sonar (0 = nada)
  voices: number; // copias a la vez
  gap: number; // segundos mínimos entre dos
  vary: number; // subida de tono al azar (0,25 = hasta +25 %)
  dur: number;
  until: Float64Array; // fin de cada copia sonando
  last: number;
}

interface SoundOpts {
  bus?: Channel;
  prio?: Prio;
  duck?: number;
  vol?: number; // multiplica todas las capas (para nivelar sin tocar sus proporciones)
  voices?: number;
  gap?: number;
  vary?: number;
}

function def(layers: Layer[], o: SoundOpts = {}): Sound {
  const voices = o.voices ?? 2;
  if (o.vol) layers = layers.map((l) => ({ ...l, v: l.v * o.vol }));
  return {
    bus: o.bus ?? 'sfx',
    layers,
    prio: o.prio ?? 1,
    duck: o.duck ?? 0,
    voices,
    gap: o.gap ?? 0,
    vary: o.vary ?? 0,
    dur: Math.max(...layers.map((l) => l.at + l.t)),
    until: new Float64Array(voices),
    last: -1,
  };
}

/* ===== Catálogo =====
   Los números son tono (Hz), duración (s), forma de onda y volumen.
   Lo frecuente va con prioridad 0; lo que avisa de algo serio, con 2.
   duck agacha lo frecuente mientras suena (jefes, explosiones).
   Nivelado midiendo cada efecto renderizado (OfflineAudioContext) y
   con un paso alto de 300 Hz, como el altavoz de un móvil: lo que solo
   tenía graves (la farola que se apaga, el latido, el impacto) lleva
   ahora algo de medios para que se oiga sin cascos. */
export const SFX = {
  // Disparos: uno por kit y el de siempre para las variantes clásicas.
  shot: def(
    [sweep(220, 0.07, 'square', 0.025), noise(0.06, 0.05, 3200, 'highpass'), noise(0.09, 0.05, 900)],
    { voices: 4, gap: 0.04, prio: 0, vary: 0.04 },
  ),
  // Piromante: chasquido cálido con chisporroteo.
  shotFire: def(
    [noise(0.09, 0.06, 1400), glide(180, 0.4, 0.08, 'sawtooth', 0.02), noise(0.03, 0.02, 5000, 'highpass')],
    { voices: 4, gap: 0.04, prio: 0, vary: 0.05, vol: 1.7 },
  ),
  // Bobina: chispazo eléctrico con zumbido.
  shotCoil: def(
    [
      glide(1400, 0.22, 0.06, 'square', 0.016),
      noise(0.05, 0.05, 3000, 'bandpass', 0, 0, 4),
      tone(90, 0.04, 'sawtooth', 0.02),
    ],
    { voices: 4, gap: 0.04, prio: 0, vary: 0.05, vol: 1.35 },
  ),
  // Chatarrero: golpe metálico, con armónicos que no casan (chapa).
  shotScrap: def(
    [
      tone(1250, 0.05, 'triangle', 0.02),
      tone(1830, 0.04, 'triangle', 0.012),
      noise(0.07, 0.05, 1000),
      sweep(200, 0.05, 'square', 0.014),
    ],
    { voices: 4, gap: 0.04, prio: 0, vary: 0.05, vol: 1.4 },
  ),
  // Farolero: destello limpio y brillante.
  shotLamp: def(
    [glide(1500, 0.4, 0.07, 'sine', 0.03), noise(0.04, 0.03, 3800, 'highpass'), noise(0.07, 0.035, 800)],
    { voices: 4, gap: 0.04, prio: 0, vary: 0.04, vol: 0.9 },
  ),

  // Impactos y bajas
  zHit: def([noise(0.07, 0.06, 1100), glide(220, 0.5, 0.06, 'triangle', 0.04)], {
    voices: 3,
    gap: 0.045,
    prio: 0,
    vary: 0.15,
    vol: 1.3,
  }),
  crit: def(
    [
      noise(0.05, 0.05, 2500, 'highpass'),
      tone(1600, 0.03, 'square', 0.015),
      glide(180, 0.33, 0.08, 'sine', 0.05),
    ],
    { voices: 2, gap: 0.06, vary: 0.08, vol: 1.4 },
  ),
  kill: def(
    [sweep(110, 0.12, 'sawtooth', 0.04), noise(0.16, 0.1, 520), noise(0.1, 0.09, 1400, 'bandpass', 0, 0, 1)],
    { voices: 4, gap: 0.03, prio: 0 },
  ),
  killBig: def(
    [
      sweep(80, 0.2, 'sawtooth', 0.05),
      noise(0.28, 0.13, 380),
      glide(70, 0.5, 0.3, 'sine', 0.09),
      noise(0.2, 0.06, 1000, 'bandpass', 0, 0, 1),
    ],
    { gap: 0.05, vary: 0.06, vol: 1.4 },
  ),
  killSpit: def([noise(0.2, 0.1, 900, 'bandpass', 0, 0, 2), glide(300, 0.3, 0.15, 'triangle', 0.04)], {
    voices: 3,
    gap: 0.04,
    prio: 0,
    vary: 0.1,
    vol: 1.25,
  }),
  killDimmer: def(
    [
      tone(1760, 0.3, 'sine', 0.03),
      tone(2637, 0.25, 'sine', 0.02, 0.03),
      noise(0.12, 0.03, 6000, 'highpass'),
      sweep(110, 0.12, 'sawtooth', 0.03),
    ],
    { gap: 0.05, vary: 0.05, vol: 0.7 },
  ),
  boom: def([noise(0.45, 0.22, 900), tone(55, 0.4, 'sine', 0.12)], { voices: 3, gap: 0.05, duck: 0.25 }),

  // Zombis: presencia, salir del suelo y ataques a distancia
  groan: def(
    [
      noise(0.9, 0.05, 420, 'lowpass', 0, 0.15),
      glide(95, 0.74, 0.85, 'sawtooth', 0.012, 0, 0.2),
      glide(190, 0.74, 0.8, 'triangle', 0.02, 0, 0.15),
    ],
    { gap: 0.4, prio: 0, vary: 0.12 },
  ),
  groanBig: def(
    [
      noise(1.1, 0.07, 300, 'lowpass', 0, 0.2),
      glide(62, 0.77, 1.1, 'sawtooth', 0.018, 0, 0.25),
      glide(124, 0.77, 1, 'triangle', 0.025, 0, 0.2),
    ],
    { voices: 1, gap: 0.6, prio: 0, vary: 0.08 },
  ),
  gurgle: def(
    [noise(0.6, 0.06, 700, 'bandpass', 0, 0.05, 3), glide(260, 0.7, 0.5, 'triangle', 0.02, 0, 0.1)],
    {
      voices: 1,
      gap: 0.5,
      prio: 0,
      vary: 0.1,
      vol: 0.8,
    },
  ),
  whisper: def(
    [
      noise(0.9, 0.025, 3000, 'highpass', 0, 0.3),
      glide(880, 0.75, 1, 'sine', 0.012, 0, 0.4),
      glide(1320, 0.75, 1, 'sine', 0.008, 0, 0.4),
    ],
    { voices: 1, gap: 0.8, prio: 0, vary: 0.06, vol: 0.45 },
  ),
  emerge: def(
    [
      noise(0.6, 0.12, 260, 'lowpass', 0, 0.05),
      glide(60, 0.66, 0.5, 'sine', 0.08),
      noise(0.25, 0.06, 1500, 'bandpass', 0.1, 0, 1),
    ],
    { gap: 0.12, vary: 0.1 },
  ),
  spit: def([glide(220, 2.4, 0.08, 'triangle', 0.04), noise(0.12, 0.06, 1200, 'bandpass', 0, 0, 2)], {
    gap: 0.08,
    vary: 0.1,
    vol: 1.7,
  }),
  acidHit: def(
    [
      noise(0.35, 0.06, 4000, 'highpass'),
      noise(0.15, 0.06, 900, 'bandpass', 0, 0, 2),
      glide(300, 0.4, 0.1, 'square', 0.015),
    ],
    { voices: 1, gap: 0.2, prio: 2, vol: 0.7 },
  ),
  dimmerDrain: def(
    [
      glide(220, 0.5, 0.7, 'sawtooth', 0.015, 0, 0.15),
      glide(440, 0.5, 0.7, 'sine', 0.03, 0, 0.1),
      noise(0.6, 0.02, 2000, 'bandpass', 0, 0, 6),
    ],
    { voices: 1, gap: 0.6, vol: 0.55 },
  ),

  // Jugador
  hurt: def(
    [noise(0.14, 0.18, 1400), glide(220, 0.5, 0.12, 'square', 0.05), glide(120, 0.5, 0.16, 'sine', 0.08)],
    { voices: 1, gap: 0.25, prio: 2, vary: 0.08 },
  ),
  heart: def(
    [
      glide(150, 0.4, 0.12, 'sine', 0.2),
      noise(0.05, 0.06, 600, 'bandpass', 0, 0, 1.2),
      glide(130, 0.4, 0.14, 'sine', 0.15, 0.16),
      noise(0.05, 0.045, 550, 'bandpass', 0.16, 0, 1.2),
    ],
    { voices: 1, gap: 0.4, prio: 2 },
  ),
  dash: def([sweep(600, 0.15, 'triangle', 0.08), noise(0.15, 0.04, 1800, 'bandpass', 0, 0.03, 1)]),
  death: def([sweep(70, 0.6, 'sine', 0.15), noise(0.8, 0.14, 900), glide(160, 0.25, 0.9, 'sawtooth', 0.07)], {
    voices: 1,
    prio: 2,
    duck: 0.6,
  }),
  power: def([sweep(900, 0.25, 'triangle', 0.1)]),
  powerBomb: def([sweep(70, 0.6, 'sawtooth', 0.2), noise(0.6, 0.12, 700)], { voices: 1, prio: 2, duck: 0.5 }),
  rescue: def([sweep(440, 0.2, 'triangle', 0.1)]),
  flankWarn: def([sweep(320, 0.18, 'square', 0.06)], { prio: 2 }),
  flankIn: def([sweep(150, 0.22, 'sawtooth', 0.07)], { prio: 2, duck: 0.2, vol: 1.5 }),

  // Oleadas
  waveStart: def(
    [
      tone(196, 0.9, 'triangle', 0.05, 0, 0.08),
      tone(294, 0.8, 'triangle', 0.035, 0.12, 0.08),
      noise(0.9, 0.03, 300, 'lowpass', 0, 0.2),
    ],
    { voices: 1, prio: 2, duck: 0.3 },
  ),
  actStart: def(
    [
      tone(98, 1.6, 'sawtooth', 0.035, 0, 0.3),
      tone(147, 1.5, 'triangle', 0.05, 0, 0.3),
      noise(1.6, 0.06, 400, 'lowpass', 0, 0.5),
      tone(196, 1.4, 'sine', 0.04, 0.4, 0.2),
    ],
    { voices: 1, prio: 2, duck: 0.4, vol: 1.4 },
  ),
  waveClear: def(
    [tone(523, 0.35, 'sine', 0.06), tone(659, 0.35, 'sine', 0.05, 0.1), tone(784, 0.6, 'sine', 0.05, 0.2)],
    { voices: 1, prio: 2, vol: 0.55 },
  ),

  // Expedición: kits, farola y encuentros
  scrap: def([sweep(840, 0.07, 'triangle', 0.03)], { voices: 3, gap: 0.03, vary: 240 / 840, prio: 0 }),
  chain: def([sweep(140, 0.14, 'triangle', 0.09), noise(0.18, 0.09, 1600)]),
  discharge: def([sweep(540, 0.17, 'triangle', 0.11), noise(0.2, 0.05, 2600, 'bandpass', 0, 0, 3)], {
    duck: 0.2,
  }),
  droneOver: def([sweep(770, 0.16, 'triangle', 0.11)]),
  acidSplash: def([sweep(125, 0.18, 'triangle', 0.05), noise(0.16, 0.1, 1000, 'bandpass', 0, 0, 1.5)], {
    voices: 3,
    gap: 0.03,
    prio: 1,
  }),
  revive: def([sweep(660, 0.35, 'triangle', 0.13), glide(330, 2, 0.6, 'sine', 0.06, 0.1, 0.1)], {
    voices: 1,
    prio: 2,
    duck: 0.5,
  }),
  bossArrive: def(
    [
      sweep(55, 0.7, 'sawtooth', 0.16),
      noise(0.9, 0.1, 400, 'lowpass', 0, 0.2),
      tone(110, 0.8, 'triangle', 0.04, 0, 0.1),
    ],
    { voices: 1, prio: 2, duck: 0.6 },
  ),
  bossDown: def(
    [sweep(60, 0.5, 'sawtooth', 0.18), noise(0.9, 0.15, 700), glide(330, 2, 0.8, 'triangle', 0.05, 0.2, 0.1)],
    { voices: 1, prio: 2, duck: 0.7 },
  ),
  caravanSafe: def([sweep(660, 0.3, 'triangle', 0.12)], { voices: 1, prio: 2 }),
  caravanLost: def([sweep(90, 0.4, 'sawtooth', 0.12)], { voices: 1, prio: 2 }),
  lampOut: def(
    [
      sweep(90, 0.36, 'sine', 0.09),
      glide(520, 0.25, 0.5, 'triangle', 0.06),
      noise(0.3, 0.04, 1500, 'bandpass', 0, 0, 2),
    ],
    { voices: 1, prio: 2 },
  ),
  fuseFound: def([sweep(690, 0.14, 'triangle', 0.11)], { voices: 1, prio: 2 }),
  lampFix: def([sweep(460, 0.34, 'triangle', 0.12)], { voices: 1, prio: 2 }),
  relayDone: def([sweep(540, 0.36, 'triangle', 0.13)], { voices: 1, prio: 2 }),
  repair: def([sweep(520, 0.32, 'triangle', 0.12)], { voices: 1, prio: 2 }),

  // Bomba
  bombOpen: def([tone(880, 0.09, 'square', 0.05)], { voices: 1, prio: 2 }),
  bombCut: def([tone(520, 0.12, 'triangle', 0.09)], { prio: 2 }),
  bombWrong: def([tone(160, 0.25, 'sawtooth', 0.11)], { voices: 1, prio: 2, vol: 1.4 }),
  bombDefused: def(
    [tone(660, 0.16, 'triangle', 0.11), tone(880, 0.22, 'triangle', 0.11), tone(1320, 0.3, 'triangle', 0.09)],
    { voices: 1, prio: 2 },
  ),
  bombBlast: def([noise(0.7, 0.3, 700), tone(55, 0.7, 'sine', 0.18), noise(0.5, 0.1, 1500)], {
    voices: 1,
    prio: 2,
    duck: 0.8,
  }),
  bombTick: def([tone(980, 0.06, 'square', 0.04)], { voices: 1, prio: 2 }),
  flashNote: def([tone(392, 0.22, 'sine', 0.07)], { prio: 2 }),

  // El Capataz (acto I): golpes de obra, chapa y un rugido grave.
  foremanRage: def(
    [
      sweep(48, 0.9, 'sawtooth', 0.2),
      noise(1, 0.12, 500, 'lowpass', 0, 0.1),
      glide(90, 0.66, 1, 'sawtooth', 0.05, 0, 0.15),
    ],
    { voices: 1, prio: 2, duck: 0.5 },
  ),
  foremanSummon: def([sweep(82, 0.55, 'sawtooth', 0.14), noise(0.6, 0.08, 300, 'lowpass', 0, 0.1)], {
    voices: 1,
    prio: 2,
    duck: 0.3,
  }),
  foremanWindup: def([glide(100, 2.2, 0.35, 'square', 0.06), noise(0.35, 0.03, 800, 'bandpass', 0, 0.2, 1)], {
    voices: 1,
    prio: 2,
  }),
  foremanWindup2: def(
    [glide(130, 2.3, 0.3, 'square', 0.07), noise(0.3, 0.035, 900, 'bandpass', 0, 0.15, 1)],
    {
      voices: 1,
      prio: 2,
    },
  ),
  foremanCharge: def([sweep(64, 0.4, 'sawtooth', 0.16), noise(0.5, 0.1, 700)], {
    voices: 1,
    prio: 2,
    duck: 0.3,
  }),
  foremanSlam: def(
    [sweep(58, 0.5, 'sawtooth', 0.2), noise(0.45, 0.2, 900), glide(70, 0.43, 0.5, 'sine', 0.15)],
    { voices: 1, prio: 2, duck: 0.6 },
  ),
  foremanCrash: def(
    [
      sweep(52, 0.45, 'sawtooth', 0.18),
      noise(0.4, 0.12, 1200, 'bandpass', 0, 0, 1),
      tone(330, 0.3, 'triangle', 0.03),
      tone(470, 0.25, 'triangle', 0.02),
    ],
    { voices: 1, prio: 2, duck: 0.5 },
  ),
  foremanRoar: def(
    [
      sweep(70, 0.7, 'sawtooth', 0.17),
      noise(0.8, 0.12, 600, 'lowpass', 0, 0.08),
      glide(140, 0.64, 0.7, 'sawtooth', 0.04, 0, 0.05),
    ],
    { voices: 1, prio: 2, duck: 0.5 },
  ),
  bossExposed: def([sweep(190, 0.3, 'triangle', 0.12), tone(380, 0.2, 'sine', 0.04, 0.05)], {
    voices: 1,
    prio: 2,
  }),

  // El Jardinero (acto II): hojas, tijeras y raíces que rompen el suelo.
  gardenerBloom: def(
    [
      glide(330, 2, 0.8, 'sine', 0.06, 0, 0.2),
      glide(220, 2, 0.9, 'triangle', 0.06, 0, 0.2),
      noise(0.8, 0.03, 2500, 'bandpass', 0, 0.3, 2),
      sweep(70, 0.9, 'sawtooth', 0.08),
    ],
    { voices: 1, prio: 2, duck: 0.4, vol: 0.7 },
  ),
  gardenerRootsWind: def([sweep(110, 0.5, 'sawtooth', 0.1), noise(0.6, 0.08, 250, 'lowpass', 0, 0.3)], {
    voices: 1,
    prio: 2,
    vol: 1.25,
  }),
  gardenerRoots: def(
    [sweep(70, 0.4, 'sawtooth', 0.15), noise(0.35, 0.15, 900), noise(0.2, 0.05, 1800, 'bandpass', 0, 0, 1)],
    { voices: 1, prio: 2, duck: 0.4, vol: 1.25 },
  ),
  gardenerSnipWind: def(
    [
      tone(520, 0.06, 'square', 0.04),
      noise(0.08, 0.04, 5000, 'highpass'),
      glide(900, 1.55, 0.12, 'triangle', 0.03),
    ],
    { voices: 1, prio: 2 },
  ),
  gardenerSnip: def(
    [
      sweep(900, 0.08, 'square', 0.1),
      sweep(140, 0.25, 'sawtooth', 0.12),
      noise(0.06, 0.08, 6000, 'highpass'),
    ],
    { voices: 1, prio: 2, duck: 0.3, vol: 1.25 },
  ),
  gardenerLungeWind: def(
    [glide(220, 1.9, 0.2, 'square', 0.06), noise(0.2, 0.04, 1200, 'bandpass', 0, 0.1, 1)],
    {
      voices: 1,
      prio: 2,
    },
  ),
  gardenerLunge: def([sweep(180, 0.2, 'sawtooth', 0.1), noise(0.25, 0.1, 1200)], {
    voices: 1,
    prio: 2,
    duck: 0.2,
    vol: 1.25,
  }),
  gardenerSeeds: def([sweep(330, 0.15, 'triangle', 0.08), noise(0.1, 0.03, 3000, 'highpass')], { prio: 1 }),

  // El Devorador (acto III): graves que se notan en el pecho, fuego y
  // un eclipse que se traga el sonido.
  devourerArrive: def(
    [
      sweep(38, 1.4, 'sawtooth', 0.2),
      glide(76, 0.5, 1.6, 'sawtooth', 0.06, 0, 0.4),
      noise(1.8, 0.14, 900, 'lowpass', 0, 0.5),
      tone(30, 1.8, 'sine', 0.2, 0, 0.3),
      glide(660, 0.5, 1.5, 'triangle', 0.03, 0.5, 0.3),
      glide(220, 0.5, 1.4, 'sawtooth', 0.1, 0, 0.25),
    ],
    { voices: 1, prio: 2, duck: 0.7 },
  ),
  devourerRing: def([sweep(160, 0.25, 'triangle', 0.08), noise(0.3, 0.04, 900, 'bandpass', 0, 0, 3)], {
    vol: 1.6,
  }),
  devourerRain: def([sweep(260, 0.3, 'sawtooth', 0.07), noise(0.4, 0.06, 1800)]),
  devourerBurn: def(
    [
      sweep(50, 1, 'sawtooth', 0.2),
      noise(1.1, 0.14, 1200, 'lowpass', 0, 0.15),
      noise(0.9, 0.03, 4000, 'highpass', 0, 0.2),
    ],
    { voices: 1, prio: 2, duck: 0.5 },
  ),
  devourerEclipse: def(
    [
      sweep(40, 1.6, 'sawtooth', 0.22),
      glide(220, 0.25, 1.8, 'sine', 0.08, 0, 0.3),
      noise(1.8, 0.1, 700, 'lowpass', 0, 0.6),
      tone(27.5, 1.8, 'sine', 0.2, 0, 0.4),
      glide(196, 0.5, 1.6, 'sawtooth', 0.1, 0, 0.35),
    ],
    { voices: 1, prio: 2, duck: 0.7 },
  ),
  devourerRelease: def(
    [
      sweep(300, 0.3, 'triangle', 0.13),
      noise(0.35, 0.06, 1500, 'bandpass', 0, 0, 1),
      glide(600, 2, 0.3, 'sine', 0.04),
    ],
    { voices: 1, prio: 2 },
  ),
  devourerMaw: def(
    [
      sweep(70, 1.2, 'sawtooth', 0.16),
      noise(1.3, 0.12, 800, 'lowpass', 0, 0.3),
      glide(110, 0.5, 1.2, 'sawtooth', 0.05, 0, 0.2),
      glide(330, 0.5, 1, 'sawtooth', 0.05, 0, 0.3),
    ],
    { voices: 1, prio: 2, duck: 0.5 },
  ),
  devourerBite: def(
    [
      sweep(45, 0.6, 'sawtooth', 0.22),
      noise(0.3, 0.2, 1500),
      noise(0.4, 0.1, 1000, 'bandpass', 0, 0, 2),
      tone(40, 0.5, 'sine', 0.2),
      glide(240, 0.4, 0.35, 'sawtooth', 0.1),
    ],
    { voices: 1, prio: 2, duck: 0.7 },
  ),
  devourerDown: def(
    [
      sweep(30, 2, 'sawtooth', 0.22),
      sweep(660, 1.6, 'triangle', 0.12),
      noise(2.4, 0.15, 600, 'lowpass', 0, 0.1),
      tone(30, 2.2, 'sine', 0.2),
      glide(440, 2, 2, 'triangle', 0.05, 0.5, 0.5),
    ],
    { voices: 1, prio: 2, duck: 0.8 },
  ),

  // Menús: cortos y suaves, por debajo del juego. Avanzar sube dos
  // notas y volver las baja; entrar en la partida, un acorde que se
  // abre; lo bloqueado, un zumbido grave doble.
  uiTap: def([tone(1180, 0.045, 'triangle', 0.045), noise(0.02, 0.025, 4200, 'highpass')], {
    bus: 'ui',
    prio: 2,
    gap: 0.03,
  }),
  uiNext: def([tone(660, 0.06, 'triangle', 0.05), tone(880, 0.09, 'triangle', 0.045, 0.05)], {
    bus: 'ui',
    prio: 2,
    gap: 0.05,
  }),
  uiBack: def([tone(880, 0.06, 'triangle', 0.045), tone(587, 0.09, 'triangle', 0.045, 0.05)], {
    bus: 'ui',
    prio: 2,
    gap: 0.05,
  }),
  uiGo: def(
    [
      tone(523, 0.1, 'triangle', 0.05),
      tone(784, 0.14, 'triangle', 0.045, 0.06),
      noise(0.22, 0.03, 1800, 'lowpass', 0.02),
    ],
    { bus: 'ui', prio: 2, voices: 1 },
  ),
  uiOpen: def([tone(440, 0.08, 'sine', 0.06), tone(554, 0.1, 'sine', 0.04, 0.04)], {
    bus: 'ui',
    prio: 2,
    voices: 1,
    gap: 0.1,
  }),
  uiDeny: def([tone(196, 0.07, 'square', 0.03), tone(185, 0.1, 'square', 0.03, 0.08)], {
    bus: 'ui',
    prio: 2,
    voices: 1,
    gap: 0.15,
  }),
  uiTick: def([tone(1500, 0.025, 'sine', 0.025)], { bus: 'ui', prio: 2, gap: 0.03 }),
};

export type SfxName = keyof typeof SFX;

/* ===== Grabaciones =====
   Muestras CC0 preparadas con tools/muestras.py (créditos en
   public/assets/sfx/CREDITOS.md). Cada efecto de aquí tiene n variantes
   <nombre>-0.mp3 … -(n-1).mp3, que se turnan al azar.
   - vol: nivel de la grabación, igualado al del sintetizado midiendo lo
     que oye el altavoz de un móvil, como el resto del catálogo;
   - synth: cuánto suena además el sintetizado (sin él, nada). Da la
     seña de cada kit en los disparos y un medio que se oiga en el
     móvil a lo que es casi todo grave.
   Lo que no está aquí suena sintetizado: el latido (la grabación vive
   en 80 Hz y el móvil no lo reproduce), los avisos de oleada, de
   caravana y de la bomba, que son señales y no ruidos del mundo, y los
   ataques de jefe sin una grabación que encaje. */
interface Rec {
  n: number;
  vol: number;
  synth?: number;
}
export const REC: Partial<Record<SfxName, Rec>> = {
  shot: { n: 3, vol: 0.106 },
  shotFire: { n: 4, vol: 0.0849, synth: 0.5 },
  shotCoil: { n: 2, vol: 0.0427, synth: 0.7 },
  shotScrap: { n: 6, vol: 0.072, synth: 0.5 },
  shotLamp: { n: 4, vol: 0.112, synth: 0.5 },
  zHit: { n: 6, vol: 0.0458 },
  crit: { n: 4, vol: 0.089 },
  kill: { n: 3, vol: 0.0416 },
  killBig: { n: 2, vol: 0.0486 },
  killSpit: { n: 2, vol: 0.0656 },
  killDimmer: { n: 1, vol: 0.167 },
  boom: { n: 3, vol: 0.114 },
  groan: { n: 7, vol: 0.0287 },
  groanBig: { n: 6, vol: 0.0277 },
  gurgle: { n: 3, vol: 0.0327 },
  whisper: { n: 4, vol: 0.0249 },
  emerge: { n: 3, vol: 0.151 },
  spit: { n: 3, vol: 0.0997 },
  acidHit: { n: 1, vol: 0.118, synth: 0.5 },
  dimmerDrain: { n: 1, vol: 0.0885 },
  hurt: { n: 5, vol: 0.0848 },
  death: { n: 1, vol: 0.0941 },
  powerBomb: { n: 1, vol: 0.27 },
  flankIn: { n: 1, vol: 0.108 },
  scrap: { n: 4, vol: 0.033 },
  discharge: { n: 1, vol: 0.25, synth: 0.6 },
  acidSplash: { n: 1, vol: 0.0327 },
  lampOut: { n: 1, vol: 0.118, synth: 0.5 },
  repair: { n: 3, vol: 0.75, synth: 0.6 },
  bombBlast: { n: 1, vol: 0.248 },
  foremanRage: { n: 1, vol: 0.0972 },
  foremanWindup: { n: 1, vol: 0.0992 },
  foremanWindup2: { n: 1, vol: 0.133 },
  foremanCharge: { n: 1, vol: 0.0493 },
  foremanSlam: { n: 1, vol: 0.287 },
  foremanCrash: { n: 1, vol: 0.306 },
  foremanRoar: { n: 1, vol: 0.302 },
  gardenerRoots: { n: 3, vol: 0.446 },
  gardenerSnipWind: { n: 2, vol: 0.0783 },
  gardenerSnip: { n: 2, vol: 0.201 },
  gardenerLungeWind: { n: 1, vol: 0.0493 },
  gardenerLunge: { n: 1, vol: 0.0681 },
  devourerArrive: { n: 1, vol: 0.223, synth: 0.5 },
  devourerBurn: { n: 1, vol: 0.331 },
  devourerMaw: { n: 1, vol: 0.204 },
  devourerBite: { n: 1, vol: 0.276 },
  devourerDown: { n: 1, vol: 0.818, synth: 0.5 },
  uiTap: { n: 2, vol: 0.161 },
  uiNext: { n: 1, vol: 0.133 },
  uiBack: { n: 1, vol: 0.134 },
  uiGo: { n: 1, vol: 0.043 },
  uiOpen: { n: 1, vol: 0.0504 },
  uiDeny: { n: 1, vol: 0.0408 },
  uiTick: { n: 1, vol: 0.0691 },
};

/* Tope global de copias sonando a la vez, entre todos los efectos. */
const MAX_VOICES = 24;
const voices = new Float64Array(MAX_VOICES);

/* ===== Azar propio (mulberry32) ===== */
let seed = 0x2f6b1d3;
function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* ===== Contexto y canales ===== */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buses: Record<Channel, GainNode | null> = { sfx: null, ui: null, music: null };
const CHANNELS: Channel[] = ['sfx', 'ui', 'music'];
/* Estéreo: cinco posiciones fijas, creadas una vez, para lo normal y
   para lo frecuente (que pasa antes por duck, el agachado). Sin
   StereoPannerNode (iOS antiguo) todas son el centro. */
const PANS = [-0.6, -0.3, 0, 0.3, 0.6];
const panMain: AudioNode[] = [];
const panLow: AudioNode[] = [];
let duck: GainNode | null = null;

type AudioCtor = new () => AudioContext;

/* Crea el contexto (la primera vez) o lo reanuda. Hay que llamarlo
   dentro de un toque o una tecla: listenForUnlock lo engancha a todos.
   Ahí mismo nacen las platinas de la música grabada, que iOS solo deja
   sonar si se crean o se tocan en un toque. */
export function unlockAudio() {
  if (ctx && ctx.state === 'running') {
    tracksGesture(ctx);
    return;
  }
  if (!ctx) {
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const AC = w.AudioContext || w.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = OPTS.vol;
    master.connect(comp).connect(ctx.destination);
    for (const ch of CHANNELS) {
      const g = ctx.createGain();
      g.gain.value = OPTS[ch];
      g.connect(master);
      buses[ch] = g;
    }
    duck = ctx.createGain();
    duck.connect(buses.sfx);
    for (const p of PANS) {
      panMain.push(panner(ctx, p, buses.sfx));
      panLow.push(panner(ctx, p, duck));
    }
  }
  if (OPTS.rec) loadRecordings();
  if (!document.hidden) resume();
  tracksGesture(ctx);
}

/* ===== Cargar las grabaciones =====
   Todas a la vez al crear el contexto (unos 500 kB en MP3), o al
   activarlas en Ajustes. Mientras no llegan, o si una falla, suena el
   sintetizado. Sin fetch ni decodeAudioData (Node) no se carga nada. */
interface Take {
  buf: AudioBuffer;
  from: number; // segundos de silencio inicial que se saltan
}
const takes: Partial<Record<SfxName, Take[]>> = {};
const lastTake: Partial<Record<SfxName, number>> = {};
const SFX_DIR = 'assets/sfx/';
let recLoad: Promise<void> | null = null;
let recLoaded = 0,
  recFailed = 0;

export function loadRecordings(): Promise<void> {
  if (recLoad) return recLoad;
  const ac = ctx;
  if (!ac || typeof fetch !== 'function' || typeof ac.decodeAudioData !== 'function')
    return Promise.resolve();
  // Un efecto pasa a grabado cuando han llegado todas sus variantes,
  // en su orden (el mismo en cada carga).
  const jobs = (Object.keys(REC) as SfxName[]).map((name) => {
    const files: Promise<Take | null>[] = [];
    for (let i = 0; i < REC[name].n; i++) files.push(loadTake(ac, name + '-' + i + '.mp3'));
    return Promise.all(files).then((got) => {
      takes[name] = got.filter((t) => t);
    });
  });
  return (recLoad = Promise.all(jobs).then(() => {}));
}

async function loadTake(ac: AudioContext, file: string): Promise<Take | null> {
  try {
    const res = await fetch(SFX_DIR + file);
    if (!res.ok) throw new Error(file);
    const buf = await decode(ac, await res.arrayBuffer());
    recLoaded++;
    return { buf, from: leadIn(buf) };
  } catch {
    recFailed++;
    return null;
  }
}

/* decodeAudioData con promesa o, en Safari antiguo, con callbacks. */
function decode(ac: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((ok, ko) => {
    const p = ac.decodeAudioData(data, ok, ko);
    if (p && typeof p.then === 'function') p.then(ok, ko);
  });
}

/* El MP3 empieza con un silencio del codificador (unos 25 ms) que
   algunos navegadores no recortan: en un disparo se notaría. Se busca
   la primera muestra que suena, una vez, al cargar. */
function leadIn(buf: AudioBuffer) {
  const d = buf.getChannelData(0);
  let i = 0;
  while (i < d.length && Math.abs(d[i]) < 0.002) i++;
  return i >= d.length ? 0 : Math.max(0, i / buf.sampleRate - 0.001);
}

/* Una variante al azar (el del sonido), sin repetir la última. */
function pickTake(name: SfxName, list: Take[]) {
  let i = Math.floor(rand() * list.length);
  if (list.length > 1 && i === lastTake[name]) i = (i + 1) % list.length;
  lastTake[name] = i;
  return list[i];
}

function playTake(ac: AudioContext, t: Take, rate: number, v: number, out: AudioNode, now: number) {
  const src = ac.createBufferSource(),
    g = ac.createGain();
  src.buffer = t.buf;
  src.playbackRate.value = rate;
  g.gain.value = v;
  src.connect(g).connect(out);
  src.start(now, t.from);
}

function panner(ac: AudioContext, pan: number, to: AudioNode): AudioNode {
  if (typeof ac.createStereoPanner !== 'function') return to;
  const sp = ac.createStereoPanner();
  sp.pan.value = pan;
  sp.connect(to);
  return sp;
}

function resume() {
  try {
    void ctx?.resume()?.catch?.(() => {});
  } catch {
    /* sin audio */
  }
}

/* Tras cambiar OPTS: los volúmenes se mueven en 20 ms, sin chasquido. */
export function applyVolumes() {
  if (!ctx || !master) return;
  const now = ctx.currentTime;
  master.gain.setTargetAtTime(OPTS.vol, now, 0.02);
  for (const ch of CHANNELS) buses[ch]?.gain.setTargetAtTime(OPTS[ch], now, 0.02);
}

/* El primer toque, clic o tecla enciende el audio, también en los
   menús. Se queda escuchando: iOS puede interrumpir el contexto (una
   llamada) y el siguiente toque lo reanuda. Con la pestaña oculta se
   suspende y vuelve al volver. */
export function listenForUnlock() {
  const opts = { capture: true, passive: true };
  for (const type of ['pointerdown', 'touchend', 'keydown']) addEventListener(type, unlockAudio, opts);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    try {
      if (document.hidden) void ctx.suspend()?.catch?.(() => {});
      else resume();
    } catch {
      /* sin audio */
    }
  });
}

/* ===== Tocar ===== */
function freeSlot(slots: Float64Array, now: number) {
  for (let i = 0; i < slots.length; i++) if (slots[i] <= now) return i;
  return -1;
}

let noiseBuf: AudioBuffer | null = null;
function noiseBuffer(ac: AudioContext) {
  if (!noiseBuf || noiseBuf.sampleRate !== ac.sampleRate) {
    noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.6), ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = rand() * 2 - 1;
  }
  return noiseBuf;
}

function playLayer(ac: AudioContext, L: Layer, pitch: number, gain: number, out: AudioNode, now: number) {
  const at = now + L.at,
    g = ac.createGain(),
    v = L.v * gain;
  if (L.atk > 0) {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(v, at + L.atk);
  } else g.gain.setValueAtTime(v, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + L.t);
  if (L.k === 'noise') {
    const src = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      freq = L.f * pitch;
    // En bucle: el búfer dura 0,6 s y empieza en un punto al azar; sin
    // bucle, las capas largas (rugidos, explosiones) se cortaban antes.
    src.buffer = noiseBuffer(ac);
    src.loop = true;
    f.type = L.filter;
    if (L.q) f.Q.value = L.q;
    f.frequency.setValueAtTime(freq * (0.9 + rand() * 0.2), at);
    if (L.filter === 'lowpass') f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), at + L.t);
    src.connect(f).connect(g).connect(out);
    src.start(at, rand() * 0.3);
    src.stop(at + L.t);
    return;
  }
  const o = ac.createOscillator(),
    f = L.f * pitch * (L.jit ? 1 - L.jit + rand() * 2 * L.jit : 1);
  o.type = L.w;
  o.frequency.setValueAtTime(f, at);
  if (L.to !== 1) o.frequency.exponentialRampToValueAtTime(f * L.to, at + L.t);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + L.t);
}

function busyVoices(now: number) {
  let n = 0;
  for (let i = 0; i < MAX_VOICES; i++) if (voices[i] > now) n++;
  return n;
}

/* Agacha lo frecuente un momento: baja enseguida y vuelve en un cuarto
   de segundo. Lo programado antes se anula para que una recuperación
   vieja no corte este agachado. */
function duckLow(depth: number, hold: number, now: number) {
  if (!duck) return;
  const g = duck.gain;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(1 - depth, now, 0.015);
  g.setTargetAtTime(1, now + hold, 0.25);
}

/* Toca un efecto del catálogo. pitch multiplica su tono y gain su
   volumen (la bomba los usa para subir de nota con cada cable); pan va
   de -1 (izquierda) a 1 (derecha). Dice si ha sonado: sin audio, en
   silencio, sin voces libres o demasiado seguido, no. */
export function sfx(name: SfxName, pitch = 1, gain = 1, pan = 0): boolean {
  const s = SFX[name];
  if (!ctx || ctx.state !== 'running') return false;
  const bus = buses[s.bus];
  if (!bus || OPTS.vol * OPTS[s.bus] * gain <= 0) return false;
  const now = ctx.currentTime;
  if (s.last >= 0 && now - s.last < s.gap) return false;
  if (busyVoices(now) >= PRIO_VOICES[s.prio]) return false;
  const mine = freeSlot(s.until, now),
    any = freeSlot(voices, now);
  if (mine < 0 || any < 0) return false;
  const p = s.vary ? pitch * (1 + rand() * s.vary) : pitch;
  // Grabación si la hay, está cargada y el jugador la quiere; el tono
  // se cambia con la velocidad, así que dura más si va más grave.
  const r = OPTS.rec ? REC[name] : undefined,
    list = r && takes[name],
    take = list && list.length ? pickTake(name, list) : null,
    dur = take ? Math.max(r.synth ? s.dur : 0, (take.buf.duration - take.from) / p) : s.dur;
  s.until[mine] = voices[any] = now + dur;
  s.last = now;
  let out: AudioNode = bus;
  if (s.bus === 'sfx') {
    const i = Math.max(0, Math.min(PANS.length - 1, Math.round((pan * 0.6 + 0.6) / 0.3)));
    out = (s.prio === 0 ? panLow : panMain)[i] ?? bus;
  }
  if (s.duck) duckLow(s.duck, Math.min(dur, 1.2) * 0.6, now);
  if (take) {
    playTake(ctx, take, p, r.vol * gain, out, now);
    if (r.synth) for (const L of s.layers) playLayer(ctx, L, p, gain * r.synth, out, now);
  } else for (const L of s.layers) playLayer(ctx, L, p, gain, out, now);
  return true;
}

/* Si el efecto sonaría grabado ahora mismo (para Probar sonidos). */
export function soundsRecorded(name: SfxName) {
  return !!(OPTS.rec && takes[name]?.length);
}

/* Un sonido que pasa en (x, y) del mundo: suena del lado de la pantalla
   donde ocurre y, fuera de ella, más bajo cuanto más lejos. */
export function sfxAt(name: SfxName, x: number, y: number, pitch = 1, gain = 1): boolean {
  const w = G.VW || 1,
    h = G.VH || 1,
    sx = (x - G.view.x) / w,
    sy = (y - G.view.y) / h,
    off = Math.max(0, -sx, sx - 1) * w + Math.max(0, -sy, sy - 1) * h,
    fall = off > 0 ? Math.max(0.3, 1 - off / 500) : 1;
  return sfx(name, pitch, gain * fall, Math.max(-1, Math.min(1, sx * 2 - 1)));
}

/* Para la música y el ambiente (music.ts): el contexto si está sonando
   (si no, null) y la entrada de un canal, ya con su volumen. */
export function liveCtx(): AudioContext | null {
  return ctx && ctx.state === 'running' ? ctx : null;
}
export function channelIn(ch: Channel): GainNode | null {
  return buses[ch];
}

/* El azar del sonido, para lo que decide cuándo suena algo (gruñidos):
   así no se toca R(). */
export function soundRand() {
  return rand();
}

/* Para tests y diagnóstico: estado del contexto y copias sonando. */
export function audioState() {
  const now = ctx ? ctx.currentTime : 0;
  let files = 0;
  for (const name in REC) files += REC[name as SfxName].n;
  return {
    state: ctx ? ctx.state : 'none',
    voices: busyVoices(now),
    max: MAX_VOICES,
    rec: { on: OPTS.rec, files, loaded: recLoaded, failed: recFailed },
  };
}
