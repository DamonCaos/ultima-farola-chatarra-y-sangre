// Instrumentos de la música y sonidos del ambiente, horneados una vez
// en búferes con un poco de DSP a mano: una cuerda pulsada
// (Karplus-Strong), un piano eléctrico y una campana por FM, un bajo y
// unos metales de sierra con filtro, la batería y los sonidos sueltos
// del ambiente (grillos, crepitar, búho, gemidos…).
//
// Tocar una nota es luego una fuente con su velocidad de reproducción
// (el tono) y una ganancia: dos nodos, en vez de una cadena de
// osciladores y filtros por nota, que en el móvil se nota. Cada
// instrumento se hornea la primera vez que suena (unos milisegundos)
// y se guarda.
//
// Sin importaciones en tiempo de ejecución: recibe la frecuencia de
// muestreo y el azar, que es el de la música y no R().

export type Rand = () => number;

/* Nota MIDI a hercios (69 = la 440). */
export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

const TAU = Math.PI * 2;

/* Filtro de estado variable (Chamberlin): paso bajo, banda y alto a la
   vez. q es la inversa de la resonancia (2 = sin resonancia, 0,3 =
   mucha). Estable mientras fc no pase de sr/6, y se recorta ahí. */
class SVF {
  low = 0;
  band = 0;
  high = 0;
  run(x: number, fc: number, q: number, sr: number) {
    const f = 2 * Math.sin((Math.PI * Math.min(fc, sr / 6)) / sr);
    this.low += f * this.band;
    this.high = x - this.low - q * this.band;
    this.band += f * this.high;
  }
}

function buf(sr: number, dur: number) {
  return new Float32Array(Math.max(1, Math.floor(sr * dur)));
}

/* Deja el pico en `peak` (cada instrumento sale al mismo nivel y la
   mezcla se hace en music.ts) y funde los últimos milisegundos para
   que no chasquee al acabar. */
function finish(d: Float32Array, sr: number, peak = 0.9, fadeMs = 25) {
  let m = 0;
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  const k = m > 0 ? peak / m : 0,
    n = Math.min(d.length, Math.floor((sr * fadeMs) / 1000));
  for (let i = 0; i < d.length; i++) d[i] *= k;
  for (let i = 0; i < n; i++) d[d.length - 1 - i] *= i / n;
  return d;
}

/* ===== Instrumentos con tono =====
   Cada uno se hornea en una nota (BASE) y se transpone con la
   velocidad de reproducción: menos de una octava arriba o abajo, que
   es lo que suena natural. */
export const BASE = { pluck: 69, keys: 76, bell: 79, bass: 38, brass: 50 };

/* Cuerda pulsada (Karplus-Strong): una ráfaga de ruido suavizado que
   da vueltas por una línea de retardo y se va apagando. */
export function pluck(sr: number, rand: Rand) {
  const d = buf(sr, 1.8),
    n = Math.max(2, Math.round(sr / mtof(BASE.pluck))),
    line = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    lp += 0.45 * (rand() * 2 - 1 - lp);
    line[i] = lp;
  }
  let at = 0;
  for (let i = 0; i < d.length; i++) {
    const a = line[at],
      b = line[(at + 1) % n];
    line[at] = 0.996 * 0.5 * (a + b);
    d[i] = a;
    at = (at + 1) % n;
  }
  return finish(d, sr);
}

/* Piano eléctrico por FM (portadora y moduladora iguales, con un brillo
   que se apaga deprisa) y el golpe metálico de la púa al empezar. */
export function keys(sr: number) {
  const d = buf(sr, 2.4),
    f = mtof(BASE.keys);
  let pc = 0,
    pm = 0,
    pt = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr,
      idx = 1.5 * Math.exp(-t * 5) + 0.25,
      env = (1 - Math.exp(-t * 400)) * Math.exp(-t * 1.15);
    pm += f / sr;
    pc += f / sr;
    pt += (7 * f) / sr;
    const car = Math.sin(TAU * pc + idx * Math.sin(TAU * pm)),
      tine = Math.sin(TAU * pt) * 0.18 * Math.exp(-t * 40);
    d[i] = (car * 0.8 + tine) * env;
  }
  return finish(d, sr);
}

