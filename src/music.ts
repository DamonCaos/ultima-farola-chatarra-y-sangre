// Música del juego: pistas grabadas (tracks.ts) o, si el jugador
// prefiere los sonidos sintetizados o no se pueden tocar, música
// generada al momento con Web Audio; y el ambiente de cada acto
// (ambience.ts). Todo se decide desde aquí.
//
// - Huecos de la grabada: menú (y victoria), taller, la pieza de cada
//   acto y la de cada jefe; al caer, silencio. La tensión abre la pista
//   (un paso bajo que se aparta con la horda encima). Si un hueco no
//   puede sonar grabado, suena la generada en su lugar.
// - La música va por el canal 'music' y el ambiente por el del juego
//   ('sfx'), los dos ya con su volumen de Ajustes.
// - Planificador con margen: en cada fotograma (tickMusic, desde
//   tick()) se programan con el reloj del audio las notas de los
//   próximos AHEAD segundos, en pasos de semicorchea. El ritmo no
//   depende de los fps ni se tuerce con un tirón.
// - Qué suena sale del estado, mirado diez veces por segundo: sin
//   partida, el tema del menú; jugando, la pieza del acto; entre
//   oleadas, su versión tranquila; al caer, casi nada. Solo lee el
//   estado, así que no cambia nada de la partida, y su azar es propio:
//   no consume R().
// - Capas por intensidad (heat): la horda cerca, la vida baja y lo
//   avanzado del acto tensan la pieza (bajo, batería ligera, batería
//   completa, arpegio) y la melodía tranquila se retira; con un jefe
//   entra su capa (timbales y metales). Cada capa tiene un nivel que
//   sube o baja en un par de segundos: nada entra de golpe.
// - Golpes musicales (sting): oleada, acto nuevo, oleada superada,
//   jefe, jefe abatido, caída y victoria, en la tonalidad del acto.
// - En pausa, música y ambiente se apagan tras un paso bajo, como si
//   sonaran al otro lado de una puerta.
// - Las notas son búferes horneados una vez (instruments.ts): cada una
//   cuesta dos nodos. El pad, que dura compases, son osciladores vivos.
// - Un fallo aquí no puede tirar la partida: tickMusic y sting lo
//   atrapan, lo apuntan una vez y apagan la música.
import { type Scene, ambienceState, setScene, tickAmbience } from './ambience';
import { channelIn, liveCtx } from './audio';
import { actOf, actWave } from './campaign';
import { logEvent } from './diag';
import * as I from './instruments';
import { menuSceneState } from './menubg';
import { OPTS } from './settings';
import { G } from './state';
import { type Slot, TRACKS, tracksDuck, tracksReady, tracksState, tracksTick } from './tracks';

/* ===== Azar propio (mulberry32), aparte del de los efectos ===== */
let seed = 0x5eed1e;
function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* ===== Instrumentos ===== */
type Inst =
  | 'pluck'
  | 'keys'
  | 'bell'
  | 'bass'
  | 'brass'
  | 'kick'
  | 'snare'
  | 'hat'
  | 'tom'
  | 'crash'
  | 'boom'
  | 'riser';
const MAKE: Record<Inst, (sr: number) => Float32Array> = {
  pluck: (sr) => I.pluck(sr, rand),
  keys: I.keys,
  bell: I.bell,
  bass: I.bass,
  brass: I.brass,
  kick: (sr) => I.kick(sr, rand),
  snare: (sr) => I.snare(sr, rand),
  hat: (sr) => I.hat(sr, rand),
  tom: (sr) => I.tom(sr, rand),
  crash: (sr) => I.crash(sr, rand),
  boom: (sr) => I.boom(sr, rand),
  riser: (sr) => I.riser(sr, rand),
};
const INSTS = Object.keys(MAKE) as Inst[];
const BASE: Partial<Record<Inst, number>> = I.BASE;
const bufs: Partial<Record<Inst, AudioBuffer>> = {};

function buffer(ac: AudioContext, name: Inst) {
  let b = bufs[name];
  if (!b) {
    const d = MAKE[name](ac.sampleRate);
    b = ac.createBuffer(1, d.length, ac.sampleRate);
    b.getChannelData(0).set(d);
    bufs[name] = b;
  }
  return b;
}

/* Hornea, de uno en uno y en fotogramas distintos, lo que aún no ha
   sonado: así el primer jefe no espera a sus metales. */
function prebake(ac: AudioContext) {
  for (const name of INSTS)
    if (!bufs[name]) {
      buffer(ac, name);
      return;
    }
}

