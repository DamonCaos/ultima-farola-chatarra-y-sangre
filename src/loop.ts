import { bombBlocksWaveClear, bombHandsBusy } from './bomb';
import { inView } from './camera';
import { fx, fxOn } from './fxbus';
import { sfx, sfxAt } from './audio';
import { sting } from './music';
import { hitSound, shotSound, tickSoundscape } from './soundscape';
import { tickAnim } from './anim';
import { fury, tickBoss } from './boss';
import { bossHolds, dawnPending, playerSpeedMult, tickActBoss } from './bosses';
import { PW, UP, block, blood, hurt, los, obs, shoot, spawn, take } from './classic';
import { blackout, lose, siege, tickEncounter, vision, wrapEncounter } from './core';
import { logEvent } from './diag';
import { TUNE } from './campaign';
import {
  dimmerChanneling,
  fireRateMult,
  interactLamp,
  loc,
  rogueClear,
  rogueHit,
  spawnInterval,
  tickRogue,
  underLamp,
  updateLamp,
  win,
} from './expedition';
import { next, playerMuzzle, screen } from './sprites';
import { DAWN, G, R, TAU } from './state';
import type { Bullet, Zombie } from './types';

/* ===== Anti-softlock: ningún enemigo inalcanzable para siempre =====
   Origen: un Apagador canalizando fuera de pantalla en móvil dejó
   una oleada sin terminar. Además de que ya solo canaliza dentro
   de la arena (dimmerChanneling), esta red de seguridad vigila a
   todos: si un enemigo lleva demasiado tiempo sin avanzar (28 px
   desde su ancla) ni recibir daño, se le trae a un borde visible,
   se le marca objetivo prioritario 6 s y queda apuntado en el
   registro. Umbrales: 4 s si está fuera de pantalla, 6 s si es de
   los últimos de la oleada (sin refuerzos y ≤3 vivos) y 12 s en
   general. Los que están quietos a propósito y a la vista
   (canalizando, escupiendo, Capataz en furia, atacando al poste o
   a la caravana o en contacto contigo) no acumulan tiempo. */
