import { BENCH_ESCORT, benchEnd, benchMarks, bombDrill, bossBench, drillEnd } from './bench';
import {
  BOMB_ERROR_PENALTY,
  PUZZLE_INFO,
  WIRES,
  bombTier,
  flashAlpha,
  flashIndex,
  flashShown,
  hideBombPanel,
  spawnBomb,
  tickBomb,
} from './bomb';
import { actBossDown, bossTag, clearBossFx, initActBoss } from './bosses';
import { inView } from './camera';
import {
  ACT_NAMES,
  ACT_PAYOUT,
  ACT_WAVES,
  BOSS_NAMES,
  CAMPAIGN_WAVES,
  ONWARD_LOSS,
  TUNE,
  actOf,
  actWave,
  bossWave,
  threat,
} from './campaign';
import { PERMS, cleanPerms, isLegacy, legacyInfo, permCost, permMax } from './eternal';
import {
  MARKS,
  cleanPrestige,
  emptyPrestige,
  levelNeed,
  levelOf,
  markInfo,
  markMax,
  rollMarks,
  runXp,
  xpForLevel,
} from './prestige';
import { creditsScreen, settingsScreen, statsLine } from './menus';
import { installedApp, quitGame } from './app';
import { updateWaiting } from './pwa';
import { SV, blood, hurt, loadClassic, pool, save, shop, take } from './classic';
import { clearLog, formatLogEntry, logText, readLog } from './diag';
import { blackout, circle, hint, learn, siege, streetDetails, trialMenu, vision } from './core';
import { outlinedText, popScale } from './render';
import {
  applyRunSave,
  dropRun,
  loadRun,
  markRevived,
  markRisen,
  onwardOf,
  storeRun,
  type RunSave,
} from './runsave';
import { IMG, bakedTex, best, ground, next, screen, start, tinted, type ActorSpec } from './sprites';
import { sfx, sfxAt } from './audio';
import { sting } from './music';
import { tallyPanel } from './tally';
import { G, R, REDUCED, S, SIEGE_COUNT, TAU, hud, loadSave, menu, s, storeSave, x } from './state';
import type {
  Bomb,
  Kit,
  KitId,
  Difficulty,
  MenuOption,
  Meta,
  Run,
  ScrapDrop,
  Vec,
  Zombie,
  Upgrade,
} from './types';

/* ===== Expedición (modo principal): kits, contratos, taller ===== */
export const KITS: Record<KitId, Kit> = {
  marks: {
    name: 'Piromante',
    line: 'Los críticos marcan; los marcados revientan al morir.',
    color: '#ff9c6f',
    fee: 0,
  },
  coil: {
    name: 'Bobina',
    line: 'Esquiva para cargar la farola; al llenarla descarga rayos.',
    color: '#8ff9f3',
    fee: 4,
  },
  drone: {
    name: 'Chatarrero',
    line: 'El dron recoge chatarra y la convierte en sobrecarga.',
    color: '#d7a4ff',
    fee: 7,
  },
  keeper: {
    name: 'Farolero',
    line: 'Su luz llega más lejos; esquivar junto a la horda alimenta la farola.',
    color: '#fff0a6',
    fee: 10,
  },
};
/* Contratos por oleada dentro del acto (3, 6 y 9 de cada acto). Los
   de chatarra no llevan la cifra en el texto: sale de contractScrap,
   que crece con el acto. */
export const CONTRACTS: Record<number, [string, string, string][]> = {
  3: [
    ['blackout', 'Apagón', 'Menos alcance y dos relés. Premio: una evolución.'],
    ['swarm', 'Doble horda', 'Muchos más cuerpos, menos vida por cabeza.'],
  ],
  6: [
    ['siege', 'Asedio', 'Protege el poste de los zombis rojos. Premio: una evolución.'],
    ['quick', 'Carrera de muertos', 'Muchos enemigos rápidos y frágiles.'],
  ],
  9: [
    ['acid', 'Lluvia ácida', 'Las zonas verdes estallan tras un aviso. Premio: una evolución.'],
    ['swarm', 'La avalancha', 'Una masa de rápidos y blindados.'],
  ],
};
/* Contratos que se ofrecen antes de una oleada de la campaña. */
export function contractsAt(wave: number) {
  return wave <= CAMPAIGN_WAVES ? CONTRACTS[actWave(wave)] : undefined;
}
/* Chatarra de los contratos de horda: 14/18/22 en el acto 1 y +8 por
   acto, porque las mejoras cuestan más a rangos altos. */
export function contractScrap(wave: number) {
  return ({ 3: 14, 6: 18, 9: 22 }[actWave(wave)] || 0) + 8 * (actOf(wave) - 1);
}
function contractDetail(id: string, detail: string, wave: number) {
  return id === 'swarm' || id === 'quick'
    ? detail + ' +' + contractScrap(wave) + ' chatarra al ganar.'
    : detail;
}
// Noches que hay (ver NIGHTS más abajo). Va antes de rootMeta(), que se
// ejecuta al cargar el módulo y lo necesita ya definido.
export const MAX_NIGHT = 5;
function freshMeta(): Meta {
  return {
    bank: 0,
    best: 0,
    opened: { marks: true, coil: false, drone: false, keeper: false },
    wins: 0,
    nights: 0,
    perm: {},
    legacy: null,
    prestige: emptyPrestige(),
    taught: [],
  };
}
/* Avisos vistos de un guardado: claves de texto cortas, sin repetir.
   Los guardados anteriores no traen el campo: ninguno visto. */
function cleanTaught(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const ok = v.filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 40);
  return [...new Set(ok)].slice(0, 200);
}
export const META_KEY = 'farolaRogue3';
/* Lo mínimo para dar por bueno un guardado de META (también al
   importar una copia, progress.ts); el resto se sanea al cargar. */
export function validMeta(d: Record<string, unknown>) {
  return (
    !!d && Number.isFinite(d.bank) && Number.isFinite(d.best) && !!d.opened && typeof d.opened === 'object'
  );
}
export function rootMeta(): Meta {
  const base = freshMeta();
  const d = loadSave<Meta & Record<string, unknown>>(META_KEY, null, validMeta);
  if (!d) return base;
  return {
    bank: Math.max(0, Math.floor(d.bank)),
    best: Math.max(0, Math.min(CAMPAIGN_WAVES, Math.floor(d.best))),
    wins: Number.isFinite(d.wins) ? Math.max(0, Math.floor(d.wins)) : 0,
    // Guardados anteriores a las Noches no traen el campo: empiezan en 0.
    nights: Number.isFinite(d.nights) ? Math.max(0, Math.min(MAX_NIGHT, Math.floor(d.nights as number))) : 0,
    opened: { marks: true, coil: !!d.opened.coil, drone: !!d.opened.drone, keeper: !!d.opened.keeper },
    // Guardados anteriores a los potenciadores eternos: ninguno comprado.
    perm: cleanPerms(d.perm),
    legacy: isLegacy(d.legacy) ? d.legacy : null,
    // Guardados anteriores al prestigio: nivel 0, sin mejoras.
    prestige: cleanPrestige(d.prestige),
    taught: cleanTaught(d.taught),
  };
}
export const META: Meta = rootMeta();
export function saveR() {
  storeSave(META_KEY, META);
}
/* Borrar progreso (desde Ajustes, con confirmación): deja el juego
   como recién instalado. Fichas, potenciadores, kits, récord,
   victorias, noches, prestigio, la expedición guardada y lo de las
   variantes clásicas (puntos, tienda y récord). Se quedan los ajustes
   y el registro de errores, que no son progreso. META y SV se vacían
   en su sitio porque los demás módulos los tienen importados. */
export function resetProgress() {
  Object.assign(META, freshMeta());
  saveR();
  dropRun();
  Object.assign(SV, { pts: 0, n: 0, lv: {} });
  save();
  best(0);
  // Sin noches desbloqueadas, empezar de noche no tiene sentido; y los
  // avisos de cada mecánica vuelven a salir como la primera vez.
  G.nightSel = 0;
  G.taught.clear();
  pickLater = false;
  lastGain = { xp: 0, from: 0, to: 0 };
}
/* Tras importar una copia del progreso (progress.ts), que ya está en
   el almacenamiento: META y SV se vuelven a leer en su sitio, como en
   resetProgress, y la noche elegida no pasa de las desbloqueadas. */
export function reloadProgress() {
  Object.assign(META, rootMeta());
  Object.assign(SV, loadClassic());
  G.nightSel = Math.min(G.nightSel, META.nights);
  pickLater = false;
  lastGain = { xp: 0, from: 0, to: 0 };
}
/* ===== Noches =====
   Escalones de dificultad que se desbloquean al ganar una expedición:
   ganar en la noche N abre la N+1. Cada noche suma su regla a las de
   las anteriores y paga un 20 % más de fichas. Sin noche (0), todo es
   exactamente el juego base. Ninguna regla gasta RNG de más.
   (MAX_NIGHT está arriba: rootMeta() lo usa al cargar el módulo.) */
export const NIGHTS: [string, string][] = [
  ['Sin noche', 'El juego base.'],
  ['Mecha corta', 'La luz drena un 20 % más y puede bajar hasta el 10 %.'],
  ['Apagadores tempranos', 'El Apagador aparece desde la oleada 3.'],
  ['Horda espesa', 'Un 15 % más de zombis en cada oleada.'],
  ['Carne dura', 'Los zombis tienen un 12 % más de vida.'],
  ['Reloj corto', 'Las bombas tienen 12 segundos menos.'],
];
export function night() {
  return G.runR?.night || 0;
}
export function fichaFactor(diff: string, n: number) {
  return (diff === 'pesadilla' ? 1.5 : 1) * (1 + 0.2 * n);
}
export function nightRules(n: number) {
  return NIGHTS.slice(1, n + 1).map(([name]) => name);
}
/* Suelo de la luz: 16 % en el juego base, 10 % desde la Noche 1. */
export function lightFloor() {
  return night() >= 1 ? 10 : 16;
}
export function nightDrain() {
  return night() >= 1 ? 1.2 : 1;
}
export function dimmerWave() {
  return night() >= 2 ? 3 : 6;
}
export function nightHorde() {
  return night() >= 3 ? 1.15 : 1;
}
export function nightHp() {
  return night() >= 4 ? 1.12 : 1;
}
export function nightBombCut() {
  return night() >= 5 ? 12 : 0;
}
export function newRun(kit: KitId, practice: boolean, diff: Difficulty | undefined, nightN = 0): Run {
  return {
    kit,
    practice,
    night: practice ? 0 : Math.max(0, Math.min(MAX_NIGHT, nightN)),
    revived: false,
    legacy: null,
    diff: diff || G.diffSel,
    bursts: [],
    bossDone: false,
    scrap: practice ? 22 : 0,
    earned: 0,
    cleared: 0,
    paid: false,
    active: null,
    waveSize: 0,
    lvl: {},
    ev: {},
    drops: [],
    arcs: [],
    rings: [],
    debt: [],
    motes: [],
    meter: 0,
    onward: 0,
    cool: 0,
    acid: 0,
    over: 0,
    drone: null,
    serial: 0,
    invest: 0,
    chain: 0,
    chainTime: 0,
    peak: 0,
    contracts: 0,
    burnT: 0,
    caravan: null,
    caravanRewarded: false,
    bomb: null,
    puzzles: [],
    shop: { wave: 0, offers: [], rolls: 0, keep: null },
    heat: 0,
    heatT: 0,
  };
}
export function rank(k: string) {
  return G.runR?.lvl[k] || 0;
}
export function fichaMult() {
  return G.runR ? fichaFactor(G.runR.diff, G.runR.night || 0) * (G.runR.legacy === 'oath' ? 1.25 : 1) : 1;
}
/* Fichas que pagaría caer ahora: todas hasta seguir tras un jefe; a
   partir de ahí, solo una parte. */
export function stakeNow() {
  const q = G.runR;
  return Math.round(q.earned * fichaMult() * (q.onward ? ONWARD_LOSS : 1));
}
/* Fichas que paga extraer (o ganar) tras la oleada superada. */
export function extractValue() {
  const q = G.runR;
  return Math.round(q.earned * fichaMult() * ACT_PAYOUT[actOf(q.cleared) - 1]);
}
/* Tras un jefe, el taller pide decidir si extraer, salvo que ya se
   eligiera seguir (y la oleada 30, que termina la expedición). */
export function mustDecide() {
  return bossWave(G.wave) && G.wave < CAMPAIGN_WAVES && G.runR.onward < G.wave;
}
export function diffF() {
  return G.runR && G.runR.diff === 'pesadilla' ? 1.22 : 1;
}
export function configureKit() {
  G.lamp.installed = 3;
  G.lamp.energy = 100;
  if (G.runR.kit === 'marks') {
    G.p.crit = 0.24;
    G.p.dmg = 15;
  }
  if (G.runR.kit === 'coil') {
    G.p.dmg = 13;
    G.p.rate = 0.39;
  }
  if (G.runR.kit === 'drone') {
    G.p.dmg = 13;
    G.p.sp = 172;
  }
  if (G.runR.kit === 'keeper') {
    G.p.dmg = 13;
    G.p.crit = 0.1;
    G.p.sp = 170;
  }
  if (G.runR.practice) {
    const e = evolutionList()[0];
    G.runR.ev[e[0]] = true;
  }
  applyPerms();
  applyPrestige();
}
/* ===== Potenciadores eternos =====
   Rangos comprados con fichas (eternal.ts) que valen para todas las
   expediciones, laboratorio incluido. Los de inicio se aplican aquí;
   el resto, donde ocurren: luz al empezar oleada (rogueBegin), taller
   (rerollCost, shopOffers) y la segunda mecha (lose en core.ts). Al
   continuar una partida guardada, applyRunSave sobrescribe lo de
   inicio con lo guardado, que ya los incluía. */
export function perm(id: string) {
  return META.perm[id] || 0;
}
function applyPerms() {
  G.p.max += 10 * perm('hide');
  G.p.hp = G.p.max;
  G.p.dmg += perm('aim');
  G.runR.scrap += 5 * perm('pockets');
}
export function shopOffers() {
  return SHOP_OFFERS + perm('counter');
}
/* Segunda mecha: la primera vez que caes en una expedición te levantas
   con el 40 % de vida y un momento de invulnerabilidad para salir del
   corro. Gastada (o sin ella), el Fénix del prestigio te levanta otra
   vez por rango. Devuelve true si te ha levantado (lose() no sigue). */
export function secondWick() {
  const q = G.runR;
  if (!q || G.p.hp > 0) return false;
  let msg: string;
  if (!q.revived && perm('second')) {
    q.revived = true;
    markRevived();
    msg = '🕯 ¡Segunda mecha!';
  } else if ((q.rises || 0) < mark('fenix')) {
    q.rises = (q.rises || 0) + 1;
    markRisen();
    msg = '🔥 ¡Fénix!';
  } else return false;
  G.p.hp = Math.ceil(G.p.max * 0.4);
  G.fx.inv = Math.max(G.fx.inv || 0, 2.5);
  G.flash = Math.max(G.flash, 0.5);
  G.fx.msg = { t: 2.2, n: msg, col: '#ffe08a' };
  sfx('revive');
  return true;
}
/* ===== Legados =====
   Antes del prestigio, al caer se elegía un legado para la siguiente
   expedición (META.legacy). Ya no se ofrecen: el prestigio ocupa su
   sitio. El que quedara pendiente en un guardado se gasta igual al
   empezar una expedición nueva (no al continuar ni en el laboratorio),
   y la run lo recuerda (Run.legacy) para sus efectos: luz por chatarra
   (takeScrap), fichas (fichaMult) y tiradas (rerollCost). */