/* ===== Mezcla =====
   Volumen de cada instrumento por nota (los búferes salen todos con el
   mismo pico) y de la música entera. Nivelado midiendo en el navegador
   con un paso alto de 300 Hz, como el altavoz de un móvil: la música
   queda por debajo de los efectos, que son los que avisan. Un paso
   alto y un recorte de graves le quitan lo que el móvil no reproduce
   y solo ocuparía sitio. */
const MUSIC_V = 0.06;
const AMB_V = 0.024;
const V = {
  pad: 0.05,
  bass: 0.32,
  kick: 0.24,
  snare: 0.48,
  hat: 0.22,
  tom: 0.45,
  brass: 0.2,
  arp: 0.34,
  lead: 0.22,
  bell: 0.17,
};

/* ===== Piezas =====
   Cada acorde: la raíz del bajo y las tres notas del pad (MIDI). Los
   ritmos son 16 pasos por compás: en el bajo, X acento, x nota, o la
   octava de arriba; en la batería, x golpe. Cada patrón tiene versión
   tranquila e intensa. */
interface Chord {
  root: number;
  pad: number[];
}
interface Song {
  name: string;
  bpm: number;
  bars: number; // compases por acorde
  chords: Chord[];
  bass: [string, string];
  kick: [string, string];
  snare: string;
  hat: [string, string];
  tom: string;
  lead: Inst;
  arpEvery: number; // pasos entre dos notas del arpegio
  bright: number; // lo abierto del filtro del pad, de 0 a 1
  vol: number; // volumen de la pieza
  theme?: number[]; // melodía fija: [paso, nota, paso, nota…]
}
const ch = (root: number, a: number, b: number, c: number): Chord => ({ root, pad: [a, b, c] });
const QUIET = '................';

/* Tema del menú, en re menor: una melodía triste y lenta sobre
   Rem · Sib · Fa · Do · Rem · Sib · Solm · La, a un compás cada uno. */
const MENU: Song = {
  name: 'menu',
  bpm: 72,
  bars: 1,
  chords: [
    ch(38, 50, 53, 57),
    ch(34, 50, 53, 58),
    ch(41, 48, 53, 57),
    ch(36, 48, 52, 55),
    ch(38, 50, 53, 57),
    ch(34, 50, 53, 58),
    ch(43, 50, 55, 58),
    ch(45, 49, 52, 57),
  ],
  bass: ['x...............', 'x.......x.......'],
  kick: [QUIET, QUIET],
  snare: QUIET,
  hat: [QUIET, QUIET],
  tom: QUIET,
  lead: 'keys',
  arpEvery: 2,
  bright: 0.15,
  vol: 0.8,
  theme: [
    0, 74, 6, 72, 8, 69, 16, 70, 22, 69, 24, 65, 32, 69, 36, 72, 40, 77, 46, 76, 48, 76, 56, 74, 60, 72, 64,
    74, 70, 77, 72, 76, 76, 74, 80, 74, 84, 70, 88, 65, 96, 67, 100, 70, 104, 74, 108, 72, 112, 73, 120, 76,
    124, 69,
  ],
};

const ACTS: Song[] = [
  // I · La calle: re menor, 84 por minuto. Bajo en corcheas, batería
  // seca y una cuerda pulsada.
  {
    name: 'calle',
    bpm: 84,
    bars: 2,
    chords: [ch(38, 50, 53, 57), ch(34, 50, 53, 58), ch(31, 50, 55, 58), ch(33, 49, 52, 57)],
    bass: ['X.x.x.x.X.x.x.x.', 'X.xoX.xoX.xoX.xx'],
    kick: ['x.......x.......', 'x...x...x...x...'],
    snare: '....x.......x...',
    hat: ['..x...x...x...x.', 'x.xxx.xxx.xxx.xx'],
    tom: 'x.....x...x.....',
    lead: 'keys',
    arpEvery: 1,
    bright: 0.35,
    vol: 1,
  },
  // II · El parque: mi menor, 92 por minuto. Bajo sincopado y una
  // campana que no termina de casar.
  {
    name: 'parque',
    bpm: 92,
    bars: 2,
    chords: [ch(40, 52, 55, 59), ch(36, 52, 55, 60), ch(33, 52, 57, 60), ch(35, 51, 54, 59)],
    bass: ['X..x..x.X..x..x.', 'X..x..xoX..x..xo'],
    kick: ['x.....x...x.....', 'x..x..x.x..x..x.'],
    snare: '....x.......x..x',
    hat: ['..x...x...x...x.', 'xxx.xxx.xxx.xxx.'],
    tom: 'x..x....x..x..x.',
    lead: 'bell',
    arpEvery: 1,
    bright: 0.45,
    vol: 1,
  },
  // III · El infierno: do menor con el re bemol del modo frigio, 104
  // por minuto. Bajo en semicorcheas y metales.
  {
    name: 'infierno',
    bpm: 104,
    bars: 2,
    chords: [ch(36, 48, 51, 55), ch(37, 49, 53, 56), ch(32, 48, 51, 56), ch(31, 47, 50, 55)],
    bass: ['X.x.X.x.X.x.X.x.', 'XxxXxxXxXxxXxxXx'],
    kick: ['x..x..x.x.......', 'x..x..x.x..x.x..'],
    snare: '....x.......x...',
    hat: ['x.x.x.x.x.x.x.x.', 'xxxxxxxxxxxxxxxx'],
    tom: 'x.x...x.x.x.x...',
    lead: 'bell',
    arpEvery: 1,
    bright: 0.6,
    vol: 1,
  },
];

