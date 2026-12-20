// Ambiente de cada acto: lo que suena de fondo, sin música.
//
// - Calle: viento entre los edificios, alguna chapa que cae lejos y,
//   muy de vez en cuando, una sirena perdida.
// - Parque: hojas movidas por el aire, grillos a los dos lados y algún
//   búho.
// - Infierno: un rugido grave que respira, fuego crepitando y gemidos
//   lejanos.
// - En los tres, el zumbido eléctrico de la farola, más fuerte cuanto
//   más cerca estás de ella; si se apaga, calla.
//
// Los fondos continuos son ruido en bucle por filtros vivos, movidos
// por osciladores lentos (LFO) del propio Web Audio: no hace falta
// tocarlos en cada fotograma. Grillos y fuego son bucles horneados una
// vez (instruments.ts), y los sonidos sueltos, búferes que se tocan de
// tarde en tarde. Al cambiar de acto el ambiente viejo se funde con el
// nuevo. Lo maneja music.ts, que le pasa el contexto, la salida (ya en
// el canal del juego) y su azar, que no es R().
import { AMB_SR, type Rand, clank, crackle, crickets, moan, owl, siren, whiteNoise } from './instruments';

/* 0 = sin ambiente; 1, 2 y 3, el de cada acto. */
export type Scene = 0 | 1 | 2 | 3;

type Clip = 'clank' | 'siren' | 'owl' | 'moan' | 'cricketsA' | 'cricketsB' | 'fireA' | 'fireB' | 'noise';
const MAKE: Record<Clip, (sr: number, rand: Rand) => Float32Array> = {
  clank,
  siren: (sr) => siren(sr),
  owl,
  moan: (sr) => moan(sr),
  cricketsA: (sr, r) => crickets(sr, r, 4300, 0.62, 3.3),
  cricketsB: (sr, r) => crickets(sr, r, 4750, 0.83, 4.3),
  fireA: (sr, r) => crackle(sr, r, 5),
  fireB: (sr, r) => crackle(sr, r, 6.3),
  noise: whiteNoise,
};
const clips: Partial<Record<Clip, AudioBuffer>> = {};
/* Los grillos, agudos y puros, a la frecuencia del contexto: a media
   frecuencia, al pasarlos a la del contexto les salía un eco agudo. */
const FULL_SR: Clip[] = ['cricketsA', 'cricketsB'];

function clip(ac: AudioContext, name: Clip, rand: Rand) {
  let b = clips[name];
  if (!b) {
    const sr = FULL_SR.includes(name) ? ac.sampleRate : AMB_SR,
      d = MAKE[name](sr, rand);
    b = ac.createBuffer(1, d.length, sr);
    b.getChannelData(0).set(d);
    clips[name] = b;
  }
  return b;
}

/* Sonidos sueltos de cada acto: qué suena, cada cuánto (mínimo y
   máximo en segundos), a qué volumen y con cuánta variación de tono. */
interface Event {
  clip: Clip;
  min: number;
  max: number;
  v: number;
  vary: number;
}
const EVENTS: Event[][] = [
  [],
  [
    { clip: 'clank', min: 9, max: 24, v: 0.45, vary: 0.35 },
    { clip: 'siren', min: 40, max: 95, v: 0.12, vary: 0.12 },
  ],
  [{ clip: 'owl', min: 14, max: 34, v: 0.4, vary: 0.1 }],
  [{ clip: 'moan', min: 11, max: 28, v: 0.4, vary: 0.4 }],
];

let scene: Scene = 0;
let out: GainNode | null = null; // salida de la escena (para fundirla)
let hum: GainNode | null = null;
let humNow = 0;
let parts: AudioScheduledSourceNode[] = [];
const due = [0, 0]; // cuándo toca cada sonido suelto

function lfo(ac: AudioContext, hz: number, depth: number, to: AudioParam) {
  const o = ac.createOscillator(),
    g = ac.createGain();
  o.frequency.value = hz;
  g.gain.value = depth;
  o.connect(g);
  g.connect(to);
  o.start();
  parts.push(o);
}

/* Ruido en bucle por un filtro, con su volumen y, si se pide, un LFO
   en el volumen (ráfagas) y otro en la frecuencia del filtro. */
function bed(
  ac: AudioContext,
  rand: Rand,
  type: BiquadFilterType,
  f: number,
  q: number,
  v: number,
  gust: [number, number] | null,
  sweep: [number, number] | null,
) {
  const src = ac.createBufferSource(),
    flt = ac.createBiquadFilter(),
    g = ac.createGain();
  src.buffer = clip(ac, 'noise', rand);
  src.loop = true;
  flt.type = type;
  flt.frequency.value = f;
  flt.Q.value = q;
  g.gain.value = v;
  src.connect(flt).connect(g).connect(out);
  src.start(ac.currentTime, rand() * 1.5);
  parts.push(src);
  if (gust) lfo(ac, gust[0], gust[1], g.gain);
  if (sweep) lfo(ac, sweep[0], sweep[1], flt.frequency);
}

