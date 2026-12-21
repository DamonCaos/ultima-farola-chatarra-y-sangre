// App instalable (PWA): registra el service worker (dist/sw.js, que
// escribe vite.config.ts desde sw.template.js), dice cuándo hay una
// versión nueva lista y ofrece instalar el juego.
//
// Solo en el build y servido por https o desde localhost: en desarrollo
// un service worker guardaría ficheros viejos entre cambio y cambio, y
// sin https el navegador no lo admite. En Node (tests) no hay nada.
import { logEvent } from './diag';

let updateReady = false;
let onUpdate: (() => void) | null = null;

/* Una versión nueva ya está guardada y en control: recargar la estrena.
   Se ofrece en el inicio (expedition.ts) para no cortar una partida. */
export function updateWaiting() {
  return updateReady;
}
export function whenUpdate(fn: () => void) {
  onUpdate = fn;
}

export function registerSW() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !navigator.serviceWorker) return;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (location.protocol !== 'https:' && !local) return;
  const sw = navigator.serviceWorker;
  // Si ya había uno al cargar, el siguiente que tome el control es una
  // versión nueva; si no, es la primera instalación y no hay nada que
  // avisar.
  const had = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!had || updateReady) return;
    updateReady = true;
    onUpdate?.();
  });
  sw.register('./sw.js').catch((e: unknown) =>
    logEvent(
      'aviso',
      'No se pudo instalar el modo sin conexión: ' + (e instanceof Error ? e.message : String(e)),
    ),
  );
}

/* Instalar: Chrome, Edge y Android avisan con beforeinstallprompt, que
   se guarda para lanzarlo desde el botón (el navegador solo lo deja
   desde un toque). Safari y Firefox no lo tienen: allí se explica cómo. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let prompt: InstallPrompt | null = null;
if (typeof addEventListener === 'function') {
  addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    prompt = e as InstallPrompt;
  });
  addEventListener('appinstalled', () => {
    prompt = null;
  });
}
export function canPromptInstall() {
  return !!prompt;
}
/* ¿Va metido en otra página (un iframe, como la prueba en claude.ai)?
   El navegador solo instala la página de fuera: desde ahí no se puede,
   y las instrucciones de siempre añadirían esa otra página, no el juego.
   Si el navegador no deja ni mirar la de fuera, es que la hay. */
export function framed() {
  try {
    return typeof window !== 'undefined' && !!window.top && window.top !== window;
  } catch {
    return true;
  }
}
/* Lanza el aviso de instalar del navegador; true si se ha instalado. */
export function promptInstall(): Promise<boolean> {
  const p = prompt;
  if (!p) return Promise.resolve(false);
  prompt = null;
  return p
    .prompt()
    .then(() => p.userChoice)
    .then((c) => c.outcome === 'accepted')
    .catch(() => false);
}
/* ¿Se juega ya como app? En su ventana (standalone), en el iPhone
   desde la pantalla de inicio (navigator.standalone) o a pantalla
   completa sin haberla pedido la página (Android, por el manifiesto). */
export function runningInstalled() {
  try {
    if (typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone)
      return true;
    if (typeof matchMedia !== 'function') return false;
    return (
      matchMedia('(display-mode: standalone)').matches ||
      (matchMedia('(display-mode: fullscreen)').matches && !document.fullscreenElement)
    );
  } catch {
    return false;
  }
}
