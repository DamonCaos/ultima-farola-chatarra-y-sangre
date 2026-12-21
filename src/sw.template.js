// Service worker: el juego sin conexión, como app instalada o en la web.
//
// No es un módulo del juego: vite.config.ts (plugin pwa) lo copia a
// dist/sw.js al compilar y rellena __CACHE__, __MUSIC_CACHE__ y
// __FILES__ con los ficheros del build. Cada build con algún fichero
// distinto tiene otro nombre de caché, y eso es lo que hace que el
// navegador lo trate como una versión nueva.
//
// - Al instalarse guarda todo menos la música (unos 3 MB): el juego
//   arranca y suena sin red desde la primera visita.
// - La música (14 MB) se guarda la primera vez que suena cada pista,
//   entera y aparte: sin red, una pista que no ha sonado nunca da error
//   y el juego toca la generada en su lugar (tracks.ts). Su caché solo
//   cambia si cambian los ficheros de música.
// - Las platinas de música piden trozos (cabecera Range): desde la
//   caché se responde con el trozo pedido (206), como un servidor.
// - Lo demás, primero de la caché y, si no está, de la red.
// - Una versión nueva se instala en segundo plano y toma el control al
//   momento (skipWaiting); el juego avisa en el inicio de que recargar
//   la estrena (pwa.ts).
const CACHE = '__CACHE__';
const MUSIC_CACHE = '__MUSIC_CACHE__';
const FILES = __FILES__;
const MUSIC = /\/assets\/music\/[^/]+\.mp3$/;
// Al buscar en la caché: sin mirar ?parámetros ni Vary. Los servidores
// responden con «Vary: Origin» o «Accept-Encoding», y el script del
// juego (un módulo) se pide con cabecera Origin: mirando Vary, nunca
// coincidiría con lo guardado al instalar, que se pidió sin ella.
const LOOSE = { ignoreSearch: true, ignoreVary: true };

// Al instalarse, cada fichero se pide a la red y no a la caché HTTP del
// navegador (cache: 'reload'): GitHub Pages deja guardarlos unos minutos,
// y un index.html de la versión anterior apuntaría a un script que el
// build nuevo ya no tiene: el juego se quedaría en blanco.
const fresh = (f) => new Request(new URL(f, self.location.href).href, { cache: 'reload' });

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES.map(fresh)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE && k !== MUSIC_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') e.respondWith(page(req));
  else if (MUSIC.test(url.pathname)) e.respondWith(music(req, url, e));
  else e.respondWith(caches.match(req, { cacheName: CACHE, ...LOOSE }).then((r) => r || fetch(req)));
});

/* La página: la guardada (con cualquier ?parámetro); sin ella, la red. */
function page(req) {
  return caches
    .match(new URL('./index.html', self.registration.scope).href, { cacheName: CACHE, ignoreVary: true })
    .then((r) => r || fetch(req));
}

const filling = new Set();
async function music(req, url, e) {
  const key = url.origin + url.pathname;
  const hit = await caches.match(key, { cacheName: MUSIC_CACHE, ignoreVary: true });
  if (hit) return slice(hit, req.headers.get('range'));
  // No está: se pide a la red como siempre y, aparte, se guarda entera
  // (una vez por pista) para la próxima.
  if (!filling.has(key)) {
    filling.add(key);
    const fill = fetch(key)
      .then((r) => (r.ok && r.status === 200 ? caches.open(MUSIC_CACHE).then((c) => c.put(key, r)) : null))
      .catch(() => null)
      .finally(() => filling.delete(key));
    // Que el navegador no pare el worker a media descarga.
    try {
      e.waitUntil(fill);
    } catch {
      // Evento ya cerrado: la descarga sigue mientras viva el worker.
    }
  }
  return fetch(req);
}

/* Respuesta 206 con el trozo que pide la cabecera Range («bytes=a-b»,
   «bytes=a-» o «bytes=-n»); sin Range, el fichero entero. */
async function slice(res, range) {
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m) return res;
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  let start, end;
  if (m[1] === '') {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end)
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Length': String(end - start + 1),
      'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
      'Accept-Ranges': 'bytes',
    },
  });
}
