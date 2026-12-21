/* Guardado de la expedición entre oleadas. En el taller se escribe una
   instantánea de la partida (kit, chatarra, mejoras, evoluciones,
   jugador, luz y estadísticas) para poder continuarla si el móvil
   cierra el navegador o si sales al inicio. Se continúa siempre desde
   el taller de la última oleada superada: si sales a media oleada, la
   repites desde el principio, como en otros juegos de oleadas, pero
   con la vida y la luz que tenías al salir (markLeft): si no, salir
   justo antes de caer esquivaba la muerte.

   Lo que solo vive dentro de una oleada (zombis, balas, chatarra en el
   suelo, powerups activos, la bomba, la caravana) no se guarda: en el
   taller ya no existe. */
import { BOMB_WAVES, PUZZLES } from './bomb';
import { ACT_WAVES, CAMPAIGN_WAVES } from './campaign';
import { isLegacy } from './eternal';
import { G, dropSave, loadSave, storeSave } from './state';
import type { BombPuzzle, Difficulty, KitId, RunLeft, ShopState } from './types';

export const RUN_KEY = 'farolaRun1';

/* Dónde se retoma: el taller o la evolución gratis de un contrato.
   'bonus' es la oleada 13 del doble o nada de antes de la campaña de
   30 oleadas: solo se acepta para continuar guardados viejos, que
   retoman en el taller. */
export type RunPending = 'work' | 'evo' | 'bonus';

const KIT_IDS: KitId[] = ['marks', 'coil', 'drone', 'keeper'];
const PENDING: RunPending[] = ['work', 'evo', 'bonus'];

/* Estadísticas del jugador que cambian las mejoras de la partida. */
export const PLAYER_KEYS = [
  'hp',
  'max',
  'sp',
  'rate',
  'dmg',
  'shots',
  'pierce',
  'vamp',
  'arm',
  'regen',
  'crit',
  'luck',
  'dur',
  'gren',
  'kb',
  'n',
  'boom',
  'twin',
  'saw',
  'storm',
  'kc',
  'need',
] as const;
type PlayerKey = (typeof PLAYER_KEYS)[number];

/* Campos numéricos de la run que sobreviven entre oleadas. */
const RUN_NUM = ['scrap', 'earned', 'cleared', 'meter', 'serial', 'invest', 'peak', 'contracts'] as const;
type RunNum = (typeof RUN_NUM)[number];

export interface RunSave {
  kit: KitId;
  practice: boolean;
  diff: Difficulty;
  wave: number;
  pending: RunPending;
  run: Record<RunNum, number> & { lvl: Record<string, number>; ev: Record<string, boolean> };
  p: Record<PlayerKey, number>;
  lamp: number;
  stats: { kills: number; time: number };
  score: number;
  taught: string[];
  // Tirada del taller de la visita (taller aleatorio).
  shop?: ShopState;
  // Noche de la partida (sin el campo, 0).
  night?: number;
  // Segunda mecha ya gastada (sin el campo, no).
  revived?: boolean;
  // Veces que el Fénix ya te ha levantado (sin el campo, ninguna).
  rises?: number;
  // Legado de la partida (sin el campo, ninguno).
  legacy?: string | null;
  // Jefe tras el que se eligió seguir (sin el campo, ver onwardOf).
  onward?: number;
  // Enigmas de bomba ya salidos (sin el campo, ninguno).
  puzzles?: BombPuzzle[];
  // Vida y luz con las que se salió a media oleada (sin el campo, las
  // del taller).
  left?: RunLeft;
}

export function runSnapshot(pending: RunPending): RunSave {
  const q = G.runR;
  const run = { lvl: { ...q.lvl }, ev: { ...q.ev } } as RunSave['run'];
  for (const k of RUN_NUM) run[k] = q[k];
  const p = {} as RunSave['p'];
  for (const k of PLAYER_KEYS) p[k] = G.p[k];
  return {
    kit: q.kit,
    practice: q.practice,
    diff: q.diff,
    wave: G.wave,
    pending,
    run,
    p,
    lamp: G.lamp ? G.lamp.energy : 100,
    stats: { kills: G.stats.kills, time: G.stats.time },
    score: G.score,
    taught: [...G.taught],
    shop: q.shop ? { ...q.shop, offers: [...q.shop.offers] } : undefined,
    night: q.night || 0,
    revived: !!q.revived,
    rises: q.rises || 0,
    legacy: q.legacy || null,
    onward: q.onward || 0,
    puzzles: [...(q.puzzles || [])],
    // Si se continuó tras salir a media oleada y aún no ha empezado la
    // oleada, su luz sigue pendiente.
    left: q.left ? { ...q.left } : undefined,
  };
}