/* Campana por FM: moduladora a 3,5 veces, parciales que no casan. */
export function bell(sr: number) {
  const d = buf(sr, 3),
    f = mtof(BASE.bell);
  let pc = 0,
    pm = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr,
      idx = 2.6 * Math.exp(-t * 2.5) + 0.3,
      env = (1 - Math.exp(-t * 500)) * Math.exp(-t * 1.4);
    pc += f / sr;
    pm += (3.5 * f) / sr;
    d[i] = Math.sin(TAU * pc + idx * Math.sin(TAU * pm)) * env;
  }
  return finish(d, sr);
}

/* Bajo: una sierra y otra una octava arriba (un pelo desafinada) por
   un paso bajo resonante que se cierra (el «golpe» de cada nota). En
   el móvil el grave no suena: lo que se oye son sus armónicos, y por
   eso lleva la octava y el filtro no se cierra del todo. */
export function bass(sr: number) {
  const d = buf(sr, 0.9),
    f = mtof(BASE.bass),
    flt = new SVF();
  let p1 = 0,
    p2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    p1 = (p1 + f / sr) % 1;
    p2 = (p2 + (f * 2.007) / sr) % 1;
    flt.run(p1 * 2 - 1 + (p2 * 2 - 1) * 0.45, 420 + 2400 * Math.exp(-t * 13), 0.45, sr);
    d[i] = flt.low * (1 - Math.exp(-t * 600)) * Math.exp(-t * 3);
  }
  return finish(d, sr);
}

/* Metales: tres sierras desafinadas con un filtro que se abre de golpe
   y vuelve a medio camino; se sostiene medio segundo y se suelta. */
export function brass(sr: number) {
  const d = buf(sr, 1.1),
    f = mtof(BASE.brass),
    flt = new SVF(),
    det = [0.995, 1, 1.0052],
    ph = [0, 0.33, 0.66];
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let s = 0;
    for (let k = 0; k < 3; k++) {
      ph[k] = (ph[k] + (f * det[k]) / sr) % 1;
      s += ph[k] * 2 - 1;
    }
    const open = t < 0.05 ? t / 0.05 : Math.exp(-(t - 0.05) * 5),
      amp = Math.min(1, t / 0.02) * (t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 0.45));
    flt.run(s, 380 + 2600 * open + 600 * Math.min(1, t * 8), 0.7, sr);
    d[i] = flt.low * amp;
  }
  return finish(d, sr);
}

/* ===== Batería y golpes ===== */
export function kick(sr: number, rand: Rand) {
  const d = buf(sr, 0.5);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    ph += (46 + 170 * Math.exp(-t * 28)) / sr;
    const click = t < 0.004 ? (rand() * 2 - 1) * 0.35 * (1 - t / 0.004) : 0;
    d[i] = Math.tanh(1.6 * Math.sin(TAU * ph) * Math.exp(-t * 6.5)) + click;
  }
  return finish(d, sr);
}

export function snare(sr: number, rand: Rand) {
  const d = buf(sr, 0.32),
    bp = new SVF(),
    hp = new SVF();
  for (let i = 0; i < d.length; i++) {
    const t = i / sr,
      n = rand() * 2 - 1;
    bp.run(n, 1800, 1.1, sr);
    hp.run(n, 5000, 1.4, sr);
    const tone = (Math.sin(TAU * 190 * t) * 0.6 + Math.sin(TAU * 330 * t) * 0.3) * Math.exp(-t * 30);
    d[i] = (bp.band * 1.4 + hp.high * 0.35) * Math.exp(-t * 16) + tone;
  }
  return finish(d, sr);
}

/* Charles: seis cuadradas a frecuencias que no casan (como las cajas
   de ritmos de siempre) y ruido, por un paso alto. */
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.7);
function metal(t: number) {
  let s = 0;
  for (let k = 0; k < METAL.length; k++) s += (METAL[k] * t) % 1 < 0.5 ? 1 : -1;
  return s / METAL.length;
}
export function hat(sr: number, rand: Rand) {
  const d = buf(sr, 0.12),
    hp = new SVF();
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    hp.run(metal(t) * 0.7 + (rand() * 2 - 1) * 0.5, 7000, 1.2, sr);
    d[i] = hp.high * Math.exp(-t * 55);
  }
  return finish(d, sr, 0.9, 10);
}

