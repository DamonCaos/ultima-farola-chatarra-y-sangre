/* ===== Banco de jefes =====
   Práctica para luchar contra el jefe de un acto sin jugar las
   oleadas de antes. Es una run de laboratorio (sin fichas, legados ni
   récord) marcada con Run.bench = acto, que:
   - no se guarda ni toca la expedición guardada: storeRun, markRevived
     y el dropRun de start() la respetan, y rogueFail/rogueClear acaban
     aquí en vez de pagar (payRogue la borraría);
   - empieza en el taller de la oleada anterior al jefe, con el suelo
     de su acto y el equipo que tendría una partida a esas alturas;
   - saca al jefe con el primer cuerpo de la oleada, seguido de su
     escolta (rogueBegin), y al terminar ofrece repetirlo.
   Lleva tu prestigio (applyPrestige en configureKit), como una
   expedición de verdad, pero no da experiencia.
   Aquí vive también el banco de bombas (Run.drill), con las mismas
   reglas: nada se guarda ni se paga. */
import { BOMB_WAVES, PUZZLES, PUZZLE_INFO, wireCount } from './bomb';
import { ACT_WAVES, BOSS_NAMES, romanAct } from './campaign';
import { statsLine } from './menus';
import { COMMON, KITS, META, SPECIAL, evolutionList, home, rank, workbench } from './expedition';
import { MARKS, markMax } from './prestige';
import { next, screen, start } from './sprites';
import { G } from './state';
import type { BombPuzzle, Difficulty, KitId, MenuOption, Upgrade } from './types';

export type BenchGear = 'typical' | 'full';
/* Zombis que acompañan al jefe: los que quedan en una oleada de jefe
   normal cuando aparece (sale al quedar 9). */
export const BENCH_ESCORT = 8;
const sel: { kit: KitId; gear: BenchGear; prestige: number } = { kit: 'marks', gear: 'typical', prestige: 0 };
/* Prestigio simulado para probar un jefe como lo verías tras varias
   expediciones: 0 es el tuyo. Cada nivel es un rango repartido en el
   orden en que lo elegiría alguien con algo de cabeza (daño y aguante
   primero, rarezas al final), sin pasar del máximo de cada mejora. Solo
   vale en el banco: no toca META. */
export const BENCH_PRESTIGE = [0, 10, 20, 30, 45];
const SIM_ORDER = [
  'fuerza',
  'vida',
  'cadencia',
  'blindaje',
  'canon',
  'jefes',
  'critico',
  'regen',
  'fenix',
  'esquiva',
  'perfora',
  'vampiro',
  'sierras',
  'gemelo',
  'tormenta',
  'granada',
  'alquimia',
  'suerte',
  'arsenal',
  'llama',
  'cadaver',
  'botin',
  'fondos',
];
export function simulatedMarks(level: number) {
  const marks: Record<string, number> = {};
  let left = Math.min(
    level,
    MARKS.reduce((a, m) => a + m.max, 0),
  );
  while (left > 0)
    for (const id of SIM_ORDER)
      if (left > 0 && (marks[id] || 0) < markMax(id)) {
        marks[id] = (marks[id] || 0) + 1;
        left--;
      }
  return marks;
}
let simMarks: Record<string, number> = null;
/* Mejoras de prestigio de la run del banco en curso: las simuladas o,
   si no hay, null (las tuyas). */
export function benchMarks() {
  return G.runR?.bench && sel.prestige ? simMarks : null;
}
/* Consejos que una partida ya habría enseñado antes del jefe: en el
   banco interrumpirían su entrada. Los del jefe sí salen, pero solo
   la primera vez en la sesión (benchSeen), no en cada «Repetir». */
const TAUGHT = [
  'scrap',
  'move',
  'dash',
  'kit',
  'lampdim',
  't-fast',
  't-brute',
  't-spit',
  't-dimmer',
  't-sapper',
];
const benchSeen = new Set<string>();

/* Chatarra que ha invertido de media un jugador del simulador de
   expediciones (tools/expedicion.mjs) al llegar a cada jefe, con
   contratos, caravana y tiradas: unos 340 y 640. En el acto 3 ya lo
   tiene casi todo (el taller entero cuesta de 590 a 680 según el
   kit). La cuenta de antes, sin nada de eso, daba la mitad en el
   primer acto y el jefe parecía más duro de lo que es en una partida.
   En Pesadilla salen más zombis y se junta algo más. */
const BENCH_SCRAP = [340, 640, 900];
export function benchBudget(act: number, diff: Difficulty) {
  return Math.round(BENCH_SCRAP[act - 1] * (diff === 'pesadilla' ? 1.1 : 1));
}
/* Peso de compra: precio × peso, la más barata primero. Las mejoras
   base pesan menos porque el taller garantiza una en cada tirada; el
   Pacto de sombra (drena la farola) no se compra solo. */
