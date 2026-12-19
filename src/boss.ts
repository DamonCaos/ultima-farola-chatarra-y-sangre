import { TUNE } from './campaign';
import { hint } from './core';
import { beep } from './sprites';
import { G, R } from './state';
import type { Zombie } from './types';

/* ===== El Capataz, segunda fase: furia =====
   Al bajar del 50 % de vida deja el ciclo de fase 1 (ácido,
   embestida que persigue y llamada pegada a él) y pasa a un patrón
   legible de jefe: corre más, telegrafía una carga en línea recta
   que se puede esquivar para dejarlo expuesto, y ruge para llamar
   una mini-horda desde los bordes haciendo temblar la farola.
   Una sola acción cada vez: la presión viene del patrón, no de
   solapar tres amenazas imposibles de leer. */
export const BOSS_FURY = {
  threshold: 0.5, // entra en furia al bajar de media vida
  speedMult: 1.32, // 72 -> ~95 px/s
  speedMultNightmare: 1.42,
  windup: 0.8, // aviso de la carga, dirección bloqueada al final
  windupNightmare: 0.68,
  chargeSpeed: 470,
  chargeTime: 0.95, // techo; la duración real sale de la distancia al arrancar
  chargeCd: 4.2,
  chargeCdNightmare: 3.6,
  exposed: 2.4, // tras fallar la carga: quieto y vulnerable
  exposedCrash: 2.8, // si se estrella contra el borde, más castigo
  exposedDamageMult: 1.5, // daño extra mientras está expuesto
  roarTime: 0.95, // aviso antes de que entre la mini-horda
  roarCd: 9,
  roarCdNightmare: 7.5,
  roarLampDrain: 8, // puntos de energía que el rugido le quita a la farola
  // Fase 1: cada cuánto alterna ácido, embestida y llamada, y orbes del anillo de ácido.
  cycle: 3.2,
  acidRing: 14,
  secondWind: 0, // sin carga doble
};
/* En la expedición el Capataz es el jefe del acto I, el primero de
   tres que van de menos a más: entra antes en furia, carga y ruge más
   a menudo y castiga más; expuesto dura menos. Las variantes clásicas
   siguen con BOSS_FURY. */
export const BOSS_FURY_RUN = {
  ...BOSS_FURY,
  threshold: 0.6,
  speedMult: 1.4, // 72 -> ~100 px/s
  speedMultNightmare: 1.5,
  windup: 0.7,
  windupNightmare: 0.6,
  chargeSpeed: 500,
  chargeCd: 3.2,
  chargeCdNightmare: 2.7,
  exposed: 2.0,
  exposedCrash: 2.4,
  roarCd: 7,
  roarCdNightmare: 6,
  roarLampDrain: 10,
  cycle: 2.6,
  acidRing: 18,
  // Carga doble: si esquivas la primera, vuelve a cargar con un aviso
  // más corto; después sí queda expuesto.
  secondWind: 0.5,
};
export const fury = () => (G.runR ? BOSS_FURY_RUN : BOSS_FURY);

const nightmare = () => G.runR?.diff === 'pesadilla';

/* Daño de la carga si te pilla: fuerte y con empuje, pero un solo
   golpe telegrafiado, no un fundido de vida por contacto. */
export function bossChargeDamage() {
  if (G.runR) return 32 * TUNE.bite[0] * (nightmare() ? 1.25 : 1);
  return 18 + Math.min(12, G.wave * 0.8);
}

/* Mini-horda del rugido: 5 cuerpos (3 normales y 2 rápidos) en las
   variantes clásicas; en la expedición 6, y 8 en Pesadilla. (El extra
   de la oleada 13 se fue con el doble o nada.) */
export function bossMiniHordeSize() {
  return G.runR ? (nightmare() ? 8 : 6) : 5;
}

function steam(z: Zombie, n: number, col: string) {
  const room = Math.max(0, 420 - G.F.length);
  for (let i = 0; i < Math.min(n, room); i++) {
    G.F.push({
      x: z.x + (R() - 0.5) * z.r * 1.4,
      y: z.y - z.r * (1.6 + R()),
      vx: (R() - 0.5) * 36,
      vy: -34 - R() * 46,
      t: 0.55 + R() * 0.4,
      col,
    });
  }
}

