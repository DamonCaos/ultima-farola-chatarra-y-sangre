// Simulador de jefes: el bot de tools/bot.mjs lucha en el banco de
// jefes (equipo de una partida a esas alturas) con un prestigio dado.
//
//   npm run build
//   node tools/jefes.mjs [--actos 1,2,3] [--kits marks,coil,drone,keeper]
//                        [--semillas 3] [--prestigio 0] [--reflejos 0.22]
//                        [--jefes 1,1,1] [--mordida 1,1,1] [--amenaza …]
//
// Con vida de verdad: mide si gana o cae, cuánto dura y cuánta vida
// pierde (en vidas: daño / vida máxima, contando curas y el Fénix). El
// prestigio son N mejoras al azar, distintas en cada semilla.
import { loadGame } from '../test/harness.mjs';
import { DT, mulberry32, resetBot, setReflexes, steer } from './bot.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? def : process.argv[i + 1];
};
const ACTS = arg('actos', '1,2,3').split(',').map(Number),
  KITS = arg('kits', 'marks,coil,drone,keeper').split(','),
  SEEDS = Number(arg('semillas', 3)),
  PRESTIGE = Number(arg('prestigio', 0)),
  BOSS = arg('jefes', null),
  THREAT = arg('amenaza', null),
  BITE = arg('mordida', null);
setReflexes(Number(arg('reflejos', 0.22)));

function withPrestige(seed) {
  const storage = {};
  if (PRESTIGE > 0) {
    const F = loadGame(storage, { width: 390, height: 844, random: mulberry32(seed * 31337) }).sandbox.Farola;
    F.META.prestige.xp = F.xpForLevel(PRESTIGE);
    F.META.prestige.lvl = PRESTIGE;
    F.META.prestige.pending = PRESTIGE;
    F.prestigeScreen(() => {});
    while (F.META.prestige.pending > 0) F.menuOptions()[0][1]();
  }
  return storage;
}
const summary = {};
for (const act of ACTS)
  for (const kit of KITS)
    for (let s = 1; s <= SEEDS; s++) {
      const storage = withPrestige(s);
      const F = loadGame(storage, { width: 390, height: 844, random: mulberry32(s * 7717 + act) }).sandbox
        .Farola;
      if (BOSS !== null) F.TUNE.boss = BOSS.split(',').map(Number);
      if (THREAT !== null) F.TUNE.growth = THREAT.split(',').map(Number);
      if (BITE !== null) F.TUNE.bite = BITE.split(',').map(Number);
      resetBot();
      // El kit del banco se elige en su menú; aquí se pone a mano.
      F.bossBench();
      while (!F.menuOptions().some((o) => o[0].startsWith('Kit: ' + F.KITS[kit].name)))
        F.menuOptions().find((o) => o[0].startsWith('Kit: '))[1]();
      F.benchStart(act);
      F.menuOptions()[0][1]();
      let t = 0,
        boss = null,
        spawnT = 0,
        lost = 0,
        last = F.G.p.hp;
      while (t < 900 && F.G.state === 'play') {
        steer(F);
        F.update(DT);
        F.G.modal = null;
        F.G.modalQ = [];
        t += DT;
        lost += Math.max(0, last - F.G.p.hp);
        last = F.G.p.hp;
        if (!boss) {
          boss = F.G.Z.find((z) => z.boss);
          if (boss) spawnT = t;
        }
      }
      const won = F.G.state === 'royal',
        res = won ? 'GANA' : F.G.state === 'over' ? 'CAE ' : 'TOPE';
      const fight = t - spawnT,
        lives = lost / F.G.p.max;
      (summary[act] ??= []).push({ won, fight, lives, left: boss ? boss.hp / boss.max : 1 });
      console.log(
        `acto ${act} ${kit.padEnd(6)} semilla ${s} · ${res} · ${fight.toFixed(0)} s · pierde ${lives.toFixed(2)} vidas` +
          (won
            ? ''
            : ` · al jefe le queda un ${Math.round((boss ? Math.max(0, boss.hp) / boss.max : 1) * 100)} %`),
      );
    }
for (const act of ACTS) {
  const r = summary[act],
    wins = r.filter((x) => x.won).length,
    t = r.filter((x) => x.won).map((x) => x.fight);
  console.log(
    `\nActo ${act} con prestigio ${PRESTIGE}: gana ${wins}/${r.length}` +
      (t.length ? ` · dura ${Math.round(t.reduce((a, b) => a + b, 0) / t.length)} s de media al ganar` : '') +
      ` · pierde ${(r.reduce((a, b) => a + b.lives, 0) / r.length).toFixed(2)} vidas de media`,
  );
}