export function onScreen(z: Zombie, margin: number = 0) {
  return z.x >= -margin && z.x <= G.W + margin && z.y >= -margin && z.y <= G.H + margin;
}
function rescueZombie(z: Zombie, reason: string) {
  const cx = Math.max(36, Math.min(G.W - 36, z.x)),
    cy = Math.max(96, Math.min(G.H - 36, z.y));
  const candidates = [
    [36, cy],
    [G.W - 36, cy],
    [cx, 96],
    [cx, G.H - 36],
  ];
  // Borde visible más cercano a donde estaba, sin caer encima del jugador.
  let best = candidates[0],
    bestD = 1e18;
  for (const c of candidates) {
    if (G.p && Math.hypot(c[0] - G.p.x, c[1] - G.p.y) < 120) continue;
    const d = Math.hypot(c[0] - z.x, c[1] - z.y);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  z.x = best[0];
  z.y = best[1];
  z.channel = false;
  z.stuckT = 0;
  z.anchorX = z.x;
  z.anchorY = z.y;
  z.anchorHp = z.hp;
  z.rescueT = 6;
  blood(z.x, z.y, '#7f8fff', 16);
  sfx('rescue');
  G.fx.msg = { t: 1.6, n: 'Un zombi atascado vuelve a la arena', col: '#aebaff' };
  logEvent(
    'softlock',
    'Rescatado ' +
      z.kind +
      ' en oleada ' +
      G.wave +
      ' (' +
      reason +
      '), traído a (' +
      Math.round(z.x) +
      ',' +
      Math.round(z.y) +
      ') de ' +
      G.W +
      'x' +
      G.H,
  );
}
export function tickRescue(dt: number) {
  let rescued = 0;
  if (G.p && (!Number.isFinite(G.p.x) || !Number.isFinite(G.p.y))) {
    logEvent('nan', 'Posición del jugador no válida en oleada ' + G.wave + '; devuelto al centro');
    G.p.x = G.W / 2;
    G.p.y = G.H / 2;
  }
  const cleanup = G.left <= 0 && G.Z.length <= 3;
  // Con Tiempo congelado nadie se mueve a propósito: no es un
  // atasco. Se reinicia el ancla para no acumular el tiempo helado.
  const frozen = G.fx?.hielo > 0;
  for (const z of G.Z) {
    if (z.rescueT && z.rescueT > 0) z.rescueT -= dt;
    if (!Number.isFinite(z.x) || !Number.isFinite(z.y) || !Number.isFinite(z.hp)) {
      logEvent(
        'nan',
        'Enemigo ' +
          z.kind +
          ' con valores no válidos (x=' +
          z.x +
          ', y=' +
          z.y +
          ', hp=' +
          z.hp +
          ') en oleada ' +
          G.wave,
      );
      if (!Number.isFinite(z.hp) || z.hp <= 0) z.hp = z.max > 0 ? z.max : 50;
      if (!Number.isFinite(z.x)) z.x = -26;
      if (!Number.isFinite(z.y)) z.y = G.H / 2;
      rescueZombie(z, 'valores NaN');
      rescued++;
      continue;
    }
    if (z.anchorX === undefined || frozen) {
      z.anchorX = z.x;
      z.anchorY = z.y;
      z.anchorHp = z.hp;
      z.stuckT = 0;
      continue;
    }
    const moved = Math.hypot(z.x - z.anchorX, z.y - (z.anchorY ?? z.y));
    const damaged = z.hp < (z.anchorHp ?? z.hp) - 0.5;
    if (moved >= 28 || damaged) {
      z.anchorX = z.x;
      z.anchorY = z.y;
      z.anchorHp = z.hp;
      z.stuckT = 0;
      continue;
    }
    const legitStill = onScreen(z) && (z.channel || (z.spit && z.sp === 0) || bossHolds(z) || z.atk);
    // Los jefes de acto se quedan quietos a propósito (comiendo la
    // farola, enraizados, abriendo las fauces) también al final de la
    // oleada: traerlos a un borde les rompería el ataque.
    if (legitStill && (!cleanup || (z.boss || 0) >= 2)) {
      z.stuckT = 0;
      continue;
    }
    z.stuckT = (z.stuckT || 0) + dt;
    const limit = !onScreen(z) ? 4 : cleanup ? 6 : 12;
    if (z.stuckT >= limit) {
      rescueZombie(
        z,
        'sin avanzar ni recibir daño ' +
          Math.round(z.stuckT) +
          ' s' +
          (onScreen(z) ? '' : ' fuera de pantalla'),
      );
      rescued++;
    }
  }
  return rescued;
}

/* Zombi vivo más cercano a un punto (torreta y clones apuntaban
   siempre a G.Z[0], el más antiguo, aunque estuviera lejos o fuera
   de pantalla). */
export function nearestZombie(o: { x: number; y: number }) {
  let best: Zombie | undefined,
    bd = 1e18;
  for (const z of G.Z) {
    if (z.hp <= 0) continue;
    const d = (z.x - o.x) ** 2 + (z.y - o.y) ** 2;
    if (d < bd) {
      bd = d;
      best = z;
    }
  }
  return best;
}
/* Prioridad del disparo automático: el Apagador canalizando y el
   que va a por el poste cuentan como si estuvieran mucho más cerca
   (el juego te pide priorizarlos y no podías), y el Capataz expuesto
   algo más cerca. Un zombi encima de ti sigue ganando por cercanía. */
export function targetScore(z: Zombie, d: number) {
  if ((z.kind === 'dimmer' && z.channel) || z.sapper) return d * 0.45;
  if (z.boss && z.bossState === 'exposed') return d * 0.6;
  return d;
}
/* Rebote de una bala contra un obstáculo redondo (mejora Rebote):
   refleja la velocidad sobre la normal y la saca fuera del borde. La
   boca del arma deja de ocultarla: ya no viene de ella. */
export function bounceOff(b: Bullet, o: { x: number; y: number; r: number }) {
  const dx = b.x - o.x,
    dy = b.y - o.y,
    d = Math.hypot(dx, dy) || 1,
    nx = dx / d,
    ny = dy / d,
    dot = b.vx * nx + b.vy * ny;
  if (dot < 0) {
    b.vx -= 2 * dot * nx;
    b.vy -= 2 * dot * ny;
  }
  b.x = o.x + nx * (o.r + 1);
  b.y = o.y + ny * (o.r + 1);
  b.mx = b.my = undefined;
}
/* ===== Bucle de juego (delta-time) ===== */
/* Escalado tardío del daño por contacto y del ácido del jefe. En las
   clásicas sin final sigue siendo exponencial desde la oleada 10; en
   la expedición (30 oleadas, mejoras con techo) crece en línea hasta
   ×1,5 en la 30, o llegar al infierno sería un muro. */
/* Daño por segundo del gigante y del láser contra un jefe. */
export const POWER_VS_BOSS = 300;
export function lateHit() {
  const k = Math.max(0, G.wave - 10);
  return G.runR ? 1 + 0.025 * k : Math.pow(1.07, k);
}
export function update(dt: number) {
  tickAnim(dt);
  tickSoundscape(dt);
  updateLamp(dt);
  const timers = G.fx as unknown as Record<string, number>;
  for (const k in PW) if (timers[k] > 0) timers[k] -= dt;
  let dx = (G.keys.d || G.keys.arrowright ? 1 : 0) - (G.keys.a || G.keys.arrowleft ? 1 : 0),
    dy = (G.keys.s || G.keys.arrowdown ? 1 : 0) - (G.keys.w || G.keys.arrowup ? 1 : 0);
  if (G.pad.x || G.pad.y) {
    dx = G.pad.x;
    dy = G.pad.y;
  }
  if (G.joy) {
    dx = (G.joy.x - G.joy.ox) / 40;
    dy = (G.joy.y - G.joy.oy) / 40;
  }
  // Con las manos en los cables de la bomba no te mueves ni
  // disparas: el mundo sigue y los zombis pueden dañarte inmóvil.
  // Para pelear hay que salir del panel (bomb.ts), salvo mientras la
  // farola parpadea, que el panel se aparta y quedas libre.
  const handsBusy = bombHandsBusy();
  if (handsBusy) {
    dx = 0;
    dy = 0;
  }
  const m = Math.max(1, Math.hypot(dx, dy));
  G.p.mx = dx;
  G.p.my = dy;
  G.fx.dcd -= dt;
  G.stats.time += dt;
  if (G.fx.scd > 0) G.fx.scd -= dt;
  G.fx.inv -= dt;
  if (G.p.saw) G.fx.sierra = 1;
  if (G.p.twin && (G.fx.tw = (G.fx.tw || 0) - dt) <= 0 && G.Z.length) {
    G.fx.tw = G.p.rate * 1.5;
    for (let i = 0; i < G.p.twin; i++) shoot(G.p.a + Math.PI + i * 0.2);
  }
  if (G.p.storm && (G.fx.st = (G.fx.st || 0) - dt) <= 0) {
    G.fx.st = 4 / G.p.storm;
    for (let i = 0; i < 14; i++) shoot((i * TAU) / 14);
  }
  // Los espinos del Jardinero frenan (bosses.ts).
  const sp = G.p.sp * (G.fx.turbo > 0 ? 1.6 : 1) * playerSpeedMult();
  G.p.x = Math.max(14, Math.min(G.W - 14, G.p.x + (dx / m) * sp * dt));
  G.p.y = Math.max(14, Math.min(G.H - 14, G.p.y + (dy / m) * sp * dt));
  tickEncounter(dt);
  if (G.fx.flank) {
    G.fx.flank.t -= dt;
    if (G.fx.flank.t <= 0) {
      let n = Math.min(G.fx.flank.n, G.left);
      while (n-- > 0) {
        spawn();
        G.left--;
      }
      G.fx.flank = null;
      G.shake = Math.max(G.shake, 4);
      sfx('flankIn');
    }
  }
  G.spawnT -= dt;
  if (G.left > 0 && G.spawnT <= 0) {
    spawn();
    G.left--;
    G.spawnT = siege()
      ? G.left && G.left % 9 === 0
        ? 2.2
        : 0.62
      : G.runR
        ? spawnInterval(G.wave, G.runR.active, G.runR.diff)
        : Math.max(0.24, 1 - G.wave * 0.055);
    if (G.runR && G.runR.bursts.includes(G.left) && G.left > 3 && !G.fx.flank) {
      G.runR.bursts = G.runR.bursts.filter((b) => b !== G.left);
      // Tope en la oleada 15: más allá, la entrada por los flancos
      // sería un muro de cuerpos imposible de leer.
      G.fx.flank = {
        t: 1.15,
        n: 2 + Math.floor(Math.min(G.wave, 15) / 3) + (G.runR.diff === 'pesadilla' ? 1 : 0),
      };
      G.fx.msg = { t: 1.1, n: '¡Entran por los flancos!', col: '#ff9c76' };
      sfx('flankWarn');
    }
  }
  /* Goteo de la bomba: si los refuerzos se acabaron y la bomba
     sigue activa, la oleada espera a su resolución; para que no
     sea un vacío, entra un zombi cada 7 s (máx. 3 vivos). No da
     chatarra ni cuenta para orbes (drip), así esperar no farmea. */
  const bomb = G.runR?.bomb;
  if (bomb && G.left <= 0 && G.Z.filter((z) => z.hp > 0).length < 3) {
    bomb.dripT -= dt;
    if (bomb.dripT <= 0) {
      bomb.dripT = 7;
      spawn();
      const z = G.Z[G.Z.length - 1];
      if (z) z.drip = true;
    }
  }
  /* Objetivo del disparo automático: primero un rescatado por el
   anti-softlock, luego el visible con línea de tiro más cercano y,
   si no hay ninguno, el vivo más cercano aunque esté en un lateral
   o entrando por el borde (antes se ignoraba todo lo de fuera de
   pantalla y un Apagador canalizando ahí era inalcanzable). En
   apagón se respeta la visión, salvo limpieza de fin de oleada. */
  let t: Zombie | undefined,
    td = 1e9,
    tv: Zombie | undefined,
    tvd = 1e9,
    prio: Zombie | undefined,
    pd = 1e9;
  for (const z of G.Z) {
    if (z.hp <= 0 || !Number.isFinite(z.x) || !Number.isFinite(z.y)) continue;
    const d = Math.hypot(z.x - G.p.x, z.y - G.p.y);
    if ((z.rescueT || 0) > 0 && d < pd) {
      pd = d;
      prio = z;
    }
    if (d < td) {
      td = d;
      t = z;
    }
    const score = targetScore(z, d);
    if (
      inView(z.x, z.y, 40) &&
      (!blackout() || d < vision() * 0.88) &&
      score < tvd &&
      los(G.p.x, G.p.y, z.x, z.y)
    ) {
      tvd = score;
      tv = z;
    }
  }
  t = handsBusy ? undefined : prio || tv || (blackout() && !(G.left <= 0 && G.Z.length <= 3) ? undefined : t);
  G.p.cd -= dt;
  if (t) {
    G.p.a = Math.atan2(t.y - G.p.y, t.x - G.p.x);
    if (G.p.cd <= 0) {
      G.p.cd = (G.fx.mini > 0 ? G.p.rate / 3.5 : G.p.rate) * (G.runR ? fireRateMult() : 1);
      // Al apretar el gatillo el soldado ya mira al blanco: las balas
      // salen de la boca del arma que se ve (solo dibujo).
      G.p.va = G.p.a;
      const m = playerMuzzle(G.fx.gigante > 0 ? 38 : 15);
      for (let i = 0; i < G.p.shots; i++)
        shoot(
          G.p.a + (i - (G.p.shots - 1) / 2) * 0.15,
          G.fx.fuego > 0 || (G.p.gren && ++G.p.n % Math.max(2, 9 - G.p.gren) == 0),
          m,
        );
      shotSound();
      if (fxOn()) fx({ t: 'shot', x: m.x, y: m.y, a: G.p.a });
    }
  }
  if (G.fx.nova > 0 && (G.fx.nt = (G.fx.nt || 0) - dt) <= 0) {
    G.fx.nt = 0.18;
    for (let i = 0; i < 12; i++) shoot((i * TAU) / 12 + G.now);
  }
  if (G.p.regen) G.p.hp = Math.min(G.p.max, G.p.hp + G.p.regen * dt);
  if (G.fx.rayo > 0 && (G.fx.rt = (G.fx.rt || 0) - dt) <= 0) {
    G.fx.rt = 0.45;
    G.fx.arc = [G.p];
    G.Z.filter((z) => Math.hypot(z.x - G.p.x, z.y - G.p.y) < 300)
      .slice(0, 6)
      .forEach((z) => {
        G.fx.arc.push({ x: z.x, y: z.y });
        hurt(z, G.p.dmg * 2.5);
      });
    G.fx.al = 0.15;
  }
  if (G.fx.torreta > 0 && (G.fx.tt = (G.fx.tt || 0) - dt) <= 0 && G.Z.length) {
    G.fx.tt = 0.2;
    const o = G.fx.pos,
      z = nearestZombie(o);
    if (z) {
      const a = Math.atan2(z.y - o.y, z.x - o.x);
      G.B.push({ x: o.x, y: o.y, vx: Math.cos(a) * 560, vy: Math.sin(a) * 560, n: 0, seen: new Set() });
    }
  }
  if (G.fx.iman > 0)
    G.D.forEach((d) => {
      d.x += (G.p.x - d.x) * dt * 2;
      d.y += (G.p.y - d.y) * dt * 2;
    });
  if (G.fx.agujero > 0) {
    const h = G.fx.hole;
    G.Z.forEach((z) => {
      const k = Math.min(1, dt * (z.boss ? 0.5 : 2.5));
      z.x += (h.x - z.x) * k;
      z.y += (h.y - z.y) * k;
      if (Math.hypot(z.x - h.x, z.y - h.y) < 60) hurt(z, (30 + G.wave * 8) * dt);
    });
  }
  if (G.fx.meteoro > 0 && (G.fx.mt = (G.fx.mt || 0) - dt) <= 0) {
    G.fx.mt = 0.25;
    const t = G.Z[(R() * G.Z.length) | 0];
    if (t) {
      const X = t.x,
        Y = t.y;
      blood(X, Y, '#ff9a2e', 30);
      G.shake = 8;
      G.Z.forEach((z) => {
        if (Math.hypot(z.x - X, z.y - Y) < 80) hurt(z, 40 + G.wave * 10);
      });
    }
  }
  if (G.fx.dios > 0 && (G.fx.dt = (G.fx.dt || 0) - dt) <= 0) {
    G.fx.dt = 0.12;
    for (let i = 0; i < 16; i++) shoot((i * TAU) / 16 + G.now * 2, i % 4 == 0);
  }
  block(G.p, 12, 0);
  G.Z.forEach((z) => {
    if (!z.boss) block(z, z.r * 0.7, (z.ph > 4.5 ? 1 : -1) * z.sp * dt * 3);
  });
  G.B = G.B.filter((b) => {
    const o = obs().find((o) => Math.hypot(b.x - o.x, b.y - o.y) < o.r);
    if (!o) return true;
    if (!b.bounce) return false;
    b.bounce--;
    bounceOff(b, o);
    return true;
  });
  // Ciclo de fase 1 del Capataz (jefe 1); los jefes de acto tienen el suyo.
  const bs = G.Z.find((z) => z.boss === 1);
  G.fx.acid = G.fx.acid || [];
  const bossFury = tickBoss(dt);
  if (G.runR) tickActBoss(dt);
  if (bs && !bossFury && !(G.fx.hielo > 0)) {
    bs.at = (bs.at ?? 2) - dt;
    if (bs.at <= 0) {
      // En la expedición el ciclo de fase 1 aprieta más (BOSS_FURY_RUN).
      const ring = fury().acidRing;
      bs.at = fury().cycle;
      bs.n = ((bs.n || 0) + 1) % 3;
      if (bs.n == 1) {
        sfxAt('spit', bs.x, bs.y, 0.6);
        for (let i = 0; i < ring; i++) {
          const a = (i * TAU) / ring + G.now;
          G.fx.acid.push({ x: bs.x, y: bs.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, t: 5 });
        }
      } else if (bs.n == 2) bs.rush = 1.3;
      else
        for (let i = 0; i < 4; i++)
          G.Z.push({
            x: bs.x + Math.cos(i * 1.57) * 55,
            y: bs.y + Math.sin(i * 1.57) * 55,
            r: 10,
            kind: 'fast',
            hp: 16 + G.wave * 4.5,
            max: 16 + G.wave * 4.5,
            sp: 90,
            col: '#b8b86a',
            hit: 0,
            ph: R() * 9,
          });
    }
    if (bs.rush > 0) {
      bs.rush -= dt;
      if (bs.rush < 0.6) {
        const a = Math.atan2(G.p.y - bs.y, G.p.x - bs.x);
        bs.x += Math.cos(a) * 330 * dt;
        bs.y += Math.sin(a) * 330 * dt;
      }
    }
  }
  G.fx.acid = G.fx.acid.filter((q) => {
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.t -= dt;
    if (Math.hypot(q.x - G.p.x, q.y - G.p.y) < 17) {
      sfx('acidHit');
      if (!(G.fx.escudo > 0 || G.fx.dios > 0 || G.fx.inv > 0)) {
        G.p.hp -= 14 * G.p.arm * lateHit();
        G.shake = 8;
      }
      return false;
    }
    return q.t > 0;
  });
  /* El temporizador de escupitajo solo baja en rango y con suelo en
   0: antes bajaba siempre y, si el escupidor quedaba lejos o fuera
   de pantalla, sc se iba a -infinito y la gota verde del marcador
   (render.ts) crecía como una mancha sin tope. */
  for (const z of G.Z)
    if (z.spit) {
      z.base = z.base || z.sp;
      const near =
        Math.hypot(z.x - G.p.x, z.y - G.p.y) < 230 &&
        z.x > 10 &&
        z.x < G.W - 10 &&
        z.y > 10 &&
        z.y < G.H - 10;
      z.sp = near ? 0 : z.base;
      if (near) z.sc = Math.max(0, (z.sc ?? 1) - dt);
      if (near && (z.sc ?? 1) <= 0 && !(G.fx.hielo > 0)) {
        z.sc = 2.2;
        const a = Math.atan2(G.p.y - z.y, G.p.x - z.x);
        G.fx.acid.push({ x: z.x, y: z.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, t: 3 });
        sfxAt('spit', z.x, z.y);
      }
    }
  if (G.fx.gigante > 0) {
    G.fx.inv = Math.max(G.fx.inv || 0, 0.1);
    G.Z.forEach((z) => {
      if (Math.hypot(z.x - G.p.x, z.y - G.p.y) < z.r + 40) {
        // Proporcional a la vida contra la horda; contra un jefe, fijo:
        // antes lo tumbaba en un instante tuviera la vida que tuviera.
        hurt(z, (z.boss ? POWER_VS_BOSS : (200 + z.hp) * 4) * dt);
        G.shake = 5;
      }
    });
  }
  if (G.fx.laser > 0) {
    const a = G.now * 3.5;
    G.Z.forEach((z) => {
      const dx = z.x - G.p.x,
        dy = z.y - G.p.y;
      if (Math.abs(dx * Math.sin(a) - dy * Math.cos(a)) < z.r + 8)
        hurt(z, (z.boss ? POWER_VS_BOSS : 150 + z.hp * 3) * dt);
    });
  }
  if (G.fx.clon > 0 && (G.fx.ct = (G.fx.ct || 0) - dt) <= 0 && G.Z.length) {
    G.fx.ct = G.p.rate;
    for (const k of [-60, 60]) {
      const o = { x: G.p.x + k, y: G.p.y },
        z = nearestZombie(o);
      if (!z) continue;
      const a = Math.atan2(z.y - o.y, z.x - o.x);
      G.B.push({
        x: o.x,
        y: o.y,
        vx: Math.cos(a) * 560,
        vy: Math.sin(a) * 560,
        n: G.p.pierce,
        seen: new Set(),
        hz: playerMuzzle(14).hz, // los clones disparan a su altura
      });
    }
  }
  for (const b of G.B) {
    const ox = b.x,
      oy = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    for (const z of G.Z) {
      if (b.dead || z.hp <= 0 || b.seen.has(z)) continue;
      const dx = b.x - ox,
        dy = b.y - oy,
        L2 = dx * dx + dy * dy || 1;
      let tt = ((z.x - ox) * dx + (z.y - oy) * dy) / L2;
      tt = Math.max(0, Math.min(1, tt));
      if (Math.hypot(z.x - (ox + dx * tt), z.y - (oy + dy * tt)) > z.r + 4) continue;
      b.seen.add(z);
      z.hitA = Math.atan2(b.vy, b.vx);
      if (G.runR) rogueHit(z);
      else {
        const crit = R() < G.p.crit;
        hurt(z, G.p.dmg * (G.fx.furia > 0 ? 3 : 1) * (crit ? 3 : 1), crit);
      }
      hitSound(z);
      if (G.p.kb && !z.boss) {
        z.x += (b.vx / 560) * G.p.kb;
        z.y += (b.vy / 560) * G.p.kb;
      }
      if (b.boom) {
        blood(b.x, b.y, '#ff9a2e', 14);
        sfxAt('boom', b.x, b.y);
        if (fxOn()) fx({ t: 'punch', k: 0.02 });
        G.shake = 4;
        G.Z.forEach((o) => {
          if (Math.hypot(o.x - b.x, o.y - b.y) < 60) hurt(o, G.p.dmg);
        });
      }
      if (b.n-- <= 0) b.dead = 1;
    }
  }
  if (G.fx.sierra > 0)
    for (let i = 0; i < 3; i++) {
      const a = G.now * 5 + (i * TAU) / 3,
        X = G.p.x + Math.cos(a) * 55,
        Y = G.p.y + Math.sin(a) * 55;
      G.Z.forEach((z) => {
        // En la expedición crecen con tu daño: con la vida de los zombis
        // de las últimas oleadas, 160 fijos no harían nada.
        if (Math.hypot(z.x - X, z.y - Y) < z.r + 12) hurt(z, (G.runR ? G.p.dmg * 8 : 160) * dt);
      });
    }
  G.B = G.B.filter((b) => !b.dead && b.x > -70 && b.x < G.W + 70 && b.y > -70 && b.y < G.H + 70);
  G.Z = G.Z.filter((z) => z.hp > 0);
  for (const z of G.Z) {
    z.hit -= dt;
    z.channel = false;
    if (G.fx.hielo > 0) continue;
    const caravan = G.runR?.caravan;
    const target =
        (z.sapper && siege()) || z.kind === 'dimmer'
          ? loc()
          : caravan && !z.boss && Math.hypot(z.x - caravan.x, z.y - caravan.y) < 185
            ? caravan
            : G.p,
      a = Math.atan2(target.y - z.y, target.x - z.x),
      w = Math.sin(G.now * 4 + z.ph) * (z.sapper ? 0.16 : 0.5);
    const slow = underLamp(z) ? (z.sapper ? 0.8 : z.boss ? 0.84 : 0.55) : 1;
    const hitLamp = z.sapper && siege() && Math.hypot(z.x - target.x, z.y - target.y) < 28;
    const channeling = dimmerChanneling(z);
    z.channel = channeling;
    const hitCaravan =
      !!caravan && target === caravan && Math.hypot(z.x - caravan.x, z.y - caravan.y) < z.r + 34;
    z.face = bossHolds(z) ? z.face : a;
    z.atk =
      channeling ||
      hitCaravan ||
      hitLamp ||
      (bossHolds(z) && z.bossState !== 'exposed') ||
      Math.hypot(G.p.x - z.x, G.p.y - z.y) < z.r + 16 ||
      (!!z.spit && z.sp === 0);
    if (channeling) {
      /* se planta y canaliza: no avanza ni ataca el poste */
    } else if (hitCaravan) {
      caravan.hp = Math.max(0, caravan.hp - 7 * dt);
      caravan.hit = 0.18;
    } else if (hitLamp) {
      G.lamp.guard.hp = Math.max(0, G.lamp.guard.hp - (G.runR ? TUNE.siegeBite : 8) * dt);
      G.lamp.guard.hit = 0.18;
    } else if (bossHolds(z)) {
      /* lo mueve su patrón (boss.ts, bosses.ts) o está plantado (aviso, rugido, expuesto) */
    } else {
      z.x += Math.cos(a + w) * z.sp * dt * slow;
      z.y += Math.sin(a + w) * z.sp * dt * slow;
    }
    if (Math.hypot(G.p.x - z.x, G.p.y - z.y) < z.r + 11) {
      if (!(G.fx.escudo > 0 || G.fx.dios > 0 || G.fx.inv > 0)) {
        G.p.hp -=
          (z.boss ? (z.bossState === 'exposed' ? 25 : 60) : 20 + Math.min(G.wave * 1.4, 20)) *
          (underLamp(G.p) ? 0.82 : 1) *
          (G.runR && G.runR.diff === 'pesadilla' ? 1.25 : 1) *
          G.p.arm *
          lateHit() *
          dt;
        G.shake = 6;
      }
    }
  }
  tickRescue(dt);
  interactLamp();
  if (G.runR) tickRogue(dt);
  G.D = G.D.filter((d) => {
    if (Math.hypot(d.x - G.p.x, d.y - G.p.y) < 28) {
      take(d.k);
      return false;
    }
    return true;
  });
  if (G.p.hp <= 0 || (siege() && G.lamp.guard.hp <= 0)) {
    lose();
  } else if (!G.left && !G.Z.length && wrapEncounter()) {
    return;
  } else if (!G.left && !G.Z.length && bombBlocksWaveClear()) {
    // La oleada no se cierra con la bomba activa: o la desactivas
    // o explota. Sin esto, limpiar los zombis pausaría el reloj en
    // el taller y rompería la premisa de que nunca se pausa.
    G.fx.msg = G.fx.msg || { t: 1.6, n: '💣 La oleada no termina hasta desactivar la bomba', col: '#ff9c76' };
  } else if (!G.left && !G.Z.length && dawnPending()) {
    // Amanece tras el Devorador: la oleada se cierra al terminar.
  } else if (!G.left && !G.Z.length) {
    if (!sting('clear')) sfx('waveClear');
    if (G.runR) {
      rogueClear();
      return;
    }
    if (G.lamp && G.wave >= DAWN && G.lamp.installed === 3) {
      win();
      return;
    }
    G.state = 'up';
    G.p.hp = Math.min(G.p.max, G.p.hp + 5);
    screen(
      'Oleada superada',
      'Elige una mejora.',
      [...UP]
        .sort(() => R() - 0.5)
        .slice(0, 3)
        .map(([l, f]) => [
          l,
          () => {
            f();
            next();
          },
        ]),
    );
  }
}
