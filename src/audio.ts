// Sonido del juego: un catálogo de efectos con nombre, sintetizados al
// momento con Web Audio (sin archivos).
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
// - Azar propio (variación de tono y del ruido): no toca R(), así que el
//   sonido no cambia el azar de la partida.
// - El contexto se crea con el primer toque o tecla (los navegadores no
//   dejan sonar antes) y se suspende con la pestaña oculta.
import { OPTS } from './settings';

export type Channel = 'sfx' | 'ui' | 'music';

/* Capas de un efecto, con los parámetros en el orden de las funciones
   de antes para poder compararlos:
   - sweep: oscilador que cae a un tercio de su tono, con ±7 % de
     variación (el beep de siempre);
   - tone: oscilador de tono fijo (los pitidos de la bomba);
   - noise: ruido blanco filtrado; en paso bajo, el filtro se cierra.
   El último parámetro, at, retrasa la capa (segundos): con él se
   encadenan notas dentro de un mismo efecto. */
type Layer =
  | { k: 'sweep' | 'tone'; f: number; t: number; w: OscillatorType; v: number; at: number }
  | { k: 'noise'; t: number; v: number; f: number; filter: BiquadFilterType; at: number };

const sweep = (f: number, t: number, w: OscillatorType, v: number, at = 0): Layer => ({
  k: 'sweep',
  f,
  t,
  w,
  v,
  at,
});
const tone = (f: number, t: number, w: OscillatorType, v: number, at = 0): Layer => ({
  k: 'tone',
  f,
  t,
  w,
  v,
  at,
});
const noise = (t: number, v: number, f: number, filter: BiquadFilterType = 'lowpass', at = 0): Layer => ({
  k: 'noise',
  t,
  v,
  f,
  filter,
  at,
});

interface Sound {
  bus: Channel;
  layers: Layer[];
  voices: number; // copias a la vez
  gap: number; // segundos mínimos entre dos
  vary: number; // subida de tono al azar (0,25 = hasta +25 %)
  dur: number;
  until: Float64Array; // fin de cada copia sonando
  last: number;
}

interface SoundOpts {
  bus?: Channel;
  voices?: number;
  gap?: number;
  vary?: number;
}

function def(layers: Layer[], o: SoundOpts = {}): Sound {
  const voices = o.voices ?? 2;
  return {
    bus: o.bus ?? 'sfx',
    layers,
    voices,
    gap: o.gap ?? 0,
    vary: o.vary ?? 0,
    dur: Math.max(...layers.map((l) => l.at + l.t)),
    until: new Float64Array(voices),
    last: -1,
  };
}

/* ===== Catálogo =====
   Mismo sonido que antes de pasar al catálogo: solo cambia que ahora
   tienen nombre y límite de voces. */
