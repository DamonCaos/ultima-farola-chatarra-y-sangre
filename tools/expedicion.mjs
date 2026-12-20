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
// zombis cerca, vuelve a la farola, desactiva las bombas pensando sus
// enigmas (informa de cada una: enigma, resultado y tiempo sobrante) y
// compra en el taller lo que haría alguien sin mucha estrategia: base y
// kit primero, evolución cuando le llega. Sirve para comparar cambios
// de balance entre sí, no como verdad absoluta.
import { loadGame } from '../test/harness.mjs';
import { DT, mulberry32, resetBot, setReflexes, steer } from './bot.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? def : process.argv[i + 1];
};
const RUNS = Number(arg('vueltas', 1)),
  SEEDS = Number(arg('semillas', 4)),
  SEED0 = Number(arg('desde', 1)),
  KIT = arg('kit', 'marks'),
  REACT = Number(arg('reflejos', 0.22)),
  // Prestigio con el que empieza cada jugador (mejoras al azar) y
  // valores de amenaza a probar sin recompilar (TUNE en campaign.ts).
  PRESTIGE0 = Number(arg('prestigio', 0)),
  THREAT = arg('amenaza', null),
  BOSS_THREAT = arg('jefes', null),
  BITE = arg('mordida', null),
  VERBOSE = process.argv.includes('--detalle'),
  // Pantalla de móvil en vertical, donde más se juega.
  W = Number(arg('ancho', 390)),
  H = Number(arg('alto', 844));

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