/* La melodía fija del menú, paso a paso (0 = nada). */
const themeAt = new Int8Array(128);
for (let i = 0; i < (MENU.theme || []).length; i += 2) themeAt[MENU.theme[i]] = MENU.theme[i + 1];

/* Arpegios: índices sobre las notas del acorde en dos octavas. */
const ARPS = [
  [0, 1, 2, 3, 4, 3, 2, 1],
  [0, 2, 1, 3, 2, 4, 3, 5],
  [0, 1, 2, 1, 3, 2, 4, 3],
  [5, 4, 3, 2, 1, 2, 3, 4],
];

/* ===== Grafo =====
   Las notas de la pieza van a `song` (seco) o a `songWet` (con eco);
   los golpes musicales, a `st`/`stWet`, aparte, para poder agachar la
   pieza mientras suenan. Todo pasa por `mLp`, el paso bajo de la pausa.
   El ambiente entra por `aIn` hacia el canal del juego. */
let ac: AudioContext | null = null;
let mIn: GainNode, mLp: BiquadFilterNode, song: GainNode, songWet: GainNode, st: GainNode, stWet: GainNode;
let echo: DelayNode, aIn: GainNode, aLp: BiquadFilterNode;

function lowpass(c: AudioContext, f: number) {
  const n = c.createBiquadFilter();
  n.type = 'lowpass';
  n.frequency.value = f;
  n.Q.value = 0.7;
  return n;
}

function graph(c: AudioContext) {
  if (ac === c) return true;
  const music = channelIn('music'),
    world = channelIn('sfx');
  if (!music || !world) return false;
  mLp = lowpass(c, 20000);
  mLp.connect(music);
  const cut = c.createBiquadFilter(),
    shelf = c.createBiquadFilter();
  cut.type = 'highpass';
  cut.frequency.value = 45;
  shelf.type = 'lowshelf';
  shelf.frequency.value = 150;
  shelf.gain.value = -5;
  cut.connect(shelf).connect(mLp);
  mIn = c.createGain();
  mIn.gain.value = MUSIC_V;
  mIn.connect(cut);
  song = c.createGain();
  song.connect(mIn);
  songWet = c.createGain();
  songWet.connect(song);
  st = c.createGain();
  st.connect(mIn);
  stWet = c.createGain();
  stWet.connect(st);
  // Eco a la corchea con puntillo del tempo, con el retorno filtrado.
  echo = c.createDelay(2);
  echo.delayTime.value = 0.5;
  const back = c.createGain(),
    dark = lowpass(c, 2400),
    wet = c.createGain();
  back.gain.value = 0.36;
  wet.gain.value = 0.4;
  songWet.connect(echo);
  stWet.connect(echo);
  echo.connect(dark).connect(back).connect(echo);
  echo.connect(wet).connect(mIn);
  aLp = lowpass(c, 20000);
  aLp.connect(world);
  aIn = c.createGain();
  aIn.gain.value = AMB_V;
  aIn.connect(aLp);
  ac = c;
  return true;
}

/* ===== Tocar notas ===== */
let made = 0; // notas tocadas (tests y diagnóstico)
let tonal = 0; // de ellas, con tono (no deben sonar sobre la grabada)

/* Una nota de un instrumento horneado: midi da el tono de los que lo
   tienen; rate, la velocidad de los demás. len > 0 la corta con un
   fundido corto (el bajo, que si no se amontona). */
function note(
  c: AudioContext,
  name: Inst,
  midi: number,
  t: number,
  v: number,
  out: AudioNode,
  len = 0,
  rate = 1,
) {
  if (v <= 0.002) return;
  const src = c.createBufferSource(),
    g = c.createGain(),
    base = BASE[name];
  src.buffer = buffer(c, name);
  src.playbackRate.value = base ? Math.pow(2, (midi - base) / 12) : rate;
  g.gain.setValueAtTime(v, t);
  src.connect(g).connect(out);
  src.start(t);
  if (base) tonal++;
  if (len > 0) {
    g.gain.setValueAtTime(v, t + len);
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.04);
    src.stop(t + len + 0.06);
  }
  made++;
}

