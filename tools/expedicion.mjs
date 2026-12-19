// Simulador de expediciones: un bot juega campañas completas con el
// bundle real (dist/) y mide hasta dónde llega un jugador promedio.
//
//   npm run build
//   node tools/expedicion.mjs [--vueltas 1] [--semillas 4] [--kit marks]
//                            [--reflejos 0.22] [--detalle]
//
// --vueltas N encadena N expediciones con el mismo guardado (fichas,
// potenciadores y prestigio pasan de una a otra), como un jugador que
// vuelve a empezar al caer. Cada semilla es un jugador distinto.
//
// El bot no es una persona: decide cada «reflejos» segundos (0,22 por
// defecto, un jugador corriente en el móvil), ve todo el mapa, esquiva
// con la esquiva cuando algo le toca, recoge chatarra y orbes si no hay
// zombis cerca, vuelve a la farola, desactiva la bomba cable a cable y
// compra en el taller lo que haría alguien sin mucha estrategia: base y
// kit primero, evolución cuando le llega. Sirve para comparar cambios
// de balance entre sí, no como verdad absoluta.
import { loadGame } from '../test/harness.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? def : process.argv[i + 1];
};
const RUNS = Number(arg('vueltas', 1)),
  SEEDS = Number(arg('semillas', 4)),
  SEED0 = Number(arg('desde', 1)),
  KIT = arg('kit', 'marks'),
  REACT = Number(arg('reflejos', 0.22)),
  VERBOSE = process.argv.includes('--detalle'),
  // Pantalla de móvil en vertical, donde más se juega.
  W = Number(arg('ancho', 390)),
  H = Number(arg('alto', 844));
const DT = 1 / 60;

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ===== Menús ===== */
const label = (o) => o[0];
const findOpt = (F, re) => F.menuOptions().find((o) => re.test(label(o)));
const costOf = (l) => {
  const m = / · (\d+) ⚙/.exec(l);
  return m ? Number(m[1]) : Infinity;
};
// Preferencia de compra de alguien sin mucha estrategia: lo que se
// entiende a la primera (daño, cadencia, cañón, vida y el kit), luego
// el resto. El Pacto de sombra no lo coge.
const PREF = [
  'Munición pesada',
  'Alimentación rápida',
  'Segundo cañón',
  'Blindaje de calle',
  // Kits
  'Punto débil',
  'Mecha larga',
  'Condensador',
  'Bobinado ancho',
  'Antena de rapiña',
  'Rotor rápido',
  'Aceite bendito',
  'Munición perforante',
  'Botas de impulso',
  'Contraluz',
  'Chatarra al rojo',
  'Reflejos',
  'Mecha de repuesto',
  'Ojos de gato',
  'Rebote',
];
const prefOf = (l) => {
  const name = l.replace(/^📌 /, '').split(' · ')[0];
  const i = PREF.indexOf(name);
  return i < 0 ? 99 : i;
};
function shop(F, rand) {
  const q = F.G.runR;
  for (let guard = 0; guard < 40; guard++) {
    const evo = findOpt(F, /^Ver evoluciones/);
    if (evo && F.G.wave >= 3 && q.scrap >= costOf(evo[0])) {
      evo[1]();
      const pick = F.menuOptions().find((o) => !/^Volver|^Cambiar/.test(label(o)));
      if (pick) pick[1]();
      continue;
    }
    const buy = F.menuOptions()
      .filter((o) => / · Rango /.test(label(o)) && costOf(label(o)) <= q.scrap && prefOf(label(o)) < 99)
      .sort((a, b) => prefOf(label(a)) - prefOf(label(b)))[0];
    if (!buy) break;
    buy[1]();
  }
  void rand;
}
function handleMenu(F, rand, log) {
  const st = F.G.state;
  if (st === 'work') {
    shop(F, rand);
    F.menuOptions()[0][1]();
  } else if (st === 'contract') {
    const opts = F.menuOptions().filter((o) => !/^Volver/.test(label(o)));
    const pick = opts[(rand() * opts.length) | 0];
    log.contracts.push(F.G.wave + 1 + ':' + label(pick).split(' · ')[0]);
    pick[1]();
  } else if (st === 'evoMenu') {
    F.menuOptions()[0][1]();
  } else if (st === 'bank') {
    findOpt(F, /^Seguir/)[1]();
  } else return false;
  return true;
}

