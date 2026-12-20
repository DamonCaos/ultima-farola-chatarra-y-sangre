// Música grabada: pistas CC0 de OpenGameArt (public/assets/music, tabla
// TRACKS, preparadas por tools/musica.py) que suenan en lugar de la
// generada si el jugador quiere los sonidos grabados (OPTS.rec).
// music.ts decide qué hueco suena (menú, taller, acto o jefe) y lo
// abierto que va según la tensión; aquí se tocan.
//
// - Se transmiten con dos elementos <audio> («platinas») metidos en la
//   ruta de la música con createMediaElementSource. Decodificar una
//   pieza entera ocuparía unos 50 MB de memoria; así solo se baja y se
//   descodifica la que suena.
// - Las dos platinas se cruzan al cambiar de hueco y al repetir una
//   pieza: cerca del final, la otra entra en su punto de bucle.
// - Cada hueco recuerda por dónde iba: tras el taller, el acto sigue
//   donde se quedó en vez de volver a la intro. Los jefes empiezan
//   siempre por el principio, que es su entrada.
// - Respaldo: si un fichero no carga, ese hueco vuelve a la música
//   generada; si la ruta no deja pasar sonido (hay navegadores que la
//   dejan muda), toda.
// - iOS solo deja sonar un <audio> que nace o se toca dentro de un
//   toque: las platinas se crean en el primer toque (tracksGesture,
//   desde unlockAudio) y, si un play() se rechaza, se reintenta en el
//   siguiente.
// - Nada se crea por fotograma: el estado se mira a 10 Hz desde look().
import { logEvent } from './diag';

export type Slot = 'menu' | 'rest' | 'act1' | 'act2' | 'act3' | 'boss1' | 'boss2' | 'boss3';

interface Track {
  name: string; // título · autor (Probar música)
  loop: number; // segundo al que vuelve al repetirse
  vol: number; // ajuste fino sobre el nivel del fichero
}

/* Hueco → pieza. Los ficheros salen de tools/musica.py con su nivel ya
   igualado (el menú y el taller, 4 dB por debajo); vol los sube aquí:
   los jefes, un poco por encima de los actos, y el menú y el taller,
   sin efectos que compitan, casi a su altura. Un test compara la tabla
   con public/assets/music. */
export const TRACKS: Record<Slot, Track> = {
  menu: { name: 'Night of the Streets · nene', loop: 0, vol: 1.4 },
  rest: { name: 'Lost in a bad place · congusbongus', loop: 0, vol: 1.2 },
  act1: { name: 'Closing In · section31', loop: 80, vol: 1 },
  act2: { name: 'The Stalker · Ruskerdax', loop: 18, vol: 1 },
  act3: { name: 'Untitled Metal Track · Kistol', loop: 0, vol: 1 },
  boss1: { name: 'Heavy Steroid Use · section31', loop: 70, vol: 1.25 },
  boss2: { name: 'Brute Force · vitalezzz', loop: 0, vol: 1.25 },
  boss3: { name: 'Metal boss song · ShggothSlave', loop: 15, vol: 1.25 },
};
const DIR = 'assets/music/';

/* Nivel de las pistas en la ruta de la música. Medido como el resto
   (salida real del juego, paso alto de 300 Hz): en plena horda queda
   como la música generada, a la altura del combate. Las pistas traen
   mucho más grave que la generada (hasta 13 dB bajo 300 Hz): un estante
   lo recorta para que en cascos no tapen los efectos, y en el móvil,
   que no lo reproduce, no cambia nada. */
const REC_V = 0.06;
/* Tapada (tensión baja): paso bajo y un poco menos de volumen; se abre
   entera con la horda encima. */
const SHUT = 3000;
const XF = 0.45; // constante de tiempo del cruce (s): ~2 s hasta callar
const LEAD = 2.6; // segundos antes del final en que entra la repetición

interface Deck {
  el: HTMLAudioElement;
  g: GainNode;
  slot: Slot | null;
  seek: number; // posición pendiente hasta tener metadatos (−1: ninguna)
  live: boolean; // debe sonar
  stopAt: number; // reloj del audio en que se pausa tras callar (0: no)
  tau: number; // fundido de entrada cuando empiece a sonar
}