/* Pad: dos sierras un pelo desafinadas por nota, por un paso bajo que
   se abre y se cierra a lo largo del acorde. Entra despacio y se
   solapa con el siguiente al soltarse. */
function pad(
  c: AudioContext,
  notes: number[],
  t: number,
  dur: number,
  v: number,
  bright: number,
  out: AudioNode,
) {
  if (v <= 0.002) return;
  const f = c.createBiquadFilter(),
    g = c.createGain(),
    atk = Math.min(1.2, dur * 0.3),
    rel = 1.6,
    lo = 320 + 520 * bright,
    hi = 760 + 1700 * bright;
  f.type = 'lowpass';
  f.Q.value = 0.8;
  f.frequency.setValueAtTime(lo, t);
  f.frequency.linearRampToValueAtTime(hi, t + dur * 0.5);
  f.frequency.linearRampToValueAtTime(lo, t + dur + rel);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + atk);
  g.gain.setValueAtTime(v, t + dur);
  g.gain.linearRampToValueAtTime(0.0001, t + dur + rel);
  f.connect(g).connect(out);
  for (let i = 0; i < notes.length; i++)
    for (let k = 0; k < 2; k++) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = I.mtof(notes[i]) * (k ? 1.004 : 0.996);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + rel + 0.05);
    }
  made++;
  tonal++;
}

/* ===== Estado ===== */
type Mood = 'menu' | 'rest' | 'play' | 'over' | 'win';
type Layer = 'pad' | 'bass' | 'drive' | 'perc' | 'full' | 'arp' | 'lead' | 'boss';
const LAYERS: Layer[] = ['pad', 'bass', 'drive', 'perc', 'full', 'arp', 'lead', 'boss'];
const lv: Record<Layer, number> = { pad: 0, bass: 0, drive: 0, perc: 0, full: 0, arp: 0, lead: 0, boss: 0 };
const to: Record<Layer, number> = { pad: 0, bass: 0, drive: 0, perc: 0, full: 0, arp: 0, lead: 0, boss: 0 };

let mood: Mood | null = null;
let cur: Song | null = null;
let act = 1;
let heat = 0;
let bossOn = false;
let paused = false;
let lastLook = -1;
let nextT = 0; // reloj del audio del próximo paso
let step = 0; // paso dentro del ciclo de la pieza
let spb = 0.18; // segundos por paso
let pass = 0; // vueltas al ciclo
let arpN = 0;
let arp = ARPS[0];
let motifA: number[] = [];
let motifB: number[] = [];
let broken = false;
let rec = false; // suena la música grabada (la generada calla)
let slot: Slot | null = null;

/* Escucha de Probar sonidos: fija una pieza y una intensidad. */
export interface MusicPreview {
  act: number; // 0 = tema del menú
  heat: number;
  boss: boolean;
  scene?: Scene; // ambiente, si no es el del acto (0 = ninguno)
  quiet?: boolean; // sin música (para escuchar solo el ambiente)
  rest?: boolean; // la del taller, entre oleadas
}
let preview: MusicPreview | null = null;
export function musicPreview(p: MusicPreview | null) {
  preview = p;
  lastLook = -1;
}

const AHEAD = 0.25;

const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/* El acto que suena: el del banco de jefes o el de la oleada. */
function playingAct() {
  return G.runR?.bench || actOf(G.wave || 1);
}

/* Tensión que pide la partida, de 0 a 1, y si hay un jefe vivo. */
function heatWanted() {
  const p = G.p;
  let near = 0;
  bossOn = false;
  for (let i = 0; i < G.Z.length; i++) {
    const z = G.Z[i];
    if (z.hp <= 0) continue;
    if (z.boss) bossOn = true;
    const dx = z.x - p.x,
      dy = z.y - p.y;
    if (dx * dx + dy * dy < 160000) near++;
  }
  const life = p.max > 0 ? p.hp / p.max : 1;
  return Math.min(
    1,
    0.24 + near * 0.045 + G.Z.length * 0.005 + (life < 0.35 ? 0.2 : 0) + (actWave(G.wave || 1) - 1) * 0.012,
  );
}

/* Zumbido de la farola: más cerca, más fuerte; apagada, nada. */
function lampLevel() {
  if (!G.lamp || G.lamp.out || !G.p) return 0;
  const dx = G.p.x - G.W * 0.5,
    dy = G.p.y - G.H * 0.49;
  return Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 520);
}