export const SFX = {
  // Jugador y armas
  shot: def(
    [sweep(220, 0.07, 'square', 0.025), noise(0.06, 0.05, 3200, 'highpass'), noise(0.09, 0.05, 900)],
    {
      voices: 4,
      gap: 0.04,
    },
  ),
  kill: def([sweep(110, 0.12, 'sawtooth', 0.04), noise(0.16, 0.1, 520)], { voices: 4, gap: 0.03 }),
  boom: def([noise(0.45, 0.22, 900)], { voices: 3, gap: 0.05 }),
  dash: def([sweep(600, 0.15, 'triangle', 0.08)]),
  death: def([sweep(70, 0.6, 'sine', 0.15)], { voices: 1 }),
  power: def([sweep(900, 0.25, 'triangle', 0.1)]),
  powerBomb: def([sweep(70, 0.6, 'sawtooth', 0.2)], { voices: 1 }),
  bossDown: def([sweep(60, 0.5, 'sawtooth', 0.18)], { voices: 1 }),
  rescue: def([sweep(440, 0.2, 'triangle', 0.1)]),
  flankWarn: def([sweep(320, 0.18, 'square', 0.06)]),
  flankIn: def([sweep(150, 0.22, 'sawtooth', 0.07)]),

  // Expedición: kits, farola y encuentros
  scrap: def([sweep(840, 0.07, 'triangle', 0.03)], { voices: 3, gap: 0.03, vary: 240 / 840 }),
  chain: def([sweep(140, 0.14, 'triangle', 0.09)]),
  discharge: def([sweep(540, 0.17, 'triangle', 0.11)]),
  droneOver: def([sweep(770, 0.16, 'triangle', 0.11)]),
  acidSplash: def([sweep(125, 0.18, 'triangle', 0.05)], { voices: 3, gap: 0.03 }),
  revive: def([sweep(660, 0.35, 'triangle', 0.13)], { voices: 1 }),
  bossArrive: def([sweep(55, 0.7, 'sawtooth', 0.16)], { voices: 1 }),
  caravanSafe: def([sweep(660, 0.3, 'triangle', 0.12)], { voices: 1 }),
  caravanLost: def([sweep(90, 0.4, 'sawtooth', 0.12)], { voices: 1 }),
  lampOut: def([sweep(90, 0.36, 'sine', 0.09)], { voices: 1 }),
  fuseFound: def([sweep(690, 0.14, 'triangle', 0.11)], { voices: 1 }),
  lampFix: def([sweep(460, 0.34, 'triangle', 0.12)], { voices: 1 }),
  relayDone: def([sweep(540, 0.36, 'triangle', 0.13)], { voices: 1 }),
  repair: def([sweep(520, 0.32, 'triangle', 0.12)], { voices: 1 }),

  // Bomba
  bombOpen: def([tone(880, 0.09, 'square', 0.05)], { voices: 1 }),
  bombCut: def([tone(520, 0.12, 'triangle', 0.09)]),
  bombWrong: def([tone(160, 0.25, 'sawtooth', 0.11)], { voices: 1 }),
  bombDefused: def(
    [tone(660, 0.16, 'triangle', 0.11), tone(880, 0.22, 'triangle', 0.11), tone(1320, 0.3, 'triangle', 0.09)],
    {
      voices: 1,
    },
  ),
  bombBlast: def([noise(0.7, 0.3, 700), tone(55, 0.7, 'sine', 0.18)], { voices: 1 }),
  bombTick: def([tone(980, 0.06, 'square', 0.04)], { voices: 1 }),
  flashNote: def([tone(392, 0.22, 'sine', 0.07)]),

  // El Capataz (acto I)
  foremanRage: def([sweep(48, 0.9, 'sawtooth', 0.2)], { voices: 1 }),
  foremanSummon: def([sweep(82, 0.55, 'sawtooth', 0.14)], { voices: 1 }),
  foremanWindup: def([sweep(120, 0.35, 'square', 0.09)], { voices: 1 }),
  foremanWindup2: def([sweep(150, 0.3, 'square', 0.1)], { voices: 1 }),
  foremanCharge: def([sweep(64, 0.4, 'sawtooth', 0.16)], { voices: 1 }),
  foremanSlam: def([sweep(58, 0.5, 'sawtooth', 0.2)], { voices: 1 }),
  foremanCrash: def([sweep(52, 0.45, 'sawtooth', 0.18)], { voices: 1 }),
  foremanRoar: def([sweep(70, 0.7, 'sawtooth', 0.17)], { voices: 1 }),
  bossExposed: def([sweep(190, 0.3, 'triangle', 0.12)], { voices: 1 }),

  // El Jardinero (acto II)
  gardenerBloom: def([sweep(220, 0.8, 'triangle', 0.16)], { voices: 1 }),
  gardenerRootsWind: def([sweep(110, 0.5, 'sawtooth', 0.1)], { voices: 1 }),
  gardenerRoots: def([sweep(70, 0.4, 'sawtooth', 0.15)], { voices: 1 }),
  gardenerSnipWind: def([sweep(520, 0.12, 'square', 0.07)], { voices: 1 }),
  gardenerSnip: def([sweep(900, 0.08, 'square', 0.1), sweep(140, 0.25, 'sawtooth', 0.12)], { voices: 1 }),
  gardenerLungeWind: def([sweep(300, 0.2, 'square', 0.08)], { voices: 1 }),
  gardenerLunge: def([sweep(180, 0.2, 'sawtooth', 0.1)], { voices: 1 }),
  gardenerSeeds: def([sweep(330, 0.15, 'triangle', 0.08)], { voices: 1 }),

  // El Devorador (acto III)
  devourerArrive: def([sweep(38, 1.4, 'sawtooth', 0.2)], { voices: 1 }),
  devourerRing: def([sweep(160, 0.25, 'triangle', 0.08)]),
  devourerRain: def([sweep(260, 0.3, 'sawtooth', 0.07)]),
  devourerBurn: def([sweep(50, 1, 'sawtooth', 0.2)], { voices: 1 }),
  devourerEclipse: def([sweep(40, 1.6, 'sawtooth', 0.22)], { voices: 1 }),
  devourerRelease: def([sweep(300, 0.3, 'triangle', 0.13)], { voices: 1 }),
  devourerMaw: def([sweep(70, 1.2, 'sawtooth', 0.16)], { voices: 1 }),
  devourerBite: def([sweep(45, 0.6, 'sawtooth', 0.22)], { voices: 1 }),
  devourerDown: def([sweep(30, 2, 'sawtooth', 0.22), sweep(660, 1.6, 'triangle', 0.12)], { voices: 1 }),

  // Menús: cortos y suaves, por debajo del juego. Avanzar sube dos
  // notas y volver las baja; entrar en la partida, un acorde que se
  // abre; lo bloqueado, un zumbido grave doble.
  uiTap: def([tone(1180, 0.045, 'triangle', 0.045), noise(0.02, 0.025, 4200, 'highpass')], {
    bus: 'ui',
    gap: 0.03,
  }),
  uiNext: def([tone(660, 0.06, 'triangle', 0.05), tone(880, 0.09, 'triangle', 0.045, 0.05)], {
    bus: 'ui',
    gap: 0.05,
  }),
  uiBack: def([tone(880, 0.06, 'triangle', 0.045), tone(587, 0.09, 'triangle', 0.045, 0.05)], {
    bus: 'ui',
    gap: 0.05,
  }),
  uiGo: def(
    [
      tone(523, 0.1, 'triangle', 0.05),
      tone(784, 0.14, 'triangle', 0.045, 0.06),
      noise(0.22, 0.03, 1800, 'lowpass', 0.02),
    ],
    { bus: 'ui', voices: 1 },
  ),
  uiOpen: def([tone(440, 0.08, 'sine', 0.06), tone(554, 0.1, 'sine', 0.04, 0.04)], {
    bus: 'ui',
    voices: 1,
    gap: 0.1,
  }),
  uiDeny: def([tone(196, 0.07, 'square', 0.03), tone(185, 0.1, 'square', 0.03, 0.08)], {
    bus: 'ui',
    voices: 1,
    gap: 0.15,
  }),
  uiTick: def([tone(1500, 0.025, 'sine', 0.025)], { bus: 'ui', gap: 0.03 }),
};