export function storeRun(pending: RunPending) {
  // El banco de jefes no se guarda: pisaría la expedición guardada.
  if (!G.runR || !G.p || G.runR.bench || G.runR.drill) return;
  storeSave(RUN_KEY, runSnapshot(pending));
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const plainMap = (o: unknown, ok: (v: unknown) => boolean) =>
  !!o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every(ok);

/* Validación estricta: cualquier dato raro (versión vieja, edición a
   mano, almacenamiento a medias) descarta la partida en vez de
   arrancar con valores imposibles. */
export function validRunSave(d: Record<string, unknown>): boolean {
  if (!d || typeof d !== 'object') return false;
  if (!KIT_IDS.includes(d.kit as KitId)) return false;
  if (d.diff !== 'normal' && d.diff !== 'pesadilla') return false;
  if (typeof d.practice !== 'boolean') return false;
  if (!Number.isInteger(d.wave) || (d.wave as number) < 1 || (d.wave as number) > CAMPAIGN_WAVES)
    return false;
  if (!PENDING.includes(d.pending as RunPending)) return false;
  if (d.pending === 'bonus' && d.wave !== 12) return false;
  const run = d.run as Record<string, unknown>,
    p = d.p as Record<string, unknown>,
    stats = d.stats as Record<string, unknown>;
  if (!run || typeof run !== 'object' || !p || typeof p !== 'object') return false;
  if (!RUN_NUM.every((k) => finite(run[k]))) return false;
  if (!plainMap(run.lvl, finite) || !plainMap(run.ev, (v) => v === true)) return false;
  if (!PLAYER_KEYS.every((k) => finite(p[k]))) return false;
  if ((p.hp as number) <= 0 || (p.max as number) <= 0) return false;
  if (!finite(d.lamp) || !finite(d.score)) return false;
  if (!stats || typeof stats !== 'object' || !finite(stats.kills) || !finite(stats.time)) return false;
  if (!Array.isArray(d.taught) || !d.taught.every((k) => typeof k === 'string')) return false;
  if (d.shop !== undefined && !validShop(d.shop as Record<string, unknown>)) return false;
  // 5 = MAX_NIGHT de expedition.ts (no se importa: el guardado no depende del modo).
  if (
    d.night !== undefined &&
    !(Number.isInteger(d.night) && (d.night as number) >= 0 && (d.night as number) <= 5)
  )
    return false;
  if (d.revived !== undefined && typeof d.revived !== 'boolean') return false;
  // 2 = rango máximo del Fénix (prestige.ts).
  if (
    d.rises !== undefined &&
    !(Number.isInteger(d.rises) && (d.rises as number) >= 0 && (d.rises as number) <= 2)
  )
    return false;
  if (d.legacy !== undefined && d.legacy !== null && !isLegacy(d.legacy)) return false;
  // Solo oleadas de jefe ya superadas y anteriores a la última.
  if (d.onward !== undefined) {
    const o = d.onward as number;
    if (!Number.isInteger(o) || o < 0 || o % ACT_WAVES || o >= CAMPAIGN_WAVES || o > (d.wave as number))
      return false;
  }
  if (
    d.puzzles !== undefined &&
    !(
      Array.isArray(d.puzzles) &&
      d.puzzles.length <= BOMB_WAVES.length &&
      d.puzzles.every((k) => PUZZLES.includes(k as BombPuzzle))
    )
  )
    return false;
  if (d.left !== undefined) {
    const l = d.left as Record<string, unknown>;
    if (!l || typeof l !== 'object' || !finite(l.hp) || !finite(l.lamp)) return false;
    if ((l.hp as number) <= 0 || (l.lamp as number) < 0 || (l.lamp as number) > 100) return false;
  }
  return true;
}
/* Guardados de antes de la campaña de 30 oleadas no traen el campo.
   Los que ya pasaban de la oleada 10 cuentan como si hubieran seguido
   tras el primer jefe: así no se puede extraer sin haberlo tumbado. */
export function onwardOf(s: RunSave) {
  return s.onward ?? (s.wave >= ACT_WAVES ? ACT_WAVES : 0);
}
function validShop(s: Record<string, unknown>) {
  return (
    !!s &&
    typeof s === 'object' &&
    Number.isInteger(s.wave) &&
    (s.wave as number) >= 0 &&
    Number.isInteger(s.rolls) &&
    (s.rolls as number) >= 0 &&
    Array.isArray(s.offers) &&
    s.offers.length <= 8 &&
    s.offers.every((k) => typeof k === 'string') &&
    (s.keep === null || typeof s.keep === 'string')
  );
}

export function loadRun(): RunSave | null {
  return loadSave<RunSave | null>(RUN_KEY, null, validRunSave);
}

export function dropRun() {
  dropSave(RUN_KEY);
}

/* La segunda mecha se gasta a media oleada, pero la partida guardada
   es la del taller anterior: se marca también ahí, para que salir y
   continuar (que repite la oleada) no la devuelva. */
export function markRevived() {
  if (G.runR?.bench || G.runR?.drill) return;
  const s = loadRun();
  if (s && !s.revived) storeSave(RUN_KEY, { ...s, revived: true });
}

/* Lo mismo para el Fénix del prestigio: cada vez que te levanta. */
export function markRisen() {
  if (G.runR?.bench || G.runR?.drill) return;
  const s = loadRun();
  if (s) storeSave(RUN_KEY, { ...s, rises: G.runR.rises || 0 });
}

/* Salir a media oleada (Salir y continuar luego, o la app en segundo
   plano, que el móvil puede cerrar después) apunta en la partida
   guardada, que es la del taller anterior, la vida y la luz de ese
   momento. Al continuar se repite la oleada con ellas. */
export function markLeft() {
  const q = G.runR;
  if (!q || q.bench || q.drill || !G.p || !G.lamp) return;
  const s = loadRun();
  // Solo a media oleada: la que sigue al taller guardado. En el taller,
  // la guardada es la de esa misma oleada; al caer ya no la hay. Da
  // igual si la pausa tiene abierto el registro u otro submenú.
  if (!s || G.wave !== s.wave + 1) return;
  storeSave(RUN_KEY, {
    ...s,
    left: { hp: Math.max(1, Math.min(G.p.hp, G.p.max)), lamp: Math.max(0, Math.min(100, G.lamp.energy)) },
  });
}

/* Vuelca la instantánea sobre una partida recién creada con start():
   la run, el jugador y la farola ya existen con los valores del kit. */
export function applyRunSave(s: RunSave) {
  const q = G.runR;
  for (const k of RUN_NUM) q[k] = s.run[k];
  q.night = s.practice ? 0 : s.night || 0;
  q.revived = !!s.revived;
  q.rises = s.rises || 0;
  q.legacy = s.legacy || null;
  q.onward = onwardOf(s);
  q.puzzles = [...(s.puzzles || [])];
  q.lvl = { ...s.run.lvl };
  q.ev = { ...s.run.ev };
  // Sin tirada guardada, el taller tira al llegar, como en una visita nueva.
  if (s.shop) q.shop = { ...s.shop, offers: [...s.shop.offers] };
  for (const k of PLAYER_KEYS) G.p[k] = s.p[k];
  G.p.hp = Math.min(G.p.hp, G.p.max);
  // Se salió a media oleada: el taller parte de la vida de entonces (si
  // era menor) y la luz se aplica al empezar la oleada (rogueBegin), que
  // antes la recarga.
  q.left = s.left ? { ...s.left } : null;
  if (s.left) G.p.hp = Math.min(G.p.hp, s.left.hp);
  G.wave = s.wave;
  if (G.lamp) G.lamp.energy = Math.max(0, Math.min(100, s.lamp));
  G.stats = { kills: s.stats.kills, time: s.stats.time };
  G.score = s.score;
  // start() ya trae los avisos vistos en otras partidas; se suman los
  // de esta (los guardados viejos solo los tienen aquí).
  for (const k of s.taught) G.taught.add(k);
}
