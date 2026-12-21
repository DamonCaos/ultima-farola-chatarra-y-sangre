// Copia de seguridad del progreso: guardarlo en un fichero o como
// texto y cargarlo en otro dispositivo, o en el juego instalado, que
// guarda aparte del navegador.
//
// La copia lleva tal cual los guardados de progreso (META, expedición a
// medias, variantes clásicas y su récord), no los ajustes ni el
// registro, que son de cada dispositivo. Al cargarla, cada guardado
// pasa por el mismo validador que usa el juego al arrancar y, si
// alguno falla, no se toca nada. Cargar sustituye el progreso entero:
// lo que la copia no trae (una expedición a medias) se borra.
import { VERSION } from './app';
import { CLASSIC_KEY, validClassic } from './classic';
import { META_KEY, reloadProgress, validMeta } from './expedition';
import { RUN_KEY, validRunSave } from './runsave';
import { screen } from './sprites';
import { G, SAVE_V } from './state';
import type { MenuOption } from './types';

const BEST_KEY = 'farola2';
export const PROGRESS_KEYS = [META_KEY, RUN_KEY, CLASSIC_KEY, BEST_KEY];
const GAME = 'ultima-farola';
const FORMAT = 1;
// Una copia real ocupa unos pocos KB; esto corta textos que no lo son.
const MAX_TEXT = 256 * 1024;

type Saves = Record<string, Record<string, unknown>>;
export interface Backup {
  game: string;
  format: number;
  version: string;
  date: string;
  saves: Saves;
}

function validEntry(key: string, d: unknown): d is Record<string, unknown> {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  const o = d as Record<string, unknown>;
  if (o.v !== SAVE_V) return false;
  if (key === META_KEY) return validMeta(o);
  if (key === RUN_KEY) return validRunSave(o);
  if (key === CLASSIC_KEY) return validClassic(o);
  if (key === BEST_KEY) return Number.isFinite(o.best);
  return false;
}

/* Lo que vale de cada guardado de progreso. El récord clásico viejo
   era un número pelado: va en el formato de ahora. */
function readSaves(): Saves {
  const out: Saves = {};
  for (const k of PROGRESS_KEYS) {
    try {
      const raw = localStorage.getItem(k);
      if (raw == null) continue;
      let d: unknown = JSON.parse(raw);
      if (k === BEST_KEY && typeof d === 'number') d = { v: SAVE_V, best: d };
      if (validEntry(k, d)) out[k] = d;
    } catch {
      // Guardado ilegible: el juego tampoco lo usa, no va en la copia.
    }
  }
  return out;
}

export function exportProgress(): string {
  const b: Backup = {
    game: GAME,
    format: FORMAT,
    version: VERSION,
    date: new Date().toISOString(),
    saves: readSaves(),
  };
  return JSON.stringify(b);
}

const NAMES: Record<string, string> = {
  [META_KEY]: 'expedición',
  [RUN_KEY]: 'expedición a medias',
  [CLASSIC_KEY]: 'variantes clásicas',
  [BEST_KEY]: 'récord clásico',
};
/* Comprueba una copia sin tocar nada. Devuelve la copia, con solo
   los guardados que conoce esta versión, o el motivo del rechazo. */
export function readBackup(text: string): Backup | string {
  if (typeof text !== 'string' || !text.trim()) return 'el texto está vacío.';
  if (text.length > MAX_TEXT) return 'es demasiado grande para ser una copia del juego.';
  let d: unknown;
  try {
    d = JSON.parse(text.trim());
  } catch {
    return 'no es una copia del juego (el texto no se entiende).';
  }
  const b = d as Partial<Backup>;
  if (!b || typeof b !== 'object' || b.game !== GAME) return 'no es una copia de este juego.';
  if (b.format !== FORMAT) return 'es de un formato de copia que esta versión no conoce.';
  if (!b.saves || typeof b.saves !== 'object') return 'la copia no trae progreso.';
  const saves: Saves = {};
  for (const [k, v] of Object.entries(b.saves)) {
    if (!PROGRESS_KEYS.includes(k)) continue;
    if (!validEntry(k, v)) return 'la copia está dañada (' + NAMES[k] + ').';
    saves[k] = v;
  }
  if (!saves[META_KEY]) return 'la copia no trae progreso de la expedición.';
  return { game: GAME, format: FORMAT, version: String(b.version ?? '?'), date: String(b.date ?? ''), saves };
}

/* Sustituye el progreso por el de una copia ya comprobada y lo vuelve
   a leer en su sitio. false si el almacenamiento no ha dejado. */
export function applyBackup(b: Backup): boolean {
  try {
    for (const k of PROGRESS_KEYS) {
      if (b.saves[k]) localStorage.setItem(k, JSON.stringify(b.saves[k]));
      else localStorage.removeItem(k);
    }
  } catch {
    reloadProgress();
    return false;
  }
  reloadProgress();
  return true;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0);