let ac: AudioContext | null = null;
const decks: Deck[] = [];
let cur = 0; // platina principal
let want: Slot | null = null;
const pos: Partial<Record<Slot, number>> = {};
const bad: Partial<Record<Slot, boolean>> = {};
let mute = false; // la ruta no deja pasar sonido: vuelve la generada
let blocked = false; // un play() rechazado: se reintenta con el próximo toque
let duckG: GainNode, lp: BiquadFilterNode, inG: GainNode;
let probe: AnalyserNode | null = null;
let probeBuf: Float32Array<ArrayBuffer> | null = null;
let heard = false; // ya ha pasado sonido: la ruta funciona
let silent = 0; // miradas seguidas sin sonido mientras toca
let openNow = -1;
let wired: AudioNode | null = null;

function supported(c: AudioContext) {
  return typeof Audio === 'function' && typeof c.createMediaElementSource === 'function';
}

/* La cadena común: platinas → agachado → sonda → paso bajo (la
   tensión) → recorte de graves → volumen. */
function chain(c: AudioContext) {
  if (ac === c) return;
  ac = c;
  duckG = c.createGain();
  lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 20000;
  lp.Q.value = 0.7;
  const cut = c.createBiquadFilter(),
    shelf = c.createBiquadFilter();
  cut.type = 'highpass';
  cut.frequency.value = 45;
  shelf.type = 'lowshelf';
  shelf.frequency.value = 180;
  shelf.gain.value = -9;
  inG = c.createGain();
  inG.gain.value = REC_V;
  if (typeof c.createAnalyser === 'function') {
    probe = c.createAnalyser();
    probe.fftSize = 2048;
    probeBuf = new Float32Array(probe.fftSize);
    duckG.connect(probe).connect(lp);
  } else duckG.connect(lp);
  lp.connect(cut).connect(shelf).connect(inG);
}

function deck(c: AudioContext): Deck {
  const el = new Audio();
  el.preload = 'auto';
  el.crossOrigin = 'anonymous';
  const d: Deck = { el, g: c.createGain(), slot: null, seek: -1, live: false, stopAt: 0, tau: 0.05 };
  d.g.gain.value = 0;
  c.createMediaElementSource(el).connect(d.g);
  d.g.connect(duckG);
  el.addEventListener('loadedmetadata', () => {
    if (d.seek > 0) el.currentTime = d.seek;
    d.seek = -1;
  });
  // Entra con un fundido cuando de verdad empieza a sonar (no al
  // pedirlo: la descarga puede tardar).
  el.addEventListener('playing', () => {
    if (ac && d === decks[cur] && d.slot === want && !d.stopAt)
      d.g.gain.setTargetAtTime(TRACKS[d.slot].vol, ac.currentTime, d.tau);
  });
  el.addEventListener('error', () => {
    if (!d.slot) return;
    bad[d.slot] = true;
    logEvent('warn', 'Música grabada sin cargar (' + d.slot + '): suena la generada');
    el.pause();
    d.live = false;
    d.slot = null;
  });
  // iOS: un elemento cargado dentro del toque queda desbloqueado.
  el.load();
  return d;
}

/* Desde unlockAudio, dentro de un toque o una tecla: crea las platinas
   la primera vez y reintenta lo que el navegador no dejó sonar. */
export function tracksGesture(c: AudioContext) {
  if (mute || !supported(c)) return;
  try {
    if (!decks.length) {
      chain(c);
      decks.push(deck(c), deck(c));
      document.addEventListener('visibilitychange', onVisibility);
    }
    if (blocked) {
      blocked = false;
      for (const d of decks) if (d.live && d.el.paused) start(d);
    }
  } catch (e) {
    giveUp('no se pudo preparar: ' + (e instanceof Error ? e.message : String(e)));
  }
}

/* Con la pestaña oculta se paran (el contexto se suspende) y vuelven al
   volver. */
function onVisibility() {
  for (const d of decks)
    if (d.live) {
      if (document.hidden) d.el.pause();
      else start(d);
    }
}

function start(d: Deck) {
  d.live = true;
  try {
    const p = d.el.play();
    if (p && typeof p.catch === 'function')
      p.catch((e: unknown) => {
        if ((e as { name?: string })?.name === 'NotAllowedError') blocked = true;
      });
  } catch {
    blocked = true;
  }
}

/* Pone la platina en el hueco y el segundo pedidos. */
function cue(d: Deck, s: Slot, at: number) {
  if (d.slot !== s) {
    d.slot = s;
    d.seek = at;
    d.el.src = DIR + s + '.mp3';
  } else if (d.el.readyState >= 1) d.el.currentTime = at;
  else d.seek = at;
}