/* ===== Combate ===== */
let clock = 0,
  cutT = 0;
function steer(F) {
  const G = F.G,
    p = G.p,
    q = G.runR;
  // Con el panel de la bomba abierto: un cable cada ~1,1 s si no hay
  // nadie encima; si se acercan, sale a pelear.
  const bomb = F.bombActive();
  if (bomb && bomb.open) {
    if (bomb.threat < 110) {
      F.closeBomb();
      return;
    }
    if ((cutT -= DT) <= 0) {
      cutT = 1.1;
      F.cutWire(bomb.order[bomb.cut]);
    }
    return;
  }
  clock -= DT;
  if (clock > 0) return;
  clock = REACT;
  const H = F.bossHazards();
  let vx = 0,
    vy = 0,
    danger = false;
  const repel = (x, y, r, w) => {
    const dx = p.x - x,
      dy = p.y - y,
      d = Math.hypot(dx, dy) || 1;
    if (d < r) {
      vx += (dx / d) * w * (1.2 - d / r);
      vy += (dy / d) * w * (1.2 - d / r);
      return true;
    }
    return false;
  };
  const toward = (x, y, w) => {
    const dx = x - p.x,
      dy = y - p.y,
      d = Math.hypot(dx, dy) || 1;
    vx += (dx / d) * w;
    vy += (dy / d) * w;
  };
  const boss = G.Z.find((z) => z.boss && z.hp > 0);
  if (boss) {
    const dx = p.x - boss.x,
      dy = p.y - boss.y,
      d = Math.hypot(dx, dy) || 1;
    const st = boss.bossState;
    const want = st === 'maw' ? 6 : d < 220 ? 1.6 : d > 330 ? -0.7 : 0;
    vx += (dx / d) * want;
    vy += (dy / d) * want;
    vx += (-dy / d) * 0.8;
    vy += (dx / d) * 0.8;
    if (st === 'maw' && d < 140 && boss.bossT < 0.35) danger = true;
    if (['windup', 'charge', 'snipwind', 'rootwind', 'lungewind', 'lunge'].includes(st)) {
      const a = boss.chargeA || 0,
        px = -Math.sin(a),
        py = Math.cos(a);
      const side = dx * px + dy * py >= 0 ? 1 : -1;
      vx += px * side * 2.5;
      vy += py * side * 2.5;
      if (st === 'charge' && d < 140) danger = true;
      if (st === 'snipwind' && boss.bossT < 0.22 && d < 190) danger = true;
      if (st === 'lunge' && d < 120) danger = true;
    }
  }
  // Zombis: se aparta de los cercanos y esquiva si le van a tocar.
  let close = 0;
  for (const z of G.Z) {
    if (z.boss || z.hp <= 0) continue;
    const d = Math.hypot(p.x - z.x, p.y - z.y);
    repel(z.x, z.y, 95, 1.4);
    if (d < z.r + 24) close++;
  }
  if (close >= 1) danger = true;
  for (const f of H.flames)
    if (repel(f.x, f.y, 82, 4) && f.t < 0.2 && f.t > -0.1 && Math.hypot(p.x - f.x, p.y - f.y) < 50)
      danger = true;
  for (const c of H.patches) repel(c.x, c.y, 64, 1.6);
  for (const o of H.orbs)
    if (o.live && repel(o.x, o.y, 60, 2.2) && Math.hypot(p.x - o.x, p.y - o.y) < 26) danger = true;
  for (const a of G.fx.acid || []) repel(a.x, a.y, 48, 2);
  for (const a of q.debt || []) repel(a.x, a.y, a.r + 14, 2.4);
  const r = H.roots;
  if (r && r.t > -0.2)
    for (const k of [-0.38, 0, 0.38]) {
      const ux = Math.cos(r.a + k),
        uy = Math.sin(r.a + k),
        rx = p.x - r.x,
        ry = p.y - r.y;
      const along = rx * ux + ry * uy,
        perp = -rx * uy + ry * ux;
      if (along > -20 && along < 580 && Math.abs(perp) < 60) {
        const s = perp >= 0 ? 1 : -1;
        vx += -uy * s * 3;
        vy += ux * s * 3;
        if (r.t < 0.25 && Math.abs(perp) < 30) danger = true;
      }
    }
  // Objetivo: la bomba, la chatarra u orbes sin zombis encima, o
  // volver a la luz de la farola y dar vueltas.
  const l = F.loc(),
    lr = F.lampRadius(),
    dl = Math.hypot(l.x - p.x, l.y - p.y) || 1;
  const crowded = (x, y, rad) => G.Z.some((z) => z.hp > 0 && Math.hypot(z.x - x, z.y - y) < rad);
  let goal = null;
  // Apagón: quieto sobre cada relé hasta completarlo. Asedio: quieto
  // junto al poste para usar el repuesto cuando lo han dañado.
  const relay = G.lamp.relay && G.lamp.relay.done < 2 ? G.lamp.relay : null,
    guard = G.lamp.guard;
  const hold = relay
    ? { x: relay.points[relay.done][0] * G.W, y: relay.points[relay.done][1] * G.H, r: 18 }
    : guard && guard.spare && guard.hp <= 63
      ? { x: l.x, y: l.y, r: 30 }
      : null;
  if (hold && !danger) {
    const dh = Math.hypot(hold.x - p.x, hold.y - p.y);
    if (dh < hold.r && !crowded(p.x, p.y, 55)) {
      G.joy = null;
      return;
    }
    // Cerca del punto frena para no pasarse entre decisión y decisión.
    if (dh < p.sp * REACT * 1.5 && !crowded(p.x, p.y, 55)) {
      const k = Math.min(1, dh / (p.sp * REACT * 1.5));
      G.joy = { x: ((hold.x - p.x) / dh) * 40 * k, y: ((hold.y - p.y) / dh) * 40 * k, ox: 0, oy: 0 };
      return;
    }
    goal = { x: hold.x, y: hold.y, w: 2.2 };
  }
  if (!goal && bomb && !bomb.open && (bomb.threat > 140 || bomb.t < 18))
    goal = { x: bomb.x, y: bomb.y, w: 1.6 };
  if (!goal) {
    let best = 260;
    for (const d of [...q.drops, ...G.D]) {
      const dd = Math.hypot(d.x - p.x, d.y - p.y);
      if (dd < best && !crowded(d.x, d.y, 70)) {
        best = dd;
        goal = { x: d.x, y: d.y, w: 1.1 };
      }
    }
  }
  // Si no hay nadie a tiro (el último Apagador al otro lado), va a por él.
  let nz = null,
    nd = Infinity;
  for (const z of G.Z) {
    const d = z.hp > 0 ? Math.hypot(z.x - p.x, z.y - p.y) : Infinity;
    if (d < nd) {
      nd = d;
      nz = z;
    }
  }
  if (!goal && nz && nd > 300 && !boss) goal = { x: nz.x, y: nz.y, w: 1 };
  if (goal) toward(goal.x, goal.y, goal.w);
  else if (!boss) {
    // Vueltas a la farola dentro del círculo de luz.
    // En el asedio se queda pegado al poste para cortar a los rojos.
    const want = guard ? 45 : Math.max(40, lr * 0.55);
    toward(l.x, l.y, dl > want ? 0.9 : -0.3);
    vx += (-(p.y - l.y) / dl) * 0.5;
    vy += ((p.x - l.x) / dl) * 0.5;
  }
  if (dl > (guard ? 120 : 260)) toward(l.x, l.y, guard ? 1.6 : 0.9);
  if (p.x < 70) vx += 2;
  if (p.x > G.W - 70) vx -= 2;
  if (p.y < 70) vy += 2;
  if (p.y > G.H - 70) vy -= 2;
  const m = Math.hypot(vx, vy);
  G.joy = m > 0.12 ? { x: (vx / m) * 40, y: (vy / m) * 40, ox: 0, oy: 0 } : null;
  if (danger && G.fx.dcd <= 0) F.dash();
}