export function legacy() {
  return G.runR?.legacy || null;
}
export function takeLegacy() {
  const q = G.runR;
  if (!q || q.practice || !META.legacy) return;
  q.legacy = META.legacy;
  META.legacy = null;
  saveR();
  if (q.legacy === 'stash') q.scrap += 15;
  if (q.legacy === 'bandage') {
    G.p.max += 25;
    G.p.hp = G.p.max;
  }
  if (q.legacy === 'heirloom') {
    const pool = COMMON.filter(([key, , , , max]) => CORE_UPGRADES.includes(key) && rank(key) < max);
    const [key, , , , , apply] = pool[(R() * pool.length) | 0];
    q.lvl[key] = rank(key) + 1;
    apply();
  }
}
function legacyLabel(id: string) {
  const [, name, detail] = legacyInfo(id);
  return name + ' · ' + detail;
}
/* ===== Prestigio (prestige.ts) =====
   Rango de una mejora de prestigio. Valen en cualquier expedición,
   también en el laboratorio y el banco de jefes, como los
   potenciadores eternos. */
export function mark(id: string) {
  return (benchMarks() || META.prestige.marks)[id] || 0;
}
/* Las de inicio se aplican aquí, al final de configureKit (al
   continuar una partida guardada, applyRunSave pone lo guardado, que
   ya las incluía). El resto actúa donde ocurre: daño (prestigeDamage,
   desde hurt), críticos (rogueHit), chatarra (takeScrap), luz
   (tickRogue y lampRadius), powerups al empezar oleada (rogueBegin),
   esquiva (dash) y Fénix (secondWick). */
function applyPrestige() {
  const p = G.p;
  p.max += 20 * mark('vida');
  p.hp = p.max;
  p.rate *= Math.pow(0.9, mark('cadencia'));
  p.shots += mark('canon');
  p.crit += 0.06 * mark('critico');
  p.pierce += mark('perfora');
  p.twin += mark('gemelo');
  if (mark('sierras')) p.saw = 1;
  p.storm += mark('tormenta');
  p.gren += mark('granada');
  p.boom += mark('cadaver');
  p.arm *= Math.pow(0.92, mark('blindaje'));
  p.vamp += mark('vampiro');
  p.regen += 0.5 * mark('regen');
  p.sp *= 1 + 0.05 * mark('esquiva');
  p.dur *= Math.pow(1.25, mark('alquimia'));
  p.luck += 0.05 * mark('suerte');
  G.runR.scrap += 20 * mark('fondos');
}
/* Multiplicador de todo tu daño en la expedición: Mano dura siempre y
   Cazajefes contra los jefes. Lo aplica hurt() (classic.ts). */
export function prestigeDamage(z: Zombie) {
  return (1 + 0.15 * mark('fuerza')) * (z.boss ? 1 + 0.25 * mark('jefes') : 1);
}
/* Se ofrecen al ir a elegir kit una vez; «Elegir más tarde» no insiste. */
let pickLater = false;
/* Lo que ganó la última expedición, para el resumen del final. */
let lastGain = { xp: 0, from: 0, to: 0 };
function addPrestige(cleared: number) {
  const pr = META.prestige,
    xp = runXp(cleared, ACT_WAVES),
    from = pr.lvl;
  pr.xp += xp;
  pr.lvl = levelOf(pr.xp);
  pr.pending += pr.lvl - from;
  lastGain = { xp, from, to: pr.lvl };
}
export function prestigeProgress() {
  const pr = META.prestige;
  return pr.xp - xpForLevel(pr.lvl) + '/' + levelNeed(pr.lvl) + ' XP';
}
/* Recuento del final (tally.ts): fichas, experiencia y barra de
   prestigio. Nada en el laboratorio, que ni paga ni da experiencia. */
function endTally(chips: number) {
  if (G.runR.practice) return undefined;
  const g = lastGain;
  return tallyPanel({ chips, bank: META.bank, xp: g.xp, xp0: META.prestige.xp - g.xp });
}
/* Botón para elegir las mejoras pendientes, si las hay. */
function prestigeOption(after: () => void): MenuOption[] {
  const n = META.prestige.pending;
  return n > 0
    ? [
        [
          '✦ Elegir mejora de prestigio · ' + (n > 1 ? n + ' por elegir' : 'Una por elegir'),
          () => prestigeScreen(after),
        ],
      ]
    : [];
}
/* Elegir las mejoras pendientes de una en una. Las tres que se
   ofrecen se guardan en META hasta elegir, así salir y volver no da
   otra tirada. */
export function prestigeScreen(after: () => void) {
  const pr = META.prestige;
  if (pr.pending > 0 && !pr.offer.length) {
    pr.offer = rollMarks(R, pr.marks);
    // Todo al máximo: no queda nada que ofrecer.
    if (!pr.offer.length) pr.pending = 0;
    saveR();
  }
  if (pr.pending <= 0) {
    after();
    return;
  }
  screen(
    'Prestigio ' + pr.lvl,
    'Elige una mejora permanente: vale para todas tus expediciones, también en el laboratorio y el banco de jefes.' +
      (pr.pending > 1 ? ' Te quedan ' + pr.pending + ' por elegir.' : ''),
    [
      ...pr.offer.map((id): MenuOption => {
        const m = markInfo(id)!,
          r = mark(id);
        return [
          m.name + ' · ' + m.detail + ' · Rango ' + pips(r, m.max),
          () => {
            pr.marks[id] = r + 1;
            pr.pending--;
            pr.offer = [];
            saveR();
            prestigeScreen(after);
          },
        ];
      }),
      ['Elegir más tarde', after, 'aux'],
    ],
  );
}
/* Tus mejoras de prestigio, desde el inicio. */
export function prestigeView(back: () => void = home) {
  G.state = 'menu';
  const pr = META.prestige,
    owned = MARKS.filter((m) => mark(m.id));
  screen(
    'Prestigio ' + pr.lvl,
    'Cada expedición da experiencia por cada oleada superada (más cuanto más lejos) y un extra por cada jefe. Cada nivel, una mejora permanente a elegir entre tres. Al siguiente nivel: ' +
      prestigeProgress() +
      '.\n\n' +
      (owned.length
        ? owned.map((m) => m.name + ' ' + pips(mark(m.id), markMax(m.id)) + ': ' + m.detail).join('\n')
        : 'Aún no tienes mejoras: cae, aprende y vuelve más fuerte.'),
    [...prestigeOption(() => prestigeView(back)), ['Volver', back, 'aux']],
  );
}
export function permScreen(back: () => void = home) {
  G.state = 'menu';
  screen(
    'Potenciadores eternos',
    'Fichas: ' +
      META.bank +
      '. Se compran una vez y valen para todas tus expediciones, también en el laboratorio. Las Noches suben el reto cuando ya eres fuerte.',
    [
      ...PERMS.map((p): MenuOption => {
        const r = perm(p.id),
          cost = permCost(p.id, r);
        return [
          p.name +
            ' · ' +
            (cost === null ? 'Al máximo' : cost + ' fichas') +
            ' · ' +
            p.detail +
            ' · Rango ' +
            pips(r, permMax(p.id)),
          () => {
            if (cost === null || META.bank < cost) return;
            META.bank -= cost;
            META.perm[p.id] = r + 1;
            saveR();
            permScreen(back);
          },
        ];
      }),
      ['Volver', back, 'aux'],
    ],
  );
  PERMS.forEach((p, i) => {
    const cost = permCost(p.id, perm(p.id));
    addLock(i, cost === null || META.bank < cost);
  });
}
export function classicMenu() {
  G.state = 'menu';
  screen(
    'Variantes clásicas',
    'El juego original, como variantes: la campaña de fusibles de seis oleadas, el modo sin final y el banco de pruebas del apagón y el asedio.',
    [
      ['Variante · Campaña de fusibles', () => start('mission')],
      ['Variante · Oleadas sin final', () => start('endless'), 'aux'],
      ['Banco de pruebas · oleadas 3 y 6', trialMenu, 'aux'],
      ['Tienda clásica', shop, 'aux'],
      ['Volver al inicio', home, 'aux'],
    ],
  );
}
export function addLock(i: number, disabled: boolean) {
  const b = menu.querySelectorAll('button')[i];
  if (b && disabled) b.disabled = true;
}
export function pickKit(practice: boolean) {
  // Mejoras de prestigio sin elegir: primero eso (se puede dejar para luego).
  if (!practice && META.prestige.pending > 0 && !pickLater) {
    pickLater = true;
    prestigeScreen(() => pickKit(practice));
    return;
  }
  pickLater = false;
  G.state = 'menu';
  G.p = undefined;
  hud.innerHTML = '';
  G.lastHUD = '';
  G.lamp = null;
  G.runR = null;
  const keys = Object.keys(KITS) as KitId[],
    choices: MenuOption[] = keys.map((k) => {
      const o = KITS[k],
        locked = !practice && !META.opened[k];
      return [
        o.name + ' · ' + o.line + (locked ? ' 🔒 Desbloquear por ' + o.fee + ' fichas' : ''),
        () => {
          if (locked) {
            if (META.bank < o.fee) return;
            META.bank -= o.fee;
            META.opened[k] = true;
            saveR();
            pickKit(false);
            return;
          }
          start('rogue', 0, k, practice, G.diffSel, undefined, practice ? 0 : G.nightSel);
        },
        // Tarjeta con el icono y el color del kit (style.css).
        'kit k-' + k,
      ];
    });
  screen(
    practice ? 'Laboratorio' : 'Elige tu kit',
    practice
      ? 'Los cuatro kits están disponibles con una evolución y 22 de chatarra. No se ganan fichas; tus potenciadores eternos también cuentan.'
      : 'Fichas: ' +
          META.bank +
          ' · Récord: ' +
          META.best +
          '/' +
          CAMPAIGN_WAVES +
          '. Las fichas desbloquean kits y potenciadores eternos (desde el inicio). ' +
          (META.legacy
            ? 'Legado: ' + legacyLabel(META.legacy).replace(' · ', ' (') + '), se gasta ahora. '
            : '') +
          (G.diffSel === 'pesadilla'
            ? 'Pesadilla: más cuerpos, más daño, +50% de fichas.'
            : 'Normal ya aprieta; Pesadilla paga +50% de fichas.'),
    [
      ...choices,
      [
        'Dificultad · ' +
          (G.diffSel === 'pesadilla' ? 'PESADILLA, +50% fichas' : 'Normal') +
          ' · toca para cambiar',
        () => {
          G.diffSel = G.diffSel === 'pesadilla' ? 'normal' : 'pesadilla';
          pickKit(practice);
        },
        'aux',
      ],
      ...(!practice && META.nights > 0
        ? [
            [
              (G.nightSel
                ? '🌙 Noche ' +
                  G.nightSel +
                  ' · +' +
                  G.nightSel * 20 +
                  '% fichas · ' +
                  nightRules(G.nightSel).join(', ')
                : 'Sin noche · Noches desbloqueadas: ' + META.nights) + ' — tocar para cambiar',
              () => {
                G.nightSel = (Math.min(G.nightSel, META.nights) + 1) % (META.nights + 1);
                pickKit(practice);
              },
              'aux',
            ] as MenuOption,
          ]
        : []),
      ['Volver al inicio', home, 'aux'],
    ],
  );
  keys.forEach((k, i) => addLock(i, !practice && !META.opened[k] && META.bank < KITS[k].fee));
}
export function evolutionList(): [string, string, string][] {
  if (G.runR.kit === 'marks')
    return [
      ['chain', 'Reacción en cadena', 'Las explosiones marcan al siguiente grupo antes de dañarlo.'],
      ['volatile', 'Metralla', 'Los marcados detonan más fuerte y dejan metralla que atraviesa la horda.'],
    ];
  if (G.runR.kit === 'coil')
    return [
      [
        'loop',
        'Bucle de retorno',
        'Cada baja de una descarga recarga la bobina y acorta la siguiente esquiva.',
      ],
      ['fork', 'Arco bifurcado', 'La descarga salta a objetivos fuera del círculo de la farola.'],
    ];
  if (G.runR.kit === 'keeper')
    return [
      ['burn', 'Luz que quema', 'Los zombis dentro del círculo de luz arden poco a poco.'],
      ['halo', 'Halo de amanecer', 'El círculo crece aún más y las esquivas perfectas alimentan el doble.'],
    ];
  return [
    [
      'recycle',
      'Reciclaje bélico',
      'Cada recogida dispara metralla y acelera el dron durante la sobrecarga.',
    ],
    ['swarmDrone', 'Doble dron', 'Dos drones barren lados opuestos y la sobrecarga dura más.'],
  ];
}
export const COMMON: Upgrade[] = [
  ['dmg', 'Munición pesada', '+4 daño', 11, 3, () => (G.p.dmg += 4)],
  ['cad', 'Alimentación rápida', 'Disparas más rápido', 13, 3, () => (G.p.rate *= 0.87)],
  ['dash', 'Botas de impulso', 'Esquivas con más frecuencia', 11, 2, () => {}],
  [
    'hp',
    'Blindaje de calle',
    '+16 vida máxima, recuperas 25',
    13,
    2,
    () => {
      G.p.max += 16;
      G.p.hp = Math.min(G.p.max, G.p.hp + 25);
    },
  ],
  ['pierce', 'Munición perforante', 'Atraviesas un enemigo más', 14, 2, () => G.p.pierce++],
  ['barrel', 'Segundo cañón', 'Un proyectil extra por ataque', 28, 2, () => G.p.shots++],
  // Mejoras que juegan con la luz, la chatarra y la esquiva: el efecto
  // vive donde ocurre (rogueHit, takeScrap, rogueDash, tickRogue, el
  // disparo de loop.ts y los rebotes de las balas), no en apply.
  ['contra', 'Contraluz', '+12% de daño a los zombis dentro de la luz', 12, 3, () => {}],
  ['cat', 'Ojos de gato', 'Fuera de la luz disparas un 8% más rápido', 12, 3, () => {}],
  ['hot', 'Chatarra al rojo', 'Cada recogida da +4% de daño 4 s, hasta ×5', 13, 2, () => {}],
  ['spare', 'Mecha de repuesto', 'Cada chatarra da un 3% más de luz', 10, 2, () => {}],
  ['reflex', 'Reflejos', 'Esquiva perfecta: +1 ⚙ y algo más de invulnerabilidad', 11, 2, () => {}],
  ['rebound', 'Rebote', 'Tus balas rebotan en cajas y rocas', 12, 2, () => {}],
  ['pact', 'Pacto de sombra', '+35% de daño, pero la farola drena un 25% más', 16, 1, () => {}],
];
export const SPECIAL: Record<KitId, Upgrade[]> = {
  marks: [
    ['crit', 'Punto débil', '+9% crítico', 9, 3, () => (G.p.crit += 0.09)],
    ['blast', 'Mecha larga', 'Mayor radio y daño de explosión', 14, 3, () => {}],
  ],
  coil: [
    ['wire', 'Condensador', '+10 carga por esquiva', 9, 3, () => {}],
    ['field', 'Bobinado ancho', '+18 al radio de descarga y más daño', 14, 3, () => {}],
  ],
  drone: [
    ['range', 'Antena de rapiña', 'Mayor alcance de recogida', 9, 3, () => {}],
    ['motor', 'Rotor rápido', 'Dron más rápido y preciso', 14, 3, () => {}],
  ],
  keeper: [
    ['wick', 'Mecha larga', '+7% al radio de luz por rango', 9, 3, () => {}],
    ['oil', 'Aceite bendito', 'Esquivas perfectas y luz que quema más potentes', 14, 3, () => {}],
  ],
};
/* Chatarra al renunciar a la evolución de un contrato (o si ya no
   quedan evoluciones): el texto del botón sale de aquí para no
   volver a prometer una cantidad y pagar otra. */