export function enterBossFury(z: Zombie) {
  if (z.enraged || z.hp <= 0) return false;
  z.enraged = true;
  z.phase = 2;
  z.bossBaseSp = z.sp;
  z.sp = z.sp * (nightmare() ? fury().speedMultNightmare : fury().speedMult);
  z.bossState = 'enrage';
  z.bossT = 0.9;
  z.chargeCd = 1.4;
  z.roarCd = 4.5;
  z.rush = 0;
  z.at = 999; // el ciclo de fase 1 ya no manda
  G.shake = Math.max(G.shake, 13);
  G.flash = Math.max(G.flash, 0.22);
  G.fx.stop = Math.max(G.fx.stop || 0, 0.1);
  G.fx.msg = { t: 2.2, n: '¡EL CAPATAZ SE ENFURECE!', col: '#ff4a3d' };
  steam(z, 26, '#ff7a5c88');
  beep(48, 0.9, 'sawtooth', 0.2);
  hint(
    'boss-fury',
    'El Capataz se enfurece',
    (G.runR ? 'Herido' : 'A media vida') +
      ' entra en furia: corre más, se para y brilla antes de cargar en línea recta, y ruge para llamar a la horda' +
      (G.runR ? ' haciendo temblar la farola y estrechando la luz' : '') +
      '. Si esquivas la carga, queda expuesto unos segundos y recibe daño extra: ese es tu momento.',
  );
  return true;
}

function summonMiniHorde() {
  const total = bossMiniHordeSize();
  const fast = Math.round(total * 0.4);
  // Vida algo por debajo de la base de la oleada: presión que se
  // puede limpiar, no una segunda oleada entera.
  const base = (34 + G.wave * 7.2) * (nightmare() ? 1.22 : 1);
  for (let i = 0; i < total; i++) {
    const isFast = i < fast;
    const edge = (R() * 4) | 0,
      f = 0.12 + R() * 0.76;
    let sx = edge === 1 ? G.W + 26 : edge === 3 ? -26 : f * G.W;
    let sy = edge === 0 ? -26 : edge === 2 ? G.H + 26 : f * G.H;
    // Que no nazcan encima del jugador: si caen cerca, al borde opuesto.
    if (Math.hypot(sx - G.p.x, sy - G.p.y) < 200) {
      sx = G.W - sx;
      sy = G.H - sy;
    }
    const hp = base * (isFast ? 0.5 : 0.72);
    G.Z.push({
      x: sx,
      y: sy,
      r: isFast ? 11 : 13,
      kind: isFast ? 'fast' : 'normal',
      hp,
      max: hp,
      sp: (isFast ? 122 : 78) * (nightmare() ? 1.08 : 1),
      col: isFast ? '#b8b86a' : '#7f9e66',
      shirt: isFast ? '#96814a' : '#4a5568',
      hit: 0,
      ph: R() * 9,
    });
  }
  G.shake = Math.max(G.shake, 7);
  beep(82, 0.55, 'sawtooth', 0.14);
  // El rugido hace temblar la farola: la luz se estrecha un punto,
  // recuperable recogiendo chatarra. Suelo como el del Apagador.
  if (G.runR && G.lamp && G.lamp.installed === 3) {
    G.lamp.energy = Math.max(18, G.lamp.energy - fury().roarLampDrain);
    G.fx.msg = { t: 1.8, n: '¡El rugido estrecha la luz!', col: '#ffb35c' };
  }
}

function endCharge(z: Zombie, crashed: boolean) {
  if (!z.chargeHit && fury().secondWind && !z.second) {
    z.second = true;
    z.bossState = 'windup';
    z.bossT = fury().secondWind;
    z.chargeA = Math.atan2(G.p.y - z.y, G.p.x - z.x);
    beep(150, 0.3, 'square', 0.1);
    return;
  }
  z.second = false;
  if (z.chargeHit) {
    z.bossState = 'recover';
    z.bossT = 0.8;
  } else {
    z.bossState = 'exposed';
    z.bossT = crashed ? fury().exposedCrash : fury().exposed;
    G.fx.msg = { t: 1.6, n: '¡CAPATAZ EXPUESTO!', col: '#ffd23b' };
    steam(z, 14, '#cfd6e688');
    beep(190, 0.3, 'triangle', 0.12);
  }
  z.chargeCd = nightmare() ? fury().chargeCdNightmare : fury().chargeCd;
}

/* Un paso de la segunda fase. Devuelve true si el Capataz ya está
   en furia, para que el bucle apague su patrón de fase 1. */
