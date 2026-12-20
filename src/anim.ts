// Animación procedural de movimiento.
//
// Los sprites ilustrados son únicos, sin frames: que no parezcan
// pegatinas depende de cómo se mueven. La clave es que el ciclo de
// paso avance con la DISTANCIA recorrida de verdad (no con un reloj
// fijo): si la entidad frena, los pasos frenan; si para, la pose se
// funde a reposo con respiración. Encima: balanceo lateral del torso,
// rebote con doble frecuencia (dos apoyos por ciclo), inclinación
// hacia el avance, sombra que respira con el rebote y giro con
// inercia en vez de salto instantáneo de ángulo.
import { inView } from './camera';
import { fx, fxOn } from './fxbus';
import { sfxAt } from './audio';
import { G, REDUCED, TAU } from './state';
import type { AnimState, Vec, ZombieKind } from './types';

export interface Gait {
  stride: number; // px por ciclo completo (dos pasos)
  sway: number; // balanceo lateral del torso, px
  roll: number; // balanceo de hombros, radianes
  bob: number; // rebote vertical, px
  lean: number; // inclinación hacia el avance, px
  turn: number; // velocidad angular máxima, rad/s
  ref: number; // velocidad a la que el ciclo va a plena amplitud
  lunge: number; // embestida al atacar, px
  irregular: number; // arrastre desigual (0 = paso regular)
  // Acortamiento del suelo en vertical (vista 3/4): el soldado mide
  // su zancada en unidades de su modelo, así no patina al subir/bajar.
  ky?: number;
}

/* Cada tipo camina como es: el rápido, pasos cortos y nerviosos con
   inclinación agresiva; el blindado y el Capataz, lentos y pesados,
   balanceo amplio y rebote mínimo; el escupidor bambolea; el
   Apagador casi desliza; el normal arrastra con variación propia. */