export const EVO_SWAP_SCRAP = 16;
export function evolveCost() {
  return 38 + Object.keys(G.runR.ev).length * 12;
}
export function evolutionShop(free: boolean = false) {
  G.state = 'evoMenu';
  const entries = evolutionList().filter(([key]) => !G.runR.ev[key]),
    cost = evolveCost();
  if (!entries.length) {
    if (free) G.runR.scrap += EVO_SWAP_SCRAP;
    workbench();
    return;
  }
  if (free) storeRun('evo');
  screen(
    'Evolución',
    free
      ? 'Contrato completado. Elige cómo evoluciona tu kit a partir de ahora.'
      : 'Chatarra: ' + G.runR.scrap + ' · Esta evolución cuesta ' + cost + '.',
    [
      ...entries.map(([key, name, detail]): MenuOption => [
        name + ' · ' + detail,
        () => {
          if (!free && G.runR.scrap < cost) return;
          if (!free) {
            G.runR.scrap -= cost;
            G.runR.invest += cost;
          }
          G.runR.ev[key] = true;
          workbench();
        },
      ]),
      [
        free ? 'Cambiar premio por ' + EVO_SWAP_SCRAP + ' de chatarra' : 'Volver al taller',
        () => {
          if (free) G.runR.scrap += EVO_SWAP_SCRAP;
          workbench();
        },
        'aux',
      ],
    ],
  );
  if (!free) entries.forEach((_, i) => addLock(i, G.runR.scrap < cost));
}
/* Taller aleatorio: las dos mejoras del kit siempre están; las
   comunes salen al azar, SHOP_OFFERS por visita, entre las que no
   están al máximo. La reservada se mantiene y volver a tirar evita
   repetir las que ya había mientras queden otras. La tirada se guarda
   con la partida, así que recargar no da ofertas nuevas gratis.
   Cada tirada trae al menos una mejora base (CORE_UPGRADES) mientras
   quede alguna por debajo del máximo. */
export const SHOP_OFFERS = 3;
/* Mejoras base: daño, cadencia, segundo cañón y vida. La vida de los
   zombis casi se triplica de la oleada 1 a la 12 y, con 13 comunes en
   el bombo, cada una de estas salía en ~1 de cada 4 visitas: muchas
   partidas llegaban al Capataz sin daño. */
export const CORE_UPGRADES = ['dmg', 'cad', 'barrel', 'hp'];
export function rollOffers(
  pool: string[],
  keep: string | null,
  avoid: string[],
  n = SHOP_OFFERS,
  rand = R,
  core = CORE_UPGRADES,
) {
  const out = keep && pool.includes(keep) ? [keep] : [];
  if (out.length < n && !out.some((k) => core.includes(k))) {
    // La base garantizada también prefiere una que no estuviera ya en
    // la tirada anterior; si todas lo estaban, repite antes que faltar.
    const cores = pool.filter((k) => core.includes(k) && !out.includes(k)),
      fresh = cores.filter((k) => !avoid.includes(k)),
      from = fresh.length ? fresh : cores;
    if (from.length) out.push(from[(rand() * from.length) | 0]);
  }
  const fresh = pool.filter((k) => !out.includes(k) && !avoid.includes(k)),
    seen = pool.filter((k) => !out.includes(k) && avoid.includes(k));
  for (const list of [fresh, seen])
    while (out.length < n && list.length) out.push(list.splice((rand() * list.length) | 0, 1)[0]);
  return out;
}
export function rerollCost() {
  const rolls = G.runR.shop.rolls;
  if (rolls === 0 && perm('eye')) return 0;
  return Math.max(0, 3 + rolls * 2 - (legacy() === 'deal' ? 2 : 0));
}
function commonPool() {
  return COMMON.filter(([key, , , , max]) => rank(key) < max).map(([key]) => key);
}
function reserveMenu() {
  const shop = G.runR.shop,
    pool = commonPool();
  screen(
    'Reservar mejora',
    'La mejora reservada sigue en el taller la próxima vez, aunque vuelvas a tirar. Solo puedes reservar una.',
    [
      ...shop.offers
        .filter((k) => pool.includes(k))
        .map((k): MenuOption => {
          const [, name, detail] = COMMON.find((u) => u[0] === k)!;
          return [
            (shop.keep === k ? '📌 ' : '') + name + ' · ' + (shop.keep === k ? 'Reservada' : detail),
            () => {
              shop.keep = k;
              workbench();
            },
          ];
        }),
      ...(shop.keep
        ? [
            [
              'Quitar la reserva',
              () => {
                shop.keep = null;
                workbench();
              },
              'aux',
            ] as MenuOption,
          ]
        : []),
      ['Volver al taller', workbench, 'aux'],
    ],
  );
}
/* Rango de una mejora en pastillas: ●●○ = 2 de 3. */
export function pips(n: number, max: number) {
  return '●'.repeat(Math.min(n, max)) + '○'.repeat(Math.max(0, max - n));
}
export function workbench() {
  G.state = 'work';
  const q = G.runR,
    shop = (q.shop ??= { wave: 0, offers: [], rolls: 0, keep: null });
  // Visita nueva tras una oleada: tirada nueva de ofertas comunes.
  if (shop.wave !== G.wave) {
    shop.wave = G.wave;
    shop.rolls = 0;
    shop.offers = rollOffers(commonPool(), shop.keep, [], shopOffers());
  }
  // Punto de guardado de la expedición: se llama al llegar al taller
  // y tras cada compra, así lo comprado tampoco se pierde.
  storeRun('work');
  const kit = SPECIAL[q.kit].filter(([key, , , , max]) => rank(key) < max),
    common = shop.offers
      .map((k) => COMMON.find((u) => u[0] === k))
      .filter((u): u is Upgrade => !!u && rank(u[0]) < u[4]);
  const offers = [...kit, ...common];
  const canEvolve = evolutionList().some(([k]) => !G.runR.ev[k]);
  const reroll = rerollCost(),
    canReroll = commonPool().some((k) => k !== shop.keep);
  const labels: [string, () => void, number][] = offers.map(([key, name, detail, base, max, apply]) => {
    const cost = base + rank(key) * 6;
    return [
      (shop.keep === key ? '📌 ' : '') +
        name +
        ' · ' +
        cost +
        ' ⚙ · ' +
        detail +
        ' · Rango ' +
        pips(rank(key), max),
      () => {
        if (G.runR.scrap < cost || rank(key) >= max) return;
        G.runR.scrap -= cost;
        G.runR.invest += cost;
        G.runR.lvl[key] = rank(key) + 1;
        apply();
        workbench();
      },
      cost,
    ];
  });
  const decide = mustDecide(),
    nextTitle = q.bench
      ? 'Luchar contra ' + BOSS_NAMES[q.bench - 1].replace(/^El /, 'el ') + ' · Oleada ' + (G.wave + 1)
      : decide
        ? 'Decidir si extraer'
        : contractsAt(G.wave + 1)
          ? 'Elegir contrato'
          : 'Seguir · Oleada ' + (G.wave + 1);
  screen(
    q.bench ? 'Banco de jefes' : 'Taller de campaña',
    q.bench
      ? 'Llevas el equipo de una partida a estas alturas (lo ves en la pausa). Chatarra que sobra: ' +
          q.scrap +
          ' · Vida ' +
          Math.ceil(G.p.hp) +
          '/' +
          G.p.max +
          '.'
      : 'Chatarra: ' +
          G.runR.scrap +
          ' · Fichas en juego: ' +
          stakeNow() +
          (G.runR.onward ? ' (la mitad del botín: seguiste tras un jefe)' : '') +
          ' · Vida ' +
          Math.ceil(G.p.hp) +
          '/' +
          G.p.max +
          '. Puedes comprar varias mejoras o ahorrar para evolucionar.' +
          (G.wave === 1
            ? ' La evolución cuesta ' + evolveCost() + ' ⚙: aún no llegas, tú decides si guardas.'
            : ''),
    [
      [nextTitle, () => (decide ? extractMenu() : advanceRogue())] as MenuOption,
      ...(canEvolve
        ? [['Ver evoluciones · ' + evolveCost() + ' ⚙', () => evolutionShop(false)] as MenuOption]
        : []),
      ...labels.map(([l, f]): MenuOption => [l, f]),
      ...(canReroll
        ? [
            [
              'Volver a tirar · ' + reroll + ' ⚙ · Mejoras comunes nuevas; la reservada se queda',
              () => {
                if (q.scrap < reroll) return;
                q.scrap -= reroll;
                q.invest += reroll;
                shop.rolls++;
                shop.offers = rollOffers(commonPool(), shop.keep, shop.offers, shopOffers());
                workbench();
              },
            ] as MenuOption,
          ]
        : []),
      ...(common.length
        ? [
            [
              'Reservar una mejora · ' +
                (shop.keep && common.some((u) => u[0] === shop.keep)
                  ? 'Reservada: ' + COMMON.find((u) => u[0] === shop.keep)![1]
                  : 'Sigue en el taller aunque vuelvas a tirar'),
              reserveMenu,
              'aux',
            ] as MenuOption,
          ]
        : []),
      [q.bench ? 'Salir al inicio' : 'Guardar y salir al inicio', home, 'aux'],
    ],
  );
  const first = canEvolve ? 2 : 1;
  labels.forEach((x, i) => addLock(i + first, q.scrap < x[2]));
  if (canReroll) addLock(first + labels.length, q.scrap < reroll);
}
export function advanceRogue() {
  const offers = contractsAt(G.wave + 1);
  if (!offers) {
    G.runR.active = null;
    next();
    return;
  }
  G.state = 'contract';
  screen('Firma si te atreves', 'Oleada ' + (G.wave + 1) + '. Elige qué complicación le conviene a tu kit.', [
    ...offers.map(([id, label, detail]): MenuOption => [
      label + ' · ' + contractDetail(id, detail, G.wave + 1),
      () => {
        G.runR.active = id;
        next();
      },
    ]),
    ['Volver al taller', workbench],
  ]);
}
export function rogueCount() {
  return G.runR.waveSize;
}
/* Balance de duración: oleadas que dan tiempo a recoger chatarra,
   mantener la luz y decidir. En el acto 1 crecen 4 cuerpos por
   oleada (24 en la 1, 60 en la 10); después solo 1,5, porque las
   mejoras tienen techo y la presión de los actos 2 y 3 viene de sus
   jefes y de la vida. Las dos primeras oleadas de un acto nuevo son
   un respiro (×0,8 y ×0,9). Duración estimada de spawn: ~45 s en la
   1 y ~70 s al final de cada acto. */
export function waveSizeFor(wave: number, active: string | null, diff: string) {
  if (active === 'siege') return 36;
  const base = 20 + Math.min(wave, ACT_WAVES) * 4 + Math.max(0, wave - ACT_WAVES) * 1.5;
  return (
    Math.round(base * actRespite(wave)) +
    (active === 'swarm' ? 16 : active === 'quick' ? 8 : 0) +
    (diff === 'pesadilla' ? 6 : 0)
  );
}
export function actRespite(wave: number) {
  if (wave <= ACT_WAVES) return 1;
  const k = actWave(wave);
  return k === 1 ? 0.8 : k === 2 ? 0.9 : 1;
}
/* Ritmo de entrada: baja hasta un suelo que es algo menor en cada acto. */
const SPAWN_FLOOR = [0.95, 0.88, 0.8];
export function spawnInterval(wave: number, active: string | null, diff: string) {
  const base =
    Math.max(SPAWN_FLOOR[actOf(wave) - 1], 1.75 - wave * 0.055) -
    (active === 'swarm' ? 0.25 : active === 'quick' ? 0.15 : 0);
  return base * (diff === 'pesadilla' ? 0.9 : 1);
}
export function rogueBegin() {
  const q = G.runR;
  // En el banco de jefes el jefe sale con el primer cuerpo de la oleada
  // (rogueEnemy lo saca al quedar 9), seguido de su escolta. Las
  // tandas por los flancos de una oleada de jefe llegan antes que él,
  // así que en el banco no hay.
  const benchBoss = q.bench && bossWave(G.wave);
  q.waveSize = benchBoss
    ? BENCH_ESCORT + 1
    : Math.round(waveSizeFor(G.wave, q.active, q.diff) * nightHorde());
  q.bursts = benchBoss
    ? []
    : [Math.ceil(q.waveSize * 0.75), Math.ceil(q.waveSize * 0.5), Math.ceil(q.waveSize * 0.25)];
  q.bossDone = false;
  clearBossFx();
  G.lamp.energy = Math.max(G.lamp.energy, 80 + 5 * perm('thick'));
  // Se salió a media oleada (markLeft en runsave.ts): la oleada repetida
  // empieza con la luz que había entonces, si era menos.
  if (q.left) {
    G.lamp.energy = Math.max(lightFloor(), Math.min(G.lamp.energy, q.left.lamp));
    q.left = null;
  }
  q.debt = [];
  q.acid = 1.1;
  q.drops = [];
  q.rings = [];
  q.arcs = [];
  q.motes = [];
  q.heat = 0;
  q.heatT = 0;
  // Arsenal (prestigio): la oleada empieza con powerups al azar, de los
  // que duran (la bomba, el botiquín y la onda no harían nada aún).
  for (let i = 0; i < mark('arsenal'); i++) {
    const kinds = pool().filter((k) => k !== 'bomba' && k !== 'vida' && k !== 'empuje');
    take(kinds[(R() * kinds.length) | 0]);
  }
  const label = contractsAt(G.wave)?.find((c) => c[0] === q.active)?.[1];
  if (label) G.fx.msg = { t: 2.2, n: label, col: '#ffb980' };
  if (actWave(G.wave) === 8) {
    q.caravan = { x: -56, y: G.H * 0.72, hp: 300, max: 300, speed: Math.max(18, G.W / 48), dropT: 3, hit: 0 };
    q.caravanRewarded = false;
    G.fx.msg = { t: 2.6, n: '¡Caravana de chatarra!', col: '#ffe08a' };
    hint(
      'caravan',
      'Caravana de chatarra',
      'Un carrito cruza la arena soltando chatarra y los zombis lo atacan. Si cruza o sobrevive la oleada, premio de chatarra y fichas.',
    );
  }
  // El banco de bombas trae la elegida; el de jefes, ninguna.
  const tier = q.drill ? q.drill.tier : bombTier(G.wave);
  if (tier >= 0 && !q.bench) {
    const at = bombSpot();
    q.bomb = spawnBomb(at.x, at.y, q.diff, tier, q.puzzles || [], q.drill?.puzzle || undefined);
    q.puzzles = [...(q.puzzles || []), q.bomb.puzzle];
    const cut = nightBombCut();
    if (cut) q.bomb.t = q.bomb.total = q.bomb.total - cut;
    G.fx.msg =
      q.bomb.puzzle === 'flash'
        ? { t: 2.2, n: '💡 ¡La farola va a parpadear el orden! Mírala', col: '#ffe08a' }
        : { t: 2.6, n: '💣 ¡Hay una bomba junto a la farola!', col: '#ff9c76' };
    // La primera vez, la bomba y su enigma en un solo aviso; después,
    // solo el enigma nuevo.
    const [name, how] = PUZZLE_INFO[q.bomb.puzzle];
    if (!G.taught.has('bomb')) learn('bomb-' + q.bomb.puzzle);
    hint(
      'bomb',
      'La bomba · ' + name,
      'Alguien ha dejado una bomba junto a la farola y el reloj ya corre: no se pausa nunca, ni siquiera mientras la desactivas. Acércate para abrir el panel. ' +
        how +
        ' Un cable equivocado quita ' +
        BOMB_ERROR_PENALTY +
        ' s. Los zombis seguirán viniendo: si se acercan, sal a luchar con el botón del panel y vuelve cuando despejes la zona; tu progreso se guarda. Desactivarla paga chatarra, fichas y luz al máximo. La oleada no termina hasta desactivarla o que explote. Si explota, dolerá, pero la partida sigue.',
    );
    hint('bomb-' + q.bomb.puzzle, 'Bomba · ' + name, how);
  }
  if (bossWave(G.wave)) G.fx.msg = { t: 2, n: BOSS_NAMES[actOf(G.wave) - 1], col: '#ff9c76' };
}
/* En el asedio, los zombis que no van a por el poste son relleno: con
   la vida de una oleada normal tapaban a los zapadores y el poste caía
   siempre sin prestigio (0 de 6 en el simulador del asedio; con ×0,6,
   2 de 6, y con 5 mejoras de prestigio, casi siempre aguanta). */