/* Bucle horneado (grillos, fuego) a un lado, con su volumen y tono. */
function loopClip(ac: AudioContext, rand: Rand, name: Clip, v: number, pan: number, rate: number) {
  const src = ac.createBufferSource(),
    g = ac.createGain();
  src.buffer = clip(ac, name, rand);
  src.loop = true;
  src.playbackRate.value = rate;
  g.gain.value = v;
  src.connect(g).connect(panned(ac, pan, out));
  src.start(ac.currentTime, rand() * 2);
  parts.push(src);
}

function panned(ac: AudioContext, pan: number, to: AudioNode): AudioNode {
  if (typeof ac.createStereoPanner !== 'function') return to;
  const p = ac.createStereoPanner();
  p.pan.value = pan;
  p.connect(to);
  return p;
}

/* El zumbido de la farola: una sierra a 120 Hz (la red eléctrica) por un
   paso bajo, con su armónico; en el móvil se oyen los armónicos. */
function lampHum(ac: AudioContext) {
  const o = ac.createOscillator(),
    flt = ac.createBiquadFilter();
  hum = ac.createGain();
  hum.gain.value = humNow = 0;
  o.type = 'sawtooth';
  o.frequency.value = 120;
  flt.type = 'lowpass';
  flt.frequency.value = 760;
  flt.Q.value = 1.4;
  o.connect(flt).connect(hum).connect(out);
  o.start();
  parts.push(o);
}

/* Cambia de escena fundiendo la vieja (2 s) con la nueva. */
export function setScene(ac: AudioContext, dest: AudioNode, next: Scene, rand: Rand) {
  if (next === scene) return;
  const now = ac.currentTime;
  if (out) {
    out.gain.setTargetAtTime(0, now, 0.6);
    for (const p of parts) p.stop(now + 3);
  }
  parts = [];
  out = hum = null;
  scene = next;
  if (!next) return;
  out = ac.createGain();
  out.gain.setValueAtTime(0.0001, now);
  out.gain.setTargetAtTime(1, now, 0.8);
  out.connect(dest);
  if (next === 1) {
    bed(ac, rand, 'bandpass', 460, 0.6, 0.5, [0.045, 0.3], [0.07, 220]);
    bed(ac, rand, 'lowpass', 260, 0.7, 0.35, [0.03, 0.2], null);
  } else if (next === 2) {
    bed(ac, rand, 'bandpass', 1500, 0.6, 0.13, [0.06, 0.09], [0.09, 600]);
    bed(ac, rand, 'bandpass', 520, 0.6, 0.25, [0.04, 0.15], null);
    loopClip(ac, rand, 'cricketsA', 0.55, -0.55, 1);
    loopClip(ac, rand, 'cricketsB', 0.42, 0.5, 0.97);
  } else {
    bed(ac, rand, 'lowpass', 190, 0.9, 0.9, [0.05, 0.4], null);
    bed(ac, rand, 'bandpass', 430, 0.8, 0.4, [0.08, 0.2], [0.03, 150]);
    loopClip(ac, rand, 'fireA', 0.45, -0.4, 1);
    loopClip(ac, rand, 'fireB', 0.35, 0.5, 0.85);
  }
  lampHum(ac);
  for (let i = 0; i < due.length; i++) due[i] = now + 4 + rand() * 8;
}

/* Cada décima de segundo, desde music.ts: los sonidos sueltos que toque
   y el zumbido de la farola (lamp, de 0 a 1). */
export function tickAmbience(ac: AudioContext, rand: Rand, lamp: number) {
  if (!scene || !out) return;
  const now = ac.currentTime;
  if (hum && Math.abs(lamp - humNow) > 0.02) {
    humNow = lamp;
    hum.gain.setTargetAtTime(0.15 * lamp, now, 0.25);
  }
  const list = EVENTS[scene];
  for (let i = 0; i < list.length; i++) {
    if (now < due[i]) continue;
    const e = list[i];
    due[i] = now + e.min + rand() * (e.max - e.min);
    const src = ac.createBufferSource(),
      g = ac.createGain();
    src.buffer = clip(ac, e.clip, rand);
    src.playbackRate.value = 1 - e.vary / 2 + rand() * e.vary;
    g.gain.value = e.v * (0.6 + rand() * 0.4);
    src.connect(g).connect(panned(ac, rand() * 1.6 - 0.8, out));
    src.start(now);
  }
}

/* Para tests y diagnóstico. */
export function ambienceState() {
  return { scene, parts: parts.length, hum: humNow };
}