const WEIGHT: Record<string, number> = { dmg: 0.7, cad: 0.7, barrel: 0.5, hp: 0.9 };
function weight(key: string, kit: Upgrade[]) {
  return WEIGHT[key] ?? (kit.some((u) => u[0] === key) ? 1 : 1.4);
}
/* Equipa la run del banco: evoluciones (una por acto ya jugado, como
   las de los contratos; la del laboratorio ya va puesta) y mejoras
   compradas con el presupuesto del acto. «A tope» lo da todo. Lo que
   sobra queda en el taller. No consume R(). */
export function benchGear(act: number, gear: BenchGear) {
  const evos = evolutionList();
  equip(gear === 'full' ? evos.length : act, gear === 'full' ? Infinity : benchBudget(act, G.runR.diff));
}
function equip(evoCount: number, budget: number) {
  const q = G.runR,
    evos = evolutionList();
  evos.slice(0, evoCount).forEach(([key]) => (q.ev[key] = true));
  const kit = SPECIAL[q.kit],
    ups = [...kit, ...COMMON.filter((u) => u[0] !== 'pact')];
  let left = budget;
  for (;;) {
    let best: Upgrade = null,
      bestScore = Infinity;
    for (const u of ups) {
      const cost = u[3] + rank(u[0]) * 6;
      if (rank(u[0]) >= u[4] || cost > left) continue;
      const score = cost * weight(u[0], kit);
      if (score < bestScore) {
        best = u;
        bestScore = score;
      }
    }
    if (!best) break;
    const cost = best[3] + rank(best[0]) * 6;
    left -= cost;
    q.invest += cost;
    q.lvl[best[0]] = rank(best[0]) + 1;
    best[5]();
  }
  q.scrap = budget === Infinity ? 0 : left;
}
/* Tras start(): la run ya está en la oleada anterior al jefe. Se
   equipa y se abre el taller, que deja gastar lo que sobra y lleva
   a la oleada del jefe. */
export function benchReady() {
  const q = G.runR;
  q.cleared = G.wave;
  for (const k of [...TAUGHT, ...benchSeen]) G.taught.add(k);
  benchGear(q.bench, sel.gear);
  G.p.hp = G.p.max;
  workbench();
}
export function benchStart(act: number) {
  simMarks = sel.prestige ? simulatedMarks(sel.prestige) : null;
  start('rogue', 0, sel.kit, true, G.diffSel, undefined, 0, act);
}
export function bossBench() {
  G.state = 'menu';
  const keys = Object.keys(KITS) as KitId[];
  const boss = (act: number): MenuOption => [
    BOSS_NAMES[act - 1] + ' · Acto ' + romanAct(act) + ' · Oleada ' + act * ACT_WAVES,
    () => benchStart(act),
  ];
  const P = META.prestige,
    marks = Object.values(P.marks).reduce((a, b) => a + b, 0);
  screen(
    'Banco de jefes',
    'Lucha directamente contra el jefe de un acto: empiezas en el taller de la oleada anterior y el jefe sale nada más empezar, con su escolta. Es práctica: no da fichas, ni récord, ni experiencia de prestigio, y no toca tu expedición guardada.\n\n' +
      (sel.prestige
        ? 'Prestigio simulado de nivel ' +
          sel.prestige +
          ': mejoras repartidas como las elegiría un jugador con experiencia. Solo para probar; no cambia el tuyo.'
        : marks
          ? 'Llevas tu prestigio: nivel ' + P.lvl + ', ' + marks + (marks === 1 ? ' mejora.' : ' mejoras.')
          : 'Aún no tienes prestigio: al principio los jefes son casi imposibles; cada expedición te hace más fuerte. Para probar, puedes simular uno abajo.'),
    [
      boss(1),
      boss(2),
      boss(3),
      [
        'Kit: ' + KITS[sel.kit].name + ' — tocar para cambiar',
        () => {
          sel.kit = keys[(keys.indexOf(sel.kit) + 1) % keys.length];
          bossBench();
        },
        'aux',
      ],
      [
        'Equipo: ' +
          (sel.gear === 'full'
            ? 'A tope · todas las mejoras y evoluciones'
            : 'El de una partida normal a esas alturas') +
          ' — tocar para cambiar',
        () => {
          sel.gear = sel.gear === 'full' ? 'typical' : 'full';
          bossBench();
        },
        'aux',
      ],
      [
        'Dificultad · ' + (G.diffSel === 'pesadilla' ? 'Pesadilla' : 'Normal') + ' · toca para cambiar',
        () => {
          G.diffSel = G.diffSel === 'pesadilla' ? 'normal' : 'pesadilla';
          bossBench();
        },
        'aux',
      ],
      [
        'Prestigio: ' +
          (sel.prestige ? 'simulado, nivel ' + sel.prestige : 'el tuyo (nivel ' + P.lvl + ')') +
          ' — tocar para cambiar',
        () => {
          sel.prestige = BENCH_PRESTIGE[(BENCH_PRESTIGE.indexOf(sel.prestige) + 1) % BENCH_PRESTIGE.length];
          bossBench();
        },
        'aux',
      ],
      ['Volver al inicio', home, 'aux'],
    ],
  );
}
/* Final del combate (lo llaman rogueClear y rogueFail). */
export function benchEnd(won: boolean) {
  const act = G.runR.bench,
    name = BOSS_NAMES[act - 1];
  G.taught.forEach((k) => benchSeen.add(k));
  G.state = won ? 'royal' : 'over';
  screen(
    won ? '¡Jefe abatido!' : 'Has caído',
    // «El Capataz» -> «Has tumbado al Capataz».
    (won ? 'Has tumbado ' + name.replace(/^El /, 'al ') : name + ' te ha tumbado') +
      '. Banco de jefes: sin fichas ni récord.\n\n' +
      statsLine(),
    [
      ['Repetir · ' + name, () => benchStart(act)],
      ['Elegir otro jefe', bossBench, 'aux'],
      ['Volver al inicio', home, 'aux'],
    ],
  );
}