const SIEGE_FODDER = 0.6;
/* Vida de expedición: una base que sube con la oleada (41 en la 1,
   106 en la 10, 166 en la 20 y 226 en la 30) por la amenaza (threat,
   campaign.ts). Con la curva de TUNE queda en ~170 en la 6, ~435 en
   la 10, ~2.300 en la 20 y ~8.200 en la 30: sin prestigio no se pasa
   del primer acto; con mucho, el daño lo compensa de sobra. */
export function zombieHpFor(wave: number, diff: string = 'normal', active: string | null = null) {
  const base = 34 + Math.min(wave, ACT_WAVES) * 7.2 + Math.max(0, wave - ACT_WAVES) * 6;
  return (
    base *
    threat(wave) *
    (active === 'swarm' ? 0.73 : active === 'siege' ? SIEGE_FODDER : 1) *
    (diff === 'pesadilla' ? 1.22 : 1)
  );
}
export function rogueEnemy(z: Zombie) {
  const q = G.runR,
    r = R();
  if (z.sapper) {
    // Los zapadores del asedio siguen la amenaza desde el primero (oleada
    // 6): el de la calle es el de siempre y los de los actos 2 y 3
    // crecen con los demás zombis.
    z.hp = (105 + (z.push || 0) * 24) * (threat(Math.max(6, G.wave)) / threat(6)) * diffF() * nightHp();
    z.sp = 82 + (z.push || 0) * 7;
    z.max = z.hp;
    return;
  }
  z.hp = zombieHpFor(G.wave, q.diff, q.active);
  z.sp = (56 + Math.min(60, G.wave * 5) + r * 14) * (q.diff === 'pesadilla' ? 1.08 : 1);
  const dimmerFrom = dimmerWave();
  if (q.active === 'quick' && !(G.wave >= dimmerFrom && r >= 0.72 && r < 0.82)) {
    z.r = 11;
    z.hp *= 0.68;
    z.sp *= 1.38;
    z.kind = 'fast';
    z.shirt = '#96814a';
  } else if (G.wave >= dimmerFrom && q.active !== 'siege' && r >= 0.72 && r < 0.82) {
    z.r = 15;
    z.hp *= 1.18;
    z.sp *= 0.82;
    z.kind = 'dimmer';
    z.col = '#5f6fb8';
    z.shirt = '#232946';
  } else if (G.wave >= 3 && r < 0.28) {
    z.r = 11;
    z.hp *= 0.68;
    z.sp *= 1.38;
    z.kind = 'fast';
    z.shirt = '#96814a';
  } else if (G.wave >= 5 && r > 0.84) {
    z.r = 19;
    z.hp *= 1.65;
    z.sp *= 0.72;
    z.kind = 'brute';
  }
  if (bossWave(G.wave) && !q.bossDone && G.left <= 9) {
    q.bossDone = true;
    spawnBoss(z, actOf(G.wave));
  }
  z.hp *= nightHp();
  z.max = z.hp;
}
/* El jefe del acto sustituye a uno de los últimos zombis de su oleada.
   El Capataz (acto 1) pasó de la oleada 12 a la 10: su vida baja en
   la misma proporción que la de los zombis (1080 -> 960). */
export const BOSS_HP = [3300, 21500, 50000];
export function spawnBoss(z: Zombie, act: number) {
  Object.assign(z, {
    boss: act,
    kind: 'boss',
    r: 35,
    hp: BOSS_HP[act - 1] * TUNE.boss[act - 1] * diffF(),
    sp: 72,
    col: '#e45b52',
  });
  z.sapper = false;
  // El Jardinero y el Devorador tienen patrón y dibujo propios (bosses.ts).
  if (act >= 2) initActBoss(z, act);
  // El Devorador se presenta con su cartel, no con el mensaje.
  if (act < 3) G.fx.msg = { t: 2.2, n: BOSS_NAMES[act - 1].toUpperCase(), col: '#ff5d4d' };
  G.shake = Math.max(G.shake, 10);
  G.fx.stop = Math.max(G.fx.stop || 0, 0.12);
  sfx('bossArrive');
  sting('boss');
}
export function caravanReward(crossed: boolean) {
  return crossed ? { scrap: 12, fichas: 1 } : { scrap: 8, fichas: 1 };
}
export function payCaravan(crossed: boolean) {
  const q = G.runR;
  if (q.caravanRewarded) return;
  q.caravanRewarded = true;
  const reward = caravanReward(crossed);
  q.scrap += reward.scrap;
  q.earned += reward.fichas;
  G.fx.msg = {
    t: 2.4,
    n: (crossed ? '¡La caravana ha cruzado!' : 'Caravana a salvo') + ' +' + reward.scrap + ' ⚙ · +1 ficha',
    col: '#ffe08a',
  };
  sfx('caravanSafe');
}
export function rogueClear() {
  const q = G.runR,
    active = q.active;
  if (q.bench) {
    benchEnd(true);
    return;
  }
  if (q.drill) {
    drillEnd();
    return;
  }
  q.scrap += Math.floor(q.drops.reduce((sum, d) => sum + d.val, 0) * 0.15) + 1 + Math.floor(G.wave / 6);
  q.drops = [];
  q.contracts += active ? 1 : 0;
  q.active = null;
  q.cleared = G.wave;
  if (q.caravan && q.caravan.hp > 0) payCaravan(false);
  q.caravan = null;
  q.bomb = null;
  hideBombPanel();
  // Fichas de la oleada: 1, 2 en las de contrato y +4 por tumbar al jefe.
  q.earned += actWave(G.wave) % 3 === 0 ? 2 : 1;
  if (bossWave(G.wave)) q.earned += 4;
  if (G.wave >= CAMPAIGN_WAVES) {
    roguePayout('win');
    return;
  }
  G.p.hp = Math.min(G.p.max, G.p.hp + 7);
  if (active === 'blackout' || active === 'siege' || active === 'acid') {
    evolutionShop(true);
    return;
  }
  if (active === 'swarm' || active === 'quick') q.scrap += contractScrap(G.wave);
  workbench();
}
/* Tras tumbar al jefe del acto 1 o 2: cobrar ya o seguir al acto
   siguiente. Seguir sube el multiplicador del botín (ACT_PAYOUT), pero
   desde entonces caer cobra solo la mitad (ONWARD_LOSS). */
export function extractMenu() {
  G.state = 'bank';
  const q = G.runR,
    act = actOf(G.wave),
    safe = extractValue(),
    already = q.onward > 0,
    nextAct = ACT_NAMES[act].toLowerCase(),
    lossPct = Math.round(ONWARD_LOSS * 100),
    // «El Capataz» -> «al Capataz».
    beaten = 'Has tumbado ' + BOSS_NAMES[act - 1].replace(/^El /, 'al ') + ' y la salida está libre.';
  const onward = (): MenuOption => [
    'Seguir hacia ' + nextAct + ' · Oleada ' + (G.wave + 1),
    () => {
      q.onward = G.wave;
      G.p.hp = Math.min(G.p.max, G.p.hp + 10);
      // Elegido seguir, salir y continuar vuelve al taller ya sin
      // la opción de extraer: la decisión no se deshace.
      storeRun('work');
      advanceRogue();
    },
  ];
  if (q.practice) {
    screen('¿Terminar o seguir?', beaten + ' En el laboratorio no hay fichas en juego.', [
      ['Terminar el laboratorio', () => roguePayout('extract')],
      onward(),
      ['Volver al taller', workbench, 'aux'],
    ]);
    return;
  }
  screen(
    '¿Extraer o seguir?',
    beaten +
      ' Puedes cobrar ' +
      safe +
      ' fichas' +
      (ACT_PAYOUT[act - 1] > 1 ? ' (botín ×' + String(ACT_PAYOUT[act - 1]).replace('.', ',') + ')' : '') +
      ' o seguir hacia ' +
      nextAct +
      '. Al final del acto ' +
      (act + 1) +
      ' el botín valdrá ×' +
      String(ACT_PAYOUT[act]).replace('.', ',') +
      '. ' +
      (already
        ? 'Si caes, sigues cobrando solo el ' + lossPct + ' %.'
        : 'Si sigues y caes, cobrarás solo el ' + lossPct + ' % de lo que lleves.'),
    [
      ['Extraer · ' + safe + ' fichas', () => roguePayout('extract')],
      onward(),
      ['Volver al taller', workbench, 'aux'],
    ],
  );
}
export function payRogue(amount: number, won: boolean) {
  dropRun();
  if (G.runR.paid) return;
  G.runR.paid = true;
  lastGain = { xp: 0, from: 0, to: 0 };
  if (G.runR.practice) return;
  addPrestige(G.runR.cleared);
  META.bank += amount;
  META.best = Math.max(META.best, G.runR.cleared);
  if (won) META.wins++;
  if (won && (G.runR.night || 0) >= META.nights && META.nights < MAX_NIGHT) META.nights++;
  saveR();
}
/* Cobrar el botín: al extraer tras el acto 1 o 2, o al ganar el 3.
   Solo ganar la expedición entera cuenta como victoria (y abre la
   noche siguiente). */
export function roguePayout(kind: 'extract' | 'win') {
  const q = G.runR,
    won = kind === 'win',
    n = extractValue(),
    nightsBefore = META.nights;
  payRogue(n, won);
  if (won) sting('win');
  const opened =
    META.nights > nightsBefore
      ? '\n\n🌙 Has desbloqueado la Noche ' + META.nights + ': ' + NIGHTS[META.nights][1]
      : '';
  G.state = 'royal';
  screen(
    won ? '¡Amanece!' : 'Botín a salvo',
    (won ? 'Has sobrevivido a las ' + CAMPAIGN_WAVES + ' oleadas. ' : '') +
      'Oleada ' +
      q.cleared +
      ' · ' +
      (q.practice ? 'Práctica: sin fichas · ' : '') +
      q.contracts +
      ' contratos · ' +
      q.invest +
      ' chatarra invertida.' +
      opened +
      '\n\n' +
      statsLine(),
    [
      ...prestigeOption(() => runOver(false)),
      ['Nueva expedición', () => pickKit(false)],
      ['Volver al inicio', home],
    ],
    endTally(n),
  );
}
/* Tras elegir las mejoras de prestigio del final de una expedición. */
function runOver(practice: boolean) {
  G.state = 'over';
  screen(
    'Prestigio ' + META.prestige.lvl,
    'Más fuerte para la próxima. Al siguiente nivel: ' + prestigeProgress() + '.',
    [
      [practice ? 'Otra vez al laboratorio' : 'Otra expedición', () => pickKit(practice)],
      ['Ver tus mejoras de prestigio', () => prestigeView(() => runOver(practice)), 'aux'],
      ['Volver al inicio', home],
    ],
  );
}
export function rogueFail() {
  // El banco de jefes no paga ni descarta la expedición guardada.
  if (G.runR.bench) {
    benchEnd(false);
    return;
  }
  if (G.runR.drill) {
    drillEnd();
    return;
  }
  const q = G.runR,
    n = stakeNow();
  payRogue(n, false);
  runEnd(siege() && G.lamp.guard.hp <= 0 ? 'Farola destruida' : 'Expedición terminada', n, [
    'Otra expedición',
    () => pickKit(q.practice),
  ]);
}
/* Dejar la expedición desde la pausa (abandonar, reiniciar o volver
   al inicio) cobra como caer: las fichas de stakeNow() y la
   experiencia de las oleadas superadas. Antes no daba nada, y
   rendirse salía peor que dejarse matar. Los bancos y el laboratorio
   no cobran, como al caer; y si no hay nada que enseñar (ni fichas ni
   experiencia), se va directo a donde se pidió. */
export function rogueQuit(again?: () => void) {
  const q = G.runR,
    next = again || home;
  // Los bancos no tocan la expedición guardada; el laboratorio no
  // cobra, pero abandonarlo o reiniciarlo sí la descarta.
  if (q.bench || q.drill) {
    next();
    return;
  }
  if (q.practice) {
    dropRun();
    next();
    return;
  }
  const n = stakeNow();
  payRogue(n, false);
  if (!n && !lastGain.xp && META.prestige.pending <= 0) {
    next();
    return;
  }
  runEnd('Expedición abandonada', n, again ? ['Empezar de nuevo · ' + KITS[q.kit].name, again] : null);
}
/* Pantalla del final sin victoria: caer o abandonar. */
function runEnd(title: string, n: number, again: MenuOption | null) {
  const q = G.runR;
  G.state = 'over';
  screen(
    title,
    'Oleada ' +
      G.wave +
      ' · ' +
      q.cleared +
      ' superadas' +
      (q.practice
        ? ' · Práctica: sin fichas.'
        : q.onward
          ? '. Seguiste tras un jefe: cobras la mitad.'
          : '.') +
      '\n\n' +
      statsLine(),
    [
      ...prestigeOption(() => runOver(q.practice)),
      ...(again ? [again] : [['Otra expedición', () => pickKit(q.practice)] as MenuOption]),
      ['Volver al inicio', home],
    ],
    endTally(n),
  );
}

