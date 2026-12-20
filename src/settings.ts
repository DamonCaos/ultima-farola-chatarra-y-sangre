// Ajustes del jugador.
//
// Volumen, intensidad de la sacudida y efectos reducidos se guardan
// en este dispositivo (guardado versionado, como el resto). El volumen
// general va acompañado de uno por canal (juego, menús y música) que
// audio.ts aplica a sus buses; un guardado de antes, sin ellos, los
// toma a tope. rec elige entre las grabaciones y los sonidos
// sintetizados; un guardado de antes, sin él, toma las grabaciones.
import { loadSave, storeSave } from './state';

export interface Opts {
  vol: number; // general, 0..1 en pasos de 0,25
  shake: number; // 0 desactivada, 0,5 suave, 1 normal
  lite: boolean; // efectos reducidos: menos partículas, sin destellos
  sfx: number; // canal del juego, 0..1
  ui: number; // canal de los menús, 0..1
  music: number; // canal de la música, 0..1
  rec: boolean; // efectos grabados (si no, sintetizados)
}

export const OPTS_KEY = 'farolaOpts';
export const DEFAULT_OPTS: Opts = { vol: 0.75, shake: 1, lite: false, sfx: 1, ui: 1, music: 1, rec: true };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
// Un canal que falta (guardado viejo) o no es un número va a tope.
const level = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : 1);

export function readOpts(): Opts {
  const d = loadSave<Partial<Opts> | null>(
    OPTS_KEY,
    null,
    (o) => Number.isFinite(o.vol) && Number.isFinite(o.shake),
  );
  if (!d) return { ...DEFAULT_OPTS };
  return {
    vol: clamp01(Number(d.vol)),
    shake: clamp01(Number(d.shake)),
    lite: !!d.lite,
    sfx: level(d.sfx),
    ui: level(d.ui),
    music: level(d.music),
    rec: d.rec !== false,
  };
}

export const OPTS: Opts = readOpts();

/* Guarda los ajustes. Quien cambie un volumen llama después a
   applyVolumes() de audio.ts (aquí no, para no cruzar imports). */
export function saveOpts() {
  const { vol, shake, lite, sfx, ui, music, rec } = OPTS;
  storeSave(OPTS_KEY, { vol, shake, lite, sfx, ui, music, rec });
}