export function tom(sr: number, rand: Rand) {
  const d = buf(sr, 0.7),
    lp = new SVF();
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    ph += (82 + 70 * Math.exp(-t * 14)) / sr;
    lp.run(rand() * 2 - 1, 900, 1.2, sr);
    d[i] = Math.tanh(1.4 * Math.sin(TAU * ph) * Math.exp(-t * 5.5)) + lp.low * Math.exp(-t * 40) * 0.5;
  }
  return finish(d, sr);
}

export function crash(sr: number, rand: Rand) {
  const d = buf(sr, 2.4),
    hp = new SVF();
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    hp.run(metal(t * 1.3) * 0.5 + (rand() * 2 - 1), 3500, 1.3, sr);
    d[i] = hp.high * (1 - Math.exp(-t * 800)) * Math.exp(-t * 2);
  }
  return finish(d, sr);
}

/* Golpe grave para los golpes musicales: un bombo largo saturado (la
   saturación le da armónicos que sí suenan en el altavoz de un móvil)
   con un soplo de ruido. */
export function boom(sr: number, rand: Rand) {
  const d = buf(sr, 1.8),
    lp = new SVF();
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    ph += (44 + 64 * Math.exp(-t * 6)) / sr;
    lp.run(rand() * 2 - 1, 420, 1, sr);
    d[i] = Math.tanh(2.2 * Math.sin(TAU * ph) * Math.exp(-t * 2.2)) + lp.low * Math.exp(-t * 3) * 0.8;
  }
  return finish(d, sr);
}

/* Subida de ruido (un platillo al revés) que desemboca en el golpe. */
export function riser(sr: number, rand: Rand) {
  const dur = 1.4,
    d = buf(sr, dur),
    bp = new SVF();
  for (let i = 0; i < d.length; i++) {
    const t = i / sr,
      k = t / dur;
    bp.run(rand() * 2 - 1, 300 * Math.pow(20, k), 0.6, sr);
    d[i] = bp.band * k * k;
  }
  return finish(d, sr, 0.9, 8);
}

/* ===== Ambiente =====
   A media frecuencia de muestreo (AMB_SR): grillos, crepitar y voces
   lejanas no necesitan más, y ocupan la mitad. */
export const AMB_SR = 22050;

/* Grillos: chirridos de 3 o 4 pulsos con su ritmo, en un bucle de
   `len` segundos que no corta ninguno a medias. */
export function crickets(sr: number, rand: Rand, f: number, period: number, len: number) {
  const d = buf(sr, len),
    pulse = 0.018,
    gap = 0.013;
  let t0 = rand() * period;
  while (t0 < len - 0.2) {
    const pulses = rand() < 0.5 ? 3 : 4,
      amp = 0.55 + rand() * 0.45,
      ff = f * (0.98 + rand() * 0.04);
    for (let p = 0; p < pulses; p++) {
      const s = Math.floor((t0 + p * (pulse + gap)) * sr),
        n = Math.floor(pulse * sr);
      for (let i = 0; i < n && s + i < d.length; i++) {
        const w = Math.sin((Math.PI * i) / n);
        d[s + i] += Math.sin((TAU * ff * i) / sr) * w * w * amp;
      }
    }
    t0 += period * (0.85 + rand() * 0.3);
  }
  return finish(d, sr, 0.9, 5);
}

/* Fuego: chasquidos de ruido de 1 a 6 ms, más seguidos a ratos, y algún
   estallido más grave, por un paso alto suave. */