export function etaCircle(x0: number, y0: number, r: number, col: string, time: number = 0.52) {
  G.runR.rings.push({ x: x0, y: y0, r, col, t: time, max: time });
  if (G.runR.rings.length > 32) G.runR.rings.shift();
}
export function rogueHit(z: Zombie) {
  const q = G.runR,
    crit = R() < G.p.crit;
  if (crit && q.kit === 'marks') z.mark = true;
  const damage =
    G.p.dmg * (G.fx.furia > 0 ? 3 : 1) * (crit ? 2.45 + 0.25 * mark('critico') : 1) * upgradeDamage(z);
  if (crit) {
    // Hitstop del crítico con enfriamiento: con mucha cadencia y
    // muchos críticos, congelar cada uno daba un juego a trompicones.
    if ((G.fx.scd || 0) <= 0) {
      G.fx.stop = Math.max(G.fx.stop || 0, 0.04);
      G.fx.scd = 0.4;
    }
    G.shake = Math.max(G.shake, 3);
    if (q.motes.length < 25)
      q.motes.push({ x: z.x, y: z.y - 18, t: 0.6, label: '¡' + Math.round(damage) + '!' });
  }
  if (crit && q.kit === 'marks' && q.motes.length < 24)
    q.motes.push({ x: z.x, y: z.y - 15, t: 0.58, label: Math.round(damage) });
  hurt(z, damage, crit);
}
/* Multiplicador de daño de las mejoras del taller: Contraluz dentro
   de la luz, las cargas de Chatarra al rojo y el Pacto de sombra. */
export function upgradeDamage(z: Vec) {
  const q = G.runR,
    contra = rank('contra'),
    hot = rank('hot');
  return (
    (contra && underLamp(z) ? 1 + 0.12 * contra : 1) *
    (hot ? 1 + q.heat * 0.04 * hot : 1) *
    (rank('pact') ? 1.35 : 1)
  );
}
/* Ojos de gato: fuera de la luz el disparo se recarga antes. */
export function fireRateMult() {
  const cat = rank('cat');
  return cat && !underLamp(G.p) ? 1 - 0.08 * cat : 1;
}
export function rogueDash(near: number = 0) {
  const q = G.runR,
    reflex = rank('reflex');
  if (near > 0 && reflex) {
    G.fx.inv += 0.3 * reflex;
    q.scrap += reflex;
    if (q.motes.length < 25)
      q.motes.push({ x: G.p.x, y: G.p.y - 30, t: 0.6, label: '+' + reflex + ' ⚙ reflejos', scrap: true });
  }
  if (q.kit === 'keeper') {
    if (near <= 0) return;
    const gain = (12 + rank('oil') * 4) * (q.ev.halo ? 2 : 1);
    G.lamp.energy = Math.min(100, G.lamp.energy + gain);
    const c = loc();
    etaCircle(c.x, c.y, lampRadius(), '#fff0a6', 0.4);
    if (q.motes.length < 25)
      q.motes.push({ x: c.x, y: c.y - 34, t: 0.7, label: '+' + Math.round(gain) + '% luz', scrap: true });
    return;
  }
  if (q.kit !== 'coil') return;
  q.meter = Math.min(100, q.meter + 43 + rank('wire') * 10);
  const c = loc();
  etaCircle(c.x, c.y, 43, '#a4ffef', 0.34);
  if (q.meter >= 100) discharge();
}
export function keeperBurnDps() {
  return 10 + G.wave * 0.8 + rank('oil') * 3;
}
export function discharge() {
  const q = G.runR;
  if (q.kit !== 'coil') return;
  q.meter = 0;
  G.lamp.energy = Math.min(100, G.lamp.energy + 25);
  const c = loc(),
    rad = Math.min(270, Math.max(145, Math.min(G.VW, G.VH) * 0.39)) + rank('field') * 18;
  const damage = 42 + G.wave * 3 + rank('field') * 10;
  let targets = G.Z.filter((z) => z.hp > 0 && Math.hypot(z.x - c.x, z.y - c.y) < rad);
  if (q.ev.fork)
    targets = targets.concat(
      G.Z.filter((z) => z.hp > 0 && !targets.includes(z))
        .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))
        .slice(0, 5),
    );
  etaCircle(c.x, c.y, rad, '#80ffe5', 0.63);
  const before = targets.filter((z) => z.hp > 0).length;
  for (const z of targets) {
    q.arcs.push({ a: c, b: { x: z.x, y: z.y }, t: 0.24 });
    hurt(z, damage);
  }
  if (q.ev.loop) {
    const killed = before - targets.filter((z) => z.hp > 0).length;
    q.meter = Math.min(72, q.meter + killed * 12);
    G.fx.dcd = Math.max(0.15, G.fx.dcd - killed * 0.35);
  }
  if (targets.length) {
    sfx('discharge');
    G.fx.msg = { t: 0.9, n: 'Descarga · ' + targets.length + ' alcanzados', col: '#9bffed' };
  }
}
export function rogueKill(z: Zombie) {
  const q = G.runR;
  if (!z.drip && (++q.serial % 4 === 0 || z.boss || z.sapper || z.kind === 'dimmer')) {
    // Tumbar al Capataz tras su furia paga más: 16 de chatarra y
    // +1 ficha sobre lo que ya daba la oleada.
    q.drops.push({
      x: Math.max(12, Math.min(G.W - 12, z.x)),
      y: Math.max(13, Math.min(G.H - 13, z.y)),
      val: z.boss ? (z.enraged ? 16 : 12) : z.sapper || z.kind === 'dimmer' ? 3 : 2,
      t0: G.now,
    });
  }
  if ((z.boss || 0) >= 2) actBossDown(z);
  if (z.boss && z.enraged) {
    q.earned += 1;
    if (q.motes.length < 25)
      q.motes.push({
        x: z.x,
        y: z.y - 30,
        t: 0.9,
        label: z.boss === 1 ? '+1 ficha · furia superada' : '+1 ficha · jefe abatido',
        scrap: true,
      });
  }
  if (q.kit === 'coil') {
    q.meter = Math.min(99, q.meter + 3);
    return;
  }
  if (q.kit !== 'marks' || !z.mark) return;
  const r = 62 + rank('blast') * 16 + (q.ev.volatile ? 18 : 0),
    d = (18 + G.wave * 2 + rank('blast') * 7) * (q.ev.volatile ? 1.55 : 1);
  q.chain = (q.chainTime > 0 ? q.chain : 0) + 1;
  q.chainTime = 0.85;
  q.peak = Math.max(q.peak, q.chain);
  const target = G.Z.filter((o) => o.hp > 0 && Math.hypot(z.x - o.x, z.y - o.y) < r);
  etaCircle(z.x, z.y, r, '#ffa06d', 0.5);
  if (q.ev.chain) for (const o of target) o.mark = true;
  for (const o of target) hurt(o, d);
  if (q.ev.volatile) {
    const a = R() * TAU;
    for (let i = 0; i < 5; i++) {
      const k = a + (i * TAU) / 5;
      G.B.push({
        x: z.x,
        y: z.y,
        vx: Math.cos(k) * 460,
        vy: Math.sin(k) * 460,
        n: 2,
        seen: new Set(),
        boom: false,
      });
    }
  }
  if (q.chain === 1 || q.chain % 4 === 0) sfx('chain');
}
export function dronePoints() {
  const q = G.runR,
    a = G.now * 2.35,
    rad = 39 + rank('motor') * 4;
  const o = { x: G.p.x + Math.cos(a) * rad, y: G.p.y + Math.sin(a) * rad };
  return q.ev.swarmDrone ? [o, { x: G.p.x - Math.cos(a) * rad, y: G.p.y - Math.sin(a) * rad }] : [o];
}
export function droneShot(o: Vec, amount: number) {
  const nearest = G.Z.filter(
    (z) =>
      z.hp > 0 &&
      z.x > 0 &&
      z.x < G.W &&
      z.y > 0 &&
      z.y < G.H &&
      Math.hypot(z.x - o.x, z.y - o.y) < (blackout() ? vision() * 0.8 : 230 + rank('motor') * 15),
  ).sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y))[0];
  if (!nearest) return;
  G.runR.arcs.push({ a: o, b: { x: nearest.x, y: nearest.y }, t: 0.15, violet: 1 });
  hurt(nearest, amount);
}
export function takeScrap(d: ScrapDrop) {
  const q = G.runR;
  // Ojo para la chatarra (prestigio): cada recogida vale más.
  q.scrap += d.val + mark('botin');
  G.lamp.energy = Math.min(
    100,
    G.lamp.energy + scrapLightGain(d.val, G.wave) + 3 * rank('spare') + (q.legacy === 'oilcan' ? 3 : 0),
  );
  if (rank('hot')) {
    q.heat = Math.min(5, q.heat + 1);
    q.heatT = 4;
  }
  blood(d.x, d.y, '#ffde8d', 6);
  sfx('scrap');
  if (q.motes.length < 25)
    q.motes.push({ x: d.x, y: d.y - 7, t: 0.53, label: '+' + d.val + ' ⚙', scrap: true });
  if (q.kit === 'drone') {
    q.meter += d.val;
    if (q.ev.recycle) droneShot(dronePoints()[0], 9 + rank('motor') * 3);
    if (q.meter >= 8) {
      q.meter %= 8;
      q.over = Math.max(q.over, q.ev.swarmDrone ? 6 : 4.2);
      G.fx.msg = { t: 1, n: '¡Dron en sobrecarga!', col: '#e4aeff' };
      sfx('droneOver');
    }
  }
}
export function acidRain(dt: number) {
  const q = G.runR;
  if (q.active !== 'acid') return;
  q.acid -= dt;
  if (q.acid <= 0) {
    q.acid = 2.15;
    q.debt.push({
      x: G.p.x,
      y: G.p.y,
      r: Math.min(66, Math.min(G.VW, G.VH) * 0.15),
      t: 1.04,
      max: 1.04,
      hit: false,
    });
    q.debt.push({
      x: Math.max(38, Math.min(G.W - 38, G.p.x + G.p.mx * 110 + (R() - 0.5) * 95)),
      y: Math.max(45, Math.min(G.H - 45, G.p.y + G.p.my * 110 + (R() - 0.5) * 95)),
      r: 45,
      t: 1.28,
      max: 1.28,
      hit: false,
    });
  }
  q.debt = q.debt.filter((o) => {
    o.t -= dt;
    if (o.t <= 0 && !o.hit) {
      o.hit = true;
      if (Math.hypot(G.p.x - o.x, G.p.y - o.y) < o.r && !(G.fx.escudo > 0 || G.fx.dios > 0 || G.fx.inv > 0)) {
        G.p.hp -= 17 * G.p.arm;
        G.shake = 7;
      }
      for (const z of G.Z) if (Math.hypot(z.x - o.x, z.y - o.y) < o.r) hurt(z, 11);
      blood(o.x, o.y, '#9bff54', 17);
      sfxAt('acidSplash', o.x, o.y);
    }
    return o.t > -0.36;
  });
}
export const DIMMER_RANGE = 230;
/* Alcance de canalización del Apagador, adaptado a la pantalla: a
   230 px fijos, en un móvil estrecho (farola en el centro, ~195 px
   al borde) se plantaba FUERA de pantalla, drenando sin que el
   disparo automático pudiera apuntarle: softlock de oleada. Ahora
   el alcance se estrecha con la pantalla y, además, solo canaliza
   ya dentro de la arena visible; si aún está fuera, sigue andando
   hacia la farola hasta entrar. */
export function dimmerRange() {
  return Math.min(DIMMER_RANGE, Math.max(110, Math.min(G.VW, G.VH) * 0.44));
}
export function dimmerChanneling(z: Zombie) {
  const l = loc();
  return (
    z.kind === 'dimmer' &&
    z.hp > 0 &&
    z.x >= 28 &&
    z.x <= G.W - 28 &&
    z.y >= 84 &&
    z.y <= G.H - 28 &&
    Math.hypot(z.x - l.x, z.y - l.y) <= dimmerRange()
  );
}
/* La luz como recurso: drena ~1,7 %/s en oleada 1 y ~3,2 %/s en la
   12 si te alejas; junto a la farola drena menos de la mitad. Cada
   chatarra recogida devuelve 8-10 % en la oleada 1 y crece con la
   oleada (SCRAP_LIGHT_GROWTH). Las dos curvas se paran en la oleada
   LIGHT_CAP_WAVE: más allá, el drenaje dejaría la luz sin margen. */
export const LIGHT_CAP_WAVE = 16;
export function lampDrain(wave: number, diff: string, nearLamp: boolean) {
  return (
    (1.55 + Math.min(wave, LIGHT_CAP_WAVE) * 0.14) * (diff === 'pesadilla' ? 1.35 : 1) * (nearLamp ? 0.45 : 1)
  );
}
/* El drenaje crece un ~8 % por oleada y la luz por chatarra no crecía:
   una recogida compraba ~4,7 s de luz lejos de la farola en la oleada
   1 y solo ~2,5 s en la 12. Ahora crece un 4 % por oleada, la mitad
   que el drenaje: en la 12 compra ~3,6 s. La presión sigue subiendo,
   pero a la mitad de ritmo. */
export const SCRAP_LIGHT_GROWTH = 0.04;
export function scrapLightGain(val: number, wave = 1) {
  return Math.min(
    18,
    (4 + val * 2) * (1 + SCRAP_LIGHT_GROWTH * Math.max(0, Math.min(wave, LIGHT_CAP_WAVE) - 1)),
  );
}
export function dimmerDrain(channeling: number) {
  return Math.min(10, channeling * 5);
}
export function tickRogue(dt: number) {
  // La farola parpadea en cuanto se ve (su cabeza dentro de la
  // pantalla) y sin un aviso encima, que tapaba el primer símbolo.
  const lamp = loc(),
    msgUp = !!G.fx.msg && G.fx.msg.t > 0;
  tickBomb(dt, inView(lamp.x, lamp.y - 90, -30) && !msgUp);
  const q = G.runR,
    isDrone = q.kit === 'drone';
  // Banco de bombas: resuelta la bomba, un respiro y el resultado.
  if (q.drill?.endT !== undefined && (q.drill.endT -= dt) <= 0) {
    drillEnd();
    return;
  }
  q.chainTime -= dt;
  if (q.heatT > 0 && (q.heatT -= dt) <= 0) q.heat = 0;
  q.over -= dt;
  if (!blackout() && !siege()) {
    const l = loc(),
      nearLamp = Math.hypot(l.x - G.p.x, l.y - G.p.y) < 58;
    const floor = lightFloor();
    G.lamp.energy = Math.max(
      floor,
      G.lamp.energy -
        lampDrain(G.wave, q.diff, nearLamp) *
          (rank('pact') ? 1.25 : 1) *
          nightDrain() *
          (1 - 0.2 * mark('llama')) *
          dt,
    );
    if (G.lamp.energy <= 34)
      hint(
        'lampdim',
        'La luz se estrecha',
        'La farola se está apagando y tu círculo seguro encoge. Recoge chatarra para alimentarla.',
      );
    const channeling = G.Z.filter((z) => dimmerChanneling(z)).length;
    if (channeling > 0) {
      G.lamp.energy = Math.max(floor + 2, G.lamp.energy - dimmerDrain(channeling) * dt);
      hint(
        't-dimmer',
        'El Apagador',
        'Índigo con una luna: se planta a distancia y drena la luz de la farola. Mátalo primero o jugarás a oscuras.',
      );
    }
  }
  if (q.kit === 'keeper' && q.ev.burn && !blackout()) {
    q.burnT -= dt;
    if (q.burnT <= 0) {
      q.burnT = 0.25;
      for (const z of [...G.Z]) if (z.hp > 0 && underLamp(z)) hurt(z, keeperBurnDps() * 0.25);
    }
  }
  if (q.caravan) {
    const caravan = q.caravan;
    caravan.hit = Math.max(0, caravan.hit - dt);
    caravan.x += caravan.speed * dt;
    caravan.dropT -= dt;
    if (caravan.dropT <= 0 && caravan.x > 20 && caravan.x < G.W - 20) {
      caravan.dropT = 6;
      q.drops.push({ x: caravan.x - 24, y: caravan.y + 18, val: 1, t0: G.now });
    }
    if (caravan.x > G.W + 56) {
      payCaravan(true);
      q.caravan = null;
    } else if (caravan.hp <= 0) {
      blood(caravan.x, caravan.y, '#ffb35c', 26);
      G.shake = Math.max(G.shake, 8);
      G.fx.msg = { t: 2.2, n: 'La caravana ha caído', col: '#ff9c76' };
      sfx('caravanLost');
      q.caravan = null;
    }
  }
  const drones = isDrone ? dronePoints() : [];
  const unclaimed = q.drops;
  q.drops = [];
  q.drops.push(
    ...unclaimed.filter((d) => {
      const metric = (o: Vec) => Math.hypot(o.x - d.x, o.y - d.y);
      const target = drones.find((o) => metric(o) < 90 + rank('range') * 31) || G.p;
      const dist = metric(target);
      if (dist < 22) {
        takeScrap(d);
        return false;
      }
      const magnet = isDrone && target !== G.p ? 105 + rank('range') * 39 : 37;
      if (dist < magnet) {
        const speed = Math.min(1, dt * (target !== G.p ? 6 : 9));
        d.x += (target.x - d.x) * speed;
        d.y += (target.y - d.y) * speed;
      }
      return true;
    }),
  );
  if (isDrone) {
    q.cool -= dt;
    if (q.cool <= 0) {
      q.cool = Math.max(
        0.16,
        (q.over > 0 ? 0.3 : 0.69) - rank('motor') * 0.08 - (q.over > 0 && q.ev.recycle ? 0.09 : 0),
      );
      for (const o of drones) droneShot(o, (8 + G.wave * 0.9 + rank('motor') * 4) * (q.over > 0 ? 2.1 : 1));
    }
  }
  acidRain(dt);
  q.arcs = q.arcs.filter((o) => (o.t -= dt) > 0);
  q.rings = q.rings.filter((o) => (o.t -= dt) > 0);
  q.motes = q.motes.filter((o) => (o.t -= dt) > 0);
}
/* Caja redondeada trazada con arcTo en el contexto de capa actual.
   roundRect no existe antes de iOS 16 (ni en Chrome < 99): lanzaba en
   cada fotograma de la oleada 4 y, al tercer fotograma fallido
   seguido, el juego se pausaba con aviso. arcTo está en todos. */