function setTargets(m: Mood) {
  for (const k of LAYERS) to[k] = 0;
  if (m === 'menu') {
    to.pad = 0.9;
    to.lead = 1;
    to.arp = 0.5;
    to.bass = 0.45;
  } else if (m === 'rest') {
    to.pad = 0.85;
    to.lead = 0.8;
    to.bass = 0.3;
  } else if (m === 'win') {
    to.pad = 1;
    to.lead = 1;
    to.bass = 0.4;
    to.arp = 0.3;
  } else if (m === 'over') to.pad = 0.45;
  else if (bossOn) {
    to.pad = to.bass = to.drive = to.perc = to.full = to.arp = to.boss = 1;
  } else {
    to.pad = 1;
    to.bass = smooth(0.1, 0.3, heat);
    to.drive = heat > 0.62 ? 1 : 0;
    to.perc = smooth(0.32, 0.48, heat);
    to.full = smooth(0.6, 0.78, heat);
    to.arp = smooth(0.5, 0.7, heat);
    to.lead = 1 - smooth(0.26, 0.42, heat);
  }
}

/* Diez veces por segundo: qué pieza, qué intensidad, qué ambiente. */
function look(c: AudioContext, now: number) {
  const dt = lastLook < 0 ? 0.1 : Math.min(0.5, now - lastLook);
  lastLook = now;
  let m: Mood,
    a = 1,
    scene: Scene,
    lamp = 0,
    want = 0;
  paused = false;
  if (preview) {
    m = preview.rest ? 'rest' : preview.act ? 'play' : 'menu';
    a = preview.act || 1;
    scene = preview.scene ?? ((preview.act || menuSceneState().theme + 1) as Scene);
    lamp = 0.5;
    want = preview.heat;
    bossOn = preview.boss;
  } else if (!G.p) {
    m = 'menu';
    scene = (menuSceneState().theme + 1) as Scene;
    lamp = 0.55;
    bossOn = false;
  } else {
    a = playingAct();
    scene = a as Scene;
    lamp = lampLevel();
    const s = G.state;
    paused = s === 'pause';
    m = paused
      ? mood || 'play'
      : s === 'play'
        ? 'play'
        : s === 'over'
          ? 'over'
          : s === 'win' || s === 'royal'
            ? 'win'
            : 'rest';
    if (m === 'play' && !paused) want = heatWanted();
    else if (!paused) bossOn = false;
  }
  if (m === 'play' && !paused) heat += Math.max(-0.08 * dt, Math.min(0.45 * dt, want - heat));
  else if (m !== 'play') heat = 0;
  mood = m;
  act = a;
  if (!paused) setTargets(m);
  if (preview?.quiet) for (const k of LAYERS) to[k] = 0;
  // Grabada: el hueco, abierto según la tensión (con un jefe, en el
  // menú y en el taller, entera). Mientras suena, la generada calla.
  slot = slotFor(m, a);
  rec = tracksTick(
    c,
    mLp,
    OPTS.rec && OPTS.vol * OPTS.music > 0 && !preview?.quiet,
    slot,
    m === 'play' && !bossOn ? smooth(0.2, 0.5, heat) : 1,
  );
  if (rec) for (const k of LAYERS) to[k] = lv[k] = 0;
  for (const k of LAYERS) lv[k] += Math.max(-0.4 * dt, Math.min(0.6 * dt, to[k] - lv[k]));

  // Pieza: si cambia, empieza desde el principio en el próximo paso.
  const sg = m === 'menu' ? MENU : ACTS[a - 1] || ACTS[0];
  if (sg !== cur) {
    cur = sg;
    step = 0;
    pass = 0;
    spb = 60 / sg.bpm / 4;
    nextT = now + 0.12;
    echo.delayTime.setTargetAtTime(spb * 3, now, 0.05);
    mIn.gain.setTargetAtTime(MUSIC_V * sg.vol, now, 0.5);
  }

  // Pausa: todo tras un paso bajo; el jefe agacha el ambiente.
  const shut = paused ? 650 : 20000;
  if (Math.abs(mLp.frequency.value - shut) > 1) {
    mLp.frequency.setTargetAtTime(shut, now, 0.08);
    aLp.frequency.setTargetAtTime(shut, now, 0.08);
  }
  const amb = bossOn ? AMB_V * 0.55 : AMB_V;
  if (Math.abs(aIn.gain.value - amb) > 0.01) aIn.gain.setTargetAtTime(amb, now, 0.5);

  setScene(c, aIn, OPTS.vol * OPTS.sfx > 0 ? scene : 0, rand);
  tickAmbience(c, rand, lamp);
}

/* El hueco de la música grabada para cada momento (null: silencio). */
function slotFor(m: Mood, a: number): Slot | null {
  if (m === 'over') return null;
  if (m === 'menu' || m === 'win') return 'menu';
  if (m === 'rest') return 'rest';
  return ((bossOn ? 'boss' : 'act') + Math.max(1, Math.min(3, a))) as Slot;
}