export const GAIT: Record<ZombieKind | 'player', Gait> = {
  player: {
    // Ciclo (dos pasos) en unidades del modelo del soldado: casa con
    // su media zancada (soldier.ts) para que los pies apenas patinen.
    stride: 72,
    ky: 0.6,
    sway: 2.6,
    roll: 0.055,
    bob: 3.0,
    lean: 3.2,
    turn: 13,
    ref: 150,
    lunge: 0,
    irregular: 0,
  },
  normal: {
    stride: 66,
    sway: 3.4,
    roll: 0.1,
    bob: 2.2,
    lean: 2.6,
    turn: 4.6,
    ref: 70,
    lunge: 5,
    irregular: 0.38,
  },
  fast: {
    stride: 50,
    sway: 2.2,
    roll: 0.07,
    bob: 3.0,
    lean: 5.0,
    turn: 7.5,
    ref: 130,
    lunge: 6,
    irregular: 0.12,
  },
  brute: {
    stride: 92,
    sway: 4.6,
    roll: 0.13,
    bob: 1.1,
    lean: 2.0,
    turn: 2.7,
    ref: 48,
    lunge: 7,
    irregular: 0.08,
  },
  boss: {
    stride: 124,
    sway: 5.5,
    roll: 0.12,
    bob: 1.4,
    lean: 2.6,
    turn: 2.3,
    ref: 60,
    lunge: 9,
    irregular: 0.05,
  },
  spit: {
    stride: 68,
    sway: 4.2,
    roll: 0.14,
    bob: 2.4,
    lean: 2.2,
    turn: 4.2,
    ref: 66,
    lunge: 4,
    irregular: 0.2,
  },
  dimmer: {
    stride: 80,
    sway: 1.6,
    roll: 0.045,
    bob: 1.2,
    lean: 1.6,
    turn: 3.6,
    ref: 60,
    lunge: 1.5,
    irregular: 0,
  },
  sapper: {
    stride: 62,
    sway: 3.0,
    roll: 0.09,
    bob: 2.6,
    lean: 3.4,
    turn: 5.2,
    ref: 82,
    lunge: 5,
    irregular: 0.15,
  },
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* Profundidad de arena 2.5D: quien baja hacia la cámara crece y
   quien sube mengua, ±8 % entre el borde superior y el inferior.
   Combinado con dibujar ordenado por y (painter's algorithm) da
   la sensación beat'em up sin rotar sprites laterales. */
export function depthScale(y: number, h: number) {
  return 0.92 + 0.16 * clamp(h > 0 ? y / h : 0.5, 0, 1);
}

/* Escala del arte según la pantalla: los sprites medían lo mismo
   en un monitor que en un móvil, y en vertical el personaje y las
   cajas se comían la arena. Por debajo de ~620 px de lado corto se
   reducen, con suelo del 78 % para que sigan leyéndose. Solo cambia
   el dibujo: las colisiones no se tocan. */
export function artScale(w = G.VW, h = G.VH) {
  const side = Math.min(w, h);
  return side > 0 ? clamp(side / 620, 0.78, 1) : 1;
}
/* Escala final de un sprite: profundidad 2.5D según dónde cae en
   la ventana visible (la cámara sigue al jugador por un mundo mayor). */
export function spriteScale(y: number) {
  return depthScale(y - G.cam.y, G.VH) * artScale();
}

/* Frame de la hoja según la fase del ciclo de paso: un ciclo
   completo (dos pasos) recorre todos los frames una vez. En
   reposo (amt bajo) se queda el frame 0, la pose de guardia. */
export function frameIndex(gait: number, frames: number, amt: number) {
  if (frames <= 1 || amt < 0.12) return 0;
  return Math.floor(((((gait % TAU) + TAU) % TAU) / TAU) * frames) % frames;
}

/* Giro con inercia: proporcional al ángulo que falta, con techo de
   velocidad angular. Nada de saltos instantáneos ni de mareo. */
export function turnToward(cur: number, target: number, maxRate: number, dt: number) {
  let d = (target - cur) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  const step = clamp(d * Math.min(1, dt * 14), -maxRate * dt, maxRate * dt);
  return cur + step;
}

/* Sacudida de cámara suave: suma de senos a frecuencias no
   múltiplas en vez de un salto aleatorio por frame. Se lee como
   impacto, no como vídeo con interferencias, y en pausa (tiempo
   detenido) se queda quieta en lugar de seguir temblando. */
export function shakeOffset(now: number, amt: number) {
  const a = Math.min(18, amt) * (REDUCED ? 0.3 : 1);
  return {
    x: a * (0.62 * Math.sin(now * 47.3) + 0.38 * Math.sin(now * 83.9 + 1.7)),
    y: a * (0.62 * Math.sin(now * 53.1 + 0.6) + 0.38 * Math.sin(now * 91.7 + 2.9)),
    r: a * 0.0016 * Math.sin(now * 61.3 + 0.3),
  };
}
/* Caída exponencial más un pequeño tramo lineal: los golpes
   fuertes se notan al principio y se apagan sin corte seco. */
export function decayShake(amt: number, dt: number) {
  const v = amt * Math.exp(-dt * 7) - dt * 6;
  return v > 0.25 ? v : 0;
}

type Ent = Vec & AnimState;

/* Avanza el ciclo de paso según el desplazamiento real desde el
   último frame. Devuelve true en el frame de apoyo (para polvo). */
export function advanceGait(e: Ent, dt: number, g: Gait, face: number, seed: number, frozen = false) {
  if (e.px == null || e.py == null) {
    e.px = e.x;
    e.py = e.y;
    e.va = face;
    e.gait = seed;
    e.gaitAmt = 0;
    e.spd = 0;
    e.mvx = 0;
    e.mvy = 0;
  }
  if (dt <= 0) return false;
  const dx = e.x - e.px,
    dy = e.y - e.py;
  e.px = e.x;
  e.py = e.y;
  // La esquiva teletransporta y el resize escala posiciones: el
  // desplazamiento que cuenta para el paso tiene techo.
  const raw = Math.hypot(dx, dy),
    dist = Math.min(raw, 340 * dt + 3);
  const k = Math.min(1, dt * 10);
  e.spd = (e.spd || 0) + (dist / dt - (e.spd || 0)) * k;
  if (raw > 0.01) {
    const s = dist / raw / dt;
    e.mvx = (e.mvx || 0) + (dx * s - (e.mvx || 0)) * k;
    e.mvy = (e.mvy || 0) + (dy * s - (e.mvy || 0)) * k;
  } else {
    e.mvx = (e.mvx || 0) * (1 - k);
    e.mvy = (e.mvy || 0) * (1 - k);
  }
  const before = Math.floor((e.gait || 0) / Math.PI);
  if (!frozen) {
    // Arrastre irregular: la fase avanza a tirones según la semilla,
    // para que dos zombis iguales no caminen sincronizados.
    const uneven = 1 + g.irregular * Math.sin((e.gait || 0) * 0.5 + seed * 3.1);
    const run = g.ky ? Math.min(Math.hypot(dx, dy / g.ky), (340 * dt + 3) / g.ky) : dist;
    e.gait = (e.gait || 0) + (run / g.stride) * TAU * uneven;
    e.va = turnToward(e.va ?? face, face, g.turn, dt);
  }
  const target = frozen ? e.gaitAmt || 0 : clamp((e.spd || 0) / g.ref, 0, 1);
  const amt = e.gaitAmt || 0,
    rate = (target > amt ? 9 : 5.5) * dt;
  e.gaitAmt = amt + clamp(target - amt, -rate, rate);
  return Math.floor((e.gait || 0) / Math.PI) !== before && (e.gaitAmt || 0) > 0.45;
}

export interface Pose {
  sway: number;
  bob: number;
  roll: number;
  leanX: number;
  leanY: number;
  scaleW: number;
  scaleH: number;
  shadow: number;
  shadowA: number;
}

/* Pose del frame a partir del ciclo: balanceo lateral una vez por
   ciclo, rebote dos veces (cada apoyo), aplastamiento breve al
   apoyar y estiramiento al despegar. En reposo, respiración sutil.
   Con prefers-reduced-motion las amplitudes bajan a un tercio. */
export function poseFor(e: Ent, g: Gait, now: number, seed: number): Pose {
  const red = REDUCED ? 0.35 : 1;
  const amt = (e.gaitAmt || 0) * red,
    ph = e.gait || 0;
  const s = Math.sin(ph),
    lift = Math.abs(s),
    foot = Math.pow(Math.abs(Math.cos(ph)), 4);
  const breathe = (1 - Math.min(1, e.gaitAmt || 0)) * Math.sin(now * 2.1 + seed) * red;
  const mv = Math.hypot(e.mvx || 0, e.mvy || 0) || 1;
  const leanK = g.lean * amt * clamp((e.spd || 0) / g.ref, 0, 1);
  return {
    sway: s * g.sway * amt * (0.85 + 0.3 * ((seed * 7) % 1)),
    bob: -lift * g.bob * amt + breathe * 0.6,
    roll: s * g.roll * amt,
    leanX: ((e.mvx || 0) / mv) * leanK,
    leanY: ((e.mvy || 0) / mv) * leanK,
    scaleW: 1 - 0.02 * lift * amt + 0.035 * foot * amt + breathe * 0.012,
    scaleH: 1 + 0.035 * lift * amt - 0.045 * foot * amt + breathe * 0.012,
    shadow: 1 - 0.16 * lift * amt,
    shadowA: 0.5 - 0.15 * lift * amt,
  };
}

/* Embestida de ataque con anticipación y recuperación: primero se
   echa atrás, luego se lanza y vuelve. Ciclo de 0,85 s; el valor va
   de -1 (anticipación) a 1,6 (impacto) y se multiplica por el
   lunge de cada tipo. */
export function lungePose(atkT: number) {
  const t = atkT % 0.85;
  if (t < 0.32) return -Math.sin(((t / 0.32) * Math.PI) / 2);
  if (t < 0.48) {
    const u = (t - 0.32) / 0.16;
    return -1 + 2.6 * (1 - (1 - u) * (1 - u));
  }
  const u = (t - 0.48) / 0.37;
  return 1.6 * (1 - u * u * (3 - 2 * u));
}

/* Un paso de animación para jugador y zombis. Se llama al principio
   del update: el desplazamiento medido es el del frame anterior más
   la esquiva, y así ningún retorno temprano del bucle lo salta. */
export function tickAnim(dt: number) {
  if (!G.p) return;
  const footfall = advanceGait(G.p, dt, GAIT.player, G.p.a, 0);
  // Polvo en el apoyo cuando corre de verdad: el suelo responde. Con
  // Phaser escuchando lo pinta su emisor de partículas (phaserfx.ts).
  if (footfall && (G.p.spd || 0) > 125 && fxOn() && !REDUCED)
    fx({ t: 'step', x: G.p.x, y: G.p.y + 14, vx: G.p.mvx || 0, heavy: false });
  else if (footfall && (G.p.spd || 0) > 125 && G.F.length < 420 && !REDUCED) {
    G.F.push({
      x: G.p.x - (G.p.mvx || 0) * 0.04,
      y: G.p.y + 14,
      vx: -(G.p.mvx || 0) * 0.12,
      vy: 12,
      t: 0.34,
      col: '#9a866366',
    });
  }
  const frozen = G.fx.hielo > 0;
  const listening = fxOn() && !REDUCED;
  for (const z of G.Z) {
    // Recién nacido a la vista (invocación): sale del suelo. El sonido
    // va aparte de los efectos: también suena sin Phaser.
    if (z.born === undefined && inView(z.x, z.y, -10)) {
      sfxAt('emerge', z.x, z.y);
      if (listening) {
        z.rise = 1;
        fx({ t: 'spawn', z });
      }
    }
    z.born = (z.born || 0) + dt;
    const step = advanceGait(
      z,
      dt,
      GAIT[z.kind],
      z.face ?? Math.atan2(G.p.y - z.y, G.p.x - z.x),
      z.ph,
      frozen,
    );
    // Pisadas de la horda que se ve: polvo; los pesados, más.
    if (step && listening && inView(z.x, z.y, 30))
      fx({
        t: 'step',
        x: z.x,
        y: z.y + z.r * 0.95,
        vx: z.mvx || 0,
        heavy: z.kind === 'brute' || z.kind === 'boss',
      });
    const atkTarget = z.atk && !frozen ? 1 : 0;
    z.atkAmt = (z.atkAmt || 0) + clamp(atkTarget - (z.atkAmt || 0), -6 * dt, 6 * dt);
    if ((z.atkAmt || 0) > 0.01) z.atkT = (z.atkT || 0) + dt * (z.atkAmt || 0);
  }
}