function roundBox(x0: number, y0: number, w: number, h: number, r: number) {
  x.moveTo(x0 + r, y0);
  x.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
  x.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
  x.arcTo(x0, y0 + h, x0, y0, r);
  x.arcTo(x0, y0, x0 + w, y0, r);
  x.closePath();
}
export function paintRogue() {
  const q = G.runR,
    col = KITS[q.kit].color;
  x.save();
  for (const d of q.drops) {
    const halo = x.createRadialGradient(d.x, d.y, 0, d.x, d.y, 20);
    halo.addColorStop(0, 'rgba(255,222,141,.55)');
    halo.addColorStop(1, 'rgba(255,222,141,0)');
    circle(x, d.x, d.y, 20, halo);
    const m = IMG.junk,
      bob = Math.sin(G.now * 5 + d.t0 * 3) * 1.6;
    if (m.width) {
      const w = 26 + Math.min(14, d.val * 3),
        h = (w * m.height) / m.width;
      x.save();
      x.shadowColor = '#ffde8d';
      x.shadowBlur = 9;
      x.drawImage(m, d.x - w / 2, d.y - h / 2 + bob, w, h);
      x.restore();
    } else {
      x.save();
      x.translate(d.x, d.y + bob);
      x.rotate(Math.PI * 0.25);
      x.fillStyle = '#ffde8d';
      x.fillRect(-5, -5, 10, 10);
      x.restore();
    }
  }
  x.shadowBlur = 0;
  if (q.kit === 'marks')
    for (const z of G.Z)
      if (z.mark) {
        x.fillStyle = '#ff9f6b';
        x.beginPath();
        x.moveTo(z.x - 4, z.y - z.r - 5);
        x.lineTo(z.x + 4, z.y - z.r - 5);
        x.lineTo(z.x, z.y - z.r - 12);
        x.closePath();
        x.fill();
      }
  if (q.kit === 'drone')
    for (const d of dronePoints()) {
      circle(x, d.x, d.y, 9, q.over > 0 ? '#ead6ff' : '#ac78ee');
      circle(x, d.x, d.y, 4, '#29193d');
      x.fillStyle = '#d5efff';
      x.fillRect(d.x - 2, d.y - 2, 4, 4);
    }
  if (q.kit === 'coil' && !blackout()) {
    const l = loc();
    x.strokeStyle = '#a5ffe9';
    x.lineWidth = 2;
    x.beginPath();
    x.arc(l.x, l.y, 28, -Math.PI / 2, -Math.PI / 2 + (TAU * q.meter) / 100);
    x.stroke();
  }
  if (q.kit === 'keeper' && q.ev.burn && !blackout()) {
    const l = loc();
    x.strokeStyle = '#ffb35c88';
    x.lineWidth = 2;
    x.setLineDash([5, 7]);
    x.beginPath();
    x.arc(l.x, l.y, lampRadius() - 3, 0, TAU);
    x.stroke();
    x.setLineDash([]);
  }
  if (q.caravan) {
    const caravan = q.caravan,
      m = IMG.cart;
    x.save();
    x.translate(caravan.x, caravan.y + Math.sin(G.now * 7) * 0.8);
    x.fillStyle = 'rgba(0,0,0,.5)';
    x.beginPath();
    x.ellipse(4, 26, 46, 10, 0, 0, TAU);
    x.fill();
    x.shadowColor = '#ffe08a';
    x.shadowBlur = caravan.hit > 0 ? 24 : 11;
    if (m.width) {
      const w = 108,
        h = (w * m.height) / m.width;
      x.drawImage(tinted(m, caravan.hit > 0 ? 'rgba(255,140,80,.45)' : ''), -w / 2, -h / 2 - 6, w, h);
    }
    x.shadowBlur = 0;
    // Farolillo colgando: se lee como aliado en la noche.
    const sway = Math.sin(G.now * 2.4) * 2;
    x.strokeStyle = '#2c2118';
    x.beginPath();
    x.moveTo(46, -26);
    x.lineTo(46 + sway, -16);
    x.stroke();
    const lg = x.createRadialGradient(46 + sway, -12, 0, 46 + sway, -12, 18);
    lg.addColorStop(0, 'rgba(255,236,180,.9)');
    lg.addColorStop(1, 'rgba(255,210,122,0)');
    circle(x, 46 + sway, -12, 18, lg);
    x.fillStyle = '#ffe9b0';
    x.fillRect(43 + sway, -16, 6, 8);
    x.fillStyle = '#ffe08a';
    x.beginPath();
    x.moveTo(64, -4);
    x.lineTo(52, -11);
    x.lineTo(52, 3);
    x.closePath();
    x.fill();
    x.restore();
    x.fillStyle = '#000a';
    x.fillRect(caravan.x - 34, caravan.y - 52, 68, 7);
    x.fillStyle = '#ffe08a';
    x.fillRect(caravan.x - 33, caravan.y - 51, 66 * Math.max(0, caravan.hp / caravan.max), 5);
    x.font = '800 10px system-ui';
    x.textAlign = 'center';
    x.fillStyle = '#ffe8b0';
    x.fillText('CARAVANA', caravan.x, caravan.y - 58);
  }
  if (q.bomb) {
    // La bomba: caja oscura con luz roja que parpadea más rápido
    // según se acerca el cero, anillo de aviso y cuenta atrás.
    const bomb = q.bomb,
      urgent = bomb.t <= 15,
      blink = REDUCED ? 1 : Math.sin(G.now * (urgent ? 14 : 6)) > 0 ? 1 : 0.25;
    x.save();
    x.strokeStyle = 'rgba(255,90,60,' + (0.35 + 0.3 * blink) + ')';
    x.lineWidth = 2;
    x.setLineDash([7, 6]);
    x.beginPath();
    x.arc(bomb.x, bomb.y, 34 + (REDUCED ? 0 : Math.sin(G.now * 4) * 3), 0, TAU);
    x.stroke();
    x.setLineDash([]);
    x.fillStyle = 'rgba(0,0,0,.55)';
    x.beginPath();
    x.ellipse(bomb.x + 3, bomb.y + 17, 27, 7, 0, 0, TAU);
    x.fill();
    x.fillStyle = '#1a2233';
    x.strokeStyle = '#ff8a5c';
    x.lineWidth = 2;
    x.beginPath();
    roundBox(bomb.x - 24, bomb.y - 15, 48, 32, 6);
    x.fill();
    x.stroke();
    x.strokeStyle = '#0c1220';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(bomb.x - 24, bomb.y - 4);
    x.lineTo(bomb.x + 24, bomb.y - 4);
    x.moveTo(bomb.x - 24, bomb.y + 7);
    x.lineTo(bomb.x + 24, bomb.y + 7);
    x.stroke();
    x.shadowColor = '#ff3b30';
    x.shadowBlur = 14 * blink;
    circle(x, bomb.x, bomb.y - 21, 5, 'rgba(255,59,48,' + blink + ')');
    x.shadowBlur = 0;
    x.font = '900 15px system-ui';
    x.textAlign = 'center';
    outlinedText(
      '💣 ' + Math.max(0, Math.ceil(bomb.t)) + ' s',
      bomb.x,
      bomb.y - 34,
      urgent ? '#ff8a7a' : '#ffe0b0',
      '900 15px system-ui',
    );
    x.restore();
    if (bomb.puzzle === 'flash' && bomb.flashT >= 0) drawLampFlash(bomb);
  }
  for (const o of q.arcs) {
    x.globalAlpha = Math.min(1, o.t * 6);
    x.strokeStyle = o.violet ? '#d8a6ff' : '#a2ffe8';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(o.a.x, o.a.y);
    x.lineTo(
      (o.a.x + o.b.x) * 0.5 + Math.sin(G.now * 65) * 14,
      (o.a.y + o.b.y) * 0.5 + Math.cos(G.now * 85) * 11,
    );
    x.lineTo(o.b.x, o.b.y);
    x.stroke();
  }
  for (const o of q.rings) {
    x.globalAlpha = o.t / o.max;
    x.strokeStyle = o.col;
    x.lineWidth = 3;
    x.beginPath();
    x.arc(o.x, o.y, Math.max(4, o.r * (1 - o.t / o.max)), 0, TAU);
    x.stroke();
  }
  for (const o of q.debt) {
    x.globalAlpha = o.hit ? 0.48 : Math.min(0.86, 0.43 + (1 - o.t) * 0.4);
    x.strokeStyle = '#c0ff7f';
    x.fillStyle = '#9fed5435';
    x.lineWidth = 2;
    x.beginPath();
    x.arc(o.x, o.y, o.r, 0, TAU);
    x.fill();
    x.stroke();
    if (!o.hit) {
      x.beginPath();
      x.arc(o.x, o.y, o.r * 0.77, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, 1 - o.t / (o.max || 1.26)));
      x.stroke();
    }
  }
  // Números y avisos flotantes: salen con rebote, suben frenando y
  // llevan contorno para leerse sobre la luz.
  for (const o of q.motes) {
    if (o.m === undefined) o.m = o.t;
    const age = o.m - o.t,
      rise = 1 - Math.pow(1 - Math.min(1, age / o.m), 2),
      k = popScale(age);
    x.save();
    x.globalAlpha = Math.min(1, o.t * 4);
    x.translate(o.x, o.y - rise * 30);
    x.scale(k, k);
    outlinedText(String(o.label), 0, 0, o.scrap ? '#ffe5a0' : col, '800 12px system-ui');
    x.restore();
  }
  x.restore();
}
export function renderRogueHUD() {
  const q = G.runR,
    hp = Math.max(0, Math.ceil(G.p.hp)),
    build = KITS[q.kit];
  let tag =
    bossTag() ??
    (G.Z.some((z) => z.boss && z.bossState === 'exposed')
      ? 'CAPATAZ EXPUESTO · Daño +50%: castígalo ahora'
      : G.Z.some((z) => z.boss && z.enraged)
        ? 'CAPATAZ EN FURIA · Esquiva la carga y castígalo'
        : q.bomb
          ? '💣 BOMBA · ' +
            Math.max(0, Math.ceil(q.bomb.t)) +
            ' s · ' +
            (q.bomb.open
              ? 'corta los cables: el reloj no para'
              : 'la oleada no termina hasta desactivarla (' + q.bomb.cut + '/' + q.bomb.order.length + ')')
          : q.caravan
            ? 'CARAVANA · ' + Math.ceil(q.caravan.hp) + ' vida · premio +12 ⚙ y +1 ficha si cruza'
            : G.Z.some((z) => z.kind === 'dimmer' && z.channel)
              ? 'APAGADOR · Está estrechando la luz'
              : blackout()
                ? 'APAGÓN · Relés ' +
                  G.lamp.relay.done +
                  '/2 · ' +
                  (G.lamp.relay.progress > 0 ? 'Mantente quieto' : 'Sigue la señal cian')
                : siege()
                  ? 'ASEDIO · Farola ' +
                    Math.ceil(G.lamp.guard.hp) +
                    '%' +
                    (G.lamp.guard.repair > 0
                      ? ' · Reparando…'
                      : G.lamp.guard.spare && G.lamp.guard.hp <= 63
                        ? ' · Acércate para reparar'
                        : '')
                  : q.active === 'acid'
                    ? 'LLUVIA ÁCIDA · Sal de los círculos verdes'
                    : q.active === 'swarm'
                      ? 'HORDA · Prioriza las cadenas'
                      : q.active === 'quick'
                        ? 'CARRERA DE MUERTOS · No dejes que te encierren'
                        : '');
  const stat =
    q.kit === 'marks'
      ? q.chainTime > 0
        ? 'Cadena ×' + q.chain
        : Math.round(G.p.crit * 100) + '% crítico'
      : q.kit === 'coil'
        ? 'Carga ' + q.meter + '%'
        : q.kit === 'keeper'
          ? q.ev.burn
            ? 'La luz quema ' + Math.round(keeperBurnDps()) + '/s'
            : 'Esquiva junto a zombis: +luz'
          : q.over > 0
            ? 'Sobreacelerado ' + Math.ceil(q.over) + ' s'
            : 'Carga ' + q.meter + '/8';
  const heat = q.heat > 0 ? ' · Al rojo ×' + q.heat : '';
  const labels =
    '<div class="meter" style="color:#ff8b79"><b>Vida ' +
    hp +
    '</b><span class="track"><i style="width:' +
    Math.min(100, Math.ceil((100 * hp) / G.p.max)) +
    '%"></i></span></div>' +
    '<div><b>Oleada ' +
    G.wave +
    '/' +
    CAMPAIGN_WAVES +
    (q.diff === 'pesadilla' ? ' · PESADILLA' : '') +
    (q.night ? ' · NOCHE ' + q.night : '') +
    '</b><br><small>' +
    q.scrap +
    ' ⚙ · Luz ' +
    Math.ceil(G.lamp.energy) +
    '%</small></div>' +
    '<div class="meter" style="color:' +
    build.color +
    '"><b>' +
    build.name +
    '</b><br><small>' +
    stat +
    heat +
    '</small></div><div class="goal">' +
    tag +
    '</div>';
  setHUD(labels);
}
/* El HUD se reconstruye cuando cambia su texto; para que las barras
   se deslicen (transición CSS) y no salten, cada barra nueva arranca
   en el ancho que tenía la anterior y luego se lleva al nuevo. */