/* Lo que sonaría grabado en una escucha de Probar música (vacío si
   suena la generada). */
export function previewTrack(p: MusicPreview) {
  if (!OPTS.rec || !tracksReady() || p.quiet) return '';
  const m: Mood = p.rest ? 'rest' : p.act ? 'play' : 'menu',
    s =
      m === 'play' ? (((p.boss ? 'boss' : 'act') + Math.max(1, Math.min(3, p.act))) as Slot) : slotFor(m, 1);
  return TRACKS[s].name;
}

/* Motivo de la melodía tranquila: pares [paso en los 32 del acorde,
   grado], con pasos cortos entre grados para que se pueda cantar. */
function motif() {
  const slots = [0, 4, 6, 8, 12, 16, 20, 22, 24, 28],
    out: number[] = [];
  let deg = 2 + Math.floor(rand() * 3);
  for (const s of slots) {
    if (s !== 0 && rand() > 0.42) continue;
    out.push(s, deg);
    deg += (rand() < 0.5 ? -1 : 1) * (rand() < 0.75 ? 1 : 2);
    deg = Math.max(2, Math.min(5, deg));
  }
  return out;
}

/* Cada vuelta al ciclo: otro arpegio y, cada dos, otra melodía. */
function newCycle() {
  arp = ARPS[Math.floor(rand() * ARPS.length)];
  if (pass % 2 === 0 || !motifA.length) {
    motifA = motif();
    motifB = motif();
  }
  pass++;
}

/* La nota del acorde de índice i en dos octavas por encima del pad. */
function tone(c: Chord, i: number) {
  return c.pad[i % 3] + 12 + (i >= 3 ? 12 : 0);
}

function playStep(c: AudioContext, s: number, t: number) {
  const sg = cur,
    per = 16 * sg.bars,
    ci = Math.floor(s / per) % sg.chords.length,
    chd = sg.chords[ci],
    b = s % 16,
    menu = sg === MENU;
  if (s === 0) newCycle();
  if (s % per === 0)
    pad(c, chd.pad, t, per * spb, V.pad * lv.pad, mood === 'over' ? 0 : sg.bright + 0.4 * heat, song);

  // Bajo
  const bk = sg.bass[lv.drive > 0.5 ? 1 : 0][b];
  if (bk !== '.' && lv.bass > 0.02)
    note(
      c,
      'bass',
      chd.root + (bk === 'o' ? 12 : 0),
      t,
      V.bass * lv.bass * (bk === 'X' ? 1 : 0.68),
      song,
      menu ? 7 * spb : 1.6 * spb,
    );

  // Batería: la versión intensa cuando la completa pesa más.
  const drums = Math.max(lv.perc, lv.full),
    full = lv.full > 0.5 ? 1 : 0;
  if (drums > 0.02) {
    if (sg.kick[full][b] === 'x') note(c, 'kick', 0, t, V.kick * drums, song);
    if (sg.hat[full][b] === 'x')
      note(c, 'hat', 0, t, V.hat * drums * (b % 2 ? 0.6 : 1), song, 0, 0.95 + rand() * 0.1);
  }
  if (lv.full > 0.02 && sg.snare[b] === 'x') note(c, 'snare', 0, t, V.snare * lv.full, songWet);

  // Capa de jefe: timbales, metales en cada compás y platillo al
  // empezar el ciclo y a la mitad.
  if (lv.boss > 0.02) {
    if (sg.tom[b] === 'x') note(c, 'tom', 0, t, V.tom * lv.boss, song, 0, b < 8 ? 1 : 0.84);
    if (b === 0 || b === 10)
      for (const n of chd.pad)
        note(c, 'brass', n + (b ? 0 : 12), t, V.brass * lv.boss * (b ? 0.7 : 1), songWet);
    if (s % 64 === 0) note(c, 'crash', 0, t, 0.3 * lv.boss, song);
  }

  // Arpegio
  if (lv.arp > 0.02 && s % sg.arpEvery === 0) {
    const i = arp[arpN++ % arp.length];
    note(c, 'pluck', tone(chd, menu ? Math.min(i, 3) : i), t, V.arp * lv.arp * (b % 4 ? 0.75 : 1), songWet);
  }

  // Melodía: la del tema en el menú (con respiro cada tercera vuelta y
  // doblada por la campana en la segunda); en los actos, los motivos.
  if (lv.lead > 0.02) {
    if (menu) {
      const n = themeAt[s],
        p = (pass - 1) % 3;
      if (n && p !== 2) {
        note(c, 'keys', n, t, V.lead * lv.lead, songWet);
        if (p === 1) note(c, 'bell', n + 12, t, V.bell * 0.4 * lv.lead, songWet);
      }
    } else {
      const m = ci % 2 ? motifB : motifA,
        at = s % per;
      for (let i = 0; i < m.length; i += 2)
        if (m[i] === at)
          note(
            c,
            sg.lead,
            tone(chd, m[i + 1]) + 12,
            t,
            (sg.lead === 'bell' ? V.bell : V.lead) * lv.lead,
            songWet,
          );
    }
  }
}