/* Resumen legible de unos guardados, para decidir antes de cargar. */
export function describeSaves(s: Saves): string {
  const m = s[META_KEY];
  if (!m) return 'nada todavía';
  const bank = num(m.bank),
    best = num(m.best);
  const parts = [
    'prestigio ' + num((m.prestige as Record<string, unknown> | undefined)?.lvl),
    bank + (bank === 1 ? ' ficha' : ' fichas'),
    best ? 'récord en la oleada ' + best : 'sin récord',
  ];
  const wins = num(m.wins);
  if (wins) parts.push(wins + (wins === 1 ? ' victoria' : ' victorias'));
  const run = s[RUN_KEY];
  if (run) parts.push('expedición a medias en la oleada ' + num(run.wave));
  return parts.join(', ');
}

function when(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'sin fecha' : d.toLocaleString('es-ES');
}
function fileName() {
  return 'ultima-farola-progreso-' + new Date().toISOString().slice(0, 10) + '.json';
}
/* Descarga un fichero con la copia. false donde no se puede. */
function download(text: string): boolean {
  try {
    if (typeof Blob !== 'function' || typeof URL === 'undefined' || !URL.createObjectURL) return false;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName();
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  } catch {
    return false;
  }
}

// Un solo selector de ficheros, reutilizado: si se cancela no avisa.
let picker: HTMLInputElement | null = null;
function pickFile(onText: (t: string) => void, onFail: () => void) {
  if (!picker) {
    picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.json,application/json,text/plain';
    picker.style.display = 'none';
    document.body.append(picker);
  }
  const p = picker;
  p.value = '';
  p.onchange = () => {
    const f = p.files?.[0];
    if (f) f.text().then(onText, onFail);
  };
  p.click();
}

export function backupScreen(back: () => void, note = '') {
  G.state = 'menu';
  const again = (n: string) => backupScreen(back, n);
  screen(
    'Copia de seguridad',
    (note ? note + '\n\n' : '') +
      'Tu progreso: ' +
      describeSaves(readSaves()) +
      '.\nGuárdalo para pasarlo a otro dispositivo, o del navegador a la app en el iPhone, que guarda aparte. Los ajustes no van en la copia.',
    [
      [
        'Guardar en un fichero',
        () =>
          again(
            download(exportProgress())
              ? 'Copia guardada como ' + fileName() + ' (en Descargas).'
              : 'Este navegador no deja guardar ficheros: usa «Copiar como texto».',
          ),
      ],
      [
        'Copiar como texto · para pegarlo en otro dispositivo',
        () => {
          try {
            const p = navigator.clipboard?.writeText(exportProgress());
            if (!p) throw new Error('sin portapapeles');
            p.then(
              () =>
                again('Copia lista en el portapapeles: pégala con «Pegar un texto» en el otro dispositivo.'),
              () => again('No se pudo copiar: usa «Guardar en un fichero».'),
            );
          } catch {
            again('No se pudo copiar: usa «Guardar en un fichero».');
          }
        },
      ],
      [
        'Cargar un fichero',
        () =>
          pickFile(
            (t) => confirmScreen(t, back),
            () => again('No se pudo leer el fichero.'),
          ),
        'half',
      ],
      ['Pegar un texto', () => pasteScreen(back), 'half'],
      ['Volver', back, 'aux'],
    ] as MenuOption[],
  );
}

function pasteScreen(back: () => void) {
  const ta = document.createElement('textarea');
  ta.className = 'paste';
  ta.placeholder = 'Pega aquí la copia';
  ta.spellcheck = false;
  screen(
    'Pegar una copia',
    'Pega el texto que copiaste con «Copiar como texto» y cárgalo.',
    [
      ['Cargar el texto pegado', () => confirmScreen(ta.value, back)],
      ['Volver', () => backupScreen(back), 'aux'],
    ],
    ta,
  );
}

/* Antes de sustituir nada: qué trae la copia y qué hay ahora, con «No»
   como primera opción. */
export function confirmScreen(text: string, back: () => void) {
  const b = readBackup(text);
  if (typeof b === 'string') return backupScreen(back, 'No se ha cargado nada: ' + b);
  screen(
    '¿Cargar la copia?',
    'La copia (' +
      when(b.date) +
      ', versión ' +
      b.version +
      ') trae: ' +
      describeSaves(b.saves) +
      '.\nAhora tienes: ' +
      describeSaves(readSaves()) +
      '.\nTu progreso de ahora se sustituye y no se puede deshacer: si lo quieres, guarda antes una copia.',
    [
      ['No, volver', () => backupScreen(back)],
      [
        'Sí, cargar la copia',
        () =>
          backupScreen(back, applyBackup(b) ? 'Copia cargada.' : 'No se pudo guardar en este dispositivo.'),
      ],
    ],
  );
}
