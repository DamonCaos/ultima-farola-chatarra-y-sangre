// Ajustes del jugador y salida de audio.
//
// Volumen, intensidad de la sacudida y efectos reducidos se guardan
// en este dispositivo (guardado versionado, como el resto). El audio
// pasa por un bus común (ganancia + compresor) para que el volumen
// funcione en todo y los golpes simultáneos no saturen.
import { G, R, loadSave, storeSave } from './state';

export interface Opts {
  vol: number; // 0..1 en pasos de 0,25
  shake: number; // 0 desactivada, 0,5 suave, 1 normal
  lite: boolean; // efectos reducidos: menos partículas, sin destellos
}

export const OPTS_KEY = 'farolaOpts';
export const DEFAULT_OPTS: Opts = { vol: 0.75, shake: 1, lite: false };

export function readOpts(): Opts {
  const d = loadSave<Partial<Opts> | null>(
    OPTS_KEY,
    null,
    (o) => Number.isFinite(o.vol) && Number.isFinite(o.shake),
  );
  if (!d) return { ...DEFAULT_OPTS };
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  return { vol: clamp01(Number(d.vol)), shake: clamp01(Number(d.shake)), lite: !!d.lite };
}

export const OPTS: Opts = readOpts();

export function saveOpts() {
  storeSave(OPTS_KEY, { vol: OPTS.vol, shake: OPTS.shake, lite: OPTS.lite });
  if (bus) bus.gain.setTargetAtTime(OPTS.vol, bus.context.currentTime, 0.02);
}

/* Bus de salida: todo el sonido pasa por aquí. */
let bus: GainNode | null = null;
export function audioOut(): AudioNode | null {
  if (!G.ac) return null;
  if (!bus || bus.context !== G.ac) {
    const comp = G.ac.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    bus = G.ac.createGain();
    bus.gain.value = OPTS.vol;
    bus.connect(comp).connect(G.ac.destination);
  }
  return bus;
}

/* Ruido blanco en caché para golpes, disparos y explosiones: los
   tonos puros solos sonaban a pitido de máquina recreativa antigua. */
let noiseBuf: AudioBuffer | null = null;
export function noise(t: number, v: number, freq: number, type: BiquadFilterType = 'lowpass') {
  const out = audioOut();
  if (!G.ac || !out || OPTS.vol <= 0) return;
  if (!noiseBuf || noiseBuf.sampleRate !== G.ac.sampleRate) {
    noiseBuf = G.ac.createBuffer(1, Math.floor(G.ac.sampleRate * 0.6), G.ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = R() * 2 - 1;
  }
  const now = G.ac.currentTime,
    src = G.ac.createBufferSource(),
    f = G.ac.createBiquadFilter(),
    g = G.ac.createGain();
  src.buffer = noiseBuf;
  f.type = type;
  f.frequency.setValueAtTime(freq * (0.9 + R() * 0.2), now);
  if (type === 'lowpass') f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), now + t);
  g.gain.setValueAtTime(v, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + t);
  src.connect(f).connect(g).connect(out);
  src.start(now, R() * 0.3);
  src.stop(now + t);
}

/* Efectos con cuerpo: tono + ruido filtrado. */
export function sfxShot() {
  noise(0.06, 0.05, 3200, 'highpass');
  noise(0.09, 0.05, 900);
}
export function sfxKill() {
  noise(0.16, 0.1, 520);
}
export function sfxBoom() {
  noise(0.45, 0.22, 900);
}