/* Una vez por fotograma, desde tick(): mira el estado y programa las
   notas que caen en los próximos AHEAD segundos. */
export function tickMusic() {
  if (broken) return;
  const c = liveCtx();
  if (!c) return;
  try {
    if (!graph(c)) return;
    const now = c.currentTime;
    if (lastLook < 0 || now - lastLook >= 0.1) look(c, now);
    prebake(c);
    if (!cur || rec || OPTS.vol * OPTS.music <= 0) return;
    // Tras un parón (pestaña oculta, un tirón largo) no se tocan de
    // golpe las notas atrasadas: se sigue desde ahora.
    if (nextT < now) nextT = now + 0.05;
    while (nextT < now + AHEAD) {
      playStep(c, step, nextT);
      step = (step + 1) % (16 * cur.bars * cur.chords.length);
      nextT += spb;
    }
  } catch (e) {
    fail(e);
  }
}

function fail(e: unknown) {
  broken = true;
  logEvent('error', 'Música apagada por un fallo: ' + (e instanceof Error ? e.message : String(e)));
}

/* ===== Golpes musicales ===== */
export type Sting = 'wave' | 'act' | 'clear' | 'boss' | 'bossDown' | 'death' | 'win';
export const STINGS: Sting[] = ['wave', 'act', 'clear', 'boss', 'bossDown', 'death', 'win'];
const stingAt: Record<Sting, number> = {
  wave: -9,
  act: -9,
  clear: -9,
  boss: -9,
  bossDown: -9,
  death: -9,
  win: -9,
};

/* Agacha la pieza (generada o grabada) mientras suena un golpe y la
   devuelve despacio. */
function duckSong(now: number, depth: number, hold: number) {
  const g = song.gain;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(1 - depth, now, 0.04);
  g.setTargetAtTime(1, now + hold, 0.6);
  tracksDuck(now, depth, hold);
}

/* Timbales que bajan de tono: los golpes sin notas (con la grabada,
   que va en su propia tonalidad). */
function toms(c: AudioContext, t: number, n: number, gap: number, v: number) {
  for (let i = 0; i < n; i++) note(c, 'tom', 0, t + i * gap, v, st, 0, 1 - i * 0.09);
}

/* Un acorde de metales (o de lo que se pida) a la vez. */
function chord(c: AudioContext, name: Inst, notes: number[], t: number, v: number, out: AudioNode) {
  for (const n of notes) note(c, name, n, t, v, out);
}
/* Notas una tras otra, cada `gap` segundos. */
function run(
  c: AudioContext,
  name: Inst,
  notes: number[],
  t: number,
  gap: number,
  v: number,
  out: AudioNode,
) {
  for (let i = 0; i < notes.length; i++) note(c, name, notes[i], t + i * gap, v, out);
}

/* Toca un golpe musical en la tonalidad del acto. Dice si ha sonado:
   sin música (en silencio o sin audio), no, y quien lo llama toca
   entonces su efecto de siempre (los avisos de oleada, que eran
   acordes fijos que ahora desafinarían con la música). Con la música
   grabada, que va en su tonalidad, solo suena la percusión (golpe
   grave, platillo, timbales): nada que pueda desafinar. */
