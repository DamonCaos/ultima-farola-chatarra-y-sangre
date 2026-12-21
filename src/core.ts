import { hideBombPanel } from './bomb';
import { statsLine } from './menus';
import { SV, save } from './classic';
import { META, home, lampRadius, loc, placeFuse, rogueFail, saveR, secondWick } from './expedition';
import { best, play, screen, start } from './sprites';
import { sfx } from './audio';
import { sting } from './music';
import { G, R, RELAY_TIME, TAU, hintModal, hintOk, hintText, hintTitle, hud, x } from './state';

// Núcleo: encuentros especiales (apagón y asedio), derrota y dibujo
// del escenario. El estado vive en state.ts (objeto G).
export function circle(
  g: CanvasRenderingContext2D,
  X: number,
  Y: number,
  r: number,
  col: string | CanvasGradient,
) {
  g.fillStyle = col;
  g.beginPath();
  g.arc(X, Y, r, 0, TAU);
  g.fill();
}
/* Avisos de primera vez: ventana emergente con OK que pausa el
   juego hasta que el jugador lo lee. Una sola vez, también entre
   partidas (META.taught, que va en la copia de seguridad y se vacía
   al borrar el progreso), y en cola: si varios se disparan a la vez
   salen uno tras otro, y si el juego no está en marcha (menú, pausa,
   taller) esperan a que se reanude. */
export function hint(key: string, title: string, text: string) {
  if (G.taught.has(key)) return;
  learn(key);
  G.modalQ.push({ title, text });
  showNextHint();
}
/* Da un aviso por visto en esta partida y en las siguientes. Lo que el
   banco de jefes salta sin enseñar (TAUGHT en bench.ts) va directo a
   G.taught y no se guarda. */
export function learn(key: string) {
  G.taught.add(key);
  if (META.taught.includes(key)) return;
  META.taught.push(key);
  saveR();
}
export function showNextHint() {
  if (G.modal || G.state !== 'play' || !G.modalQ.length) return;
  G.modal = G.modalQ.shift()!;
  hintTitle.textContent = G.modal.title;
  hintText.textContent = G.modal.text;
  hintModal.hidden = false;
  G.joy = null;
  G.keys = {};
  hintOk.focus();
}
export function confirmHint() {
  if (!G.modal) return;
  G.modal = null;
  hintModal.hidden = true;
  showNextHint();
}
export function clearHints() {
  G.modalQ = [];
  G.modal = null;
  hintModal.hidden = true;
}
hintOk.onclick = confirmHint;

