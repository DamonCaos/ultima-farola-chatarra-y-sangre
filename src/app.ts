// El juego como aplicación de escritorio: versión, pantalla completa
// y salir. Sin importaciones de otros módulos del juego, para que
// cualquiera (menús, entrada, registro) pueda usarlo sin ciclos.
//
// En Node (tests) no hay Fullscreen API ni modo de visualización:
// todo responde «no disponible» y no hace nada.

/* Versión y commit del build (vite.config.ts). */
export const VERSION = __VERSION__;

/* ¿Deja el navegador poner la página a pantalla completa? En el
   iPhone no (Safari solo lo permite con vídeos): allí no se ofrece. */
export function canFullscreen() {
  return (
    typeof document !== 'undefined' &&
    !!document.fullscreenEnabled &&
    !!document.documentElement?.requestFullscreen
  );
}
export function isFullscreen() {
  return typeof document !== 'undefined' && !!document.fullscreenElement;
}
/* Entra o sale de pantalla completa. El navegador solo lo deja hacer
   desde un toque o una tecla; si lo rechaza, no pasa nada. */
export function toggleFullscreen(): Promise<void> {
  if (!canFullscreen()) return Promise.resolve();
  const p = isFullscreen()
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  return (p || Promise.resolve()).catch(() => {});
}

/* ¿Se está jugando como aplicación instalada (PWA en su propia
   ventana)? Solo ahí tiene sentido «Salir del juego»: en una pestaña
   el navegador no deja que la página se cierre sola. */
export function installedApp() {
  try {
    // En el iPhone la app de la pantalla de inicio también es standalone,
    // pero allí una página no puede cerrarse: se sale con el gesto.
    if (typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone)
      return false;
    return typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
}
/* Cierra la ventana de la app instalada. El navegador deja cerrar una
   ventana con una sola página en su historial, que es como se abre la
   app; si aun así no se cierra, devuelve false para avisar. */
export function quitGame(): boolean {
  try {
    close();
  } catch {
    return false;
  }
  return typeof window === 'undefined' || !!window.closed;
}