let hudWidths: string[] = [];
export function setHUD(html: string) {
  if (html === G.lastHUD) return;
  if (!G.lastHUD) hudWidths = [];
  const widths = Array.from(html.matchAll(/width:(\d+(?:\.\d+)?)%/g), (m) => m[1] + '%');
  hud.innerHTML = html;
  G.lastHUD = html;
  hud.querySelectorAll<HTMLElement>('.track i').forEach((bar, k) => {
    if (hudWidths[k] === undefined || hudWidths[k] === widths[k]) return;
    bar.style.width = hudWidths[k];
    void bar.offsetWidth; // fuerza el estilo inicial antes de animar
    bar.style.width = widths[k];
  });
  hudWidths = widths;
}

/* Registro de errores (diag.ts): verlo y copiarlo desde el menú o
   la pausa. Solo vive en este dispositivo, máximo 60 entradas. */
export function logScreen(back: () => void, note: string = '') {
  G.state = 'menu';
  const entries = readLog();
  const body = entries.length
    ? entries.slice(-14).reverse().map(formatLogEntry).join('\n')
    : 'Sin errores registrados. Si algo se atasca o falla, quedará apuntado aquí.';
  screen(
    'Registro de errores',
    (note ? note + '\n\n' : '') +
      body +
      '\n\nSe guarda solo en este dispositivo (máx. 60 entradas). No se envía a ningún servidor.',
    [
      [
        'Copiar registro',
        () => {
          const done = (ok: boolean) =>
            logScreen(
              back,
              ok ? 'Registro copiado. Pégalo donde quieras.' : 'No se pudo copiar automáticamente.',
            );
          try {
            const p = navigator.clipboard?.writeText(logText());
            if (p)
              p.then(
                () => done(true),
                () => done(false),
              );
            else done(false);
          } catch {
            done(false);
          }
        },
      ],
      [
        'Borrar registro',
        () => {
          clearLog();
          logScreen(back, 'Registro borrado.');
        },
        'aux',
      ],
      ['Volver', back, 'aux'],
    ],
  );
}
/* Retoma la partida guardada donde se quedó: el taller o la evolución
   gratis de un contrato. Un guardado viejo del doble o nada ('bonus')
   retoma en el taller: la oleada 13 es ahora una más del parque. */
export function restoreRun(s: RunSave) {
  applyRunSave(s);
  ground();
  if (s.pending === 'evo') evolutionShop(true);
  else workbench();
}
export function resumeRun() {
  const s = loadRun();
  if (!s) {
    dropRun();
    home();
    return;
  }
  start('rogue', 0, s.kit, s.practice, s.diff, s, s.night || 0);
}
function resumeLabel(s: RunSave) {
  const where =
    bossWave(s.wave) && s.wave < CAMPAIGN_WAVES && onwardOf(s) < s.wave
      ? 'decidir si extraer'
      : 'oleada ' + (s.wave + 1) + ' de ' + CAMPAIGN_WAVES;
  return (
    'Continuar ' +
    (s.practice ? 'laboratorio' : 'expedición') +
    ' · ' +
    KITS[s.kit].name +
    ' · ' +
    where +
    (s.diff === 'pesadilla' ? ' · Pesadilla' : '') +
    (s.night ? ' · Noche ' + s.night : '')
  );
}
/* Empezar otra partida con una guardada: se avisa antes, porque al
   arrancar la nueva se pierde la guardada (y sus fichas en juego). */
function confirmNewRun(s: RunSave, practice: boolean) {
  const stake = s.practice
    ? 0
    : Math.round(
        s.run.earned *
          fichaFactor(s.diff, s.night || 0) *
          (s.legacy === 'oath' ? 1.25 : 1) *
          (onwardOf(s) ? ONWARD_LOSS : 1),
      );
  screen(
    '¿Empezar otra?',
    'Tienes una partida guardada con ' +
      KITS[s.kit].name +
      '. Si empiezas otra, se pierde' +
      (stake ? ' junto con sus ' + stake + ' fichas en juego.' : '.'),
    [
      [resumeLabel(s), resumeRun],
      ['Empezar otra y perder la guardada', () => pickKit(practice), 'aux'],
      ['Volver al inicio', home, 'aux'],
    ],
  );
}
export function home() {
  hideBombPanel();
  G.state = 'menu';
  G.p = undefined;
  hud.innerHTML = '';
  G.lastHUD = '';
  G.mode = 'mission';
  G.lamp = null;
  G.runR = null;
  G.wave = 0;
  ground();
  x.drawImage(S, 0, 0);
  const saved = loadRun(),
    fresh = (practice: boolean) => () => (saved ? confirmNewRun(saved, practice) : pickKit(practice));
  screen(
    'Chatarra<br>y sangre',
    'Defiende la última farola durante treinta oleadas: la calle, el parque y el infierno, cada uno con su jefe. La luz se apaga si no la alimentas con chatarra.',
    [
      // El modo sin conexión ya tiene la versión nueva: recargar la estrena.
      ...(updateWaiting()
        ? [['Versión nueva lista · toca para estrenarla', () => location.reload(), 'aux hot'] as MenuOption]
        : []),
      ...(saved ? [[resumeLabel(saved), resumeRun] as MenuOption] : []),
      ['Nueva expedición · ' + CAMPAIGN_WAVES + ' oleadas', fresh(false), saved ? 'aux' : undefined],
      // Por bloques: jugar arriba, práctica y progreso en medias filas,
      // y lo de mantenimiento en pequeño al final.
      ['Práctica', home, 'sect'],
      ['Laboratorio · prueba los kits', fresh(true), 'aux half'],
      ['Banco de jefes · cualquier jefe', bossBench, 'aux half'],
      ['Banco de bombas · cada enigma', bombDrill, 'aux half'],
      ['Variantes clásicas · el juego original', classicMenu, 'aux half'],
      ['Progreso', home, 'sect'],
      [
        '✦ Prestigio ' +
          META.prestige.lvl +
          ' · ' +
          (META.prestige.pending > 0
            ? (META.prestige.pending > 1 ? META.prestige.pending + ' mejoras' : 'Una mejora') + ' por elegir'
            : 'tus mejoras'),
        () => prestigeView(),
        META.prestige.pending > 0 ? 'aux half hot' : 'aux half',
      ],
      ['Potenciadores eternos · ' + META.bank + ' fichas', () => permScreen(), 'aux half'],
      ['Ajustes', () => settingsScreen(home), 'aux mini'],
      ['Registro de errores', () => logScreen(home), 'aux mini'],
      ['Créditos', () => creditsScreen(home), 'aux mini'],
      // Como app instalada, en su propia ventana, se sale desde aquí;
      // en una pestaña del navegador no se puede (y se cierra la pestaña).
      ...(installedApp() ? [['Salir del juego', () => quitGame() || home(), 'aux mini'] as MenuOption] : []),
    ],
  );
}
export function loc() {
  return { x: G.W * 0.5, y: G.H * 0.49 };
}
/* «La farola parpadea»: el símbolo del momento sobre la farola, en
   un disco oscuro para que se lea en el móvil, con puntos de avance
   encima. Solo formas sueltas y texto: nada que crear por fotograma. */
function drawLampFlash(bomb: Bomb) {
  const l = loc(),
    n = bomb.order.length,
    y = l.y - 134,
    shown = flashShown(bomb),
    i = flashIndex(bomb);
  for (let k = 0; k < n; k++)
    circle(x, l.x + (k - (n - 1) / 2) * 13, y - 42, 4, k < shown ? '#ffe9b0' : 'rgba(255,233,176,.28)');
  if (i < 0) return;
  const w = WIRES[bomb.faces[bomb.order[i]]],
    a = flashAlpha(bomb);
  x.save();
  x.globalAlpha = a;
  circle(x, l.x, l.y - 78, 20, 'rgba(255,240,200,.35)');
  circle(x, l.x, y, 31, 'rgba(8,11,20,.78)');
  x.strokeStyle = w.color;
  x.lineWidth = 3;
  x.beginPath();
  x.arc(l.x, y, 31, 0, TAU);
  x.stroke();
  outlinedText(w.symbol, l.x, y + 13, w.color, '900 36px system-ui');
  x.restore();
}
/* Sitio de la bomba: pegada a la farola y dentro de su luz, a un lado
   del poste para no taparlo. La farola está siempre en el centro, así
   que se elige el lado contrario al jugador: el panel se abre a menos
   de 48 px (BOMB_OPEN) y así no salta nada más aparecer la bomba. */
export function bombSpot(side = G.p && G.p.x > loc().x + 4 ? -1 : 1) {
  const l = loc(),
    d = Math.max(58, Math.min(84, lampRadius() * 0.6));
  return {
    x: Math.max(60, Math.min(G.W - 60, l.x + side * d)),
    y: Math.max(90, Math.min(G.H - 60, l.y + 14)),
  };
}
/* Al girar el móvil (size() en sprites.ts) la farola se va al centro
   del mundo nuevo: la bomba vuelve a su lado, en el mismo costado. */
export function rehomeBomb(oldW: number) {
  const b = G.runR?.bomb;
  if (!b) return;
  const at = bombSpot(b.x < oldW * 0.5 ? -1 : 1);
  b.x = at.x;
  b.y = at.y;
}
export function fuseLoc() {
  return G.lamp && G.lamp.fuse ? { x: G.W * G.lamp.fuse[0], y: G.H * G.lamp.fuse[1] } : null;
}
export function lampRadius() {
  const keeper = G.runR?.kit === 'keeper' ? 1.25 + rank('wick') * 0.07 + (G.runR.ev.halo ? 0.15 : 0) : 1;
  return (
    Math.min(163, Math.max(58, Math.min(G.VW, G.VH) * 0.24)) *
    (0.49 + (0.51 * (G.lamp?.energy || 0)) / 100) *
    keeper *
    (G.runR ? 1 + 0.1 * mark('llama') : 1)
  );
}
export function underLamp(o: Vec) {
  if (!G.lamp || G.lamp.energy <= 0.01 || blackout()) return false;
  const l = loc();
  return Math.hypot(o.x - l.x, o.y - l.y) < lampRadius();
}
export function placeFuse() {
  if (
    G.runR ||
    !G.lamp ||
    G.lamp.fuse ||
    G.lamp.carry ||
    G.lamp.installed >= 3 ||
    blackout() ||
    G.wave < 1 + G.lamp.installed * 2
  )
    return;
  const places = [
    [0.8, 0.61],
    [0.18, 0.52],
    [0.72, 0.23],
  ];
  G.lamp.fuse = places[G.lamp.installed];
  G.lamp.serial++;
}
export function updateLamp(dt: number) {
  if (G.runR || !G.lamp || G.lamp.installed === 3 || blackout()) return;
  G.lamp.energy = Math.max(0, G.lamp.energy - dt * 1.6);
  if (G.lamp.energy <= 0 && !G.lamp.out) {
    G.lamp.out = true;
    G.fx.msg = { t: 2.4, n: 'La farola se ha apagado', col: '#ff9c83' };
    sfx('lampOut');
  }
}
export function interactLamp() {
  if (!G.lamp || blackout()) return;
  const f = fuseLoc(),
    l = loc();
  if (f && Math.hypot(f.x - G.p.x, f.y - G.p.y) < 23) {
    G.lamp.fuse = null;
    G.lamp.carry = true;
    G.fx.msg = { t: 1.55, n: 'Fusible encontrado. Vuelve.', col: '#98f2ff' };
    sfx('fuseFound');
  }
  if (G.lamp.carry && Math.hypot(l.x - G.p.x, l.y - G.p.y) < 24) {
    G.lamp.installed++;
    G.lamp.carry = false;
    G.lamp.energy = 100;
    G.lamp.out = false;
    G.p.hp = Math.min(G.p.max, G.p.hp + 28);
    G.fx.inv = Math.max(G.fx.inv || 0, 0.9);
    G.fx.msg = { t: 2, n: G.lamp.installed === 3 ? '¡Luz estable!' : 'Farola recargada', col: '#ffca76' };
    sfx('lampFix');
    placeFuse();
  }
}
export function win() {
  G.state = 'win';
  sting('win');
  const got = Math.floor(G.score / 100) + 15;
  if (!G.trial) {
    SV.pts += got;
    SV.n++;
    save();
    best(Math.max(G.score, best()));
  }
  screen(
    'Ha amanecido',
    'Has restaurado la farola y sobrevivido a ' +
      G.wave +
      ' oleadas.' +
      (G.trial ? ' Prueba completada.' : ' Ganas ' + got + ' puntos.') +
      '\n\n' +
      statsLine(),
    [
      ['Otra noche', () => start('mission')],
      ['Modo infinito', () => start('endless')],
      ['Tienda', shop],
    ],
  );
}
export function nightRoad() {
  const g = s.createLinearGradient(0, 0, G.W, G.H);
  g.addColorStop(0, '#1b2b3c');
  g.addColorStop(0.52, '#2d3742');
  g.addColorStop(1, '#111a29');
  s.fillStyle = g;
  s.fillRect(0, 0, G.W, G.H);
  const edge = G.W * 0.105;
  // Aceras con losas y bordillo iluminado por el lado de la calzada.
  for (const side of [0, 1]) {
    const x0 = side ? G.W - edge : 0;
    const grad = s.createLinearGradient(x0, 0, x0 + edge, 0);
    grad.addColorStop(0, '#141e2c');
    grad.addColorStop(1, '#202c3d');
    s.fillStyle = grad;
    s.fillRect(x0, 0, edge, G.H);
    s.strokeStyle = '#0a111e99';
    s.lineWidth = 1;
    for (let y = 0; y < G.H; y += 46) {
      s.beginPath();
      s.moveTo(x0, y);
      s.lineTo(x0 + edge, y);
      s.stroke();
    }
    s.strokeStyle = '#ffffff10';
    for (let y = 23; y < G.H; y += 46) {
      s.beginPath();
      s.moveTo(x0, y);
      s.lineTo(x0 + edge, y);
      s.stroke();
    }
  }
  for (const xx of [edge, G.W - edge]) {
    s.fillStyle = '#6b7686';
    s.fillRect(xx - 2, 0, 4, G.H);
    s.fillStyle = '#0c1522';
    s.fillRect(xx - 5, 0, 2, G.H);
    s.fillStyle = '#c8d4e244';
    s.fillRect(xx + (xx < G.W / 2 ? 2 : -3), 0, 1, G.H);
  }
  for (let i = 0; i < Math.min(9500, (G.W * G.H) / 100); i++) {
    s.fillStyle = i % 3 ? '#aabcc912' : '#01071554';
    s.fillRect(R() * G.W, R() * G.H, 1 + R() * 3, 1 + R() * 2);
  }
  for (let y = -10; y < G.H; y += 94) {
    s.fillStyle = '#c2a15c66';
    s.fillRect(G.W * 0.5 - 2, y, 4, 36);
    s.fillStyle = '#e8cf9422';
    s.fillRect(G.W * 0.5 - 2, y, 1, 36);
  }
  // Manchas de aceite y parches de asfalto reparado.
  for (let i = 0; i < 7; i++) {
    const X = G.W * (0.16 + R() * 0.68),
      Y = G.H * R(),
      rx = 26 + R() * 70;
    s.save();
    s.translate(X, Y);
    s.scale(1, 0.32 + R() * 0.2);
    const oil = s.createRadialGradient(0, 0, 0, 0, 0, rx);
    oil.addColorStop(0, 'rgba(4,8,16,.5)');
    oil.addColorStop(0.75, 'rgba(10,16,28,.32)');
    oil.addColorStop(1, 'rgba(10,16,28,0)');
    circle(s, 0, 0, rx, oil);
    s.restore();
  }
  for (let i = 0; i < 5; i++) {
    const X = G.W * (0.18 + R() * 0.64),
      Y = G.H * R(),
      w = 40 + R() * 90,
      h = 18 + R() * 40;
    s.fillStyle = 'rgba(12,20,34,.42)';
    s.fillRect(X, Y, w, h);
    s.strokeStyle = 'rgba(150,170,200,.14)';
    s.strokeRect(X, Y, w, h);
  }
  streetDetails(s, edge);
  for (let i = 0; i < 8; i++) {
    const X = G.W * (0.14 + R() * 0.72),
      Y = G.H * R(),
      rx = 18 + R() * 68,
      ry = 5 + R() * 16;
    s.save();
    s.translate(X, Y);
    s.scale(1, ry / rx);
    const wet = s.createRadialGradient(0, 0, 0, 0, 0, rx);
    wet.addColorStop(0, '#8bc2ef3c');
    wet.addColorStop(0.6, '#527d9944');
    wet.addColorStop(1, '#57748c00');
    circle(s, 0, 0, rx, wet);
    s.restore();
  }
  s.strokeStyle = '#080d17a0';
  s.lineWidth = 1.5;
  for (let i = 0; i < 15; i++) {
    let px = R() * G.W,
      py = R() * G.H;
    s.beginPath();
    s.moveTo(px, py);
    for (let j = 0; j < 4; j++) {
      px += R() * 22 - 5;
      py += R() * 12 - 4;
      s.lineTo(px, py);
    }
    s.stroke();
  }
}
/* La farola comunica su estado sin mirar el HUD: color ámbar->naranja->rojo
   e intensidad/parpadeo según carga (o vida del poste en asedio). */
