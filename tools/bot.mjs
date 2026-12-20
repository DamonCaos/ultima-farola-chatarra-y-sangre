// Bot de los simuladores (tools/): mueve al jugador como alguien con
// reflejos de móvil. Decide cada «reflejos» segundos, ve todo el mapa,
// esquiva con la esquiva cuando algo le va a tocar o un jefe le va a
// pegar, recoge chatarra y orbes si no hay zombis cerca, completa
// relés y asedios, desactiva la bomba (pensando cada enigma como una
// persona: no corta nada hasta haberlo «resuelto») y, contra los
// jefes, guarda distancia y se aparta de cargas, conos, raíces,
// fuego, orbes y fauces. Lo usan expedicion.mjs y jefes.mjs.
export const DT = 1 / 60;

export function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ===== Combate ===== */
let clock = 0,
  cutT = 0,
  REACT = 0.22;
/* Lo que tarda en resolver cada enigma de bomba antes del primer
   corte (bomba de 4 cables, de 5) y entre corte y corte, con el panel
   abierto: lo pensado no se pierde al salir a luchar. La farola que
   parpadea no se piensa: hay que haber visto el parpadeo entero. */
const THINK = { rules: [12, 20], liar: [5, 8], flash: [1.5, 2] };
const CUT_GAP = { rules: 1.6, liar: 1.2, flash: 1.4 };
const thought = new WeakMap();
/* Reflejos del bot (segundos entre decisiones) y reinicio entre partidas. */
export function setReflexes(r) {
  REACT = r;
}
export function resetBot() {
  clock = 0;
  cutT = 0;
}
/* Una decisión de movimiento y esquiva; se llama en cada paso de DT. */
export function steer(F) {
  const G = F.G,
    p = G.p,
    q = G.runR;
  // Con el panel de la bomba abierto: piensa el enigma y corta cable a
  // cable si no hay nadie encima; si se acercan, sale a pelear.
  const bomb = F.bombActive();
  if (bomb && bomb.open) {
    if (bomb.threat < 110) {
      F.closeBomb();
      return;
    }
    // Mientras la farola parpadea, mira; si no llegó a verla, la pide.
    if (bomb.puzzle === 'flash' && (bomb.flashT >= 0 || (bomb.flashWait && F.replayFlash() !== 'none')))
      return;
    const left = thought.has(bomb) ? thought.get(bomb) : THINK[bomb.puzzle][bomb.tier > 0 ? 1 : 0];
    if (left > 0) {
      thought.set(bomb, left - DT);
      return;
    }
    if ((cutT -= DT) <= 0) {
      cutT = CUT_GAP[bomb.puzzle];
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
  // A la bomba; tras salir del panel, primero un paso fuera para que
  // vuelva a abrirse (BOMB_REARM).
  if (!goal && bomb && !bomb.open && (bomb.threat > 140 || bomb.t < 18)) {
    const out = Math.hypot(p.x - bomb.x, p.y - bomb.y) || 1;
    goal = bomb.armed
      ? { x: bomb.x, y: bomb.y, w: 1.6 }
      : { x: bomb.x + ((p.x - bomb.x) / out) * 90, y: bomb.y + ((p.y - bomb.y) / out) * 90, w: 1.6 };
  }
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