/* ===== Una expedición ===== */
function playRun(F, rand) {
  const log = { contracts: [], hpLost: {}, bossT: {}, bombs: [] };
  let bomb = null;
  resetBot();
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
      if ((waveT += DT) > (F.bossWave(F.G.wave) ? 900 : 360)) {
        const G = F.G;
        log.stuck = `oleada ${G.wave} · quedan ${G.left} · zombis ${G.Z.length} (${G.Z.map((z) => (z.kind || 'n') + '@' + Math.round(z.x) + ',' + Math.round(z.y) + (z.boss ? ' ' + z.bossState : '')).join(' ')}) · relé ${JSON.stringify(G.lamp.relay)} · bomba ${!!F.bombActive()} · jugador ${Math.round(G.p.x)},${Math.round(G.p.y)} · mundo ${G.W}x${G.H}`;
        break;
      }
      steer(F);
      F.update(DT);
      // Cada bomba: oleada, enigma, si se desactivó y cuánto sobró.
      const now = F.bombActive();
      if (bomb && now !== bomb)
        log.bombs.push(
          `o${F.G.wave} ${bomb.puzzle} ${/desactivada/.test(F.G.fx.msg?.n || '') ? 'ok ' + Math.ceil(bomb.t) + ' s' : 'BUM'}`,
        );
      bomb = now;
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
/* Tras caer: elige las mejoras de prestigio (la primera de las tres
   que salgan, al azar) y gasta las fichas en potenciadores eternos, de
   más baratos a más caros, como haría alguien sin plan. */
function afterRun(F) {
  for (let guard = 0; guard < 60; guard++) {
    const opts = F.menuOptions();
    if (opts.some((o) => /^Otra expedición|^Nueva expedición/.test(label(o))) && !F.META.prestige.pending)
      break;
    opts[0][1]();
  }
  buyPerms(F);
}
function buyPerms(F) {
  for (let guard = 0; guard < 30; guard++) {
    F.permScreen(() => {});
    const fichas = (l) => {
      const m = / · (\d+) fichas/.exec(l);
      return m ? Number(m[1]) : Infinity;
    };
    const buy = F.menuOptions()
      .filter((o) => fichas(label(o)) <= F.META.bank)
      .sort((a, b) => fichas(label(a)) - fichas(label(b)))[0];
    if (!buy) break;
    buy[1]();
  }
}
function tune(F) {
  // --amenaza 1.16,1.1,1.08 (crecimiento por acto) · --jefes 1,1,1 (vida)
  // · --mordida 1,1,1 (daño de sus ataques)
  if (THREAT !== null) F.TUNE.growth = THREAT.split(',').map(Number);
  if (BOSS_THREAT !== null) F.TUNE.boss = BOSS_THREAT.split(',').map(Number);
  if (BITE !== null) F.TUNE.bite = BITE.split(',').map(Number);
}

setReflexes(REACT);
const rows = [];
for (let s = SEED0; s < SEED0 + SEEDS; s++) {
  const storage = {},
    rand = mulberry32(s * 7919);
  if (PRESTIGE0 > 0) {
    // Un jugador que ya ha prestigiado N veces: N mejoras al azar.
    const F = loadGame(storage, { width: W, height: H, random: mulberry32(s * 31337) }).sandbox.Farola;
    F.META.prestige.xp = F.xpForLevel(PRESTIGE0);
    F.META.prestige.lvl = PRESTIGE0;
    F.META.prestige.pending = PRESTIGE0;
    F.prestigeScreen(() => {});
    while (F.META.prestige.pending > 0) F.menuOptions()[0][1]();
  }
  for (let run = 1; run <= RUNS; run++) {
    const F = loadGame(storage, { width: W, height: H, random: mulberry32(s * 104729 + run) }).sandbox.Farola;
    tune(F);
    const lvl0 = F.META.prestige.lvl,
      marks = Object.values(F.META.prestige.marks).reduce((a, b) => a + b, 0);
    const res = playRun(F, rand);
    afterRun(F);
    rows.push({ seed: s, run, lvl0, ...res });
    const lostTop = Object.entries(res.log.hpLost)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([w, v]) => 'o' + w + ' ' + v.toFixed(2))
      .join(', ');
    console.log(
      `jugador ${s} · vuelta ${run} · prestigio ${lvl0} (${marks} mejoras) · ${res.won ? 'GANA' : 'cae en la oleada ' + res.wave} · ${res.cleared} superadas · ${(res.time / 60).toFixed(1)} min · ${res.invest} ⚙ invertida · evos ${res.ev.length}` +
        Object.entries(res.log.bossT)
          .map(([w, t]) => ` · jefe o${w}: ${t.toFixed(0)} s, ${(res.log.hpLost[w] || 0).toFixed(2)} vidas`)
          .join('') +
        (res.log.bombs.length ? ' · bombas: ' + res.log.bombs.join(', ') : '') +
        (res.log.stuck ? ' · ATASCO: ' + res.log.stuck : '') +
        (VERBOSE
          ? ` · vida perdida ${lostTop} · ${JSON.stringify(res.lvl)} · ${res.log.contracts.join(' ')}`
          : ''),
    );
  }
}
if (RUNS > 1) {
  // Progresión: en qué vuelta cae cada uno, y cuándo pasa cada jefe.
  console.log('\nVuelta · oleada en la que cae cada jugador');
  for (let run = 1; run <= RUNS; run++)
    console.log(
      String(run).padStart(2) +
        ' · ' +
        rows
          .filter((r) => r.run === run)
          .map((r) => (r.won ? 'GANA' : String(r.wave)).padStart(4))
          .join(''),
    );
  for (const [goal, name] of [
    [10, 'Capataz'],
    [20, 'Jardinero'],
    [30, 'Devorador'],
  ]) {
    const first = [];
    for (let s = SEED0; s < SEED0 + SEEDS; s++) {
      const r = rows.find((x) => x.seed === s && x.cleared >= goal);
      first.push(r ? r.run : '-');
    }
    console.log(`Primera vuelta que tumba al ${name}: ${first.join(' ')}`);
  }
}
if (RUNS === 1 && rows.length > 1) {
  const waves = rows.map((r) => r.wave).sort((a, b) => a - b);
  const mean = waves.reduce((a, b) => a + b, 0) / waves.length;
  console.log(
    `\nCae de media en la oleada ${mean.toFixed(1)} · mediana ${waves[waves.length >> 1]} · rango ${waves[0]}-${waves[waves.length - 1]}`,
  );
}