export function crackle(sr: number, rand: Rand, len: number) {
  const d = buf(sr, len),
    hp = new SVF();
  let t = 0;
  while (t < len - 0.02) {
    const busy = 0.5 + 0.5 * Math.sin((t / len) * TAU * 3 + rand() * 0.5),
      big = rand() < 0.12,
      dur = big ? 0.012 + rand() * 0.02 : 0.001 + rand() * 0.005,
      amp = big ? 0.6 + rand() * 0.4 : Math.pow(rand(), 2),
      s = Math.floor(t * sr),
      n = Math.floor(dur * sr);
    for (let i = 0; i < n && s + i < d.length; i++)
      d[s + i] += (rand() * 2 - 1) * amp * Math.exp((-6 * i) / Math.max(1, n));
    t += -Math.log(1 - rand() * 0.999) / (6 + 14 * busy);
  }
  for (let i = 0; i < d.length; i++) {
    hp.run(d[i], 900, 1.4, sr);
    d[i] = hp.high;
  }
  return finish(d, sr, 0.9, 5);
}

/* Chapa que cae lejos: modos de una placa metálica que se apagan a
   distinto ritmo, apagada por la distancia (paso bajo). */
export function clank(sr: number, rand: Rand) {
  const d = buf(sr, 2.2),
    modes = [420, 1010, 1550, 2270, 3150],
    decay = [1.6, 2.2, 2.8, 3.6, 4.4],
    amp = modes.map(() => 0.4 + rand() * 0.6),
    lp = new SVF();
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let s = 0;
    for (let k = 0; k < modes.length; k++)
      s += Math.sin(TAU * modes[k] * t) * amp[k] * Math.exp(-t * decay[k]);
    if (t < 0.01) s += (rand() * 2 - 1) * (1 - t / 0.01);
    lp.run(s, 2200, 1.2, sr);
    d[i] = lp.low;
  }
  return finish(d, sr);
}

/* Búho: «uuu… uu-uuu», senos que caen un poco con un soplo de aire. */
export function owl(sr: number, rand: Rand) {
  const d = buf(sr, 1.9),
    hoots: [number, number][] = [
      [0, 0.45],
      [0.75, 0.22],
      [1.05, 0.55],
    ],
    bp = new SVF();
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let s = 0;
    bp.run(rand() * 2 - 1, 740, 1, sr);
    for (const [a, len] of hoots) {
      if (t < a || t > a + len) continue;
      const k = (t - a) / len,
        env = Math.pow(Math.sin(Math.PI * k), 1.5);
      s += (Math.sin(TAU * (370 - 30 * k) * (t - a)) + bp.band * 0.12) * env;
    }
    d[i] = s;
  }
  return finish(d, sr);
}

/* Gemido lejano: una sierra que cae con vibrato por dos formantes (una
   «a» abierta), apagada por la distancia. */
export function moan(sr: number) {
  const dur = 2.4,
    d = buf(sr, dur),
    f1 = new SVF(),
    f2 = new SVF(),
    lp = new SVF();
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr,
      k = t / dur,
      f = (210 - 70 * k) * (1 + 0.03 * Math.sin(TAU * 5 * t));
    ph = (ph + f / sr) % 1;
    const saw = ph * 2 - 1;
    f1.run(saw, 650, 0.35, sr);
    f2.run(saw, 1100, 0.35, sr);
    lp.run(f1.band + f2.band * 0.7, 1800, 1.2, sr);
    d[i] = lp.low * Math.min(1, t / 0.4) * (1 - k);
  }
  return finish(d, sr);
}

/* Sirena muy lejos: un seno que sube y baja dos veces, con su eco de
   octava, entrando y saliendo despacio. */
export function siren(sr: number) {
  const dur = 6,
    d = buf(sr, dur);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr,
      f = 780 + 140 * Math.sin((TAU * t) / 3 - Math.PI / 2);
    ph = (ph + f / sr) % 1;
    d[i] = (Math.sin(TAU * ph) + 0.2 * Math.sin(TAU * 2 * ph)) * Math.pow(Math.sin((Math.PI * t) / dur), 2);
  }
  return finish(d, sr);
}

/* Ruido blanco para los fondos continuos (viento, hojas, rugido), que
   se tocan en bucle por filtros vivos: dos segundos no se notan. */
export function whiteNoise(sr: number, rand: Rand) {
  const d = buf(sr, 2);
  for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
  return finish(d, sr, 0.9, 0);
}