export type SfxName = keyof typeof SFX;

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

type AudioCtor = new () => AudioContext;

/* Crea el contexto (la primera vez) o lo reanuda. Hay que llamarlo
   dentro de un toque o una tecla: listenForUnlock lo engancha a todos. */
export function unlockAudio() {
  if (ctx && ctx.state === 'running') return;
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
  }
  if (!document.hidden) resume();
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
    g = ac.createGain();
  g.gain.setValueAtTime(L.v * gain, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + L.t);
  if (L.k === 'noise') {
    const src = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      freq = L.f * pitch;
    src.buffer = noiseBuffer(ac);
    f.type = L.filter;
    f.frequency.setValueAtTime(freq * (0.9 + rand() * 0.2), at);
    if (L.filter === 'lowpass') f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), at + L.t);
    src.connect(f).connect(g).connect(out);
    src.start(at, rand() * 0.3);
    src.stop(at + L.t);
    return;
  }
  const o = ac.createOscillator(),
    f = L.f * pitch * (L.k === 'sweep' ? 0.93 + rand() * 0.14 : 1);
  o.type = L.w;
  o.frequency.setValueAtTime(f, at);
  if (L.k === 'sweep') o.frequency.exponentialRampToValueAtTime(f / 3, at + L.t);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + L.t);
}

/* Toca un efecto del catálogo. pitch multiplica su tono y gain su
   volumen (la bomba los usa para subir de nota con cada cable). Dice
   si ha sonado: sin audio, en silencio, sin voces libres o demasiado
   seguido, no. */
export function sfx(name: SfxName, pitch = 1, gain = 1): boolean {
  const s = SFX[name];
  if (!ctx || ctx.state !== 'running') return false;
  const out = buses[s.bus];
  if (!out || OPTS.vol * OPTS[s.bus] * gain <= 0) return false;
  const now = ctx.currentTime;
  if (s.last >= 0 && now - s.last < s.gap) return false;
  const mine = freeSlot(s.until, now),
    any = freeSlot(voices, now);
  if (mine < 0 || any < 0) return false;
  s.until[mine] = voices[any] = now + s.dur;
  s.last = now;
  const p = s.vary ? pitch * (1 + rand() * s.vary) : pitch;
  for (const L of s.layers) playLayer(ctx, L, p, gain, out, now);
  return true;
}

/* Para tests y diagnóstico: estado del contexto y copias sonando. */
export function audioState() {
  const now = ctx ? ctx.currentTime : 0;
  let busy = 0;
  for (let i = 0; i < MAX_VOICES; i++) if (voices[i] > now) busy++;
  return { state: ctx ? ctx.state : 'none', voices: busy, max: MAX_VOICES };
}