export function lampHealth() {
  return siege() ? Math.max(0, G.lamp.guard.hp / 100) : Math.max(0, Math.min(1, G.lamp.energy / 100));
}
export function mix3(a: number[], b: number[], t: number) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}
export function lampRGB(e: number) {
  return e < 0.5
    ? mix3([255, 64, 44], [255, 138, 54], e * 2)
    : mix3([255, 138, 54], [255, 205, 110], (e - 0.5) * 2);
}
export function lampFlicker(e: number) {
  if (blackout()) return 0;
  let f = 1;
  if (e < 0.4) f = 0.78 + 0.22 * Math.sin(G.now * (e < 0.18 ? 26 : 13));
  if (e < 0.18 && Math.sin(G.now * 3.1) > 0.93) f *= 0.35;
  if (siege() && G.lamp.guard.hit > 0) f = 1.3;
  return f;
}
export function drawLampFloor() {
  if (!G.lamp) return;
  const l = loc(),
    r = lampRadius(),
    e = lampHealth();
  if (e > 0 && !blackout() && !(G.lamp.out && !siege())) {
    const c = lampRGB(e),
      a = (0.09 + 0.21 * e) * lampFlicker(e);
    const glow = x.createRadialGradient(l.x, l.y, 2, l.x, l.y, r);
    glow.addColorStop(0, 'rgba(255,244,214,' + a * 1.15 + ')');
    glow.addColorStop(0.28, 'rgba(' + c + ',' + a + ')');
    glow.addColorStop(0.68, 'rgba(' + c + ',' + a * 0.52 + ')');
    glow.addColorStop(0.92, 'rgba(' + c + ',' + a * 0.16 + ')');
    glow.addColorStop(1, 'rgba(' + c + ',0)');
    circle(x, l.x, l.y, r, glow);
    // Polvo en el haz: motas lentas deterministas, sin coste de partículas.
    x.save();
    x.fillStyle = 'rgba(255,232,180,.5)';
    for (let i = 0; i < 22; i++) {
      const ph = i * 2.39996,
        rr = r * (0.18 + (0.74 * ((i * 37) % 23)) / 23),
        mx = l.x + Math.cos(ph + G.now * 0.05) * rr,
        my = l.y + Math.sin(ph * 1.7 + G.now * 0.07) * rr * 0.72;
      x.globalAlpha = 0.1 + 0.16 * (0.5 + 0.5 * Math.sin(G.now * 1.3 + i));
      x.fillRect(mx, my, 1.6, 1.6);
    }
    x.restore();
    // Borde del círculo seguro: se sigue leyendo, pero como luz que
    // se apaga (halo ancho y tenue + línea fina) y no como un aro dibujado.
    x.lineWidth = 9;
    x.strokeStyle = 'rgba(' + c + ',.05)';
    x.beginPath();
    x.arc(l.x, l.y, r - 2, 0, TAU);
    x.stroke();
    x.lineWidth = 1.2;
    x.strokeStyle = 'rgba(' + c + ',.24)';
    x.beginPath();
    x.arc(l.x, l.y, r, 0, TAU);
    x.stroke();
  }
  const f = fuseLoc();
  if (f) {
    const g = x.createRadialGradient(f.x, f.y, 1, f.x, f.y, 55);
    g.addColorStop(0, '#46def188');
    g.addColorStop(1, '#46def100');
    circle(x, f.x, f.y, 55, g);
  }
}
export function drawLampGlow() {
  if (!G.lamp || blackout()) return;
  const e = lampHealth();
  if (e <= 0 || (G.lamp.out && !siege())) return;
  const l = loc(),
    r = lampRadius(),
    c = lampRGB(e);
  let a = (0.16 + 0.34 * e) * lampFlicker(e);
  if (G.runR && G.runR.kit === 'coil') a *= 1 + G.runR.meter / 170; // la bobina se nota en el halo
  const g = x.createRadialGradient(l.x, l.y - 52, 0, l.x, l.y, r);
  g.addColorStop(0, 'rgba(255,248,224,' + Math.min(1, a * 1.5) + ')');
  g.addColorStop(0.16, 'rgba(' + c + ',' + a + ')');
  g.addColorStop(0.48, 'rgba(' + c + ',' + a * 0.38 + ')');
  g.addColorStop(0.82, 'rgba(' + c + ',' + a * 0.1 + ')');
  g.addColorStop(1, 'rgba(' + c + ',0)');
  circle(x, l.x, l.y, r, g);
  // Núcleo de la bombilla: con la imagen del poste va horneado en ella
  // (lampSpec), detrás del farol; aquí encima lo quemaría.
  if (IMG.lamp.width) return;
  const core = x.createRadialGradient(l.x, l.y - 78, 0, l.x, l.y - 78, 30);
  core.addColorStop(0, 'rgba(255,252,238,' + Math.min(1, a * 2.2) + ')');
  core.addColorStop(1, 'rgba(' + c + ',0)');
  circle(x, l.x, l.y - 78, 30, core);
}
/* ===== El poste de la farola, como un actor más =====
   Va ordenado por la y de su base con el soldado, los zombis y los
   obstáculos: quien está delante lo tapa y él tapa a quien está detrás.
   Antes se pintaba en la capa de encima y tapaba siempre al soldado.
   El brillo de color alrededor del poste (un shadowBlur en cada
   fotograma) y el núcleo de la bombilla (antes en la capa de la luz,
   que ahora queda encima del poste y lo quemaría) van horneados una
   vez, en cinco tonos (de rojo con poca energía a ámbar con mucha) y
   con margen para que quepan. */
const LAMP_H = 96, // alto del poste, en px de mundo
  LAMP_PAD = 21, // margen para el núcleo de la bombilla, en px de mundo
  LAMP_BULB = 10, // la bombilla, desde lo alto del poste
  LAMP_CORE = 30, // radio del núcleo
  LAMP_STEPS = 4;
let lampArt: { on: HTMLCanvasElement[]; off: HTMLCanvasElement; w: number; h: number; pad: number } | null =
  null;
function bakeLamp(m: HTMLImageElement) {
  const k = m.height / LAMP_H,
    pad = Math.ceil(LAMP_PAD * k),
    W = m.width + pad * 2,
    H = m.height + pad * 2;
  const canvas = (key: string) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return bakedTex(c, key);
  };
  const plain = canvas('lamp|pad');
  plain.getContext('2d').drawImage(m, pad, pad);
  const on: HTMLCanvasElement[] = [];
  for (let i = 0; i <= LAMP_STEPS; i++) {
    const e = i / LAMP_STEPS,
      col = lampRGB(e),
      c = canvas('lamp|on' + i),
      g = c.getContext('2d'),
      bx = pad + m.width / 2,
      by = pad + LAMP_BULB * k,
      core = g.createRadialGradient(bx, by, 0, bx, by, LAMP_CORE * k);
    // Como lampGlow: más fuerte cuanta más energía.
    core.addColorStop(0, 'rgba(255,252,238,' + Math.min(1, (0.16 + 0.34 * e) * 2.2) + ')');
    core.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = core;
    g.fillRect(0, 0, W, H);
    g.shadowColor = 'rgb(' + col + ')';
    g.shadowBlur = 7 * k;
    g.drawImage(m, pad, pad);
    on.push(c);
  }
  lampArt = { on, off: tinted(plain, 'rgba(16,24,42,.62)'), w: W / k, h: H / k, pad: pad / k };
}
// Un solo objeto que se rellena cada fotograma: nada nuevo en el bucle.
const lampShadow = { t: 'ellipse' as const, x: 0, y: 0, rx: 20, ry: 6, c: 0, a: 0.5 };
const lampActor: ActorSpec = {
  img: null,
  pixel: false,
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  rot: 0,
  sx: 1,
  sy: 1,
  alpha: 1,
  depth: 0,
  pre: [lampShadow],
  post: [],
};
export function lampSpec(): ActorSpec | null {
  const m = IMG.lamp;
  if (!G.lamp || !m.width) return null;
  if (!lampArt) bakeLamp(m);
  const l = loc(),
    e = lampHealth(),
    on = e > 0 && !blackout() && !(G.lamp.out && !siege()),
    base = l.y + 8,
    s = lampActor;
  s.img = on ? lampArt.on[Math.round(Math.max(0, Math.min(1, e)) * LAMP_STEPS)] : lampArt.off;
  s.x = l.x;
  s.y = base + lampArt.pad;
  s.w = lampArt.w;
  s.h = lampArt.h;
  s.alpha = on ? Math.min(1, 0.82 + 0.18 * lampFlicker(e)) : 1;
  s.depth = base;
  // La sombra del pie, igual de oscura aunque el poste parpadee.
  lampShadow.x = l.x + 2;
  lampShadow.y = base + 2;
  lampShadow.a = 0.5 / s.alpha;
  return s;
}
export function drawLampSigns() {
  if (!G.lamp) return;
  const l = loc(),
    f = fuseLoc(),
    e = lampHealth(),
    on = e > 0 && !blackout() && !(G.lamp.out && !siege());
  const c = lampRGB(e);
  // Con la imagen cargada, el poste es un actor (lampSpec); sin ella,
  // uno sencillo aquí.
  if (!IMG.lamp.width) {
    x.save();
    x.translate(l.x, l.y);
    x.strokeStyle = '#576879';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(6, 0);
    x.lineTo(6, -25);
    x.lineTo(0, -29);
    x.stroke();
    x.fillStyle = on ? 'rgba(' + c + ',1)' : '#445062';
    x.fillRect(-6, -32, 12, 5);
    x.restore();
  }
  if (siege()) {
    // vida del poste como arco alrededor de la base
    x.save();
    x.lineWidth = 4;
    x.strokeStyle = '#ffffff26';
    x.beginPath();
    x.arc(l.x, l.y, 30, 0, TAU);
    x.stroke();
    x.strokeStyle = 'rgb(' + c + ')';
    x.beginPath();
    x.arc(l.x, l.y, 30, -Math.PI / 2, -Math.PI / 2 + TAU * e);
    x.stroke();
    x.restore();
  }
  x.font = '800 10px system-ui';
  x.textAlign = 'center';
  if (G.lamp.carry) {
    x.fillStyle = '#ffe2a5';
    x.fillText('VOLVER AQUÍ', l.x, l.y + 16);
  }
  if (f) {
    x.save();
    x.translate(f.x, f.y);
    x.rotate(Math.PI * 0.25);
    x.strokeStyle = '#aff4ff';
    x.fillStyle = '#10303d';
    x.lineWidth = 2;
    const r = 8 + Math.sin(G.now * 7) * 2;
    x.fillRect(-r, -r, r * 2, r * 2);
    x.strokeRect(-r, -r, r * 2, r * 2);
    x.restore();
    x.fillStyle = '#b8f5fb';
    x.fillText('FUSIBLE ' + G.lamp.serial, f.x, f.y - 17);
  }
}
export function renderHUD() {
  if (G.runR) {
    renderRogueHUD();
    return;
  }
  const hp = Math.max(0, Math.ceil(G.p.hp)),
    ratio = Math.max(0, Math.ceil((100 * G.p.hp) / G.p.max)),
    percent = G.lamp ? Math.ceil(siege() ? G.lamp.guard.hp : blackout() ? 0 : G.lamp.energy) : 0;
  const task =
    G.lamp &&
    (G.lamp.carry
      ? 'Lleva el fusible a la farola'
      : G.lamp.fuse
        ? 'Busca el fusible azul'
        : G.lamp.installed === 3
          ? 'Luz estable'
          : 'Resiste hasta que aparezca otro fusible');
  const objective = blackout()
    ? 'APAGÓN · Relés ' +
      G.lamp.relay.done +
      '/2 · ' +
      (G.lamp.relay.progress > 0 ? 'Quédate quieto…' : 'Sigue la señal cian')
    : siege()
      ? 'ASEDIO · Embestida ' +
        Math.min(3, 1 + Math.floor(Math.max(0, SIEGE_COUNT - G.left - 1) / 9)) +
        '/3' +
        (G.lamp.guard.repair > 0
          ? ' · Reparando…'
          : G.lamp.guard.spare && G.lamp.guard.hp <= 63
            ? ' · Acércate al poste para repararlo'
            : '')
      : G.lamp
        ? 'Fusibles ' + G.lamp.installed + '/3 · ' + task
        : '';
  const next =
    '<div class="meter" style="color:#ff8b79"><b>Vida ' +
    hp +
    '</b><span class="track"><i style="width:' +
    ratio +
    '%"></i></span></div><div><b>Oleada ' +
    G.wave +
    (G.lamp ? '/6' : '') +
    '</b><br><small>' +
    G.score +
    ' pts</small></div>' +
    (G.lamp
      ? '<div class="meter" style="color:#ffca76"><b>' +
        (siege() ? 'Farola' : 'Luz') +
        ' ' +
        percent +
        '%</b><span class="track"><i style="width:' +
        percent +
        '%"></i></span></div><div class="goal">' +
        objective +
        '</div>'
      : '');
  setHUD(next);
}