/* ===== Una expedición ===== */
function playRun(F, rand) {
  const log = { contracts: [], hpLost: {}, bossT: {} };
  clock = 0;
  cutT = 0;
  F.start('rogue', 0, KIT, false, 'normal');
  let t = 0,
    last = F.G.p.hp,
    wave = 0;
  // Tope de seguridad: una oleada de más de 6 minutos es un atasco del
  // bot (o del juego) y se informa en vez de colgar el simulador.
  let waveT = 0;
  while (t < 4 * 3600) {
    const st = F.G.state;
    if (st === 'play') {
      if (F.G.wave !== wave) {
        wave = F.G.wave;
        last = F.G.p.hp;
        waveT = 0;
      }
      if ((waveT += DT) > 360) {
        const G = F.G;
        log.stuck = `oleada ${G.wave} · quedan ${G.left} · zombis ${G.Z.length} (${G.Z.map((z) => (z.kind || 'n') + '@' + Math.round(z.x) + ',' + Math.round(z.y) + (z.boss ? ' ' + z.bossState : '')).join(' ')}) · relé ${JSON.stringify(G.lamp.relay)} · bomba ${!!F.bombActive()} · jugador ${Math.round(G.p.x)},${Math.round(G.p.y)} · mundo ${G.W}x${G.H}`;
        break;
      }
      steer(F);
      F.update(DT);
      F.G.modal = null;
      F.G.modalQ = [];
      t += DT;
      const lost = Math.max(0, last - F.G.p.hp);
      if (lost) log.hpLost[wave] = (log.hpLost[wave] || 0) + lost / F.G.p.max;
      last = F.G.p.hp;
      if (F.G.Z.some((z) => z.boss)) log.bossT[wave] = (log.bossT[wave] || 0) + DT;
      continue;
    }
    if (st === 'over' || st === 'royal') break;
    if (!handleMenu(F, rand, log)) {
      console.error('Pantalla inesperada', st, F.menuOptions().map(label));
      break;
    }
  }
  const q = F.G.runR;
  return {
    won: F.G.state === 'royal',
    wave: F.G.wave,
    cleared: q.cleared,
    time: t,
    invest: q.invest,
    earned: q.earned,
    lvl: { ...q.lvl },
    ev: Object.keys(q.ev),
    log,
  };
}
/* Tras caer: elige lo primero que ofrezca el final de la expedición
   (legado o prestigio) hasta volver a poder empezar otra. */