export function sting(name: Sting): boolean {
  if (broken) return false;
  const c = liveCtx();
  if (!c || OPTS.vol * OPTS.music <= 0) return false;
  try {
    if (!graph(c)) return false;
    const now = c.currentTime;
    if (now - stingAt[name] < 0.8) return true;
    stingAt[name] = now;
    const sg = ACTS[(G.p ? playingAct() : act) - 1] || ACTS[0],
      p = sg.chords[0].pad,
      r = p[0],
      major = [r, r + 4, r + 7],
      keyed = !rec;
    let t = now + 0.02;
    switch (name) {
      case 'wave':
        duckSong(now, 0.4, 0.8);
        note(c, 'boom', 0, t, 0.5, st);
        if (keyed) {
          chord(c, 'brass', [r, p[2]], t, 0.11, stWet);
          run(c, 'keys', [r + 24, p[2] + 24], t + 0.22, 0.22, 0.2, stWet);
        } else toms(c, t + 0.16, 2, 0.16, 0.6);
        break;
      case 'act':
        duckSong(now, 0.6, 2.2);
        note(c, 'boom', 0, t, 0.8, st);
        note(c, 'crash', 0, t, 0.4, st);
        if (keyed) {
          chord(c, 'brass', p, t, 0.17, stWet);
          run(c, 'bell', [p[0] + 24, p[1] + 24, p[2] + 24, p[0] + 36], t + 0.3, 0.16, 0.16, stWet);
          pad(c, p, t, 2.2, 0.06, 0.5, st);
        } else toms(c, t + 0.3, 4, 0.15, 0.55);
        break;
      case 'clear':
        // Tras tumbar a un jefe, su fanfarria ya es la recompensa.
        if (now - stingAt.bossDown < 2.5) return true;
        duckSong(now, 0.5, 1.4);
        if (keyed) {
          run(c, 'keys', [major[0] + 24, major[1] + 24, major[2] + 24, r + 36], t, 0.11, 0.22, stWet);
          note(c, 'bell', r + 36, t + 0.33, 0.12, stWet);
          pad(c, major, t, 1.2, 0.05, 0.4, st);
        } else {
          note(c, 'kick', 0, t, 0.5, st);
          note(c, 'crash', 0, t, 0.35, stWet);
        }
        break;
      case 'boss':
        duckSong(now, 0.7, 1.6);
        note(c, 'boom', 0, t, 1, st);
        note(c, 'crash', 0, t, 0.45, st);
        run(c, 'tom', [0, 0, 0], t, 0.18, 0.5, st);
        if (keyed) {
          chord(c, 'brass', [r, r + 1, r + 7, r + 12], t, 0.17, stWet);
          chord(c, 'brass', [r - 1, r + 6, r + 11], t + 0.54, 0.15, stWet);
        } else note(c, 'boom', 0, t + 0.54, 0.7, st, 0, 0.85);
        break;
      case 'bossDown':
        for (const k of LAYERS) if (k !== 'pad') lv[k] *= 0.3;
        lv.boss = 0;
        duckSong(now, 0.7, 2.6);
        note(c, 'crash', 0, t, 0.5, st);
        note(c, 'boom', 0, t, 0.6, st);
        if (keyed) {
          chord(c, 'brass', [r, r + 4, r + 7, r + 12], t, 0.17, stWet);
          run(c, 'bell', [r + 24, r + 28, r + 31, r + 36], t + 0.25, 0.13, 0.17, stWet);
          pad(c, major, t, 2.6, 0.06, 0.55, st);
        } else toms(c, t + 0.25, 4, 0.13, 0.45);
        break;
      case 'death':
        for (const k of LAYERS) lv[k] = 0;
        duckSong(now, 0.9, 3);
        note(c, 'boom', 0, t, 0.75, st, 0, 0.8);
        if (keyed) {
          run(c, 'keys', [r + 31, r + 29, r + 27, r + 26, r + 24], t + 0.2, 0.38, 0.22, stWet);
          pad(c, [r - 12, r - 5, r + 3], t, 3, 0.05, 0, st);
        } else note(c, 'crash', 0, t, 0.25, stWet, 0, 0.6);
        break;
      case 'win': {
        // Si acaba de sonar la oleada superada, después de su arpegio.
        if (now - stingAt.clear < 0.6) t += 0.5;
        duckSong(now, 0.8, 4);
        const T = r + 12;
        if (keyed) {
          chord(c, 'brass', [T + 5, T + 9, T + 12], t, 0.15, stWet);
          chord(c, 'brass', [T + 7, T + 11, T + 14], t + 0.5, 0.15, stWet);
          chord(c, 'brass', [T, T + 4, T + 7, T + 12], t + 1, 0.18, stWet);
        } else toms(c, t, 6, 0.16, 0.45);
        note(c, 'crash', 0, t + 1, 0.5, st);
        note(c, 'boom', 0, t + 1, 0.6, st);
        if (keyed) {
          run(c, 'bell', [T + 12, T + 16, T + 19, T + 24], t + 1.2, 0.14, 0.16, stWet);
          pad(c, [T, T + 4, T + 7], t + 1, 3, 0.06, 0.6, st);
        }
        break;
      }
    }
    return true;
  } catch (e) {
    fail(e);
    return false;
  }
}

/* Para tests y diagnóstico (no usarlo por fotograma). */
export function musicState() {
  return {
    on: !!ac && !broken,
    mood,
    song: cur ? cur.name : null,
    bpm: cur ? cur.bpm : 0,
    act,
    heat,
    boss: bossOn,
    paused,
    notes: made,
    tonal,
    levels: { ...lv },
    ambience: ambienceState(),
    rec,
    slot,
    tracks: tracksState(),
  };
}