export function tickBoss(dt: number) {
  const z = G.Z.find((o) => o.boss === 1 && o.hp > 0);
  if (!z) return false;
  if (!z.max) z.max = z.hp;
  if (!z.enraged && z.hp <= z.max * fury().threshold) enterBossFury(z);
  if (!z.enraged) return false;
  if (G.fx.hielo > 0) return true; // congelado: ni timers ni carga

  z.bossState = z.bossState || 'idle';
  z.bossT = z.bossT || 0;
  z.chargeCd = z.chargeCd ?? 1.4;
  z.roarCd = z.roarCd ?? 4.5;
  const toPlayer = Math.atan2(G.p.y - z.y, G.p.x - z.x);
  const dist = Math.hypot(G.p.x - z.x, G.p.y - z.y);

  // Vapor de furia constante: se le lee el estado sin mirar la barra.
  z.steamT = (z.steamT || 0) - dt;
  if (z.steamT <= 0) {
    z.steamT = 0.09;
    steam(z, 2, z.bossState === 'exposed' ? '#cfd6e677' : '#ff6a4d77');
  }

  switch (z.bossState) {
    case 'enrage':
      z.face = toPlayer;
      if ((z.bossT -= dt) <= 0) z.bossState = 'idle';
      break;
    case 'windup': {
      // Persigue la dirección solo el primer cuarto de segundo y
      // luego la bloquea: quedan ~0,55 s de carril fijo para
      // apartarse andando, y el aviso rojo dice la verdad.
      if (z.bossT > (nightmare() ? fury().windupNightmare : fury().windup) - 0.25) z.chargeA = toPlayer;
      z.face = z.chargeA;
      if ((z.bossT -= dt) <= 0) {
        z.bossState = 'charge';
        // Llega hasta donde estabas y un poco más: si te quedas
        // quieto te pilla, si te apartas pasa de largo y se expone.
        z.bossT = Math.max(0.45, Math.min(fury().chargeTime, (dist + 90) / fury().chargeSpeed));
        z.chargeHit = false;
        G.shake = Math.max(G.shake, 5);
        beep(64, 0.4, 'sawtooth', 0.16);
      }
      break;
    }
    case 'charge': {
      const a = z.chargeA || 0;
      z.face = a;
      z.x += Math.cos(a) * fury().chargeSpeed * dt;
      z.y += Math.sin(a) * fury().chargeSpeed * dt;
      if (G.F.length < 420)
        G.F.push({
          x: z.x - Math.cos(a) * z.r,
          y: z.y + z.r * 0.8,
          vx: -Math.cos(a) * 60,
          vy: 16,
          t: 0.4,
          col: '#9a866388',
        });
      const hitWall = z.x < z.r || z.x > G.W - z.r || z.y < z.r || z.y > G.H - z.r;
      z.x = Math.max(z.r, Math.min(G.W - z.r, z.x));
      z.y = Math.max(z.r, Math.min(G.H - z.r, z.y));
      if (!z.chargeHit && dist < z.r + 15 && !(G.fx.escudo > 0 || G.fx.dios > 0 || G.fx.inv > 0)) {
        z.chargeHit = true;
        G.p.hp -= bossChargeDamage() * G.p.arm;
        G.p.x = Math.max(14, Math.min(G.W - 14, G.p.x + Math.cos(a) * 170));
        G.p.y = Math.max(14, Math.min(G.H - 14, G.p.y + Math.sin(a) * 170));
        G.fx.inv = Math.max(G.fx.inv || 0, 0.85);
        G.shake = Math.max(G.shake, 13);
        G.flash = Math.max(G.flash, 0.18);
        steam(z, 12, '#ff9a7a99');
        beep(58, 0.5, 'sawtooth', 0.2);
        endCharge(z, false);
        break;
      }
      if (hitWall) {
        G.shake = Math.max(G.shake, 11);
        steam(z, 18, '#cfd6e699');
        beep(52, 0.45, 'sawtooth', 0.18);
        endCharge(z, true);
      } else if ((z.bossT -= dt) <= 0) {
        endCharge(z, false);
      }
      break;
    }
    case 'exposed':
    case 'recover':
      z.face = toPlayer;
      if ((z.bossT -= dt) <= 0) z.bossState = 'idle';
      break;
    case 'roar':
      z.face = toPlayer;
      if ((z.bossT -= dt) <= 0) {
        summonMiniHorde();
        z.roarCd = nightmare() ? fury().roarCdNightmare : fury().roarCd;
        z.bossState = 'idle';
      }
      break;
    default: {
      // idle: persigue (lo mueve el bucle) y decide patrón
      z.face = toPlayer;
      z.chargeCd -= dt;
      z.roarCd -= dt;
      if (z.roarCd <= 0) {
        if (G.Z.length >= 36) {
          z.roarCd = 2;
          break;
        } // ya hay horda de sobra
        z.bossState = 'roar';
        z.bossT = fury().roarTime;
        G.fx.msg = { t: 1.4, n: '¡EL CAPATAZ RUGE!', col: '#ff8a5c' };
        G.shake = Math.max(G.shake, 6);
        beep(70, 0.7, 'sawtooth', 0.17);
      } else if (z.chargeCd <= 0) {
        if (dist >= 150 && dist <= 520) {
          z.bossState = 'windup';
          z.bossT = nightmare() ? fury().windupNightmare : fury().windup;
          z.chargeA = toPlayer;
          beep(120, 0.35, 'square', 0.09);
        } else {
          z.chargeCd = 0.35; // demasiado cerca o lejos: reintenta al recolocarse
        }
      }
    }
  }
  return true;
}