function afterRun(F) {
  for (let guard = 0; guard < 20; guard++) {
    const opts = F.menuOptions();
    if (opts.some((o) => /^Otra expedición|^Nueva expedición/.test(label(o)))) return;
    opts[0][1]();
  }
}

const rows = [];
for (let s = SEED0; s < SEED0 + SEEDS; s++) {
  const storage = {},
    rand = mulberry32(s * 7919);
  for (let run = 1; run <= RUNS; run++) {
    const F = loadGame(storage, { width: W, height: H, random: mulberry32(s * 104729 + run) }).sandbox.Farola;
    const res = playRun(F, rand);
    afterRun(F);
    rows.push({ seed: s, run, ...res });
    const lostTop = Object.entries(res.log.hpLost)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([w, v]) => 'o' + w + ' ' + v.toFixed(2))
      .join(', ');
    console.log(
      `jugador ${s} · vuelta ${run} · ${res.won ? 'GANA' : 'cae en la oleada ' + res.wave} · ${res.cleared} superadas · ${(res.time / 60).toFixed(1)} min · ${res.invest} ⚙ invertida · evos ${res.ev.length}` +
        (res.log.stuck ? ' · ATASCO: ' + res.log.stuck : '') +
        (VERBOSE
          ? ` · vida perdida ${lostTop} · ${JSON.stringify(res.lvl)} · ${res.log.contracts.join(' ')}`
          : ''),
    );
  }
}
if (RUNS === 1 && rows.length > 1) {
  const waves = rows.map((r) => r.wave).sort((a, b) => a - b);
  const mean = waves.reduce((a, b) => a + b, 0) / waves.length;
  console.log(
    `\nCae de media en la oleada ${mean.toFixed(1)} · mediana ${waves[waves.length >> 1]} · rango ${waves[0]}-${waves[waves.length - 1]}`,
  );
}