export function trialMenu() {
  G.state = 'menu';
  G.p = undefined;
  hud.innerHTML = '';
  G.lastHUD = '';
  screen(
    'Banco de pruebas',
    'Entra directamente con un equipo preparado. Estas pruebas no dan puntos para la tienda.',
    [
      ['03 · Apagón', () => start('mission', 3)],
      ['06 · Asedio', () => start('mission', 6), 'aux'],
      ['Volver al inicio', home, 'aux'],
    ],
  );
}
export function blackout() {
  return !!(G.lamp?.relay && G.lamp.relay.done < 2);
}
export function siege() {
  return !!G.lamp?.guard;
}
export function beginEncounter() {
  G.lamp.relay = null;
  G.lamp.guard = null;
  if ((!G.runR && G.wave === 3) || G.runR?.active === 'blackout') {
    const pair =
      R() < 0.5
        ? [
            [0.18, 0.27],
            [0.84, 0.77],
          ]
        : [
            [0.82, 0.27],
            [0.16, 0.83],
          ];
    G.lamp.relay = { done: 0, progress: 0, clock: 0, points: pair };
  }
  if ((!G.runR && G.wave === 6) || G.runR?.active === 'siege')
    G.lamp.guard = { hp: 100, spare: 1, repair: 0, hit: 0 };
}
export function showEncounter() {
  if (blackout()) {
    G.state = 'brief';
    screen(
      'Apagón',
      'Oleada 3. La oscuridad limita tu disparo automático. Sigue el indicador cian y quédate quieto sobre cada relé hasta que se complete el anillo.',
      [
        ['Entrar a oscuras', play],
        ['Volver al inicio', home],
      ],
    );
    return true;
  }
  if (siege()) {
    G.state = 'brief';
    screen(
      'Defiende la farola',
      'Oleada 6. Los zombis con anillo rojo van a por el poste, no a por ti. Si lo dañan, quédate quieto cerca para usar el único repuesto.',
      [
        ['Aguantar el asedio', play],
        ['Volver al inicio', home],
      ],
    );
    return true;
  }
  return false;
}
export function relayLoc() {
  const a = G.lamp.relay.points[G.lamp.relay.done];
  return { x: a[0] * G.W, y: a[1] * G.H };
}
export function vision() {
  const q = G.lamp.relay;
  return (
    Math.max(105, Math.min(190, Math.min(G.VW, G.VH) * 0.34)) + q.done * 58 + 30 * Math.exp(-q.clock * 0.24)
  );
}
export function siegeEntry(i: number) {
  const push = Math.min(2, Math.floor(i / 9)),
    slot = i % 9,
    f = 0.14 + R() * 0.72,
    edge = push === 0 ? (slot % 3 === 0 ? 2 : 0) : push === 1 ? 1 : slot % 2 ? 2 : 3;
  const a = [
    { x: G.W * f, y: -24 },
    { x: G.W + 24, y: G.H * f },
    { x: G.W * f, y: G.H + 24 },
    { x: -24, y: G.H * f },
  ][edge];
  return { ...a, push, target: slot === 0 || slot === 3 || slot === 6 || (push === 2 && slot === 8) };
}
export function tickEncounter(dt: number) {
  const moving = Math.hypot(G.p.mx, G.p.my) > 0.16;
  if (blackout()) {
    const b = G.lamp.relay,
      g = relayLoc();
    b.clock += dt;
    const near = Math.hypot(g.x - G.p.x, g.y - G.p.y) < 25;
    b.progress = near && !moving ? b.progress + dt : Math.max(0, b.progress - 2.2 * dt);
    if (b.progress >= RELAY_TIME) {
      b.done++;
      b.clock = 0;
      b.progress = 0;
      G.score += 60;
      sfx('relayDone');
      G.fx.inv = Math.max(0.65, G.fx.inv || 0);
      G.flash = 0.15;
      if (blackout()) {
        G.fx.msg = { t: 1.55, n: 'Relé 1 listo. Falta el otro.', col: '#98f2ff' };
      } else {
        G.lamp.energy = Math.max(G.lamp.energy, 75);
        G.lamp.out = false;
        G.p.hp = Math.min(G.p.max, G.p.hp + 15);
        G.fx.msg = { t: 1.9, n: 'La luz ha vuelto', col: '#ffca76' };
        placeFuse();
      }
    }
  }
  if (siege()) {
    const g = G.lamp.guard,
      l = loc();
    g.hit = Math.max(0, g.hit - dt);
    if (g.spare && g.hp <= 63 && Math.hypot(l.x - G.p.x, l.y - G.p.y) < 37 && !moving) {
      g.repair += dt;
      if (g.repair >= 1.55) {
        g.hp = Math.min(100, g.hp + 35);
        g.spare = 0;
        g.repair = 0;
        sfx('repair');
        G.fx.msg = { t: 1.9, n: 'Farola reparada +35', col: '#ffca76' };
      }
    } else g.repair = 0;
  }
}
export function wrapEncounter() {
  if (blackout()) return true;
  if (G.runR) return false;
  if (G.trial && G.wave === 3) {
    G.state = 'win';
    screen(
      'Luz restaurada',
      'Has recuperado los dos relés y despejado la calle. Ahora prueba qué pasa cuando la horda decide atacar el poste.',
      [
        ['Probar el asedio', () => start('mission', 6)],
        ['Volver al inicio', home],
      ],
    );
    return true;
  }
  if (G.lamp && G.wave === 5 && G.lamp.installed < 3) return true;
  return false;
}
export function lose() {
  // Segunda mecha (potenciador eterno): la primera caída de la
  // expedición te levanta en vez de terminarla.
  if (secondWick()) return;
  hideBombPanel();
  G.flash = Math.max(G.flash, 0.35);
  G.shake = Math.max(G.shake, 14);
  sfx('death');
  sting('death');
  if (G.runR) {
    rogueFail();
    return;
  }
  G.state = 'over';
  const lost = siege() && G.lamp.guard.hp <= 0;
  const r = Math.max(G.score, best()),
    got = Math.floor(G.score / 100) + (G.wave - 1) * 2;
  if (!G.trial) {
    best(r);
    SV.pts += got;
    SV.n++;
    save();
  }
  screen(
    lost ? 'Farola destruida' : 'Te han devorado',
    (lost ? 'La horda ha derribado el poste. ' : '') +
      'Oleada ' +
      G.wave +
      (G.trial ? '. Prueba sin puntos.' : ', récord ' + r + '. Ganas ' + got + ' puntos.') +
      '\n\n' +
      statsLine(),
    [
      ['Reintentar', () => start(G.mode, G.trial ? G.wave : 0)],
      ['Volver al inicio', home],
    ],
  );
}
export function streetDetails(gutter: CanvasRenderingContext2D, edge: number) {
  const g = gutter,
    mid = G.W * 0.5,
    ww = G.W - edge * 2;
  g.fillStyle = '#a8a39139';
  for (const y of [G.H * 0.19, G.H * 0.81]) {
    for (let k = -3; k <= 3; k++) {
      const w = ww * 0.055,
        dx = mid + k * w * 1.52;
      g.fillRect(dx - w / 2, y - 7, w, 14);
      g.fillStyle = '#0a13234f';
      g.fillRect(dx - w * 0.18, y - 5, w * 0.23, 2);
      g.fillStyle = '#a8a39139';
    }
  }
  g.strokeStyle = '#5e708438';
  g.lineWidth = 1;
  for (let a = 0; a < G.H; a += 28) {
    g.beginPath();
    g.moveTo(0, a);
    g.lineTo(edge, a);
    g.moveTo(G.W - edge, a + 14);
    g.lineTo(G.W, a + 14);
    g.stroke();
  }
  for (const xx of [edge + 14, G.W - edge - 14])
    for (const yy of [G.H * 0.31, G.H * 0.68]) {
      g.fillStyle = '#0d1423';
      g.fillRect(xx - 6, yy - 9, 12, 18);
      g.fillStyle = '#798a9e49';
      for (let i = 0; i < 5; i++) g.fillRect(xx - 5, yy - 7 + i * 3, 10, 1);
    }
  // Farolas apagadas en las aceras: la tuya es la última encendida.
  for (const [fx, fy, dir] of [
    [edge * 0.52, G.H * 0.16, 1],
    [G.W - edge * 0.52, G.H * 0.52, -1],
    [edge * 0.52, G.H * 0.86, 1],
  ] as [number, number, number][]) {
    g.save();
    g.translate(fx, fy);
    g.strokeStyle = '#0b1220';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(3, 26);
    g.lineTo(3, -30);
    g.stroke();
    g.strokeStyle = '#33445c';
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(0, 26);
    g.lineTo(0, -34);
    g.quadraticCurveTo(0, -44, dir * 22, -44);
    g.stroke();
    g.fillStyle = '#1a2638';
    g.fillRect(dir * 22 - 8, -49, 16, 7);
    g.fillStyle = '#3d4f68';
    g.fillRect(dir * 22 - 6, -43, 12, 2);
    g.fillStyle = 'rgba(0,0,0,.4)';
    g.beginPath();
    g.ellipse(4, 29, 15, 4.5, 0, 0, TAU);
    g.fill();
    g.restore();
  }
  // Escombros y papeles en los bordes, lejos del centro de acción.
  for (let i = 0; i < 26; i++) {
    const left = R() < 0.5,
      ex = left ? R() * edge * 0.9 : G.W - R() * edge * 0.9,
      ey = R() * G.H;
    g.fillStyle = i % 4 ? '#26344a88' : '#8b93a455';
    g.save();
    g.translate(ex, ey);
    g.rotate(R() * 3.14);
    g.fillRect(-3, -2, 3 + R() * 7, 2 + R() * 4);
    g.restore();
  }
}
export const RAIN = Array.from({ length: 72 }, () => [R(), R(), 0.7 + R() * 0.6]);
export function drawWeather() {
  if (!G.lamp) return;
  x.save();
  x.lineWidth = 1;
  x.strokeStyle = blackout() ? '#9cc8ff16' : '#bfdcff2b';
  x.beginPath();
  for (const [a, b, v] of RAIN) {
    const xx = (a * G.VW + ((G.now * 23 * v) % (G.VW + 25))) % (G.VW + 25),
      yy = (b * G.VH + G.now * 182 * v) % (G.VH + 20);
    x.moveTo(xx, yy);
    x.lineTo(xx + 3 * v, yy + 11 * v);
  }
  x.stroke();
  x.restore();
}
export function drawEncounter() {
  if (blackout()) {
    const q = G.lamp.relay,
      rad = vision(),
      g = relayLoc();
    const mask = x.createRadialGradient(G.p.x, G.p.y, rad * 0.28, G.p.x, G.p.y, rad);
    mask.addColorStop(0, '#0000');
    mask.addColorStop(0.59, '#050a244a');
    mask.addColorStop(1, '#020412f6');
    x.fillStyle = mask;
    x.fillRect(0, 0, G.W, G.H);
    const a = Math.atan2(g.y - G.p.y, g.x - G.p.x),
      d = Math.hypot(g.x - G.p.x, g.y - G.p.y),
      near = d < rad * 0.84;
    const xx = near ? g.x : G.p.x + Math.cos(a) * Math.min(75, rad * 0.62);
    const yy = near ? g.y : G.p.y + Math.sin(a) * Math.min(75, rad * 0.62);
    x.save();
    x.translate(xx, yy);
    x.lineWidth = 2;
    x.strokeStyle = '#96f7ff';
    x.fillStyle = '#96f7ff';
    x.shadowColor = '#45d3f6';
    x.shadowBlur = 15;
    if (near) {
      x.fillStyle = '#102939';
      x.fillRect(-10, -8, 20, 16);
      x.strokeRect(-10, -8, 20, 16);
      x.shadowBlur = 0;
      x.fillStyle = '#b9f4ff';
      x.font = '800 10px system-ui';
      x.textAlign = 'center';
      x.fillText('RELÉ ' + (q.done + 1), 0, -20);
      x.beginPath();
      x.strokeStyle = '#71c8d762';
      x.arc(0, 0, 24, 0, TAU);
      x.stroke();
      if (q.progress > 0) {
        x.lineWidth = 4;
        x.strokeStyle = '#b3fff0';
        x.beginPath();
        x.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, q.progress / RELAY_TIME));
        x.stroke();
      }
    } else {
      x.rotate(a);
      x.beginPath();
      x.moveTo(-5, -6);
      x.lineTo(9, 0);
      x.lineTo(-5, 6);
      x.closePath();
      x.fill();
    }
    x.restore();
  }
  if (siege()) {
    const l = loc(),
      g = G.lamp.guard,
      r = lampRadius();
    x.save();
    x.strokeStyle = g.hit > 0 ? '#ff785f' : '#ffc27355';
    x.lineWidth = g.hit > 0 ? 3 : 1.5;
    x.beginPath();
    x.arc(l.x, l.y, r, 0, TAU);
    x.stroke();
    if (g.repair > 0) {
      x.strokeStyle = '#a2ffe9';
      x.lineWidth = 4;
      x.beginPath();
      x.arc(l.x, l.y, 29, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, g.repair / 1.55));
      x.stroke();
    }
    if (g.hit > 0) {
      x.fillStyle = '#ff9979';
      x.font = '800 11px system-ui';
      x.textAlign = 'center';
      x.fillText('¡ATACAN EL POSTE!', l.x, l.y - 52);
    }
    x.restore();
  }
}
