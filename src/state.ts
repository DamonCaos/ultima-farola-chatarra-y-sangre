// Estado compartido del juego y referencias al DOM.
//
// Antes los seis scripts clásicos compartían el ámbito global y el
// orden de carga importaba (eso rompió el arranque una vez). Ahora el
// estado mutable vive en un único objeto tipado, G, y cada módulo lo
// importa: sin orden de carga y sin globales sueltos.
import type {
  Bullet,
  Corpse,
  Difficulty,
  Fx,
  GameMode,
  GameState,
  Hint,
  Joy,
  Lamp,
  Particle,
  Player,
  PowerupDrop,
  Run,
  Zombie,
} from './types';
import type { ActorSpec } from './sprites';

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

export const c = $('c') as HTMLCanvasElement;
// Capa de efectos y luz (encima de los actores) y capa de suelo
// (marcas, charcos de ácido, avisos a ras de suelo: debajo de ellos).
// Con Phaser son dos texturas con los sprites en medio; sin Phaser
// las dos apuntan al mismo canvas y el orden de dibujo hace lo mismo.
export const xo = c.getContext('2d') as CanvasRenderingContext2D;
export const CU = document.createElement('canvas');
export const xu = CU.getContext('2d') as CanvasRenderingContext2D;
// Contexto activo: los módulos dibujan en x y draw() elige la capa.
export let x = xo;
export function useLayer(layer: 'under' | 'over') {
  x = layer === 'under' && G.engine === 'phaser' ? xu : xo;
}
export const menu = $('menu');
export const hud = $('hud');
export const pz = $('pz');
// Canvas auxiliar donde se pinta el suelo una vez por oleada.
export const S = document.createElement('canvas');
export const s = S.getContext('2d') as CanvasRenderingContext2D;
// Botón táctil de esquiva; su handler se conecta en main.ts.
export const db = document.createElement('button');
db.id = 'dash';
db.hidden = true;
db.textContent = '⚡';
db.setAttribute('aria-label', 'Esquivar');
db.style.cssText =
  'position:fixed;font-size:22px;right:16px;bottom:calc(max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)) + 18px);width:62px;height:62px;border-radius:50%;background:#141a2ecc';
document.body.insertBefore(db, menu);

// Ventana emergente de avisos de primera vez: oscurece la escena,
// pausa el juego y espera el OK del jugador (ver hint en core.ts).
export const hintModal = document.createElement('div');
hintModal.id = 'hint-modal';
hintModal.hidden = true;
hintModal.setAttribute('role', 'dialog');
hintModal.setAttribute('aria-modal', 'true');
hintModal.setAttribute('aria-labelledby', 'hint-title');
hintModal.setAttribute('aria-describedby', 'hint-text');
const hintCard = document.createElement('div');
hintCard.className = 'hint-card';
export const hintTitle = document.createElement('h2');
hintTitle.id = 'hint-title';
export const hintText = document.createElement('p');
hintText.id = 'hint-text';
export const hintOk = document.createElement('button');
hintOk.id = 'hint-ok';
hintOk.type = 'button';
hintOk.textContent = 'OK';
hintCard.append(hintTitle, hintText, hintOk);
hintModal.append(hintCard);
document.body.append(hintModal);

export const R = Math.random;
export const TAU = Math.PI * 2;
export const DAWN = 6;
export const RELAY_TIME = 1.35;
export const SIEGE_COUNT = 27;
export const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface GameStateShape {
  W: number;
  H: number;
  p: Player;
  Z: Zombie[];
  dead: Corpse[];
  B: Bullet[];
  F: Particle[];
  D: PowerupDrop[];
  fx: Fx;
  wave: number;
  left: number;
  spawnT: number;
  score: number;
  state: GameState;
  shake: number;
  flash: number;
  last: number;
  now: number;
  joy: Joy | null;
  // Dirección del stick o la cruceta del mando (gamepad.ts), -1..1.
  pad: { x: number; y: number };
  keys: Record<string, number>;
  runR: Run | null;
  diffSel: Difficulty;
  nightSel: number;
  lamp: Lamp | null;
  mode: GameMode;
  lastHUD: string;
  trial: boolean;
  taught: Set<string>;
  modalQ: Hint[];
  modal: Hint | null;
  stats: { kills: number; time: number };
  // Quién lleva el bucle: Phaser o el respaldo con canvas del DOM.
  engine: 'phaser' | 'dom';
  // Ventana visible (px de mundo), cámara que sigue al jugador y vista
  // con sacudida: G.W × G.H es el mundo entero (camera.ts). zoom son
  // px CSS por px de mundo (1 salvo en pantallas grandes, viewZoom).
  VW: number;
  VH: number;
  zoom: number;
  cam: { x: number; y: number };
  view: { x: number; y: number };
  // Cambia cada vez que se repinta el suelo, para subirlo a Phaser.
  groundV: number;
  // Actores del fotograma para los sprites de Phaser (engine.ts).
  actors: ActorSpec[];
}

export const G: GameStateShape = {
  W: 0,
  H: 0,
  // El jugador solo existe durante la partida; fuera de ella p es
  // undefined en runtime (home/pickKit lo anulan) y el bucle lo comprueba.
  p: undefined as unknown as Player,
  Z: [],
  dead: [],
  B: [],
  F: [],
  D: [],
  fx: undefined as unknown as Fx,
  wave: 0,
  left: 0,
  spawnT: 0,
  score: 0,
  state: 'menu',
  shake: 0,
  flash: 0,
  last: 0,
  now: 0,
  joy: null,
  pad: { x: 0, y: 0 },
  keys: {},
  runR: null,
  diffSel: 'normal',
  nightSel: 0,
  lamp: null,
  mode: 'mission',
  lastHUD: '',
  trial: false,
  taught: new Set<string>(),
  modalQ: [],
  modal: null,
  stats: { kills: 0, time: 0 },
  engine: 'dom',
  VW: 0,
  VH: 0,
  zoom: 1,
  cam: { x: 0, y: 0 },
  view: { x: 0, y: 0 },
  groundV: 0,
  actors: [],
};

/* Guardado versionado: se escribe {v:1,...}; se lee eso o el formato
   original sin envolver. Datos corruptos o de otra versión -> defecto. */
export const SAVE_V = 1;

export function loadSave<T>(key: string, fallback: T, check: (data: Record<string, unknown>) => boolean): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'v' in parsed && (parsed as { v: unknown }).v !== SAVE_V)
      return fallback;
    return check(parsed as Record<string, unknown>) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export function storeSave(key: string, data: object): void {
  try {
    localStorage.setItem(key, JSON.stringify({ v: SAVE_V, ...data }));
  } catch {
    // Sin almacenamiento (modo privado, cuota): el juego sigue sin guardar.
  }
}

export function dropSave(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Sin almacenamiento: no hay nada que borrar.
  }
}