/* ===== Banco de bombas =====
   Como el de jefes, pero con las bombas: la oleada 4 con la bomba que
   elijas (la de la calle o la del parque) y el enigma que quieras, con
   la horda de siempre y el equipo de quien llega ahí. Sirve para
   probar y aprender los enigmas sin jugar hasta la oleada 14. Ni se
   guarda, ni paga, ni toca la expedición guardada. */
const drillSel = { tier: 0 };
/* Chatarra que lleva invertida de media un jugador al llegar a la
   oleada 4 (simulador de expediciones). */
const DRILL_SCRAP = 100;
export function drillStart(tier: number, puzzle: BombPuzzle | null) {
  simMarks = null;
  start('rogue', 0, sel.kit, true, G.diffSel, undefined, 0, 0, { tier, puzzle });
}
/* Tras start(): la run está en la oleada 3; se equipa y empieza la 4. */
export function drillReady() {
  for (const k of [...TAUGHT, ...benchSeen]) G.taught.add(k);
  equip(0, Math.round(DRILL_SCRAP * (G.runR.diff === 'pesadilla' ? 1.1 : 1)));
  G.p.hp = G.p.max;
  next();
}
export function bombDrill() {
  G.state = 'menu';
  const tier = drillSel.tier,
    puzzle = (k: BombPuzzle): MenuOption => [
      PUZZLE_INFO[k][0] + ' · ' + DRILL_BLURB[k],
      () => drillStart(tier, k),
    ];
  screen(
    'Banco de bombas',
    'Juega la oleada ' +
      BOMB_WAVES[0] +
      ' con la bomba y el enigma que elijas, con zombis de verdad y el equipo de quien llega ahí. Es práctica: no da fichas ni récord y no toca tu expedición guardada.',
    [
      ...PUZZLES.map(puzzle),
      ['Al azar · como en una expedición', () => drillStart(tier, null)],
      [
        'Bomba: ' +
          (tier
            ? 'la del parque · ' + wireCount(1) + ' cables, la difícil'
            : 'la de la calle · ' + wireCount(0) + ' cables') +
          ' — tocar para cambiar',
        () => {
          drillSel.tier = tier ? 0 : 1;
          bombDrill();
        },
        'aux',
      ],
      [
        'Kit: ' + KITS[sel.kit].name + ' — tocar para cambiar',
        () => {
          const keys = Object.keys(KITS) as KitId[];
          sel.kit = keys[(keys.indexOf(sel.kit) + 1) % keys.length];
          bombDrill();
        },
        'aux',
      ],
      [
        'Dificultad · ' + (G.diffSel === 'pesadilla' ? 'Pesadilla' : 'Normal') + ' · toca para cambiar',
        () => {
          G.diffSel = G.diffSel === 'pesadilla' ? 'normal' : 'pesadilla';
          bombDrill();
        },
        'aux',
      ],
      ['Volver al inicio', home, 'aux'],
    ],
  );
}
const DRILL_BLURB: Record<BombPuzzle, string> = {
  rules: 'deduce el orden con unas reglas',
  liar: 'dos cables mienten; manda la carcasa',
  flash: 'la farola enseña el orden una vez',
};
/* Final de la práctica: al resolverse la bomba (tras un respiro para
   ver la explosión), al cerrar la oleada o al caer. */
export function drillEnd() {
  const q = G.runR,
    d = q.drill,
    used = q.puzzles || [],
    name = PUZZLE_INFO[q.bomb?.puzzle ?? used[used.length - 1] ?? 'rules'][0];
  G.taught.forEach((k) => benchSeen.add(k));
  G.state = d.done === 'ok' ? 'royal' : 'over';
  screen(
    d.done === 'ok' ? '¡Bomba desactivada!' : d.done === 'boom' ? 'La bomba ha explotado' : 'Has caído',
    name +
      (d.done === 'ok'
        ? ' · te han sobrado ' + d.left + ' s.'
        : d.done === 'boom'
          ? ' · se acabó el tiempo.'
          : ' · los zombis no te dejaron terminar.') +
      '\n\nBanco de bombas: sin fichas ni récord.\n\n' +
      statsLine(),
    [
      ['Repetir · la misma bomba', () => drillStart(d.tier, d.puzzle)],
      ['Elegir otra bomba', bombDrill, 'aux'],
      ['Volver al inicio', home, 'aux'],
    ],
  );
}
