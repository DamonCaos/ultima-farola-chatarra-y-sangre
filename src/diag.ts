// Registro de errores y eventos anómalos, solo en este dispositivo.
//
// Nació de un softlock real jugando en móvil: un Apagador canalizando
// fuera de pantalla y la oleada sin terminar, sin ningún mensaje.
// Aquí se apunta lo que pasa (errores JS, promesas rechazadas,
// enemigos rescatados por el anti-softlock, valores NaN) en
// localStorage con tope de entradas, para poder verlo y copiarlo
// desde el menú. No se envía nada a ningún servidor.

import { VERSION } from './app';
export interface LogEntry {
  t: string; // fecha ISO
  kind: string; // 'error' | 'softlock' | 'rescate' | 'nan' | ...
  msg: string;
}

export const LOG_KEY = 'farolaLog';
export const MAX_LOG = 60;

export function readLog(): LogEntry[] {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is LogEntry =>
          !!e &&
          typeof e === 'object' &&
          typeof (e as LogEntry).t === 'string' &&
          typeof (e as LogEntry).kind === 'string' &&
          typeof (e as LogEntry).msg === 'string',
      )
      .slice(-MAX_LOG);
  } catch {
    return [];
  }
}

export function logEvent(kind: string, msg: string): void {
  try {
    const entries = readLog();
    entries.push({ t: new Date().toISOString(), kind, msg: String(msg).slice(0, 300) });
    localStorage.setItem(LOG_KEY, JSON.stringify(entries.slice(-MAX_LOG)));
  } catch {
    // Sin almacenamiento (modo privado, cuota): el juego sigue igual.
  }
}

export function clearLog(): void {
  try {
    if (typeof localStorage.removeItem === 'function') localStorage.removeItem(LOG_KEY);
    else localStorage.setItem(LOG_KEY, '[]');
  } catch {
    /* sin almacenamiento */
  }
}

export function formatLogEntry(e: LogEntry): string {
  const d = new Date(e.t);
  const when = Number.isNaN(d.getTime()) ? e.t : d.toLocaleString('es-ES');
  return when + ' · [' + e.kind + '] ' + e.msg;
}

/* Texto para copiar: con la versión delante, para saber de qué build
   es el registro que te mandan. */
export function logText(): string {
  const entries = readLog();
  const head = 'Versión ' + VERSION + '\n';
  if (!entries.length) return head + 'Sin errores registrados.';
  return head + entries.map(formatLogEntry).join('\n');
}

let installed = false;
/* Captura global: un error suelto queda apuntado en el registro en
   vez de perderse en la consola que en móvil nadie ve. */
export function installErrorCapture(): void {
  if (installed || typeof addEventListener !== 'function') return;
  installed = true;
  addEventListener('error', (e: ErrorEvent) => {
    logEvent(
      'error',
      (e.message || 'Error sin mensaje') +
        (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''),
    );
  });
  addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    const r: unknown = e.reason;
    logEvent('error', 'Promesa rechazada: ' + (r instanceof Error ? r.message : String(r)));
  });
}