/* Calla la platina principal y, si hay hueco, lo pone en la otra. */
function switchTo(s: Slot | null, now: number, again: boolean) {
  const old = decks[cur];
  if (old.live && !old.stopAt) {
    if (old.slot && !again) pos[old.slot] = old.el.currentTime;
    old.g.gain.setTargetAtTime(0, now, XF);
    old.stopAt = now + XF * 6;
  }
  want = s;
  if (!s) return;
  cur = 1 - cur;
  const d = decks[cur],
    t = TRACKS[s];
  let at = again ? t.loop : s.startsWith('boss') ? 0 : pos[s] || 0;
  const dur = d.slot === s ? d.el.duration : NaN;
  if (dur > 0 && at > dur - LEAD - 1) at = t.loop;
  cue(d, s, at);
  d.stopAt = 0;
  d.tau = at > 0.5 && !again ? 0.6 : again ? XF : 0.05;
  d.g.gain.cancelScheduledValues(now);
  d.g.gain.setValueAtTime(0, now);
  if (d.el.readyState >= 3 && !d.el.paused) d.g.gain.setTargetAtTime(t.vol, now, d.tau);
  start(d);
}

/* Diez veces por segundo, desde look(): si se quiere música grabada
   (use), el hueco que debe sonar (null: nada) y lo abierto que va (0
   tapado, 1 entero), hacia `out`. Dice si la grabada se encarga; si
   no, music.ts toca la generada. */
export function tracksTick(c: AudioContext, out: AudioNode, use: boolean, slot: Slot | null, open: number) {
  if (!decks.length || ac !== c) return false;
  if (wired !== out) {
    inG.connect(out);
    wired = out;
  }
  const on = use && !mute && !(slot && bad[slot]),
    s = on ? slot : null,
    now = c.currentTime,
    a = decks[cur];
  if (a.live && a.slot && !a.stopAt && a.slot === want) pos[a.slot] = a.el.currentTime;
  if (s !== want) switchTo(s, now, false);
  else if (s && a.live && !a.el.paused) {
    // Cerca del final, la otra platina entra en el punto de bucle.
    const dur = a.el.duration;
    if (a.el.ended || (dur > 0 && a.el.currentTime > dur - LEAD)) switchTo(s, now, true);
  }
  for (const d of decks)
    if (d.stopAt && now >= d.stopAt) {
      d.el.pause();
      d.live = false;
      d.stopAt = 0;
    }
  if (Math.abs(open - openNow) > 0.02) {
    openNow = open;
    lp.frequency.setTargetAtTime(SHUT * Math.pow(20000 / SHUT, open), now, 0.3);
    inG.gain.setTargetAtTime(REC_V * (0.8 + 0.2 * open), now, 0.3);
  }
  listen();
  return on && !mute;
}

/* Hasta oír algo: si la platina toca (avanza, con datos) y a la ruta no
   llega nada en cuatro segundos, el navegador la deja muda (pasa con
   ficheros de otro origen o en algún iOS): se vuelve a la generada. */
function listen() {
  const d = decks[cur];
  if (heard || !probe || !d.live || d.stopAt || d.el.paused || d.el.readyState < 3 || d.el.currentTime < 1) {
    silent = 0;
    return;
  }
  probe.getFloatTimeDomainData(probeBuf);
  let peak = 0;
  for (let i = 0; i < probeBuf.length; i++) peak = Math.max(peak, Math.abs(probeBuf[i]));
  if (peak > 1e-5) heard = true;
  else if (++silent >= 40) giveUp('la ruta no deja pasar sonido');
}

function giveUp(why: string) {
  mute = true;
  logEvent('warn', 'Música grabada apagada (' + why + '): suena la generada');
  for (const d of decks) {
    d.el.pause();
    d.live = false;
  }
  want = null;
}

/* Agacha las pistas mientras suena un golpe musical. */
export function tracksDuck(now: number, depth: number, hold: number) {
  if (!decks.length) return;
  const g = duckG.gain;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(1 - depth, now, 0.04);
  g.setTargetAtTime(1, now + hold, 0.6);
}

/* Si este navegador puede tocar la música grabada (ya en marcha). */
export function tracksReady() {
  return decks.length > 0 && !mute;
}

/* Para tests y diagnóstico (no usarlo por fotograma). */
export function tracksState() {
  const d = decks[cur];
  return {
    ready: tracksReady(),
    want,
    slot: d ? d.slot : null,
    time: d ? d.el.currentTime : 0,
    playing: decks.filter((k) => k.live && !k.el.paused).map((k) => k.slot),
    pos: { ...pos },
    failed: Object.keys(bad),
    blocked,
    mute,
    heard,
  };
}
