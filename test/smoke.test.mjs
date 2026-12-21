// Tests de humo contra el build real de Vite: cargan el bundle de
// dist/ con un DOM mínimo simulado y comprueban que el juego arranca
// y que el guardado versionado se comporta. Sin dependencias extra:
// node --test (npm test compila antes con vite build).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { bundleCode, loadGame } from './harness.mjs';

test('el bundle arranca y el menú se construye', () => {
  const { elements } = loadGame();
  assert.ok(elements.menu.innerHTML.length > 0, 'el menú no debería estar vacío');
  assert.match(elements.menu.innerHTML, /farola/i);
});

test('el guardado versionado escribe v1 y lo relee', () => {
  const { sandbox, storage } = loadGame();
  sandbox.Farola.storeSave('farolaTest', { pts: 42 });
  assert.equal(JSON.parse(storage.farolaTest).v, 1);
  const read = sandbox.Farola.loadSave('farolaTest', { pts: 0 }, (d) => typeof d.pts === 'number');
  assert.equal(read.pts, 42);
});

test('datos corruptos o de otra versión caen al valor por defecto', () => {
  const { sandbox } = loadGame({
    corrupto: '{esto no es json',
    futura: JSON.stringify({ v: 99, pts: 7 }),
  });
  const check = (d) => typeof d.pts === 'number';
  assert.equal(sandbox.Farola.loadSave('corrupto', { pts: 0 }, check).pts, 0);
  assert.equal(sandbox.Farola.loadSave('futura', { pts: 0 }, check).pts, 0);
});

test('el formato original sin envolver sigue cargando (migración)', () => {
  const { sandbox } = loadGame({ viejo: JSON.stringify({ pts: 13 }) });
  const read = sandbox.Farola.loadSave('viejo', { pts: 0 }, (d) => typeof d.pts === 'number');
  assert.equal(read.pts, 13);
});

test('el Farolero existe como cuarto kit desbloqueable', () => {
  const { sandbox } = loadGame();
  const kits = sandbox.window.Farola.KITS;
  assert.deepEqual(Object.keys(kits), ['marks', 'coil', 'drone', 'keeper']);
  assert.equal(kits.keeper.name, 'Farolero');
  assert.equal(kits.keeper.fee, 10);
});

test('el Apagador drena luz con tope', () => {
  const { sandbox } = loadGame();
  const drain = sandbox.window.Farola.dimmerDrain;
  assert.equal(drain(0), 0);
  assert.equal(drain(1), 5);
  assert.equal(drain(5), 10);
});

test('la caravana paga premio si cruza o sobrevive', () => {
  const { sandbox } = loadGame();
  const reward = sandbox.window.Farola.caravanReward;
  assert.deepEqual({ ...reward(true) }, { scrap: 12, fichas: 1 });
  assert.deepEqual({ ...reward(false) }, { scrap: 8, fichas: 1 });
});

test('el aviso inicial encola modal con pausa y el OK reanuda', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.state = 'play';
  F.G.wave = 1;
  F.G.runR = { kit: 'marks' };
  F.teachWave();
  // Primer modal: el aviso inicial pedido, con el juego pausado.
  assert.equal(F.G.modal.title, 'La luz es tu vida');
  assert.match(F.G.modal.text, /Recoge chatarra para recargar la luz/);
  assert.equal(F.G.modalQ.length, 1, 'el aviso de movimiento espera en cola');
  F.confirmHint();
  assert.equal(F.G.modal.title, 'Muévete y dispara solo');
  F.confirmHint();
  assert.equal(F.G.modal, null, 'sin modales, el juego reanuda');
  // Una vez por partida: repetir la oleada no vuelve a avisar.
  F.teachWave();
  assert.equal(F.G.modal, null);
  assert.equal(F.G.modalQ.length, 0);
});

test('un aviso durante la pausa espera a que se reanude', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.state = 'pause';
  F.hint('prueba', 'Título', 'Texto');
  assert.equal(F.G.modal, null);
  assert.equal(F.G.modalQ.length, 1);
});

test('balance: oleadas largas con duración estimada suficiente', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  // Enemigos por oleada: de 24 en la 1 a 60 en la 10; luego +1,5 por
  // oleada, con respiro al empezar cada acto.
  assert.equal(F.waveSizeFor(1, null, 'normal'), 24);
  assert.equal(F.waveSizeFor(6, null, 'normal'), 44);
  assert.equal(F.waveSizeFor(10, null, 'normal'), 60);
  assert.equal(F.waveSizeFor(11, null, 'normal'), 49, 'respiro al llegar al parque');
  assert.equal(F.waveSizeFor(12, null, 'normal'), 57);
  assert.equal(F.waveSizeFor(20, null, 'normal'), 75);
  assert.ok(F.waveSizeFor(21, null, 'normal') < F.waveSizeFor(20, null, 'normal'), 'respiro en el infierno');
  assert.equal(F.waveSizeFor(30, null, 'normal'), 90);
  assert.ok(F.waveSizeFor(6, null, 'pesadilla') > F.waveSizeFor(6, null, 'normal'));
  // Duración estimada por spawn: temprana >= 40 s, final de acto >= 60 s.
  const span = (w) => F.waveSizeFor(w, null, 'normal') * F.spawnInterval(w, null, 'normal');
  assert.ok(span(1) >= 40, `oleada 1: ${span(1)}s de spawn`);
  assert.ok(span(6) >= 60, `oleada 6: ${span(6)}s de spawn`);
  for (const w of [10, 20, 30]) assert.ok(span(w) >= 60 && span(w) <= 80, `oleada ${w}: ${span(w)}s de spawn`);
});

test('balance: la luz drena si te alejas y la chatarra la devuelve', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  assert.ok(F.lampDrain(1, 'normal', false) > 1.5);
  assert.ok(F.lampDrain(12, 'normal', false) > 3);
  // El drenaje deja de crecer en la oleada 16: en el infierno no es un muro.
  assert.equal(F.lampDrain(30, 'normal', false), F.lampDrain(16, 'normal', false));
  assert.ok(F.lampDrain(16, 'normal', false) > F.lampDrain(15, 'normal', false));
  assert.ok(F.lampDrain(6, 'normal', true) < F.lampDrain(6, 'normal', false) / 2);
  assert.ok(F.lampDrain(6, 'pesadilla', false) > F.lampDrain(6, 'normal', false));
  assert.equal(F.scrapLightGain(2), 8);
  assert.equal(F.scrapLightGain(2, 1), 8, 'la oleada 1 no cambia');
  assert.ok(F.scrapLightGain(3) > F.scrapLightGain(2));
});

test('balance: la luz por chatarra crece con la oleada, pero menos que el drenaje', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  // Segundos de luz que compra una recogida normal lejos de la farola.
  const secs = (w) => F.scrapLightGain(2, w) / F.lampDrain(w, 'normal', false);
  for (let w = 2; w <= 13; w++) assert.ok(F.scrapLightGain(2, w) > F.scrapLightGain(2, w - 1), 'crece en ' + w);
  const ratio = secs(12) / secs(1);
  // Antes caía a ~0,52 (la chatarra no crecía); a la par sería 1.
  assert.ok(ratio > 0.7 && ratio < 0.85, 'en la 12 compra ' + ratio.toFixed(2) + ' de lo que compraba en la 1');
  assert.ok(F.scrapLightGain(12, 13) <= 18, 'las recogidas grandes siguen topadas');
  // Las dos curvas se paran a la vez: la proporción se mantiene en el infierno.
  assert.equal(F.scrapLightGain(2, 30), F.scrapLightGain(2, 16));
  assert.ok(Math.abs(secs(30) - secs(16)) < 1e-9);
  // takeScrap usa la oleada en curso.
  const F2 = loadGame().sandbox.Farola;
  clearedFirstWave(F2);
  F2.G.wave = 12;
  F2.G.lamp.energy = 20;
  F2.takeScrap({ x: 0, y: 0, val: 2, t0: 0 });
  assert.ok(Math.abs(F2.G.lamp.energy - (20 + F2.scrapLightGain(2, 12))) < 1e-9);
});

test('balance: los zombis aguantan de verdad', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  // Vida base de expedición: matar sin mejoras cuesta varios disparos.
  assert.ok(F.zombieHpFor(1) >= 40, `oleada 1: ${F.zombieHpFor(1)}`);
  assert.ok(F.zombieHpFor(6) >= 75, `oleada 6: ${F.zombieHpFor(6)}`);
  assert.ok(F.zombieHpFor(12) >= 118, `oleada 12: ${F.zombieHpFor(12)}`);
  assert.ok(F.zombieHpFor(12) / F.zombieHpFor(1) > 2.8, 'el escalado por oleada se nota');
  assert.ok(F.zombieHpFor(6, 'pesadilla') > F.zombieHpFor(6, 'normal'));
  assert.ok(F.classicZombieHpFor(12) > F.classicZombieHpFor(6));
  assert.ok(F.classicZombieHpFor(6) >= 60);
});

test('balance: orbes de mejora escasos por oleada', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  assert.equal(F.orbNeedFor(1), 8);
  assert.equal(F.orbNeedFor(6), 11);
  assert.equal(F.orbNeedFor(12), 14);
  // Esperados por oleada de expedición: un momento, no rutina.
  assert.ok(F.expectedOrbsFor(1, F.waveSizeFor(1, null, 'normal')) <= 3);
  assert.ok(F.expectedOrbsFor(6, F.waveSizeFor(6, null, 'normal')) <= 4);
  assert.ok(F.expectedOrbsFor(12, F.waveSizeFor(12, null, 'normal')) <= 5);
});

test('animación: el paso avanza con la distancia y se funde a reposo', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const e = { x: 0, y: 0 };
  F.advanceGait(e, 1 / 60, F.GAIT.player, 0, 0);
  const gait0 = e.gait;
  // Recorre media zancada: la fase avanza media vuelta, no por reloj.
  for (let i = 0; i < 15; i++) { e.x += F.GAIT.player.stride / 30; F.advanceGait(e, 1 / 60, F.GAIT.player, 0, 0); }
  assert.ok(e.gait - gait0 > Math.PI * .8, `fase avanzada: ${e.gait - gait0}`);
  assert.ok(e.gaitAmt > .5, 'a plena marcha la amplitud sube');
  // Al parar, la amplitud se funde a reposo sin corte brusco.
  for (let i = 0; i < 90; i++) F.advanceGait(e, 1 / 60, F.GAIT.player, 0, 0);
  assert.ok(e.gaitAmt < .1, `en reposo: ${e.gaitAmt}`);
});

test('animación: giro con inercia y embestida con anticipación', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  // El giro tiene techo de velocidad angular y envuelve bien.
  const step = F.turnToward(0, Math.PI, 2.3, 1 / 60);
  assert.ok(step > 0 && step <= 2.3 / 60 + 1e-9, `paso de giro: ${step}`);
  assert.ok(F.turnToward(3.1, -3.1, 13, 1 / 60) > 3.1, 'cruza el ±π por el camino corto');
  // La embestida primero se echa atrás y luego se lanza.
  assert.ok(F.lungePose(.16) < -.5, 'anticipación hacia atrás');
  assert.ok(F.lungePose(.48) > 1.4, 'impacto hacia delante');
  assert.ok(Math.abs(F.lungePose(.85)) < .01, 'vuelve a cero al cerrar el ciclo');
  // Cada tipo tiene su ritmo: el rápido pisa corto, el Capataz largo.
  assert.ok(F.GAIT.fast.stride < F.GAIT.normal.stride);
  assert.ok(F.GAIT.boss.stride > F.GAIT.brute.stride);
  assert.ok(F.GAIT.brute.bob < F.GAIT.fast.bob, 'el blindado rebota menos');
});

test('arena 2.5D: profundidad ±8% y frames del ciclo de paso', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  assert.ok(Math.abs(F.depthScale(0, 800) - .92) < 1e-9, 'arriba mengua');
  assert.ok(Math.abs(F.depthScale(800, 800) - 1.08) < 1e-9, 'abajo crece');
  assert.ok(F.depthScale(600, 800) > F.depthScale(200, 800), 'monótona con la y');
  assert.equal(F.frameIndex(0, 4, 0), 0, 'en reposo, pose de guardia');
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(F.frameIndex(i / 40 * Math.PI * 2, 4, 1));
  assert.equal(seen.size, 4, 'un ciclo recorre los 4 frames');
  assert.equal(F.frameIndex(Math.PI * 2, 4, 1), 0, 'el ciclo se repite');
});

function bossScene(F) {
  F.G.state = 'play';
  F.G.wave = 12;
  F.G.runR = { diff: 'normal', earned: 0, rings: [], motes: [] };
  F.G.lamp = { energy: 80, installed: 3, carry: false, fuse: null, serial: 0, out: false };
  F.G.fx = { dcd: 0, dmax: 3, inv: 0, stop: 0, trail: [], flank: null, acid: [] };
  F.G.p = { x: 700, y: 400, hp: 100, max: 100, arm: 1 };
  const boss = { x: 300, y: 400, r: 35, kind: 'boss', boss: 1, hp: 1080, max: 1080, sp: 72, col: '#e45b52', hit: 0, ph: 0 };
  F.G.Z = [boss];
  F.G.F = [];
  return boss;
}

test('el Capataz entra en furia al cruzar el 60 % (50 % en las clásicas), una sola vez y con aviso', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const boss = bossScene(F);
  boss.hp = 649;
  F.tickBoss(.016);
  assert.ok(!boss.enraged, 'por encima del 60 % sigue en fase 1');
  assert.equal(F.G.modal, null);
  boss.hp = 648;
  F.tickBoss(.016);
  assert.equal(boss.phase, 2);
  assert.ok(boss.enraged);
  assert.ok(boss.sp > 100 && boss.sp < 102, `corre más: ${boss.sp}`);
  assert.equal(F.G.modal.title, 'El Capataz se enfurece');
  F.confirmHint();
  // No se re-dispara: ni modal nuevo ni más velocidad.
  const sp = boss.sp;
  for (let i = 0; i < 30; i++) F.tickBoss(.1);
  assert.equal(F.G.modal, null);
  assert.equal(boss.sp, sp);
  // En las variantes clásicas sigue entrando a media vida.
  const classic = bossScene(F);
  F.G.runR = null;
  classic.hp = 541;
  F.tickBoss(.016);
  assert.ok(!classic.enraged);
  classic.hp = 540;
  F.tickBoss(.016);
  assert.ok(classic.enraged);
  assert.ok(classic.sp > 94 && classic.sp < 96, `clásico: ${classic.sp}`);
});

test('la carga se telegrafía, se esquiva y deja al Capataz expuesto', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const boss = bossScene(F);
  boss.hp = 500;
  F.tickBoss(.016);
  F.confirmHint();
  // Espera a que decida cargar (enrage + cooldown), a 400 px.
  for (let i = 0; i < 60 && boss.bossState !== 'windup'; i++) F.tickBoss(.1);
  assert.equal(boss.bossState, 'windup', 'primero el aviso, no la carga directa');
  assert.ok(Math.abs(boss.chargeA) < .01, 'apunta al jugador, hacia la derecha');
  // Con la dirección ya bloqueada, el jugador se aparta de la
  // línea: la carga pasa de largo y falla.
  for (let i = 0; i < 6; i++) F.tickBoss(.1);
  F.G.p.y = 650;
  for (let i = 0; i < 40 && !boss.second; i++) F.tickBoss(.1);
  // En la expedición, tras fallar, carga otra vez con un aviso corto.
  assert.equal(boss.bossState, 'windup', 'segunda carga');
  assert.ok(boss.bossT <= 0.5);
  for (let i = 0; i < 2; i++) F.tickBoss(.1);
  F.G.p.y = 150;
  for (let i = 0; i < 40 && boss.bossState !== 'exposed'; i++) F.tickBoss(.1);
  assert.equal(boss.bossState, 'exposed', 'esquivadas las dos, queda expuesto');
  assert.ok(!boss.second, 'la siguiente vuelve a empezar por la primera');
  assert.equal(F.G.p.hp, 100, 'esquivada: sin daño');
  assert.ok(boss.bossT > 1.5, `ventana de castigo: ${boss.bossT}s`);
});

test('si la carga pilla, daño fuerte y empuje; el rugido llama a la horda y estrecha la luz', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const boss = bossScene(F);
  boss.hp = 500;
  F.tickBoss(.016);
  F.confirmHint();
  boss.bossState = 'idle'; boss.chargeCd = 0; boss.roarCd = 99;
  for (let i = 0; i < 40 && boss.bossState !== 'recover'; i++) F.tickBoss(.1);
  assert.equal(F.G.p.hp, 100 - F.bossChargeDamage(), 'carga en Normal: 32 de daño por la mordida del acto');
  assert.equal(F.bossChargeDamage(), 32 * F.TUNE.bite[0]);
  assert.ok(F.G.p.x > 820, `empuje en la dirección de la carga: ${F.G.p.x}`);
  // Rugido: mini-horda desde los bordes y -10 de energía de farola.
  boss.bossState = 'idle'; boss.roarCd = 0; boss.chargeCd = 99;
  F.tickBoss(.016);
  assert.equal(boss.bossState, 'roar', 'primero ruge con aviso');
  for (let i = 0; i < 20 && F.G.Z.length === 1; i++) F.tickBoss(.1);
  assert.equal(F.G.Z.length, 1 + 6, 'seis cuerpos en Normal');
  assert.equal(F.G.lamp.energy, 70);
  // Pesadilla pega y llama más.
  F.G.runR.diff = 'pesadilla';
  assert.equal(F.bossChargeDamage(), 32 * F.TUNE.bite[0] * 1.25);
  assert.equal(F.bossMiniHordeSize(), 8);
  // Las variantes clásicas siguen con cinco.
  F.G.runR = null;
  assert.equal(F.bossMiniHordeSize(), 5);
});

test('anti-softlock: el Apagador no canaliza fuera de pantalla en móvil estrecho', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.W = 390; F.G.H = 700; // móvil en vertical: farola a 195 px del borde
  F.G.VW = 390; F.G.VH = 700; // el alcance se mide con la ventana visible
  assert.ok(F.dimmerRange() < 195, `alcance adaptado: ${F.dimmerRange()}`);
  const dimmer = { x: -26, y: 343, r: 15, kind: 'dimmer', hp: 90, max: 90, sp: 60, col: '#5f6fb8', hit: 0, ph: 0 };
  assert.equal(F.dimmerChanneling(dimmer), false, 'recién aparecido fuera: sigue andando, no drena');
  dimmer.x = 40; // ya dentro y dentro del alcance adaptado
  assert.equal(F.dimmerChanneling(dimmer), true, 'dentro de la arena sí canaliza, a la vista');
  dimmer.x = 195; dimmer.y = 343 - 220; // a 220 px pero por encima del HUD
  assert.equal(F.dimmerChanneling(dimmer), false, 'tras el HUD tampoco se planta');
});

test('anti-softlock: un enemigo atascado fuera de pantalla es rescatado a la arena', () => {
  const { sandbox, storage } = loadGame();
  const F = sandbox.window.Farola;
  F.G.W = 390; F.G.H = 700; F.G.wave = 7; F.G.left = 0;
  F.G.fx = { dcd: 0, dmax: 3, inv: 0, stop: 0, trail: [], flank: null, acid: [] };
  F.G.p = { x: 300, y: 600, hp: 100, max: 100, arm: 1 };
  F.G.F = [];
  const dimmer = { x: -26, y: 343, r: 15, kind: 'dimmer', hp: 90, max: 90, sp: 60, col: '#5f6fb8', hit: 0, ph: 0, channel: true };
  F.G.Z = [dimmer];
  F.tickRescue(0); // primera vista: fija el ancla
  assert.equal(F.tickRescue(3.9), 0, 'aún no: margen de 4 s fuera de pantalla');
  assert.equal(F.tickRescue(.2), 1, 'pasado el margen, rescate');
  assert.ok(dimmer.x >= 36 && dimmer.x <= 390 - 36 && dimmer.y >= 96 && dimmer.y <= 700 - 36,
    `dentro de la arena visible: (${dimmer.x},${dimmer.y})`);
  assert.ok(dimmer.rescueT > 0, 'marcado objetivo prioritario');
  assert.equal(dimmer.channel, false);
  const log = JSON.parse(storage.farolaLog);
  assert.ok(log.some((e) => e.kind === 'softlock' && /dimmer/.test(e.msg)), 'queda en el registro');
});

test('anti-softlock: valores NaN se sanean y el enemigo vuelve a la arena', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.W = 390; F.G.H = 700; F.G.wave = 8; F.G.left = 5;
  F.G.fx = { dcd: 0, dmax: 3, inv: 0, stop: 0, trail: [], flank: null, acid: [] };
  F.G.p = { x: NaN, y: 100, hp: 100, max: 100, arm: 1 };
  F.G.F = [];
  const z = { x: NaN, y: 300, r: 13, kind: 'normal', hp: NaN, max: 80, sp: 60, col: '#7f9e66', hit: 0, ph: 0 };
  F.G.Z = [z];
  assert.equal(F.tickRescue(.016), 1);
  assert.ok(Number.isFinite(z.x) && Number.isFinite(z.y) && z.hp > 0, 'enemigo saneado');
  assert.ok(Number.isFinite(F.G.p.x), 'jugador devuelto al centro');
  assert.ok(F.readLog().some((e) => e.kind === 'nan'), 'apuntado en el registro');
});

test('la gota verde del escupidor tiene radio con tope', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  assert.equal(F.spitMarkerRadius(2.2), 4, 'en reposo, pequeña');
  assert.ok(F.spitMarkerRadius(.2) > 4 && F.spitMarkerRadius(.2) < 8, 'crece al acercarse el escupitajo');
  assert.equal(F.spitMarkerRadius(0), 8, 'justo antes de escupir, máximo');
  assert.equal(F.spitMarkerRadius(-600), 8, 'aunque sc se fuera a negativo, no pasa de 8 (la mancha verde)');
});

test('registro de errores: tope de 60, lectura y borrado, solo en local', () => {
  const { sandbox, storage } = loadGame();
  const F = sandbox.window.Farola;
  F.clearLog();
  assert.equal(F.readLog().length, 0);
  for (let i = 0; i < 75; i++) F.logEvent('error', 'fallo ' + i);
  const entries = F.readLog();
  assert.equal(entries.length, 60, 'tope de 60 entradas');
  assert.equal(entries[0].msg, 'fallo 15', 'se quedan las más recientes');
  assert.match(F.logText(), /\[error\] fallo 74/);
  assert.ok(storage.farolaLog, 'persistido en localStorage');
  F.clearLog();
  assert.equal(F.readLog().length, 0);
  assert.equal(F.logText(), 'Versión ' + F.VERSION + '\nSin errores registrados.', 'con la versión delante');
});

test('contrato: el botón de renunciar promete lo mismo que paga', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.window.Farola;
  F.G.wave = 3;
  F.G.p = { hp: 100, max: 100 };
  F.G.runR = { kit: 'marks', scrap: 0, ev: {}, lvl: {}, earned: 0, invest: 0, diff: 'normal' };
  F.evolutionShop(true);
  const buttons = elements.menu.children.filter((b) => typeof b.onclick === 'function');
  const swap = buttons.find((b) => /Cambiar premio/.test(b.textContent));
  assert.ok(swap, 'hay botón de cambiar premio');
  const promised = Number(swap.textContent.match(/(\d+) de chatarra/)[1]);
  swap.onclick();
  assert.equal(promised, F.EVO_SWAP_SCRAP);
  assert.equal(F.G.runR.scrap, promised, 'paga exactamente lo prometido');
});

test('anti-softlock: un zombi congelado no se rescata como atascado', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.W = 390; F.G.H = 700; F.G.wave = 7; F.G.left = 5;
  F.G.fx = { dcd: 0, dmax: 3, inv: 0, stop: 0, trail: [], flank: null, acid: [], hielo: 8 };
  F.G.p = { x: 200, y: 350, hp: 100, max: 100, arm: 1 };
  F.G.F = [];
  const z = { x: -26, y: 343, r: 13, kind: 'normal', hp: 50, max: 50, sp: 60, col: '#7f9e66', hit: 0, ph: 0 };
  F.G.Z = [z];
  F.tickRescue(0);
  for (let i = 0; i < 8; i++) assert.equal(F.tickRescue(1), 0, 'congelado no cuenta');
  assert.equal(z.x, -26, 'sigue donde estaba');
  F.G.fx.hielo = 0;
  F.tickRescue(0);
  assert.equal(F.tickRescue(3.9), 0, 'el margen empieza al descongelar');
  assert.equal(F.tickRescue(.2), 1);
});

test('resize: la chatarra y la lluvia ácida se reescalan con el mundo', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const before = F.worldSize(1280, 800), after = F.worldSize(400, 800);
  assert.equal(F.G.W, before.w);
  F.G.p = { x: 640, y: 400, hp: 100, max: 100 };
  F.G.fx = { dcd: 0, dmax: 3, inv: 0, stop: 0, trail: [], flank: null, acid: [] };
  const drop = { x: 1200, y: 700, val: 2, t0: 0 };
  const acid = { x: 1000, y: 100, r: 45, t: 1, max: 1, hit: false };
  F.G.runR = { drops: [drop], debt: [acid], caravan: null };
  sandbox.innerWidth = 400; sandbox.innerHeight = 800;
  F.size();
  assert.equal(F.G.VW, 400);
  assert.equal(F.G.W, after.w);
  assert.ok(drop.x <= F.G.W && drop.y <= F.G.H, `chatarra dentro: (${drop.x},${drop.y})`);
  assert.ok(Math.abs(drop.x - 1200 * after.w / before.w) < 1e-9);
  assert.ok(Math.abs(acid.x - 1000 * after.w / before.w) < 1e-9);
});

test('resize: al girar, la bomba vuelve junto a la farola por su lado', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  F.drillStart(0, 'rules');
  for (let i = 0; i < 20 && F.G.modal; i++) F.confirmHint();
  const bomb = F.G.runR.bomb;
  const side = Math.sign(bomb.x - F.loc().x);
  const gap = Math.hypot(bomb.x - F.loc().x, bomb.y - F.loc().y);
  for (const [w, h] of [[400, 800], [800, 400], [1280, 800]]) {
    sandbox.innerWidth = w; sandbox.innerHeight = h;
    F.size();
    const l = F.loc(), at = F.bombSpot(side);
    assert.equal(bomb.x, at.x, `${w}×${h}: x junto a la farola`);
    assert.equal(bomb.y, at.y, `${w}×${h}: y junto a la farola`);
    assert.equal(Math.sign(bomb.x - l.x), side, `${w}×${h}: mismo costado`);
    assert.ok(Math.hypot(bomb.x - l.x, bomb.y - l.y) < 100, `${w}×${h}: pegada a la farola`);
  }
  assert.ok(Math.abs(Math.hypot(bomb.x - F.loc().x, bomb.y - F.loc().y) - gap) < 1e-9, 'al volver, donde estaba');
});

test('resize: los peligros de los jefes se reescalan con el mundo', () => {
  for (const [act, kinds] of [[2, ['seeds', 'patches']], [3, ['orbs']]]) {
    const { sandbox, elements } = loadGame();
    const F = sandbox.Farola;
    F.benchStart(act);
    button(elements, 'Luchar contra').onclick();
    for (let i = 0; i < 20 && F.G.modal; i++) F.confirmHint();
    F.G.p.hp = F.G.p.max = 99999;
    for (let i = 0; i < 400 && kinds.some((k) => !F.bossFxState()[k]); i++) {
      F.update(0.05);
      for (let j = 0; j < 20 && F.G.modal; j++) F.confirmHint();
    }
    for (const k of kinds) assert.ok(F.bossFxState()[k], `acto ${act}: hay ${k}`);
    const hz = F.bossHazards();
    const live = (list) => list.filter((o) => o.live !== false);
    const snap = (o) => [o.x, o.y, o.x0, o.y0, o.x1, o.y1];
    const before = kinds.map((k) => live(hz[k]).map(snap));
    const boss = F.G.Z.find((z) => z.boss), bx = boss.x, by = boss.y;
    const W = F.G.W, H = F.G.H;
    sandbox.innerWidth = 800; sandbox.innerHeight = 400;
    F.size();
    const kx = F.G.W / W, ky = F.G.H / H;
    assert.ok(kx < 1 && ky < 1 && kx !== ky, 'el mundo cambia de forma');
    assert.ok(Math.abs(boss.x - bx * kx) < 1e-9 && Math.abs(boss.y - by * ky) < 1e-9);
    kinds.forEach((k, i) => {
      const after = live(hz[k]).map(snap);
      assert.equal(after.length, before[i].length);
      after.forEach((v, j) =>
        v.forEach((n, m) => {
          if (n === undefined) return;
          const want = before[i][j][m] * (m % 2 ? ky : kx);
          assert.ok(Math.abs(n - want) < 1e-9, `acto ${act}, ${k}[${j}]: ${n} ≠ ${want}`);
        }),
      );
    });
  }
});

test('vista: en una pantalla grande se amplía para ver lo mismo que en 1280×800; el móvil no cambia', () => {
  const { sandbox, elements } = loadGame({}, { width: 1920, height: 1080, dpr: 1 });
  const F = sandbox.window.Farola;
  const z = 1080 / 800;
  assert.ok(Math.abs(F.G.zoom - z) < 1e-9, `zoom ${F.G.zoom}`);
  assert.ok(Math.abs(F.G.VH - 800) < 1e-9 && Math.abs(F.G.VW - 1920 / z) < 1e-9, 'vista en px de mundo');
  const w = F.worldSize(F.G.VW, F.G.VH);
  assert.equal(F.G.W, w.w, 'el mundo sale de la vista, no de la ventana');
  assert.equal(elements.c.width, 1920, 'la capa sigue a la resolución de la pantalla');
  // El joystick se guarda en px de la capa: bajo el dedo y con su radio.
  elements.c.onpointerdown({ pointerId: 1, clientX: 270, clientY: 540 });
  assert.ok(Math.abs(F.G.joy.ox - 200) < 1e-9 && Math.abs(F.G.joy.oy - 400) < 1e-9);
  elements.c.onpointermove({ pointerId: 1, clientX: 270 + 200, clientY: 540 });
  assert.ok(Math.abs(F.G.joy.x - F.G.joy.ox - 40) < 1e-9, 'tope del joystick en 40 px de capa');
  elements.c.onpointerup({ pointerId: 1 });
  // Móvil y portátil: sin zoom, como antes.
  for (const [vw, vh] of [[390, 844], [844, 390], [1280, 800], [1366, 768]]) {
    sandbox.innerWidth = vw; sandbox.innerHeight = vh;
    F.size();
    assert.equal(F.G.zoom, 1, `${vw}×${vh}`);
    assert.equal(F.G.VW, vw);
  }
  // Un 4K no amplía sin fin.
  sandbox.innerWidth = 7680; sandbox.innerHeight = 4320;
  F.size();
  assert.equal(F.G.zoom, 3);
});

test('joystick: solo el dedo que lo creó lo suelta; un segundo dedo no lo roba', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.window.Farola;
  const c = elements.c;
  c.onpointerdown({ pointerId: 1, clientX: 100, clientY: 100 });
  c.onpointerdown({ pointerId: 2, clientX: 300, clientY: 300 });
  assert.equal(F.G.joy.id, 1, 'el segundo dedo no sustituye al primero');
  c.onpointerup({ pointerId: 2 });
  assert.ok(F.G.joy, 'levantar otro dedo no suelta el joystick');
  c.onpointerup({ pointerId: 1 });
  assert.equal(F.G.joy, null);
});

test('teclas: al perder el foco se sueltan todas', () => {
  const { sandbox, listeners } = loadGame();
  const F = sandbox.window.Farola;
  for (const fn of listeners.keydown) fn({ key: 'D', repeat: false, preventDefault() {} });
  assert.equal(F.G.keys.d, 1);
  for (const fn of listeners.blur) fn();
  assert.ok(!F.G.keys.d, 'tecla liberada');
});

test('gráficos: sacudida suave, acotada y que se apaga sola', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  // Continua: dos instantes muy próximos dan offsets próximos (sin saltos).
  const a = F.shakeOffset(1.000, 10), b = F.shakeOffset(1.004, 10);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 4, 'sin saltos entre frames');
  // Acotada aunque el golpe sea enorme.
  for (let t = 0; t < 2; t += .05) {
    const o = F.shakeOffset(t, 999);
    assert.ok(Math.abs(o.x) <= 18 && Math.abs(o.y) <= 18);
  }
  // Se apaga en menos de un segundo desde un golpe fuerte.
  let s = 16, t = 0;
  while (s > 0 && t < 2) { s = F.decayShake(s, 1 / 60); t += 1 / 60; }
  assert.equal(s, 0);
  assert.ok(t < 1, `apagada en ${t.toFixed(2)} s`);
});

test('gráficos: el arte se reduce en pantallas pequeñas, con suelo', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  assert.equal(F.artScale(1280, 800), 1, 'escritorio: tamaño completo');
  assert.equal(F.artScale(390, 664), .78, 'móvil vertical: reducido con suelo');
  const tablet = F.artScale(768, 560);
  assert.ok(tablet > .78 && tablet < 1, 'intermedio en tableta');
});

test('gráficos: el zombi abatido cae, se funde y desaparece', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.W = 1280; F.G.H = 800; F.G.wave = 1; F.G.runR = null;
  F.G.p = { x: 0, y: 0, hp: 100, max: 100, vamp: 0, boom: 0, kc: 0, need: 99, luck: 0 };
  F.G.F = []; F.G.D = []; F.G.dead = []; F.G.fx = { stop: 0 };
  const z = { x: 100, y: 100, r: 13, kind: 'normal', hp: 5, max: 5, sp: 50, col: '#7f9e66', hit: 0, ph: 0 };
  F.G.Z = [z];
  F.hurt(z, 10);
  assert.equal(F.G.dead.length, 1, 'queda un cadáver para la animación');
  assert.equal(F.G.dead[0].z, z);
  assert.equal(F.corpseFall(0), 0);
  assert.equal(F.corpseFall(.3), 1, 'en el suelo en ~0,26 s');
  assert.equal(F.corpseAlpha(.2), 1, 'aún visible mientras cae');
  assert.equal(F.corpseAlpha(F.CORPSE_TIME), 0, 'fundido del todo al final');
});

test('fluidez: el fotograma se reparte en subpasos de 1/60 s como mucho', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const at60 = F.frameSteps(1 / 60);
  assert.equal(at60.n, 1, 'a 60 fps, un paso');
  const at120 = F.frameSteps(1 / 120);
  assert.equal(at120.n, 1, 'a 120 Hz, un paso por fotograma');
  const at20 = F.frameSteps(0.05);
  assert.equal(at20.n, 3, 'a 20 fps, tres pasos: no va a cámara lenta');
  assert.ok(Math.abs(at20.dt * at20.n - 0.05) < 1e-9, 'se simula todo el tiempo real');
  const hitch = F.frameSteps(2);
  assert.equal(hitch.total, 0.1, 'un tirón largo (pestaña en segundo plano) se recorta');
  assert.equal(F.frameSteps(NaN).total, 0);
});

test('esquiva: quieto, sale lejos del zombi; moviéndote, hacia donde vas', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.p = { x: 400, y: 400, mx: 0, my: 0, a: 0 };
  F.G.Z = [{ x: 460, y: 400, hp: 10 }]; // zombi a la derecha, apuntándole
  const a = F.dashAngle();
  assert.ok(Math.cos(a) < -0.9, 'se aleja hacia la izquierda, no hacia el zombi');
  F.G.p.mx = 0; F.G.p.my = 1;
  assert.ok(Math.abs(F.dashAngle() - Math.PI / 2) < 1e-9, 'moviéndote manda tu dirección');
});

test('disparo: el Apagador canalizando y el del poste tienen prioridad', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const normal = { kind: 'normal' }, dimmer = { kind: 'dimmer', channel: true }, sapper = { kind: 'sapper', sapper: true };
  assert.ok(F.targetScore(dimmer, 300) < F.targetScore(normal, 200), 'el Apagador lejos gana a un normal');
  assert.ok(F.targetScore(sapper, 300) < F.targetScore(normal, 200));
  assert.ok(F.targetScore(normal, 40) < F.targetScore(dimmer, 300), 'uno encima sigue ganando');
  assert.equal(F.targetScore({ kind: 'dimmer', channel: false }, 300), 300, 'sin canalizar, sin prioridad');
});

test('torreta y clones apuntan al zombi vivo más cercano', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const lejos = { x: 900, y: 900, hp: 10 }, cerca = { x: 110, y: 100, hp: 10 }, muerto = { x: 101, y: 100, hp: 0 };
  F.G.Z = [lejos, muerto, cerca];
  assert.equal(F.nearestZombie({ x: 100, y: 100 }), cerca);
  F.G.Z = [];
  assert.equal(F.nearestZombie({ x: 0, y: 0 }), undefined);
});

test('ajustes: valores por defecto, guardado y datos corruptos', () => {
  const { sandbox, storage } = loadGame();
  const F = sandbox.window.Farola;
  assert.deepEqual({ ...F.readOpts() }, { vol: 0.75, shake: 1, lite: false, sfx: 1, ui: 1, music: 1, rec: true });
  F.OPTS.vol = 0.25; F.OPTS.shake = 0; F.OPTS.lite = true; F.OPTS.music = 0.5; F.OPTS.rec = false;
  F.saveOpts();
  const saved = JSON.parse(storage.farolaOpts);
  assert.equal(saved.v, 1);
  assert.deepEqual({ ...F.readOpts() }, { vol: 0.25, shake: 0, lite: true, sfx: 1, ui: 1, music: 0.5, rec: false });
  const bad = loadGame({ farolaOpts: JSON.stringify({ v: 1, vol: 7, shake: -3, sfx: 4, ui: -1, music: 'x' }) });
  assert.deepEqual(
    { ...bad.sandbox.Farola.readOpts() },
    { vol: 1, shake: 0, lite: false, sfx: 1, ui: 0, music: 1, rec: true },
    'valores fuera de rango se recortan; lo que no es un número, a tope',
  );
  // Un guardado de antes de los canales los toma a tope, y las
  // grabaciones, encendidas; conserva lo suyo.
  const old = loadGame({ farolaOpts: JSON.stringify({ v: 1, vol: 0.5, shake: 0.5, lite: true }) });
  assert.deepEqual(
    { ...old.sandbox.Farola.OPTS },
    { vol: 0.5, shake: 0.5, lite: true, sfx: 1, ui: 1, music: 1, rec: true },
  );
  assert.equal(F.volumeLabel(0), 'Silencio');
});

/* AudioContext simulado: cuenta lo que se crea y guarda las
   ganancias, para probar audio.ts sin navegador. */
function fakeAudio(sandbox) {
  const log = { made: 0, osc: 0, src: 0, gains: [], oscs: [], panners: [], takes: [], bufs: [], ctx: null };
  const param = (v = 0) => ({
    value: v,
    targets: [],
    setValueAtTime(x) { this.value = x; },
    exponentialRampToValueAtTime() {},
    linearRampToValueAtTime() {},
    setTargetAtTime(x, t) { this.value = x; this.targets.push([x, t]); },
    cancelScheduledValues() { this.targets.length = 0; },
  });
  // Cada nodo apunta a dónde se conecta (to), para seguir la ruta.
  const node = (extra = {}) => ({
    connect(n) { this.to = n; return n; },
    start() {},
    stop() {},
    ...extra,
  });
  sandbox.AudioContext = class {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.state = 'suspended';
      this.destination = node();
      log.made++;
      log.ctx = this;
    }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    createGain() { const g = node({ gain: param(1) }); log.gains.push(g); return g; }
    createOscillator() { log.osc++; const o = node({ frequency: param(), type: '' }); log.oscs.push(o); return o; }
    // Las fuentes con un búfer de grabación (con url) se apuntan al empezar.
    createBufferSource() {
      log.src++;
      return node({
        buffer: null,
        playbackRate: param(1),
        start(...at) { if (this.buffer?.url) log.takes.push({ url: this.buffer.url, at, rate: this.playbackRate.value, out: this.to }); },
      });
    }
    // Como el navegador: cada búfer recuerda su fichero y empieza con
    // 40 muestras de silencio (el del codificador MP3).
    decodeAudioData(data, ok) {
      const d = new Float32Array(800).fill(0.5, 40);
      const buf = { url: data.url, duration: 0.1, sampleRate: 8000, getChannelData: () => d };
      ok(buf);
      return Promise.resolve(buf);
    }
    createBiquadFilter() { return node({ frequency: param(), Q: param(1), gain: param(), type: '' }); }
    createStereoPanner() { const p = node({ pan: param() }); log.panners.push(p); return p; }
    createDynamicsCompressor() { return node({ threshold: param(), ratio: param() }); }
    createDelay() { return node({ delayTime: param() }); }
    // Los búferes horneados (música, ambiente, ruido) se guardan para
    // poder mirar sus muestras.
    createBuffer(_ch, len, sr = 8000) { const d = new Float32Array(len); log.bufs.push(d); return { sampleRate: sr, getChannelData: () => d }; }
  };
  return log;
}

test('sonido: sin audio no pasa nada, y con audio no toca el azar de la partida', () => {
  let calls = 0;
  const { sandbox } = loadGame({}, { random: () => (calls++, 0.5) });
  const F = sandbox.Farola;
  // Sin AudioContext (Node, navegador sin audio): ni error ni sonido.
  F.unlockAudio();
  assert.equal(F.sfx('shot'), false);
  assert.equal(F.audioState().state, 'none');
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  assert.equal(F.audioState().state, 'running');
  const before = calls;
  for (const name of Object.keys(F.SFX)) {
    log.ctx.currentTime += 3;
    assert.equal(F.sfx(name), true, name + ' suena');
  }
  F.sfx('bombCut', 1.5);
  F.sfx('bombTick', 1240 / 980, 0.07 / 0.04);
  assert.equal(calls, before, 'el sonido usa su propio azar, no R()');
  assert.ok(log.osc > 50 && log.src > 3);
});

test('sonido: cada efecto tiene sus voces, su hueco mínimo y hay un tope global', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  const ac = log.ctx;
  ac.currentTime = 1;
  assert.equal(F.sfx('kill'), true);
  assert.equal(F.sfx('kill'), false, 'dos bajas en el mismo instante: una');
  // Bajas seguidas: nunca más de 4 a la vez; al acabar, vuelve a haber hueco.
  let played = 1;
  for (let i = 1; i < 12; i++) {
    ac.currentTime = 1 + i * 0.031;
    if (F.sfx('kill')) played++;
    assert.ok(F.audioState().voices <= F.SFX.kill.voices);
  }
  assert.ok(played < 12 && played >= 6, 'unas suenan y otras se saltan: ' + played);
  ac.currentTime += 1;
  assert.equal(F.sfx('kill'), true);
  // Todo a la vez: el tope global manda.
  ac.currentTime += 5;
  const names = Object.keys(F.SFX);
  const ok = names.filter((n) => F.sfx(n)).length;
  assert.equal(ok, F.audioState().max);
  assert.ok(ok < names.length);
  // Un efecto con capas crea sus nodos y nada más: uno por capa.
  ac.currentTime += 5;
  const osc = log.osc, src = log.src;
  F.sfx('kill');
  const layers = F.SFX.kill.layers;
  assert.equal(log.osc - osc, layers.filter((l) => l.k === 'osc').length);
  assert.equal(log.src - src, layers.filter((l) => l.k === 'noise').length);
});

test('sonido: lo frecuente deja voces libres para lo importante', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  log.ctx.currentTime = 1;
  // Prioridad 0 (disparos, gruñidos): como mucho 14 a la vez, aunque
  // se toquen todos sin parar durante un segundo.
  const low = Object.keys(F.SFX).filter((n) => F.SFX[n].prio === 0 && F.SFX[n].bus === 'sfx');
  let most = 0;
  for (let step = 0; step < 30; step++) {
    log.ctx.currentTime += 0.031;
    for (const name of low) F.sfx(name);
    most = Math.max(most, F.audioState().voices);
  }
  assert.equal(most, 14);
  assert.equal(F.audioState().voices, 14);
  assert.equal(F.sfx('zHit'), false, 'lo frecuente ya no entra');
  // Lo importante sí: el daño y un jefe.
  assert.equal(F.sfx('hurt'), true);
  assert.equal(F.sfx('devourerBite'), true);
});

test('sonido: suena del lado de la pantalla donde pasa y se agacha con los golpes grandes', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  const ac = log.ctx;
  ac.currentTime = 1;
  F.G.view = { x: 0, y: 0 };
  F.G.VW = 400;
  F.G.VH = 800;
  const duck = log.gains[4];
  // Ruta de la primera capa de lo que suene ahora: ganancia → panner.
  const route = (fn) => {
    const g = log.gains.length;
    fn();
    const layer = log.gains[g];
    return { pan: layer.to.pan?.value, low: layer.to.to === duck, v: layer.gain.value };
  };
  const left = route(() => F.sfxAt('kill', 10, 400));
  assert.equal(left.pan, -0.6);
  assert.ok(left.low, 'lo frecuente pasa por el agachado');
  ac.currentTime += 1;
  assert.equal(route(() => F.sfxAt('kill', 395, 400)).pan, 0.6);
  ac.currentTime += 1;
  const mid = route(() => F.sfxAt('foremanRoar', 200, 400));
  assert.equal(mid.pan, 0);
  assert.ok(!mid.low, 'un jefe no se agacha');
  // Fuera de la pantalla, más bajo; muy lejos, al mínimo.
  ac.currentTime += 1;
  const near = route(() => F.sfxAt('kill', 200, 400)).v;
  ac.currentTime += 1;
  const off = route(() => F.sfxAt('kill', 200, 1050)).v;
  ac.currentTime += 1;
  const far = route(() => F.sfxAt('kill', 200, 5000)).v;
  assert.ok(off < near && far < off, [near, off, far].join(' '));
  assert.ok(Math.abs(far / near - 0.3) < 1e-9);
  // La explosión de la bomba agacha lo frecuente y luego lo devuelve.
  ac.currentTime += 3;
  F.sfx('bombBlast');
  assert.deepEqual(
    duck.gain.targets.map(([v]) => +v.toFixed(2)),
    [0.2, 1],
  );
  assert.ok(duck.gain.targets[1][1] > ac.currentTime, 'vuelve más tarde');
  // Sin StereoPannerNode (iOS antiguo) suena igual, en el centro.
  const old = loadGame();
  const log2 = fakeAudio(old.sandbox);
  delete old.sandbox.AudioContext.prototype.createStereoPanner;
  old.sandbox.Farola.unlockAudio();
  log2.ctx.currentTime = 1;
  assert.equal(old.sandbox.Farola.sfxAt('kill', 0, 0), true);
  assert.equal(log2.panners.length, 0);
});

test('sonido: la partida es idéntica con y sin sonido', () => {
  const run = (withAudio) => {
    let calls = 0,
      seed = 12345;
    const random = () => {
      calls++;
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const { sandbox } = loadGame({}, { random });
    const F = sandbox.Farola;
    const log = withAudio ? fakeAudio(sandbox) : null;
    F.start('rogue', 0, 'marks', false, 'normal');
    for (let i = 0; i < 2000 && F.G.state === 'play'; i++) {
      if (log) log.ctx.currentTime += 0.02;
      F.update(0.02);
      F.tickMusic();
    }
    return {
      state: { calls, kills: F.G.stats.kills, hp: F.G.p.hp, x: F.G.p.x, y: F.G.p.y, z: F.G.Z.length, wave: F.G.wave },
      sounds: log ? log.osc + log.src : 0,
      notes: F.musicState().notes,
    };
  };
  const quiet = run(false),
    loud = run(true);
  assert.ok(loud.sounds > 50, 'con audio suena: ' + loud.sounds);
  assert.ok(loud.notes > 50, 'y la música también: ' + loud.notes);
  assert.equal(quiet.notes, 0);
  assert.ok(quiet.state.kills > 0);
  assert.deepEqual(loud.state, quiet.state);
});

test('sonido: el daño se oye, con poca vida late y los zombis gruñen', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.Z = [];
  const ac = log.ctx;
  // Tono del primer oscilador de lo que suene en un paso.
  const step = (dt = 0.02) => {
    ac.currentTime += dt;
    const n = log.oscs.length;
    F.tickSoundscape(dt);
    return log.oscs.slice(n).map((o) => o.frequency.value);
  };
  step();
  const p = F.G.p;
  p.hp -= 3;
  assert.deepEqual(step(), [], 'un rasguño no suena');
  p.hp -= 3;
  const hurt = step();
  assert.ok(hurt.some((f) => f > 200 && f < 240), 'daño: ' + hurt);
  // Mordiscos continuos: se acumulan y suenan, con respiro entre dos.
  let hurts = 0;
  for (let i = 0; i < 50; i++) {
    p.hp -= 0.6;
    if (step().some((f) => f > 200 && f < 240)) hurts++;
  }
  assert.ok(hurts >= 2 && hurts <= 4, 'un segundo mordiendo: ' + hurts);
  // Por debajo del 30 %: late; más rápido cuanto menos vida.
  const beats = (life) => {
    p.hp = p.max * life;
    step();
    let n = 0;
    for (let i = 0; i < 150; i++) if (step().some((f) => f > 140 && f < 160)) n++;
    return n;
  };
  assert.equal(beats(0.5), 0, 'con media vida, nada');
  const slow = beats(0.28),
    fast = beats(0.05);
  assert.ok(slow >= 2 && fast > slow, slow + ' latidos frente a ' + fast);
  // Un zombi a la vista gruñe de vez en cuando.
  p.hp = p.max;
  step();
  F.G.Z = [{ kind: 'normal', x: F.G.view.x + 50, y: F.G.view.y + 300, hp: 10 }];
  let groans = 0;
  for (let i = 0; i < 500; i++) if (step().some((f) => f > 90 && f < 100)) groans++;
  assert.ok(groans >= 2 && groans <= 8, '10 s con un zombi: ' + groans + ' gruñidos');
});

test('sonido: volumen general y por canal', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  const ac = log.ctx;
  const [master, game, ui, music] = log.gains;
  assert.equal(master.gain.value, F.OPTS.vol);
  assert.deepEqual([game.gain.value, ui.gain.value, music.gain.value], [1, 1, 1]);
  // Silencio general: no se crea nada.
  F.OPTS.vol = 0;
  ac.currentTime = 1;
  const osc = log.osc;
  assert.equal(F.sfx('shot'), false);
  assert.equal(log.osc, osc);
  // Juego en silencio, menús no.
  F.OPTS.vol = 0.5;
  F.OPTS.sfx = 0;
  F.OPTS.music = 0.25;
  assert.equal(F.sfx('shot'), false);
  assert.equal(F.sfx('uiTap'), true);
  F.applyVolumes();
  assert.deepEqual([master.gain.value, game.gain.value, ui.gain.value, music.gain.value], [0.5, 0, 1, 0.25]);
});

test('sonido: se enciende con el primer toque y se calla con la pestaña oculta', () => {
  const { sandbox, listeners, docListeners } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  assert.equal(F.audioState().state, 'none', 'nada antes de tocar');
  for (const fn of listeners.pointerdown) fn({ pointerId: 1, clientX: 0, clientY: 0 });
  assert.equal(log.made, 1);
  assert.equal(F.audioState().state, 'running', 'también en los menús');
  for (const fn of listeners.keydown) fn({ key: 'Shift' });
  assert.equal(log.made, 1, 'un solo contexto');
  sandbox.document.hidden = true;
  for (const fn of docListeners.visibilitychange) fn();
  assert.equal(F.audioState().state, 'suspended');
  log.ctx.currentTime = 1;
  assert.equal(F.sfx('shot'), false, 'oculta, no suena');
  sandbox.document.hidden = false;
  for (const fn of docListeners.visibilitychange) fn();
  assert.equal(F.audioState().state, 'running');
  // Empezar una partida también lo enciende (el clic del menú).
  const other = loadGame();
  const log2 = fakeAudio(other.sandbox);
  other.sandbox.Farola.start('rogue', 0, 'marks', false, 'normal');
  assert.equal(log2.made, 1);
});

test('ajustes: la pantalla de sonido rota los volúmenes y vuelve atrás', () => {
  const { sandbox, elements, storage } = loadGame();
  const F = sandbox.window.Farola;
  let backed = false;
  F.settingsScreen(() => { backed = true; });
  const btn = (name) => elements.menu.children.findLast((b) => (b.children?.[0]?.textContent ?? b.textContent) === name);
  assert.equal(btn('Sonido').children[1].textContent, 'general 75 %, juego 100 %, música 100 %, menús 100 %');
  btn('Sonido').onclick();
  assert.equal(btn('Volumen general').children[1].textContent, '75 %');
  btn('Volumen general').onclick();
  assert.equal(F.OPTS.vol, 1);
  assert.equal(btn('Volumen general').children[1].textContent, '100 %');
  btn('Juego').onclick();
  assert.equal(F.OPTS.sfx, 0, 'de 100 % vuelve a silencio');
  assert.equal(btn('Juego').children[1].textContent, 'Silencio');
  btn('Menús').onclick();
  btn('Menús').onclick();
  assert.equal(F.OPTS.ui, 0.25);
  btn('Música').onclick();
  assert.equal(F.OPTS.music, 0);
  assert.equal(btn('Música').children[1].textContent, 'Silencio');
  assert.deepEqual(
    { ...JSON.parse(storage.farolaOpts), v: undefined },
    { v: undefined, vol: 1, shake: 1, lite: false, sfx: 0, ui: 0.25, music: 0, rec: true },
    'cada toque se guarda',
  );
  // Volver lleva a Ajustes con el resumen nuevo, y de ahí atrás.
  btn('Volver').onclick();
  assert.equal(btn('Sonido').children[1].textContent, 'general 100 %, juego Silencio, música Silencio, menús 25 %');
  btn('Volver').onclick();
  assert.ok(backed);
  // Con el general a cero, el resumen lo dice sin más.
  F.OPTS.vol = 0;
  F.settingsScreen(() => {});
  assert.equal(btn('Sonido').children[1].textContent, 'Silencio');
});

test('ajustes: probar sonidos toca el siguiente de cada grupo', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  const btn = (name) => elements.menu.children.findLast((b) => b.children?.[0]?.textContent === name || b.textContent === name);
  const text = () => elements.menu.children.findLast((c) => c.textContent?.startsWith('Suena') || c.textContent?.startsWith('Cada') || c.textContent?.startsWith('El sonido')).textContent;
  F.soundScreen(() => {});
  btn('Probar sonidos').onclick();
  assert.match(text(), /Cada toque/);
  assert.equal(btn('Disparos').children[1].textContent, 'siguiente: variantes clásicas');
  // Cada toque suena una vez (sin el toque del menú) y pasa al siguiente.
  for (const [i, next] of [['Piromante', 'Bobina'], ['Bobina', 'Chatarrero']].entries()) {
    log.ctx.currentTime += 1;
    const n = log.osc + log.src;
    btn('Disparos').onclick();
    assert.ok(log.osc + log.src > n, 'suena');
    assert.equal(btn('Disparos').children[1].textContent, 'siguiente: ' + next[0]);
    if (i === 1) assert.equal(text(), 'Suena: Piromante (Disparos), sintetizado (la grabación aún no ha cargado).');
  }
  // Con el juego en silencio, lo dice.
  F.OPTS.sfx = 0;
  btn('El Devorador').onclick();
  assert.match(text(), /en silencio/);
  // Todos los nombres del banco existen en el catálogo.
  for (const name of ['shotLamp', 'devourerDown', 'gardenerSeeds', 'dimmerDrain']) assert.ok(F.SFX[name]);
});

/* Música: avanza el reloj del audio y llama a tickMusic como el
   fotograma, durante `secs` segundos. */
function musicFor(F, log, secs, dt = 0.05) {
  for (let t = 0; t < secs; t += dt) {
    log.ctx.currentTime += dt;
    F.tickMusic();
  }
  return F.musicState();
}

test('música: suena en el menú y cambia de pieza y de capas con la partida', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  F.tickMusic();
  assert.equal(F.musicState().on, false, 'sin audio, nada');
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  let m = musicFor(F, log, 3);
  assert.equal(m.mood, 'menu');
  assert.equal(m.song, 'menu');
  assert.ok(m.notes > 5, 'el tema suena: ' + m.notes);
  assert.ok(m.levels.pad > 0.5 && m.levels.perc === 0);
  // En la calle, tranquila: el pad y la melodía; sin batería.
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.Z = [];
  m = musicFor(F, log, 3);
  assert.equal(m.mood, 'play');
  assert.equal(m.song, 'calle');
  assert.equal(m.act, 1);
  assert.ok(m.heat < 0.32, 'calma: ' + m.heat);
  assert.equal(m.levels.perc, 0);
  // La horda encima: sube la tensión y entran batería y arpegio.
  const p = F.G.p;
  F.G.Z = Array.from({ length: 12 }, (_, i) => ({ kind: 'normal', x: p.x + 60 + i * 10, y: p.y, hp: 10 }));
  m = musicFor(F, log, 4);
  assert.ok(m.heat > 0.7, 'horda: ' + m.heat);
  assert.ok(m.levels.perc > 0.9 && m.levels.arp > 0.5 && m.levels.full > 0.5, JSON.stringify(m.levels));
  assert.equal(m.levels.boss, 0);
  // Sin zombis la tensión baja despacio, no de golpe.
  F.G.Z = [];
  const hot = m.heat;
  m = musicFor(F, log, 1);
  assert.ok(m.heat < hot && m.heat > hot - 0.15, hot + ' → ' + m.heat);
  // En pausa: lo mismo, apagado.
  F.G.state = 'pause';
  m = musicFor(F, log, 0.5);
  assert.ok(m.paused);
  assert.equal(m.mood, 'play');
  // Un jefe vivo: su capa entra entera.
  F.G.state = 'play';
  F.G.Z = [{ kind: 'boss', boss: 1, x: p.x + 300, y: p.y, hp: 500 }];
  m = musicFor(F, log, 3);
  assert.ok(m.boss);
  assert.equal(m.levels.boss, 1);
  // Taller y derrota.
  F.G.Z = [];
  F.G.state = 'work';
  m = musicFor(F, log, 3);
  assert.equal(m.mood, 'rest');
  assert.equal(m.heat, 0);
  assert.equal(m.levels.boss, 0);
  F.G.state = 'over';
  assert.equal(musicFor(F, log, 0.5).mood, 'over');
  // El acto lo da la oleada: la 21 es el infierno, a otro tempo.
  F.G.state = 'play';
  F.G.wave = 21;
  m = musicFor(F, log, 0.5);
  assert.equal(m.song, 'infierno');
  assert.ok(m.bpm > 100);
  // Una escucha de Probar música manda hasta que se suelta.
  F.musicPreview({ act: 2, heat: 0.95, boss: true });
  m = musicFor(F, log, 3);
  assert.equal(m.song, 'parque');
  assert.equal(m.levels.boss, 1);
  F.musicPreview(null);
  assert.equal(musicFor(F, log, 0.5).song, 'infierno');
  // La música en silencio no programa notas.
  F.OPTS.music = 0;
  const n = F.musicState().notes;
  assert.equal(musicFor(F, log, 2).notes, n);
});

test('música: los golpes suenan con música y, sin ella, queda el efecto de siempre', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  assert.equal(F.sting('wave'), false, 'sin audio: que suene el efecto');
  const log = fakeAudio(sandbox);
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.Z = [];
  musicFor(F, log, 1);
  for (const name of F.STINGS) {
    log.ctx.currentTime += 3;
    const n = F.musicState().notes;
    assert.equal(F.sting(name), true, name);
    assert.ok(F.musicState().notes > n, name + ' toca notas');
  }
  // El mismo golpe dos veces seguidas: una.
  log.ctx.currentTime += 3;
  F.sting('wave');
  let n = F.musicState().notes;
  assert.equal(F.sting('wave'), true);
  assert.equal(F.musicState().notes, n);
  // Tras caer un jefe, la oleada superada no pisa su fanfarria.
  log.ctx.currentTime += 3;
  F.sting('bossDown');
  log.ctx.currentTime += 1;
  n = F.musicState().notes;
  F.sting('clear');
  assert.equal(F.musicState().notes, n);
  // Al caer, la pieza se calla.
  log.ctx.currentTime += 3;
  F.sting('death');
  assert.ok(Object.values(F.musicState().levels).every((v) => v === 0));
  // Con la música en silencio dice que no, y quien lo llama toca su
  // efecto: la oleada superada suena como antes.
  F.OPTS.music = 0;
  log.ctx.currentTime += 3;
  assert.equal(F.sting('clear'), false);
  F.G.state = 'play';
  F.G.Z = [];
  F.G.left = 0;
  const osc = log.osc;
  F.update(0.02);
  assert.equal(F.G.state, 'work', 'oleada superada');
  assert.ok(log.osc > osc, 'el efecto de siempre');
});

test('música: el ambiente sigue al acto, zumba la farola y calla con el juego en silencio', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  let a = musicFor(F, log, 0.5).ambience;
  assert.equal(a.scene, F.menuSceneState().theme + 1, 'en el menú, el del fondo');
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.Z = [];
  for (const [wave, scene] of [[1, 1], [11, 2], [21, 3]]) {
    F.G.wave = wave;
    a = musicFor(F, log, 0.5).ambience;
    assert.equal(a.scene, scene, 'oleada ' + wave);
    assert.ok(a.parts >= 3, 'lechos, bucles y zumbido: ' + a.parts);
  }
  // El zumbido de la farola: junto a ella suena; lejos o apagada, no.
  const p = F.G.p;
  p.x = F.G.W * 0.5;
  p.y = F.G.H * 0.49 + 40;
  assert.ok(musicFor(F, log, 0.3).ambience.hum > 0.8);
  p.x += 900;
  assert.equal(musicFor(F, log, 0.3).ambience.hum, 0);
  p.x -= 900;
  F.G.lamp.out = true;
  assert.equal(musicFor(F, log, 0.3).ambience.hum, 0);
  // Los sonidos sueltos (búhos en el parque) llegan solos.
  F.G.wave = 11;
  const src = log.src;
  musicFor(F, log, 60, 0.1);
  assert.ok(log.src > src);
  // Va con el volumen del juego.
  F.OPTS.sfx = 0;
  a = musicFor(F, log, 0.3).ambience;
  assert.equal(a.scene, 0);
  assert.equal(a.parts, 0);
});

test('música: los instrumentos se hornean con muestras finitas y sin saturar', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  // Unos segundos de cada acto, con jefe, y cada golpe: se hornea todo.
  for (const act of [1, 2, 3]) {
    F.musicPreview({ act, heat: 1, boss: true });
    musicFor(F, log, 2);
  }
  for (const name of F.STINGS) {
    log.ctx.currentTime += 3;
    F.sting(name);
  }
  assert.ok(log.bufs.length >= 12, 'búferes: ' + log.bufs.length);
  for (const d of log.bufs) {
    let peak = 0;
    for (let i = 0; i < d.length; i++) {
      assert.ok(Number.isFinite(d[i]));
      peak = Math.max(peak, Math.abs(d[i]));
    }
    assert.ok(peak <= 1, 'pico ' + peak);
  }
});

test('música: un fallo la apaga sin romper el juego ni los efectos', () => {
  const { sandbox, storage } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  sandbox.AudioContext.prototype.createDelay = () => {
    throw new Error('sin eco');
  };
  F.start('rogue', 0, 'marks', false, 'normal');
  F.tickMusic();
  assert.equal(F.musicState().on, false);
  assert.match(storage.farolaLog, /Música apagada por un fallo: (Error: )?sin eco/);
  assert.equal(F.sting('wave'), false, 'los golpes dejan paso a los efectos');
  F.tickMusic();
  log.ctx.currentTime += 1;
  assert.equal(F.sfx('shot'), true);
  for (let i = 0; i < 50; i++) F.update(0.02);
  assert.equal(F.G.state, 'play');
});

test('ajustes: probar música fija una escucha y al volver la suelta', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  const btn = (name) => elements.menu.children.findLast((b) => (b.children?.[0]?.textContent ?? b.textContent) === name);
  const text = () => elements.menu.children.findLast((c) => /^(Suena|Cada|La música)/.test(c.textContent || '')).textContent;
  let backed = false;
  F.soundScreen(() => { backed = true; });
  btn('Probar música').onclick();
  assert.match(text(), /Cada toque/);
  assert.equal(btn('Pieza').children[1].textContent, 'siguiente: tema del menú');
  btn('Pieza').onclick();
  btn('Pieza').onclick();
  assert.equal(text(), 'Suena: la calle, tranquila.');
  assert.equal(btn('Pieza').children[1].textContent, 'siguiente: la calle, con la horda encima');
  assert.equal(musicFor(F, log, 1).song, 'calle');
  // Un golpe suena en la pieza que se oye.
  log.ctx.currentTime += 3;
  const n = F.musicState().notes;
  btn('Golpes musicales').onclick();
  assert.ok(F.musicState().notes > n);
  assert.equal(text(), 'Suena: empieza la oleada.');
  // El ambiente solo, sin música.
  btn('Ambiente').onclick();
  const m = musicFor(F, log, 3);
  assert.equal(m.ambience.scene, 1);
  assert.ok(Object.values(m.levels).every((v) => v < 0.1), 'sin música');
  // Al volver manda lo que toque: aquí, el menú.
  btn('Volver').onclick();
  assert.equal(musicFor(F, log, 0.5).song, 'menu');
  btn('Volver').onclick();
  assert.ok(backed);
  // Con la música en silencio, lo dice.
  F.OPTS.music = 0;
  F.musicTestScreen(() => {});
  assert.match(text(), /La música está en silencio/);
});

/* <audio> simulado para la música grabada: cada elemento recuerda su
   fichero, su posición y si toca, y lanza sus eventos como el
   navegador (ready() hace de fichero recién llegado). Con
   els.refuse, play() se rechaza como en iOS sin un toque; con
   els.silent, a la ruta no llega sonido. */
function fakeTracks(sandbox, { refuse = false } = {}) {
  const els = [];
  els.refuse = refuse;
  sandbox.Audio = class {
    constructor() {
      this.on = {};
      this.currentTime = 0;
      this.paused = true;
      this.ended = false;
      this.readyState = 0;
      this.duration = NaN;
      this._src = '';
      els.push(this);
    }
    // Como el navegador: otro fichero lo deja parado y sin datos.
    set src(v) { this._src = v; this.readyState = 0; this.duration = NaN; this.currentTime = 0; this.paused = true; }
    get src() { return this._src; }
    addEventListener(type, fn) { (this.on[type] ??= []).push(fn); }
    fire(type) { for (const fn of this.on[type] || []) fn(); }
    load() {}
    play() {
      if (els.refuse) return Promise.reject(Object.assign(new Error('sin toque'), { name: 'NotAllowedError' }));
      this.paused = false;
      if (this.readyState >= 3) this.fire('playing');
      return Promise.resolve();
    }
    pause() { this.paused = true; }
    ready(duration) {
      this.duration = duration;
      this.readyState = 4;
      this.fire('loadedmetadata');
      if (!this.paused) this.fire('playing');
    }
  };
  const link = { connect(n) { this.to = n; return n; } };
  const proto = sandbox.AudioContext.prototype;
  proto.createMediaElementSource = () => ({ ...link });
  proto.createAnalyser = () => ({ ...link, fftSize: 2048, getFloatTimeDomainData: (a) => a.fill(els.silent ? 0 : 0.1) });
  return els;
}

const sounding = (els) => els.filter((e) => !e.paused).map((e) => e.src.replace('assets/music/', ''));

test('música grabada: cada momento, su pista; el acto sigue donde iba y la generada calla', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  const els = fakeTracks(sandbox);
  F.unlockAudio();
  assert.equal(els.length, 2, 'dos platinas, creadas en el toque');
  let m = musicFor(F, log, 0.3);
  assert.equal(m.slot, 'menu');
  assert.ok(m.rec);
  assert.deepEqual(sounding(els), ['menu.mp3']);
  const menu = els.find((e) => !e.paused);
  menu.ready(150);
  menu.currentTime = 2; // la sonda solo escucha con la pista ya en marcha
  m = musicFor(F, log, 2);
  assert.equal(m.notes, 0, 'la generada calla');
  assert.ok(m.tracks.heard, 'pasa sonido por la ruta');
  // En partida, la pista del acto; la del menú se apaga y se para.
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.Z = [];
  m = musicFor(F, log, 0.3);
  assert.equal(m.slot, 'act1');
  const act = els.find((e) => e.src.endsWith('act1.mp3'));
  act.ready(170);
  m = musicFor(F, log, 3);
  assert.deepEqual(sounding(els), ['act1.mp3'], 'el menú ya calló');
  assert.equal(m.tonal, 0, 'de la generada, solo el golpe de la oleada');
  // Al taller y de vuelta: sigue donde iba, no desde la intro.
  act.currentTime = 42;
  F.G.state = 'work';
  m = musicFor(F, log, 3);
  assert.equal(m.slot, 'rest');
  assert.deepEqual(sounding(els), ['rest.mp3']);
  els.find((e) => !e.paused).ready(135);
  F.G.state = 'play';
  m = musicFor(F, log, 0.3);
  assert.equal(m.slot, 'act1');
  assert.ok(!act.paused && Math.abs(act.currentTime - 42) < 0.01, 'sigue en ' + act.currentTime);
  // En pausa no cambia de pista.
  F.G.state = 'pause';
  assert.equal(musicFor(F, log, 1).slot, 'act1');
  F.G.state = 'play';
  // Un jefe: su pista, desde el principio; cerca del final, la otra
  // platina entra en el punto de bucle (70 s).
  F.G.Z = [{ kind: 'boss', boss: 1, x: F.G.p.x + 300, y: F.G.p.y, hp: 500 }];
  m = musicFor(F, log, 0.3);
  assert.equal(m.slot, 'boss1');
  const boss = els.find((e) => e.src.endsWith('boss1.mp3'));
  boss.ready(147);
  assert.equal(boss.currentTime, 0);
  boss.currentTime = 146;
  musicFor(F, log, 0.3);
  const again = els.find((e) => e !== boss);
  assert.ok(again.src.endsWith('boss1.mp3') && !again.paused, 'repite con la otra platina');
  again.ready(147);
  assert.equal(again.currentTime, F.TRACKS.boss1.loop);
  musicFor(F, log, 3);
  assert.deepEqual(sounding(els), ['boss1.mp3'], 'la del final ya calló');
  // Al caer, silencio.
  F.G.state = 'over';
  m = musicFor(F, log, 4);
  assert.equal(m.slot, null);
  assert.deepEqual(sounding(els), []);
  assert.equal(m.tonal, 0);
});

test('música grabada: si una pista falla, la ruta llega muda o se eligen sintetizados, suena la generada', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  const els = fakeTracks(sandbox);
  F.unlockAudio();
  musicFor(F, log, 0.3);
  els.find((e) => !e.paused).fire('error');
  let m = musicFor(F, log, 3);
  assert.deepEqual([...m.tracks.failed], ['menu']);
  assert.equal(m.rec, false);
  assert.ok(m.notes > 5, 'el tema generado: ' + m.notes);
  // Los demás huecos siguen grabados.
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.Z = [];
  assert.equal(musicFor(F, log, 0.3).rec, true);
  // Con los sonidos sintetizados, la grabada se apaga.
  F.OPTS.rec = false;
  m = musicFor(F, log, 3);
  assert.equal(m.rec, false);
  assert.deepEqual(sounding(els), []);
  // Una ruta muda (ficheros de otro origen, algún iOS): a los cuatro
  // segundos sonando sin que llegue nada, vuelve la generada.
  F.OPTS.rec = true;
  els.silent = true;
  musicFor(F, log, 0.3);
  const act = els.find((e) => !e.paused);
  act.ready(170);
  act.currentTime = 5;
  m = musicFor(F, log, 3);
  assert.equal(m.rec, true, 'aún espera');
  m = musicFor(F, log, 2);
  assert.ok(m.tracks.mute);
  assert.equal(m.rec, false);
  assert.deepEqual(sounding(els), []);
  const n = m.notes;
  assert.ok(musicFor(F, log, 2).notes > n, 'la generada suena');
});

test('música grabada: si el navegador no deja sonar sin un toque, el siguiente la arranca', async () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  const els = fakeTracks(sandbox, { refuse: true });
  F.unlockAudio();
  musicFor(F, log, 0.3);
  await new Promise((r) => setImmediate(r));
  assert.equal(F.musicState().tracks.blocked, true);
  assert.deepEqual(sounding(els), []);
  els.refuse = false;
  F.unlockAudio();
  assert.deepEqual(sounding(els), ['menu.mp3']);
  assert.equal(F.musicState().tracks.blocked, false);
});

test('música grabada: los golpes musicales solo llevan percusión, sin notas que desafinen', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  const els = fakeTracks(sandbox);
  F.unlockAudio();
  musicFor(F, log, 0.3);
  els.find((e) => !e.paused).ready(150);
  const before = musicFor(F, log, 1);
  assert.ok(before.rec);
  for (const s of F.STINGS) {
    log.ctx.currentTime += 5;
    assert.equal(F.sting(s), true, s);
  }
  const after = F.musicState();
  assert.ok(after.notes >= before.notes + 2 * F.STINGS.length, 'suenan: ' + (after.notes - before.notes));
  assert.equal(after.tonal, before.tonal, 'ninguna con tono');
  // Con la generada, los mismos golpes llevan acordes y melodías.
  F.OPTS.rec = false;
  musicFor(F, log, 3);
  const t0 = F.musicState().tonal;
  for (const s of F.STINGS) {
    log.ctx.currentTime += 5;
    F.sting(s);
  }
  assert.ok(F.musicState().tonal > t0 + 20);
});

test('música grabada: la tabla TRACKS coincide con public/assets/music y con sus créditos', () => {
  const { sandbox } = loadGame();
  const T = sandbox.Farola.TRACKS;
  const dir = new URL('../public/assets/music/', import.meta.url);
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.mp3'))
    .sort();
  assert.deepEqual(files, Object.keys(T).map((k) => k + '.mp3').sort());
  const credits = readFileSync(new URL('CREDITOS.md', dir), 'utf8');
  for (const [k, t] of Object.entries(T)) {
    assert.ok(t.loop >= 0 && t.vol > 0 && t.vol <= 2, k);
    const [title, author] = t.name.split(' · ');
    const line = credits.split('\n').find((l) => l.startsWith('- `' + k + '.mp3`'));
    assert.ok(line && line.includes('«' + title) && line.includes('», de ' + author + ':'), 'créditos de ' + k);
  }
});

test('ajustes: probar música dice qué pista grabada suena y deja compararla con la generada', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  fakeTracks(sandbox);
  F.unlockAudio();
  const btn = (name) => elements.menu.children.findLast((b) => (b.children?.[0]?.textContent ?? b.textContent) === name);
  const text = () => elements.menu.children.findLast((c) => /^(Suena|Cada|La música)/.test(c.textContent || '')).textContent;
  F.musicTestScreen(() => {});
  btn('Pieza').onclick();
  assert.equal(text(), 'Suena: tema del menú (Night of the Streets · nene).');
  btn('Pieza').onclick();
  assert.equal(text(), 'Suena: la calle, tranquila (Closing In · section31).');
  assert.equal(musicFor(F, log, 0.5).slot, 'act1');
  btn('Tipo de sonido').onclick();
  assert.equal(F.OPTS.rec, false);
  assert.equal(text(), 'Suena: la calle, tranquila.');
  const m = musicFor(F, log, 3);
  assert.equal(m.rec, false);
  assert.ok(m.notes > 0, 'la generada');
  // El taller también se puede escuchar.
  for (let i = 0; i < 9; i++) btn('Pieza').onclick();
  assert.equal(text(), 'Suena: el taller, entre oleadas.');
  assert.equal(musicFor(F, log, 0.5).mood, 'rest');
});

/* fetch simulado para las grabaciones: apunta lo que se pide y falla
   en los ficheros que se le digan. */
function fakeFetch(sandbox, broken = []) {
  const asked = [];
  sandbox.fetch = async (url) => {
    asked.push(url);
    return {
      ok: !broken.some((b) => url.endsWith(b)),
      arrayBuffer: async () => Object.assign(new ArrayBuffer(4), { url }),
    };
  };
  return asked;
}

test('sonido: cada grabación de la tabla tiene sus ficheros, y no sobra ninguno', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const files = readdirSync(new URL('../public/assets/sfx/', import.meta.url))
    .filter((f) => f.endsWith('.mp3'))
    .sort();
  const want = Object.entries(F.REC)
    .flatMap(([name, r]) => Array.from({ length: r.n }, (_, i) => name + '-' + i + '.mp3'))
    .sort();
  assert.deepEqual(want, files);
  for (const [name, r] of Object.entries(F.REC)) {
    assert.ok(F.SFX[name], name + ' está en el catálogo');
    assert.ok(r.vol > 0 && r.vol < 1, name + ': nivel igualado, por debajo del original');
  }
});

test('sonido: las grabaciones suenan en lugar del sintetizado, que queda de respaldo', async () => {
  let calls = 0;
  const { sandbox } = loadGame({}, { random: () => (calls++, 0.5) });
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  const asked = fakeFetch(sandbox, ['crit-1.mp3']);
  const before = calls;
  F.unlockAudio();
  const ac = log.ctx;
  // Mientras cargan, el sintetizado.
  ac.currentTime = 1;
  let osc = log.osc;
  assert.equal(F.sfx('zHit'), true);
  assert.ok(log.osc > osc);
  assert.equal(log.takes.length, 0);
  assert.equal(calls, before);
  // Mientras se espera, el bucle del menú sí usa R(): se cuenta desde aquí.
  await F.loadRecordings();
  const after = calls;
  const files = Object.values(F.REC).reduce((n, r) => n + r.n, 0);
  assert.equal(asked.length, files, 'se piden todas, una vez');
  assert.ok(asked.every((u) => u.startsWith('assets/sfx/')), 'ruta relativa, como los sprites');
  assert.deepEqual({ ...F.audioState().rec }, { on: true, files, loaded: files - 1, failed: 1 });
  // Cargadas: zHit suena grabado, sin osciladores, saltando el silencio
  // inicial y con su variación de tono en la velocidad.
  ac.currentTime = 2;
  osc = log.osc;
  assert.equal(F.sfx('zHit'), true);
  assert.equal(log.osc, osc);
  const t = log.takes.at(-1);
  assert.match(t.url, /zHit-\d\.mp3$/);
  assert.equal(t.at[0], 2);
  assert.ok(Math.abs(t.at[1] - (40 / 8000 - 0.001)) < 1e-9);
  assert.ok(t.rate >= 1 && t.rate <= 1 + F.SFX.zHit.vary);
  // Las variantes se turnan sin repetir la anterior.
  for (let i = 0; i < 8; i++) {
    ac.currentTime += 1;
    F.sfx('zHit');
    assert.notEqual(log.takes.at(-1).url, log.takes.at(-2).url);
  }
  // Más grave dura más: la voz sigue ocupada hasta que acaba la grabación.
  ac.currentTime += 5;
  F.sfx('zHit', 0.5);
  const end = ac.currentTime + (0.1 - 0.004) / log.takes.at(-1).rate;
  assert.ok(end > ac.currentTime + F.SFX.zHit.dur);
  ac.currentTime = end - 0.01;
  assert.equal(F.audioState().voices, 1);
  ac.currentTime = end + 0.01;
  assert.equal(F.audioState().voices, 0);
  // Con synth, la grabación y además las capas sintetizadas.
  ac.currentTime += 5;
  osc = log.osc;
  F.sfx('shotCoil');
  assert.match(log.takes.at(-1).url, /shotCoil-/);
  assert.equal(log.osc - osc, F.SFX.shotCoil.layers.filter((l) => l.k === 'osc').length);
  // Un fichero que falla no deja al efecto sin sonar: se turnan los otros.
  for (let i = 0; i < 6; i++) {
    ac.currentTime += 1;
    assert.equal(F.sfx('crit'), true);
    assert.doesNotMatch(log.takes.at(-1).url, /crit-1/);
  }
  // Lo que no tiene grabación, y todo con el ajuste apagado: sintetizado.
  const takes = log.takes.length;
  ac.currentTime += 5;
  F.sfx('heart');
  F.OPTS.rec = false;
  ac.currentTime += 5;
  F.sfx('zHit');
  assert.equal(log.takes.length, takes);
  assert.equal(calls, after, 'las grabaciones tampoco tocan R()');
});

test('sonido: tipo de sonido en Ajustes y en probar sonidos', async () => {
  const { sandbox, elements, storage } = loadGame({
    farolaOpts: JSON.stringify({ v: 1, vol: 1, shake: 1, lite: false, sfx: 1, ui: 1, music: 1, rec: false }),
  });
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  const asked = fakeFetch(sandbox);
  F.unlockAudio();
  assert.equal(asked.length, 0, 'sintetizados: no se descarga nada');
  const btn = (name) => elements.menu.children.findLast((b) => b.children?.[0]?.textContent === name);
  const text = () => elements.menu.children.findLast((c) => c.textContent?.startsWith('Suena') || c.textContent?.startsWith('Cada')).textContent;
  F.soundScreen(() => {});
  assert.equal(btn('Tipo de sonido').children[1].textContent, 'Sintetizados');
  log.ctx.currentTime = 1;
  btn('Tipo de sonido').onclick();
  assert.equal(F.OPTS.rec, true);
  assert.equal(JSON.parse(storage.farolaOpts).rec, true);
  assert.ok(asked.length > 0, 'al encenderlas, se cargan');
  await F.loadRecordings();
  assert.match(btn('Tipo de sonido').children[1].textContent, /^Grabados/);
  // Probar sonidos: suena grabado, y cambiar repite lo mismo sintetizado.
  btn('Probar sonidos').onclick();
  assert.equal(btn('Tipo de sonido').children[1].textContent, 'Grabados (muestras libres): toca para cambiar');
  log.ctx.currentTime += 1;
  btn('Zombis').onclick();
  assert.equal(text(), 'Suena: impacto (Zombis), grabado.');
  const takes = log.takes.length;
  log.ctx.currentTime += 1;
  btn('Tipo de sonido').onclick();
  assert.equal(F.OPTS.rec, false);
  assert.equal(text(), 'Suena: impacto (Zombis), sintetizado.');
  assert.equal(log.takes.length, takes, 'la repetición, sintetizada');
  assert.equal(btn('Tipo de sonido').children[1].textContent, 'Sintetizados: toca para cambiar y repetir');
  // Un efecto sin grabación lo dice.
  F.OPTS.rec = true;
  for (let i = 0; i < 20 && !/no tiene/.test(text()); i++) {
    log.ctx.currentTime += 1;
    btn('Tú').onclick();
  }
  assert.match(text(), /sintetizado \(no tiene grabación\)/);
});

test('menús: el fondo vivo se enciende sin partida detrás y se apaga al jugar', () => {
  let calls = 0;
  const { sandbox } = loadGame({}, { random: () => (calls++, 0.5) });
  const F = sandbox.Farola;
  F.home();
  assert.equal(F.menuSceneState().on, true, 'en el inicio');
  F.settingsScreen(F.home);
  assert.equal(F.menuSceneState().on, true, 'y en lo que cuelga de él');
  // Encenderlo, pintarlo y cambiar de escenario no toca R().
  const before = calls;
  F.menuScene(false);
  F.menuScene(true, 2);
  F.menuScene(true, 1);
  assert.equal(F.menuSceneState().theme, 1);
  assert.equal(calls, before, 'el fondo usa su propio azar');
  // Con partida detrás, el menú vuelve a ser opaco (pausa, taller).
  F.start('rogue', 0, 'marks', false, 'normal');
  F.screen('Pausa', '', [['Seguir', F.play]]);
  assert.equal(F.menuSceneState().on, false, 'con partida detrás, apagado');
  F.home();
  assert.equal(F.menuSceneState().on, true);
  F.play();
  assert.equal(F.menuSceneState().on, false, 'al jugar se apaga');
});

test('menús: secciones y medias filas en la rejilla', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  const noop = () => {};
  F.screen('Bloques', '', [
    ['Jugar', noop],
    ['Práctica', noop, 'sect'],
    ['A', noop, 'aux half'],
    ['B', noop, 'aux half'],
    ['C', noop, 'aux half'],
    ['Entera', noop, 'aux'],
    ['D', noop, 'aux mini'],
  ]);
  // El DOM simulado no vacía los hijos al cambiar de pantalla: los
  // de esta son los siete últimos.
  const kids = elements.menu.children.slice(-7);
  // La sección se pinta pero no es una opción.
  assert.deepEqual(
    F.menuOptions().map((o) => o[0]),
    ['Jugar', 'A', 'B', 'C', 'Entera', 'D'],
  );
  assert.equal(kids[1].className, 'sect');
  assert.equal(kids[1].textContent, 'Práctica');
  // Medias filas a izquierda y derecha; una entera vuelve a empezar.
  assert.deepEqual(
    kids.map((k) => k.style.gridColumn ?? ''),
    ['', '', '2', '3', '2', '', '2'],
  );
  // El inicio usa las tres cosas y sigue empezando por jugar.
  F.home();
  assert.match(F.menuOptions()[0][0], /^Nueva expedición/);
  assert.ok(F.menuOptions().some((o) => /^Banco de jefes/.test(o[0]) && / half/.test(o[2])));
  assert.ok(elements.menu.children.slice(-12).some((k) => k.className === 'sect' && k.textContent === 'Progreso'));
});

test('menús: los kits son tarjetas con su clase y el coste en una pastilla', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  F.META.bank = 0;
  F.pickKit(false);
  const kits = F.menuOptions().filter((o) => / ?kit k-/.test(o[2] || ''));
  assert.deepEqual(
    Array.from(kits, (o) => o[2]),
    Object.keys(F.KITS).map((k) => 'kit k-' + k),
  );
  // El bloqueado lleva el coste tras el candado, que se pinta aparte.
  const coil = elements.menu.children.findLast((b) => b.children?.[0]?.textContent === F.KITS.coil.name);
  assert.deepEqual(
    coil.children.map((c) => c.className),
    ['bt', 'bd', 'chip'],
  );
  assert.equal(coil.children[2].textContent, '🔒 Desbloquear por ' + F.KITS.coil.fee + ' fichas');
  assert.ok(!coil.children[1].textContent.includes('🔒'));
  // El abierto no lleva pastilla.
  const marks = elements.menu.children.findLast((b) => b.children?.[0]?.textContent === F.KITS.marks.name);
  assert.equal(marks.children.length, 2);
});

test('menús: el final de la expedición hace el recuento de fichas y prestigio', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  const tallyOf = () => elements.menu.children.findLast((k) => k.className === 'tally');
  F.META.prestige.xp = 20;
  F.META.prestige.lvl = 1;
  F.META.bank = 0;
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.runR.cleared = 12;
  F.G.wave = 13;
  F.rogueFail();
  // Sin fotogramas (Node, movimiento reducido) se queda en lo final.
  const t = tallyOf();
  assert.ok(t, 'hay recuento');
  const [chips, xp, head, , up] = t.children;
  assert.equal(chips.children[1].textContent, '+' + F.META.bank, 'lo cobrado (el almacén estaba vacío)');
  assert.equal(xp.children[1].textContent, '+98 XP', '12 oleadas y el primer jefe');
  assert.equal(head.children[0].textContent, '✦ Prestigio 4');
  assert.equal(head.children[1].textContent, '34/36 XP');
  assert.equal(up.textContent, '¡Nivel 4! 3 mejoras nuevas');
  assert.notEqual(up.hidden, true, 'el aviso de nivel se ve');
  // El laboratorio ni paga ni da experiencia: sin recuento.
  const n = elements.menu.children.length;
  F.start('rogue', 0, 'marks', true, 'normal');
  F.rogueFail();
  assert.equal(
    elements.menu.children.slice(n).some((k) => k.className === 'tally'),
    false,
  );
});

/* La capa fantasma de las transiciones (#menu-out) va en el body. */
const ghostOf = (sandbox) => sandbox.document.body.children.find((el) => el.id === 'menu-out');

test('menús: las pantallas entran y salen según la dirección', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  const menu = elements.menu;
  const ghost = ghostOf(sandbox);
  assert.ok(ghost, 'la capa existe desde el arranque');
  const btn = (name) => menu.children.findLast((b) => (b.children?.[0]?.textContent ?? b.textContent) === name);
  // Desde el juego (menú oculto): entrada escalonada y sin capa.
  menu.style.display = 'none';
  ghost.className = '';
  const a = () => F.screen('A', '', [['Ir a B', b], ['Otra vez', a]]);
  const b = () => F.screen('B', '', [['Volver', a], ['Jugar', F.play]]);
  a();
  assert.equal(menu.className, 'enter');
  assert.equal(ghost.className, '');
  // Hacia delante: la nueva entra por la derecha y la vieja sale.
  btn('Ir a B').onclick();
  assert.equal(menu.className, 'slide');
  assert.equal(ghost.className, 'fwd');
  assert.equal(ghost.style.display, 'grid');
  // «Volver»: al revés.
  btn('Volver').onclick();
  assert.equal(menu.className, 'slide back');
  assert.equal(ghost.className, 'back');
  // La misma pantalla refrescada no se anima.
  ghost.className = '';
  btn('Otra vez').onclick();
  assert.equal(menu.className, '');
  assert.equal(ghost.className, '', 'sin capa al refrescar');
  // Al juego: el menú se va y la capa se funde con el fondo.
  btn('Ir a B').onclick();
  btn('Jugar').onclick();
  assert.equal(menu.style.display, 'none');
  assert.equal(ghost.className, 'game');
  assert.equal(F.G.state, 'play');
  // Fin de la animación: la capa se vacía y se oculta.
  ghost.onanimationend({ target: ghost });
  assert.equal(ghost.style.display, 'none');
  assert.equal(ghost.className, '');
});

test('menús: un toque que encadena pantallas anima y suena una sola vez', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  const menu = elements.menu;
  const ghost = ghostOf(sandbox);
  F.screen('A', '', [['Seguir', () => { F.screen('B', '', []); F.screen('C', '', []); F.screen('C', '', []); }]]);
  const html = menu.innerHTML;
  const n = log.osc;
  menu.children.findLast((b) => b.textContent === 'Seguir').onclick();
  assert.equal(ghost.innerHTML, html, 'la capa copia la pantalla que se ve, no la intermedia');
  assert.equal(menu.className, 'slide', 'el refresco del final no corta la entrada');
  assert.deepEqual(log.oscs.slice(n).map((o) => o.frequency.value), [660, 880], 'un solo «siguiente»');
});

test('menús: sonidos de interfaz según lo que se toca', () => {
  const { sandbox, elements, listeners } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  const menu = elements.menu;
  const btn = (name) => menu.children.findLast((b) => b.textContent === name);
  // Tono del primer oscilador de cada sonido.
  const heard = (fn) => {
    log.ctx.currentTime += 1;
    const n = log.oscs.length;
    fn();
    return log.oscs[n]?.frequency.value ?? null;
  };
  const a = () => F.screen('A', '', [['Ir', b], ['Comprar', a], ['Jugar', F.play]]);
  const b = () => F.screen('B', '', [['Volver', a]]);
  assert.equal(heard(a), null, 'lo que cambia solo, sin toque, no suena');
  assert.equal(heard(() => btn('Ir').onclick()), 660, 'adelante: uiNext');
  assert.equal(heard(() => btn('Volver').onclick()), 880, 'atrás: uiBack');
  assert.equal(heard(() => btn('Comprar').onclick()), 1180, 'refresco: uiTap');
  assert.equal(heard(() => btn('Jugar').onclick()), 523, 'al juego: uiGo');
  assert.equal(heard(() => F.pause()), 440, 'pausa: uiOpen');
  assert.equal(F.G.state, 'pause');
  // Con el teclado, mover el foco hace tic (el mock no tiene botones: se le dan).
  const fakeBtn = (disabled = false) => ({ disabled, focus() { sandbox.document.activeElement = this; } });
  const list = [fakeBtn(), fakeBtn(), fakeBtn(true)];
  menu.querySelectorAll = () => list;
  assert.equal(heard(() => F.moveMenuFocus(1)), 1500, 'tic al mover el foco');
  // Escape en la pausa vuelve al juego con su sonido; play() a secas, no.
  const esc = { key: 'Escape', repeat: false, preventDefault() {} };
  assert.equal(heard(() => listeners.keydown.forEach((fn) => fn(esc))), 523, 'Escape: uiGo');
  assert.equal(F.G.state, 'play');
  F.G.state = 'pause';
  assert.equal(heard(() => F.play()), null, 'play() sin toque no suena por sí mismo');
});

test('menús: tocar un botón bloqueado suena y tiembla', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  const log = fakeAudio(sandbox);
  F.unlockAudio();
  const rect = (top) => () => ({ left: 10, right: 210, top, bottom: top + 40 });
  const open = { disabled: false, className: '', getBoundingClientRect: rect(0) };
  const locked = { disabled: true, className: 'aux', getBoundingClientRect: rect(50) };
  elements.menu.querySelectorAll = () => [open, locked];
  const n = log.oscs.length;
  assert.equal(F.denyAt(100, 20), false, 'encima de uno activo no hace nada');
  assert.equal(F.denyAt(300, 70), false, 'fuera de todos, tampoco');
  assert.equal(log.oscs.length, n);
  assert.equal(F.denyAt(100, 70), true);
  assert.equal(log.oscs[n].frequency.value, 196, 'uiDeny');
  assert.equal(locked.className, 'aux nope');
  log.ctx.currentTime += 1;
  F.denyAt(100, 70);
  assert.equal(locked.className, 'aux nope', 'repetir no acumula clases');
});

test('menús: estadísticas, rangos en pastillas y resumen de pausa', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  assert.equal(F.formatTime(0), '0:00');
  assert.equal(F.formatTime(125.7), '2:05');
  assert.equal(F.pips(2, 3), '●●○');
  F.G.stats = { kills: 42, time: 61 };
  F.G.wave = 4;
  F.G.runR = { kit: 'marks', diff: 'normal', scrap: 17, ev: { chain: true }, lvl: { dmg: 2 }, peak: 5, earned: 3, practice: false };
  assert.equal(F.statsLine(), 'Bajas 42 · Tiempo 1:01 · Mejor cadena ×5');
  const sum = F.runSummary();
  assert.match(sum, /Piromante · Oleada 4 · 17 ⚙/);
  assert.match(sum, /Evoluciones: Reacción en cadena/);
  assert.match(sum, /Munición pesada ●●○/);
});

test('menús: abandonar pide confirmación y dice lo que cobras', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.window.Farola;
  F.G.runR = { kit: 'marks', diff: 'normal', earned: 4, cleared: 3, practice: false };
  let left = false, back = false;
  F.confirmLeave(() => { left = true; }, () => { back = true; });
  assert.ok(elements.menu.children.some((c) => /cobras como si cayeras: 4 fichas y 6 XP/.test(c.textContent)));
  elements.menu.children.findLast((b) => b.textContent === 'Seguir jugando').onclick();
  assert.ok(back && !left, 'seguir no abandona');
  elements.menu.children.findLast((b) => b.textContent === 'Abandonar').onclick();
  assert.ok(left);
});

test('cámara: mundo mayor que la pantalla, sigue al jugador sin salirse', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  // Mundo más grande que la ventana en escritorio y en móvil.
  for (const [vw, vh] of [[1280, 800], [390, 664]]) {
    const w = F.worldSize(vw, vh);
    assert.ok(w.w > vw && w.h > vh, `${vw}x${vh} -> ${w.w}x${w.h}`);
  }
  F.G.p = { x: F.G.W / 2, y: F.G.H / 2, mvx: 0, mvy: 0 };
  F.snapCamera();
  assert.ok(Math.abs(F.G.cam.x + F.G.VW / 2 - F.G.p.x) < 1, 'centrada en el jugador');
  // En una esquina, la cámara se queda dentro del mundo.
  F.G.p.x = 5; F.G.p.y = F.G.H - 5;
  F.snapCamera();
  assert.equal(F.G.cam.x, 0);
  assert.equal(F.G.cam.y, F.G.H - F.G.VH);
  // Seguimiento suave: un paso corto acerca sin llegar de golpe.
  F.G.p.x = F.G.W - 5;
  const start = F.G.cam.x, goal = F.cameraTarget().x;
  F.updateCamera(1 / 60);
  assert.ok(F.G.cam.x > start && F.G.cam.x < goal, 'se acerca poco a poco');
  for (let i = 0; i < 240; i++) F.updateCamera(1 / 60);
  assert.ok(Math.abs(F.G.cam.x - goal) < 0.5, 'llega al objetivo');
  F.G.view.x = F.G.cam.x; F.G.view.y = F.G.cam.y;
  assert.ok(F.inView(F.G.p.x, F.G.p.y), 'el jugador se ve');
  assert.ok(!F.inView(0, 0), 'la esquina opuesta queda fuera');
});

test('efectos: la lógica avisa de muertes y críticos solo si alguien escucha', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.W = 1280; F.G.H = 800; F.G.wave = 1; F.G.runR = null;
  F.G.p = { x: 0, y: 0, hp: 100, max: 100, vamp: 0, boom: 0, kc: 0, need: 99, luck: 0 };
  F.G.F = []; F.G.D = []; F.G.dead = []; F.G.fx = { stop: 0 };
  const mk = () => ({ x: 100, y: 100, r: 13, kind: 'normal', hp: 5, max: 5, sp: 50, col: '#7f9e66', hit: 0, ph: 0 });
  // Sin Phaser nadie escucha: matar no falla ni emite nada.
  assert.equal(F.fxOn(), false);
  const a = mk(); F.G.Z = [a]; F.hurt(a, 10);
  assert.equal(F.G.dead.length, 1);
  const got = [];
  F.onFx((e) => got.push(e));
  const b = mk(); F.G.Z = [b]; F.hurt(b, 10, true);
  assert.deepEqual(got.map((e) => e.t), ['kill', 'punch']);
  assert.equal(got[0].z, b);
  assert.equal(got[0].crit, true);
  // Un golpe que no mata no emite muerte; el balance no cambia.
  got.length = 0;
  const c = mk(); c.hp = 50; F.G.Z = [c]; F.hurt(c, 10);
  assert.equal(got.length, 0);
  assert.equal(c.hp, 40);
  F.onFx(null);
});

test('efectos: nacer a la vista marca la salida del suelo; fuera, no', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.p = { x: F.G.W / 2, y: F.G.H / 2, mvx: 0, mvy: 0 };
  F.G.fx = { hielo: 0 };
  F.snapCamera();
  const seen = { x: F.G.p.x + 50, y: F.G.p.y, r: 13, kind: 'normal', hp: 5, max: 5, sp: 50, hit: 0, ph: 0 };
  const far = { x: -26, y: 10, r: 13, kind: 'normal', hp: 5, max: 5, sp: 50, hit: 0, ph: 0 };
  F.G.Z = [seen, far];
  const got = [];
  F.onFx((e) => got.push(e));
  F.tickAnim(1 / 60);
  assert.equal(seen.rise, 1);
  assert.ok(!far.rise, 'el que nace fuera de la vista no sale del suelo');
  assert.equal(got.filter((e) => e.t === 'spawn').length, 1);
  F.tickAnim(1 / 60);
  assert.equal(got.filter((e) => e.t === 'spawn').length, 1, 'solo al nacer');
  F.onFx(null);
});

test('apuntar: el soldado gira entero y la punta del rifle está en la línea de tiro', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.p = { x: 400, y: 400, a: 0, va: 0, mvx: 0, mvy: 0, gait: 0, gaitAmt: 0, cd: 0, rate: 0.3 };
  F.G.fx = { mini: 0 };
  const der = F.playerMuzzle(15);
  assert.ok(der.x > 400 + 20, 'apuntando a la derecha, el arma queda a la derecha');
  F.G.p.va = Math.PI;
  const izq = F.playerMuzzle(15);
  assert.ok(izq.x < 400 - 20, 'apuntando a la izquierda, a la izquierda');
  // El rifle va al hombro derecho: de espaldas a la cámara queda un pelo más alto.
  assert.ok(Math.abs(izq.y - der.y) < 3, 'casi simétrico al voltear');
  F.G.p.va = -Math.PI / 2 + 0.05;
  const arriba = F.playerMuzzle(15);
  F.G.p.va = Math.PI / 2 - 0.05;
  const abajo = F.playerMuzzle(15);
  assert.ok(arriba.y < der.y - 10, 'apuntando arriba, la punta sube');
  assert.ok(abajo.y > der.y + 10, 'apuntando abajo, baja');
  // En cualquier dirección, la punta cae sobre la línea de tiro
  // (desde el jugador, subida `hz`): el cañón apunta donde va la bala.
  for (let a = -3; a <= 3; a += 0.5) {
    F.G.p.va = a;
    const m = F.playerMuzzle(15);
    const dx = m.x - 400,
      dy = m.y + m.hz - 400;
    const off = Math.abs(dx * Math.sin(a) - dy * Math.cos(a));
    assert.ok(off < 2.5, `a=${a}: punta a ${off.toFixed(2)} px de la línea`);
    assert.ok(dx * Math.cos(a) + dy * Math.sin(a) > 15, 'la punta va por delante del cuerpo');
    assert.ok(m.hz > 10, 'el cañón va a la altura del pecho');
  }
});

test('balas: salen del cañón al dibujarse, pero colisionan desde el jugador como siempre', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  F.G.p = { x: 300, y: 300, a: 0.4, va: 0.4, mvx: 0, mvy: 0, gait: 0, gaitAmt: 0, cd: 0, rate: 0.3, pierce: 0 };
  F.G.fx = { mini: 0, gigante: 0 };
  F.G.B = [];
  const m = F.playerMuzzle(15);
  F.shoot(0.4, false, m);
  F.shoot(1.5);
  const [b, c] = F.G.B;
  // Mecánica intacta: misma salida y velocidad que antes.
  assert.ok(Math.abs(b.x - (300 + Math.cos(0.4) * 16)) < 1e-9 && Math.abs(b.vx - Math.cos(0.4) * 560) < 1e-9);
  // Dibujo: a la altura del cañón y visible desde la boca del arma.
  assert.equal(b.hz, m.hz);
  assert.equal(b.mx, m.x);
  assert.equal(b.my, m.y + m.hz);
  // Los disparos sin apuntar (nova, tormenta...) van a la altura del arma, sin boca.
  assert.ok(c.hz > 10);
  assert.equal(c.mx, undefined);
});

test('capas: la escala a píxeles físicos se repone con la del último resize', () => {
  // Al girar el móvil, Phaser reasigna width/height a las texturas de capa
  // y su contexto vuelve a la identidad: draw() la repone cada fotograma.
  const { sandbox, transforms } = loadGame({}, { dpr: 1.5 });
  const F = sandbox.Farola;
  sandbox.innerWidth = 412;
  sandbox.innerHeight = 915;
  F.size();
  // Si el dpr cambia sin resize, manda el tamaño con el que se hizo el canvas.
  sandbox.devicePixelRatio = 2;
  transforms.length = 0;
  F.layerTransform();
  assert.deepEqual(transforms, [
    [1.5, 0, 0, 1.5, 0, 0],
    [1.5, 0, 0, 1.5, 0, 0],
  ]);
});

/* Escena mínima de la bomba de la oleada 4: jugador junto a la
   bomba, sin zombis, farola a media luz. */
function bombScene(F, diff = 'normal') {
  F.G.state = 'play';
  F.G.wave = F.BOMB_WAVES[0];
  F.G.W = 900; F.G.H = 700; F.G.VW = 900; F.G.VH = 700;
  F.G.p = { x: 450, y: 400, hp: 100, max: 100 };
  F.G.Z = [];
  F.G.F = [];
  F.G.fx = {};
  F.G.lamp = { energy: 50, installed: 3, carry: false, fuse: null, serial: 0, out: false };
  F.G.runR = { kit: 'marks', diff, scrap: 0, earned: 0, bomb: F.spawnBomb(470, 410, diff) };
  return F.G.runR.bomb;
}

test('compatibilidad: el bundle no llama a roundRect, que no existe antes de iOS 16', () => {
  // El contexto simulado acepta cualquier método, así que esto solo se
  // puede vigilar en el código: en un iPhone con iOS 15 la bomba
  // lanzaba en cada fotograma y el juego se pausaba con aviso.
  assert.ok(!/\.roundRect\(/.test(bundleCode()), 'usa un trazado con arcTo (roundBox en expedition.ts)');
});

test('bomba: 90 s en Normal y 75 en Pesadilla, orden de cables válido', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  assert.deepEqual([...F.BOMB_WAVES], [4, 14]);
  assert.equal(F.bombTime('normal'), 90);
  assert.equal(F.bombTime('pesadilla'), 75);
  assert.deepEqual([...F.shuffledOrder(() => 0)].sort(), [0, 1, 2, 3]);
  assert.deepEqual([...F.shuffledOrder(() => 0, 5)].sort(), [0, 1, 2, 3, 4]);
  const bomb = bombScene(F, 'pesadilla');
  assert.equal(bomb.t, 75);
  // El orden más el cable que se salta (si el enigma lo pide) cubren
  // los cuatro cables, cada uno una vez.
  const skipped = bomb.flicker >= 0 && bomb.twist === 'skip' ? [bomb.flicker] : [];
  assert.deepEqual([...bomb.order, ...skipped].sort(), [0, 1, 2, 3]);
});

test('bomba: sale en las oleadas 4 y 14, pegada a la farola, y la del parque es mayor', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  const spawned = [];
  for (let w = 1; w <= 20; w++) {
    F.G.wave = w;
    F.G.runR.bomb = null;
    F.rogueBegin();
    if (F.G.runR.bomb) spawned.push(w);
  }
  assert.deepEqual(spawned, [4, 14]);
  // Pegada a la farola, dentro de su luz y sin abrirse sola: aparece
  // en el lado contrario al jugador, a más de los 48 px del panel.
  for (const side of [-1, 0, 1]) {
    const l = F.loc();
    F.G.p.x = l.x + side * 70;
    F.G.p.y = l.y + 14;
    F.G.wave = 14;
    F.rogueBegin();
    const bomb = F.G.runR.bomb;
    const fromLamp = Math.hypot(bomb.x - l.x, bomb.y - l.y);
    assert.ok(fromLamp + 24 <= F.lampRadius(), 'la caja entera cabe en la luz: ' + fromLamp);
    assert.ok(Math.abs(bomb.x - l.x) >= 58, 'a un lado del poste');
    assert.ok(Math.hypot(bomb.x - F.G.p.x, bomb.y - F.G.p.y) > 48, 'lejos del jugador');
    F.tickBomb(0.016);
    assert.equal(bomb.open, false, 'el panel no salta al aparecer');
  }
  // La del parque: 5 cables, más premio y más daño si explota.
  const bomb = F.G.runR.bomb;
  assert.equal(bomb.tier, 1);
  assert.equal(bomb.faces.length, 5, 'cinco cables');
  assert.ok(F.BOMB_SCRAP[1] > F.BOMB_SCRAP[0] && F.BOMB_FICHAS[1] > F.BOMB_FICHAS[0]);
  const scrap = F.G.runR.scrap,
    earned = F.G.runR.earned;
  F.G.p.x = bomb.x;
  F.G.p.y = bomb.y;
  F.G.runR.bomb.armed = true;
  F.tickBomb(0.016);
  assert.equal(bomb.open, true);
  for (const w of bomb.order) F.cutWire(w);
  assert.equal(F.G.runR.bomb, null);
  assert.equal(F.G.runR.scrap - scrap, F.BOMB_SCRAP[1]);
  assert.equal(F.G.runR.earned - earned, F.BOMB_FICHAS[1]);
  // El banco de jefes nunca la saca.
  F.G.runR.bench = 2;
  F.G.wave = 14;
  F.rogueBegin();
  assert.equal(F.G.runR.bomb, null);
});

test('bomba: el reloj no se pausa ni dentro ni fuera del panel', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const bomb = bombScene(F);
  // Fuera del panel, lejos de la bomba: baja igual.
  F.G.p.x = 100; F.G.p.y = 100;
  F.tickBomb(2);
  assert.equal(bomb.t, 88);
  assert.equal(bomb.open, false);
  // Acercarse abre el panel y dentro sigue bajando.
  F.G.p.x = 450; F.G.p.y = 400;
  F.tickBomb(0.016);
  assert.equal(bomb.open, true, 'al acercarse se abre el minijuego');
  const t0 = bomb.t;
  F.tickBomb(3);
  assert.ok(Math.abs(bomb.t - (t0 - 3)) < 1e-9, 'dentro del panel el reloj corre');
  // Salir a luchar tampoco lo pausa.
  F.closeBomb();
  assert.equal(bomb.open, false);
  F.tickBomb(1);
  assert.ok(Math.abs(bomb.t - (t0 - 4)) < 1e-9, 'fuera del panel el reloj corre');
});

test('bomba: el progreso persiste al salir a luchar y reentrar', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const bomb = bombScene(F);
  F.openBomb();
  assert.equal(F.cutWire(bomb.order[0]), 'ok');
  assert.equal(F.cutWire(bomb.order[1]), 'ok');
  F.closeBomb();
  // Al cerrar no se reabre solo aunque sigas encima: hay que
  // alejarse y volver a acercarse.
  F.tickBomb(0.016);
  assert.equal(bomb.open, false);
  F.G.p.x = 100; F.G.p.y = 100;
  F.tickBomb(0.016);
  F.G.p.x = 450; F.G.p.y = 400;
  F.tickBomb(0.016);
  assert.equal(bomb.open, true, 'reentra al acercarse de nuevo');
  assert.equal(bomb.cut, 2, 'el progreso del puzle sigue intacto');
  // Basta un paso fuera de la bomba (no hay que salir de la luz).
  F.closeBomb();
  F.G.p.x = bomb.x + F.BOMB_REARM + 2;
  F.G.p.y = bomb.y;
  F.tickBomb(0.016);
  F.G.p.x = bomb.x;
  F.tickBomb(0.016);
  assert.equal(bomb.open, true, 'un paso fuera y vuelve a abrirse');
  assert.ok(F.BOMB_REARM < 70);
});

test('bomba: cable equivocado resta 8 s y no pierde progreso', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const bomb = bombScene(F);
  F.openBomb();
  F.cutWire(bomb.order[0]);
  const wrong = [0, 1, 2, 3].find((i) => i !== bomb.order[1] && i !== bomb.order[0]);
  const t0 = bomb.t;
  assert.equal(F.cutWire(wrong), 'error');
  assert.equal(bomb.t, t0 - 8);
  assert.equal(bomb.cut, 1);
  assert.equal(F.G.runR.bomb, bomb, 'sigue activa tras el error');
});

test('bomba: desactivarla paga chatarra, ficha y luz al máximo', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const bomb = bombScene(F);
  F.openBomb();
  // El enigma sale al azar: con «saltarse el que parpadea» hay un
  // corte menos que cables, así que se corta lo que pida el orden.
  const last = bomb.order.length - 1;
  for (const w of bomb.order.slice(0, last)) assert.equal(F.cutWire(w), 'ok');
  assert.equal(F.cutWire(bomb.order[last]), 'done');
  assert.equal(F.G.runR.bomb, null);
  assert.equal(F.G.runR.scrap, 14);
  assert.equal(F.G.runR.earned, 1);
  assert.equal(F.G.lamp.energy, 100);
  assert.equal(F.bombBlocksWaveClear(), false, 'desactivada, la oleada puede terminar');
});

test('bomba: la explosión castiga sin matar ni apagar la farola del todo', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const bomb = bombScene(F);
  bomb.t = 0.5;
  F.tickBomb(1);
  assert.equal(F.G.runR.bomb, null, 'explotada y resuelta');
  assert.equal(F.G.p.hp, 100 - 34, 'daño fuerte');
  assert.equal(F.G.lamp.energy, 16, 'luz al suelo, no a cero');
  assert.equal(F.bombBlocksWaveClear(), false, 'tras explotar, la oleada puede terminar');
  // A poca vida no mata de golpe: suelo de 12.
  const bomb2 = bombScene(F);
  F.G.p.hp = 20;
  bomb2.t = 0.1;
  F.tickBomb(1);
  assert.equal(F.G.p.hp, 12);
  // Y si ya estabas por debajo del suelo, no resta más.
  const bomb3 = bombScene(F);
  F.G.p.hp = 8;
  bomb3.t = 0.1;
  F.tickBomb(1);
  assert.equal(F.G.p.hp, 8);
});

test('bomba: la oleada no se completa con la bomba activa aunque no queden zombis', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  const bomb = bombScene(F);
  F.G.left = 0;
  F.G.Z = [];
  assert.equal(F.bombBlocksWaveClear(), true, 'sin zombis ni refuerzos, sigue bloqueando');
  // Sigue bloqueando dentro del panel y tras salir a luchar.
  F.openBomb();
  assert.equal(F.bombBlocksWaveClear(), true);
  F.closeBomb();
  assert.equal(F.bombBlocksWaveClear(), true);
  // Solo se desbloquea al resolverla: desactivando…
  F.openBomb();
  for (const w of bomb.order) F.cutWire(w);
  assert.equal(F.bombBlocksWaveClear(), false);
  // …o explotando.
  const bomb2 = bombScene(F);
  bomb2.t = 0.1;
  F.tickBomb(1);
  assert.equal(F.bombBlocksWaveClear(), false);
});

test('bomba · reglas: solución única y todas las reglas hacen falta', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const n of [4, 5]) {
    for (let i = 0; i < 150; i++) {
      const order = F.shuffledOrder(rand, n);
      const rules = F.makeRules(order, rand);
      assert.equal(rules.length, n === 4 ? 3 : 4, '3 reglas con 4 cables y 4 con 5');
      const sols = F.ruleSolutions(rules, n);
      assert.equal(sols.length, 1, 'un solo orden posible');
      assert.equal(JSON.stringify([...sols[0]]), JSON.stringify([...order]), 'y es el de la bomba');
      for (let j = 0; j < rules.length; j++) {
        const without = rules.filter((_, k) => k !== j);
        assert.ok(F.ruleSolutions(without, n).length > 1, 'ninguna regla sobra');
      }
      assert.ok(new Set(rules.map((r) => r.k)).size >= 3, 'variedad de reglas');
      for (const r of rules) assert.match(F.ruleText(r), /[☾✦⚙☠✚]/);
    }
  }
  // La bomba de las reglas: el orden secreto no aparece en el panel.
  bombScene(F);
  const bomb = (F.G.runR.bomb = F.spawnBomb(470, 410, 'normal', 0, [], 'rules'));
  assert.equal(bomb.puzzle, 'rules');
  assert.equal(bomb.rules.length, 3);
  assert.equal(F.ruleSolutions(bomb.rules, 4).length, 1);
  F.openBomb();
  for (const w of bomb.order) F.cutWire(w);
  assert.equal(F.G.runR.bomb, null, 'cortando el orden deducido se desactiva');
});

test('bomba · cable que miente: la carcasa decide y copiar sin leer falla', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const seen = new Set();
  for (const tier of [0, 1]) {
    const n = tier ? 5 : 4;
    for (let i = 0; i < 200; i++) {
      const L = F.makeLiar(n, tier, rand);
      seen.add(L.trust + '/' + L.twist);
      // Dos cables, y solo dos, llevan el símbolo cambiado.
      const liars = [...L.faces].filter((f, c) => f !== c);
      assert.equal(liars.length, 2);
      assert.deepEqual([...L.faces].sort(), [...Array(n).keys()]);
      // En esos dos, el color señala a un cable y el símbolo a otro.
      const byColor = [...L.chips],
        bySymbol = [...L.chips].map((k) => [...L.faces].indexOf(k));
      assert.equal(byColor.filter((c, j) => c !== bySymbol[j]).length, 2);
      let want = L.trust === 'color' ? byColor : bySymbol;
      if (L.twist === 'reverse') want = want.reverse();
      if (L.twist === 'skip') want = want.filter((c) => c !== L.flicker);
      assert.deepEqual([...L.order], want);
      assert.equal(new Set(L.order).size, L.order.length, 'sin cables repetidos');
      if (L.twist === 'skip') {
        assert.equal(L.order.length, n - 1);
        assert.ok(!L.order.includes(L.flicker), 'el que parpadea no se corta');
      } else assert.equal(L.flicker, -1);
      if (tier) assert.notEqual(L.twist, 'written', 'la del parque siempre trae giro');
    }
  }
  assert.equal(seen.size, 6, 'salen todas las combinaciones de carcasa');
  // En juego: cortar el que parpadea es un error; el orden bueno desactiva.
  bombScene(F);
  let bomb;
  do bomb = F.spawnBomb(470, 410, 'normal', 0, [], 'liar');
  while (bomb.twist !== 'skip');
  F.G.runR.bomb = bomb;
  F.openBomb();
  const t0 = bomb.t;
  assert.equal(F.cutWire(bomb.flicker), 'error');
  assert.equal(bomb.t, t0 - 8);
  for (const w of bomb.order) F.cutWire(w);
  assert.equal(F.G.runR.bomb, null, 'desactivada sin cortar el que parpadea');
});

test('bomba · la farola parpadea: espera a verse, enseña el orden y repetir cuesta', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  for (const tier of [0, 1]) {
    bombScene(F);
    const bomb = (F.G.runR.bomb = F.spawnBomb(470, 410, 'normal', tier, [], 'flash'));
    F.G.p.x = 100;
    F.G.p.y = 100;
    // Con la farola fuera de pantalla no empieza: no te lo pierdes.
    F.tickBomb(1, false);
    assert.equal(bomb.flashWait, true);
    assert.equal(F.flashIndex(bomb), -1);
    // En cuanto se ve, enseña los símbolos uno a uno y en orden.
    const seen = [];
    let steps = 0;
    F.tickBomb(0.01, true);
    while (bomb.flashT >= 0 && steps++ < 2000) {
      const i = F.flashIndex(bomb);
      if (i >= 0 && seen.at(-1) !== i) seen.push(i);
      F.tickBomb(0.02, true);
    }
    assert.deepEqual(seen, [...bomb.order.keys()], 'cada símbolo una vez y en orden');
    assert.equal(bomb.flashT, -1, 'y se apaga');
    assert.ok(steps * 0.02 < F.flashLength(bomb) + 0.1);
    // Repetir: solo desde el panel; la primera gratis, luego −3 s.
    assert.equal(F.replayFlash(), 'none', 'sin el panel abierto no');
    F.G.p.x = bomb.x;
    F.G.p.y = bomb.y;
    F.tickBomb(0.01);
    assert.equal(bomb.open, true);
    const t0 = bomb.t;
    assert.equal(F.replayFlash(), 'free');
    assert.equal(bomb.t, t0);
    assert.equal(F.replayFlash(), 'none', 'mientras parpadea no se pide otra');
    while (bomb.flashT >= 0) F.tickBomb(0.05);
    const t1 = bomb.t;
    assert.equal(F.replayFlash(), 'paid');
    assert.equal(bomb.t, t1 - F.BOMB_REPLAY_COST);
    for (const w of bomb.order) F.cutWire(w);
    assert.equal(F.G.runR.bomb, null, 'el orden parpadeado la desactiva');
  }
});

test('bomba: dejar de ver el juego pausa también con el panel abierto, y al seguir vuelve el panel', () => {
  const { sandbox, listeners, docListeners } = loadGame();
  const F = sandbox.Farola;
  F.drillStart(0, 'rules');
  for (let i = 0; i < 20 && F.G.modal; i++) F.confirmHint();
  const bomb = F.G.runR.bomb;
  F.G.Z.length = 0;
  F.G.p.x = bomb.x;
  F.G.p.y = bomb.y;
  F.update(0.02);
  assert.equal(bomb.open, true);
  assert.ok(F.bombPanelShown());
  // La pausa que pides tú sigue sin existir con el panel abierto.
  F.pause();
  assert.equal(F.G.state, 'play', 'el reloj no para mientras piensas');
  // La app pasa a segundo plano: pausa, y el panel se aparta.
  sandbox.document.hidden = true;
  for (const fn of docListeners.visibilitychange) fn();
  sandbox.document.hidden = false;
  assert.equal(F.G.state, 'pause');
  assert.ok(!F.bombPanelShown(), 'sin cables bajo el menú de pausa');
  assert.equal(bomb.open, true, 'el panel sigue abierto para cuando vuelvas');
  // Seguir devuelve el panel tal cual.
  F.menuOptions().find((o) => o[0] === 'Seguir')[1]();
  assert.equal(F.G.state, 'play');
  assert.ok(F.bombPanelShown(), 'el panel vuelve');
  // Otra ventana (blur) también pausa, y Esc sigue la partida.
  for (const fn of listeners.blur) fn();
  assert.equal(F.G.state, 'pause');
  for (const fn of listeners.keydown) fn({ key: 'Escape', repeat: false, preventDefault() {} });
  assert.equal(F.G.state, 'play', 'Esc sigue aunque la bomba esté abierta');
  assert.ok(F.bombPanelShown());
  // Jugando con el panel, Esc no pausa.
  for (const fn of listeners.keydown) fn({ key: 'Escape', repeat: false, preventDefault() {} });
  assert.equal(F.G.state, 'play');
});

test('bomba · mientras la farola parpadea puedes moverte y esquivar; el panel vuelve si sigues al lado', () => {
  const F = loadGame().sandbox.Farola;
  F.drillStart(0, 'flash');
  for (let i = 0; i < 20 && F.G.modal; i++) F.confirmHint();
  const bomb = F.G.runR.bomb;
  bomb.flashWait = false; // ya visto: aquí se pide desde el panel
  F.G.Z.length = 0;
  F.G.p.x = bomb.x;
  F.G.p.y = bomb.y;
  F.update(0.02);
  assert.equal(bomb.open, true);
  // Con el panel delante, las manos en los cables: ni andar ni esquivar.
  assert.equal(F.bombHandsBusy(), true);
  const x0 = F.G.p.x;
  F.G.keys.d = 1;
  F.update(0.1);
  F.dash();
  assert.equal(F.G.p.x, x0, 'quieto con el panel delante');
  // Mientras parpadea, libre: anda, esquiva y el panel sigue apartado.
  assert.equal(F.replayFlash(), 'free');
  assert.equal(F.bombHandsBusy(), false);
  for (let i = 0; i < 10; i++) F.update(0.02);
  assert.ok(F.G.p.x > x0 + 10, `se mueve mirando la farola: ${F.G.p.x - x0}`);
  const x1 = F.G.p.x;
  F.G.fx.dcd = 0;
  F.dash();
  assert.ok(F.G.p.x > x1 + 60, 'y esquiva');
  F.G.keys.d = 0;
  assert.equal(bomb.open, true, 'lejos, el panel sigue hasta que acaba');
  // Acaba lejos de la bomba: el panel se cierra como al salir a luchar.
  for (let i = 0; i < 600 && bomb.flashT >= 0; i++) F.update(0.02);
  assert.equal(bomb.flashT, -1);
  assert.equal(bomb.open, false);
  // Acaba a su lado: el panel vuelve con las manos en los cables.
  F.update(0.02); // un paso fuera la rearma, como al volver andando
  F.G.Z.length = 0;
  F.G.p.x = bomb.x;
  F.G.p.y = bomb.y;
  F.update(0.02);
  assert.equal(bomb.open, true);
  assert.equal(F.replayFlash(), 'paid');
  for (let i = 0; i < 600 && bomb.flashT >= 0; i++) F.update(0.02);
  assert.equal(bomb.open, true);
  assert.equal(F.bombHandsBusy(), true);
  for (const w of bomb.order) F.cutWire(w);
  assert.equal(F.G.runR.bomb, null);
});

test('bomba: el enigma no se repite en la expedición y se guarda con ella', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const all = [...F.PUZZLES];
  // Sin repetir mientras queden enigmas nuevos.
  for (let i = 0; i < all.length; i++) {
    const used = all.filter((_, j) => j !== i);
    assert.equal(F.pickPuzzle(used), all[i]);
  }
  assert.ok(all.includes(F.pickPuzzle(all)), 'si ya salieron todos, cualquiera');
  // La expedición apunta el de la bomba y lo guarda en el taller.
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.wave = 4;
  F.rogueBegin();
  const first = F.G.runR.bomb.puzzle;
  assert.deepEqual([...F.G.runR.puzzles], [first]);
  const snap = F.runSnapshot('work');
  assert.deepEqual([...snap.puzzles], [first]);
  assert.ok(F.validRunSave(JSON.parse(JSON.stringify(snap))));
  // Un guardado viejo sin el campo sigue valiendo.
  const old = JSON.parse(JSON.stringify(snap));
  delete old.puzzles;
  assert.ok(F.validRunSave(old));
});

test('bomba: el aviso de cercanía crece con los zombis', () => {
  const { sandbox } = loadGame();
  const F = sandbox.window.Farola;
  assert.equal(F.threatLevel(Infinity), 0);
  assert.equal(F.threatLevel(300), 0);
  assert.equal(F.threatLevel(200), 1);
  assert.equal(F.threatLevel(80), 2);
});

/* ===== Guardado de la expedición entre oleadas ===== */

/* Texto completo de un botón del menú simulado (título · detalle). */
const label = (b) => (b.children?.length ? b.children.map((c) => c.textContent).join(' · ') : b.textContent);
/* Último botón cuyo texto empieza por prefix (el menú simulado
   acumula los botones de pantallas anteriores). */
const button = (elements, prefix) => elements.menu.children.findLast((b) => label(b)?.startsWith?.(prefix));

/* Juega una expedición hasta el taller tras la oleada 1, con valores
   reconocibles para comprobar que vuelven tal cual. */
function clearedFirstWave(F) {
  F.start('rogue', 0, 'coil', false, 'pesadilla');
  F.G.runR.scrap = 31;
  F.G.runR.lvl.dmg = 2;
  F.G.runR.ev.loop = true;
  F.G.p.dmg = 21;
  F.G.p.max = 132;
  F.G.p.hp = 90;
  F.G.lamp.energy = 61;
  F.G.stats.kills = 55;
  F.G.taught.add('t-fast');
  F.G.Z = [];
  F.G.left = 0;
  F.rogueClear();
}

/* Supera la oleada w de la expedición en curso (sin contrato). */
function clearWave(F, w) {
  F.G.wave = w;
  F.G.runR.active = null;
  F.G.Z = [];
  F.G.left = 0;
  F.rogueClear();
}

test('guardado de partida: el taller guarda y continuar devuelve la misma partida', () => {
  const first = loadGame();
  const F = first.sandbox.Farola;
  clearedFirstWave(F);
  assert.equal(F.G.state, 'work');
  const want = {
    scrap: F.G.runR.scrap,
    earned: F.G.runR.earned,
    hp: F.G.p.hp,
    lamp: F.G.lamp.energy,
  };
  assert.ok(first.storage[F.RUN_KEY], 'el taller escribe la partida');

  // «Se cierra el navegador»: otro arranque con el mismo almacenamiento.
  const again = loadGame(first.storage);
  const F2 = again.sandbox.Farola;
  const resume = button(again.elements, 'Continuar expedición');
  assert.ok(resume, 'el inicio ofrece continuar');
  assert.match(label(resume), /Bobina · oleada 2 de 30 · Pesadilla/);
  resume.onclick();
  assert.equal(F2.G.state, 'work', 'se retoma en el taller');
  assert.equal(F2.G.wave, 1);
  assert.equal(F2.G.runR.kit, 'coil');
  assert.equal(F2.G.runR.diff, 'pesadilla');
  assert.equal(F2.G.runR.scrap, want.scrap);
  assert.equal(F2.G.runR.earned, want.earned);
  assert.equal(F2.G.runR.lvl.dmg, 2);
  assert.equal(F2.G.runR.ev.loop, true);
  assert.equal(F2.G.p.dmg, 21);
  assert.equal(F2.G.p.max, 132);
  assert.equal(F2.G.p.hp, want.hp);
  assert.equal(F2.G.lamp.energy, want.lamp);
  assert.equal(F2.G.stats.kills, 55);
  assert.ok(F2.G.taught.has('t-fast'), 'los avisos ya vistos no se repiten');
  // Desde el taller retomado se sigue jugando: la oleada 2.
  button(again.elements, 'Seguir').onclick();
  assert.equal(F2.G.wave, 2);
  assert.equal(F2.G.state, 'play');
});

test('guardado de partida: datos corruptos o imposibles no se continúan', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  clearedFirstWave(F);
  const good = F.runSnapshot('work');
  assert.ok(F.validRunSave(JSON.parse(JSON.stringify(good))));
  const bad = [
    (s) => (s.wave = 0),
    (s) => (s.wave = 31),
    (s) => (s.onward = 5),
    (s) => (s.onward = 30),
    (s) => ((s.wave = 12), (s.onward = 20)),
    (s) => (s.onward = '10'),
    (s) => (s.kit = 'cohete'),
    (s) => (s.diff = 'facil'),
    (s) => (s.pending = 'bonus'),
    (s) => (s.p.dmg = null),
    (s) => (s.p.hp = 0),
    (s) => (s.run.lvl.dmg = 'tres'),
    (s) => (s.run.ev.loop = 1),
    (s) => delete s.run.scrap,
    (s) => (s.taught = 'todo'),
    (s) => (s.puzzles = ['sudoku']),
    (s) => (s.puzzles = 'rules'),
    (s) => (s.puzzles = ['rules', 'rules', 'rules']),
  ];
  for (const breakIt of bad) {
    const s = JSON.parse(JSON.stringify(good));
    breakIt(s);
    assert.equal(F.validRunSave(s), false, breakIt.toString());
  }
  // JSON roto o de otra versión: ni se continúa ni se ofrece.
  for (const raw of ['{no es json', JSON.stringify({ ...good, v: 99 })]) {
    const { sandbox: s2, elements } = loadGame({ farolaRun1: raw });
    assert.equal(s2.Farola.loadRun(), null);
    assert.equal(button(elements, 'Continuar'), undefined);
  }
});

test('guardado de partida: se borra al terminar, reiniciar o abandonar; salir la conserva', () => {
  const { sandbox, storage, elements } = loadGame();
  const F = sandbox.Farola;
  // Morir o extraer cobra la partida y la borra.
  clearedFirstWave(F);
  F.payRogue(2, false);
  assert.equal(storage[F.RUN_KEY], undefined, 'al cobrar se acaba');
  // Reiniciar (empezar otra) la borra.
  clearedFirstWave(F);
  F.start('rogue', 0, 'marks', false, 'normal');
  assert.equal(storage[F.RUN_KEY], undefined, 'empezar otra la descarta');
  // Salir al inicio desde el taller la conserva y avisa antes de pisarla.
  clearedFirstWave(F);
  button(elements, 'Guardar y salir').onclick();
  assert.equal(F.G.state, 'menu');
  assert.ok(storage[F.RUN_KEY], 'salir no la borra');
  button(elements, 'Nueva expedición').onclick();
  assert.ok(button(elements, 'Empezar otra y perder la guardada'), 'avisa antes de pisarla');
  assert.ok(storage[F.RUN_KEY], 'avisar no la borra');
  // A media oleada, la pausa ofrece salir y continuar o abandonar;
  // abandonar sí la borra.
  F.resumeRun();
  button(elements, 'Seguir').onclick();
  F.G.modal = null;
  F.G.modalQ = [];
  elements.pz.onclick();
  assert.ok(button(elements, 'Salir y continuar luego'));
  button(elements, 'Abandonar la expedición').onclick();
  button(elements, 'Abandonar').onclick();
  assert.equal(storage[F.RUN_KEY], undefined, 'abandonar la borra');
  assert.equal(F.G.state, 'over', 'y cobra como caer');
  button(elements, 'Volver al inicio').onclick();
  assert.equal(F.G.state, 'menu');
});

test('pausa: abandonar o reiniciar la expedición cobra como caer', () => {
  // A media oleada 4, con tres superadas y la pausa a mano.
  const midRun = () => {
    const game = loadGame();
    const F = game.sandbox.Farola;
    clearedFirstWave(F);
    clearWave(F, 2);
    clearWave(F, 3);
    F.next();
    F.G.modal = null;
    F.G.modalQ = [];
    assert.equal(F.G.wave, 4);
    return { ...game, F };
  };
  const text = (elements) => elements.menu.children.map((c) => c.textContent).join('\n');
  // Caer: la referencia.
  const fell = midRun();
  const stake = fell.F.stakeNow();
  assert.ok(stake > 0, 'hay fichas en juego');
  fell.F.lose();
  const bank = fell.F.META.bank, xp = fell.F.META.prestige.xp;
  assert.equal(bank, stake);
  assert.equal(xp, fell.F.runXp(3));
  // Abandonar: lo mismo, con su recuento.
  const quit = midRun();
  quit.elements.pz.onclick();
  button(quit.elements, 'Abandonar la expedición').onclick();
  assert.match(text(quit.elements), new RegExp('cobras como si cayeras: ' + stake + ' fichas y ' + xp + ' XP'));
  button(quit.elements, 'Abandonar').onclick();
  assert.equal(quit.F.G.state, 'over');
  assert.equal(quit.F.screenShown(), 'Expedición abandonada');
  assert.equal(quit.F.META.bank, bank, 'las fichas de caer');
  assert.equal(quit.F.META.prestige.xp, xp, 'la experiencia de caer');
  assert.equal(quit.storage[quit.F.RUN_KEY], undefined, 'y la guardada se va');
  assert.ok(button(quit.elements, 'Otra expedición'));
  // Reiniciar: cobra igual y ofrece empezar de nuevo con lo mismo.
  const again = midRun();
  again.elements.pz.onclick();
  button(again.elements, 'Reiniciar').onclick();
  button(again.elements, 'Abandonar').onclick();
  assert.equal(again.F.META.bank, bank);
  assert.equal(again.F.META.prestige.xp, xp);
  button(again.elements, 'Empezar de nuevo · ').onclick();
  assert.equal(again.F.G.state, 'play');
  assert.equal(again.F.G.runR.kit, 'coil');
  assert.equal(again.F.G.runR.diff, 'pesadilla');
  assert.equal(again.F.G.runR.cleared, 0);
  assert.equal(again.F.META.bank, bank, 'cobrar una sola vez');
  // Sin nada ganado (oleada 1), al inicio directo, sin recuento vacío.
  const fresh = loadGame();
  const N = fresh.sandbox.Farola;
  N.start('rogue', 0, 'coil', false, 'normal');
  N.G.modal = null;
  N.G.modalQ = [];
  fresh.elements.pz.onclick();
  button(fresh.elements, 'Volver al inicio').onclick();
  assert.match(text(fresh.elements), /Aún no has ganado nada que cobrar/);
  button(fresh.elements, 'Abandonar').onclick();
  assert.equal(N.G.state, 'menu');
  assert.equal(N.META.bank, 0);
});

test('guardado de partida: salir a media oleada la repite con la vida y la luz de entonces', () => {
  const { sandbox, storage, elements } = loadGame();
  const F = sandbox.Farola;
  clearedFirstWave(F);
  F.next();
  F.G.modal = null;
  F.G.modalQ = [];
  assert.equal(F.G.wave, 2);
  assert.ok(F.G.lamp.energy >= 80, 'cada oleada empieza con la luz recargada');
  F.G.p.hp = 17;
  F.G.lamp.energy = 23;
  elements.pz.onclick();
  button(elements, 'Salir y continuar luego').onclick();
  assert.equal(F.G.state, 'menu');
  const saved = F.loadRun();
  assert.equal(saved.wave, 1, 'sigue siendo el taller anterior');
  assert.deepEqual({ ...saved.left }, { hp: 17, lamp: 23 });
  // Cerrar y volver: el taller con la vida de entonces y la oleada con
  // la luz de entonces, no recargada.
  const again = loadGame(storage);
  const A = again.sandbox.Farola;
  A.resumeRun();
  assert.equal(A.G.state, 'work');
  assert.equal(A.G.p.hp, 17);
  A.next();
  assert.equal(A.G.wave, 2);
  assert.equal(A.G.lamp.energy, 23);
  assert.equal(A.G.runR.left, null, 'se aplica una vez');
  // Superada, el taller nuevo ya no lo lleva.
  clearWave(A, 2);
  assert.equal(A.loadRun().wave, 2);
  assert.equal(A.loadRun().left, undefined);
  // Salir con más vida o más luz que las del taller no da nada: la vida
  // del taller y la luz recargada de siempre.
  const tallerHp = A.G.p.hp;
  A.next();
  A.G.modal = null;
  A.G.modalQ = [];
  A.G.p.hp = A.G.p.max;
  A.G.lamp.energy = 100;
  again.elements.pz.onclick();
  button(again.elements, 'Salir y continuar luego').onclick();
  A.resumeRun();
  assert.equal(A.G.p.hp, tallerHp);
  A.next();
  assert.equal(A.G.lamp.energy, 80);
});

test('guardado de partida: dejar de ver el juego a media oleada apunta la vida y la luz', () => {
  const { sandbox, storage, elements, docListeners, listeners } = loadGame();
  const F = sandbox.Farola;
  clearedFirstWave(F);
  // En el taller no hay oleada a medias: no se apunta nada.
  sandbox.document.hidden = true;
  for (const fn of docListeners.visibilitychange) fn();
  sandbox.document.hidden = false;
  assert.equal(F.loadRun().left, undefined);
  F.next();
  F.G.modal = null;
  F.G.modalQ = [];
  F.G.p.hp = 9;
  F.G.lamp.energy = 40;
  // Ya en pausa y mirando el registro de errores: cuenta igual.
  elements.pz.onclick();
  button(elements, 'Registro de errores').onclick();
  sandbox.document.hidden = true;
  for (const fn of docListeners.visibilitychange) fn();
  assert.deepEqual({ ...F.loadRun().left }, { hp: 9, lamp: 40 });
  // Cerrar la pestaña o la ventana también.
  F.G.p.hp = 5;
  for (const fn of listeners.pagehide) fn();
  assert.equal(F.loadRun().left.hp, 5);
  const A = loadGame(storage).sandbox.Farola;
  A.resumeRun();
  assert.equal(A.G.p.hp, 5);
  // El banco de jefes no toca la guardada.
  const saved = storage[F.RUN_KEY];
  F.benchStart(1);
  button(elements, 'Luchar contra').onclick();
  F.G.p.hp = 3;
  for (const fn of listeners.blur) fn();
  assert.equal(storage[F.RUN_KEY], saved);
});

test('guardado de partida: la vida y la luz de salir se validan', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  const good = JSON.parse(JSON.stringify(F.runSnapshot('work')));
  assert.equal(good.left, undefined, 'sin salir, sin el campo');
  assert.ok(F.validRunSave({ ...good, left: { hp: 12, lamp: 30 } }));
  for (const left of [null, 5, { hp: 0, lamp: 30 }, { hp: 12, lamp: 101 }, { hp: 12, lamp: -1 }, { hp: 12 }, { hp: 'x', lamp: 3 }])
    assert.equal(F.validRunSave({ ...good, left }), false, JSON.stringify(left));
});

test('pausa: reiniciar el banco de jefes ni cobra ni toca la expedición guardada', () => {
  const { sandbox, storage, elements } = loadGame();
  const F = sandbox.Farola;
  clearedFirstWave(F);
  const saved = storage[F.RUN_KEY];
  F.benchStart(1);
  button(elements, 'Luchar contra').onclick();
  F.G.modal = null;
  F.G.modalQ = [];
  elements.pz.onclick();
  button(elements, 'Reiniciar').onclick();
  assert.match(elements.menu.children.map((c) => c.textContent).join('\n'), /Se pierde la partida en curso/);
  button(elements, 'Abandonar').onclick();
  assert.equal(F.G.runR.bench, 1, 'otra vez el banco');
  assert.equal(F.META.bank, 0);
  assert.equal(F.META.prestige.xp, 0);
  assert.equal(storage[F.RUN_KEY], saved);
});

test('guardado de partida: seguir tras un jefe no se deshace saliendo', () => {
  const first = loadGame();
  const F = first.sandbox.Farola;
  clearedFirstWave(F);
  clearWave(F, 10);
  button(first.elements, 'Decidir si extraer').onclick();
  button(first.elements, 'Seguir hacia el parque').onclick();
  assert.equal(F.G.wave, 11);
  assert.equal(F.loadRun().onward, 10);
  // Cerrar a media oleada 11 y continuar: taller de la 10 ya sin extraer.
  const again = loadGame(first.storage);
  const resume = button(again.elements, 'Continuar expedición');
  assert.match(label(resume), /oleada 11 de 30/);
  resume.onclick();
  const F2 = again.sandbox.Farola;
  assert.equal(F2.G.runR.onward, 10);
  assert.equal(F2.mustDecide(), false);
  assert.ok(button(again.elements, 'Seguir · Oleada 11'));
});

test('guardado de partida: un doble o nada de antes de la campaña larga retoma en el taller', () => {
  const first = loadGame();
  const F = first.sandbox.Farola;
  clearedFirstWave(F);
  const old = JSON.parse(JSON.stringify(F.runSnapshot('bonus')));
  old.wave = 12;
  delete old.onward;
  assert.ok(F.validRunSave(old), 'se sigue aceptando');
  const again = loadGame({ ...first.storage, [F.RUN_KEY]: JSON.stringify({ v: 1, ...old }) });
  const F2 = again.sandbox.Farola;
  F2.resumeRun();
  assert.equal(F2.G.state, 'work');
  assert.equal(F2.G.wave, 12);
  // Ya pasaba de la oleada 10: cuenta como haber seguido tras el Capataz.
  assert.equal(F2.G.runR.onward, 10);
  assert.ok(button(again.elements, 'Elegir contrato'), 'la 13 es la del contrato del parque');
});

/* ===== Taller aleatorio y mejoras nuevas ===== */

test('taller: tres comunes al azar, sin repetir ni al máximo, y la reservada se queda', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const pool = ['a', 'b', 'c', 'd', 'e', 'f'];
  for (let i = 0; i < 200; i++) {
    const offers = F.rollOffers(pool, null, []);
    assert.equal(offers.length, F.SHOP_OFFERS ?? 3);
    assert.equal(new Set(offers).size, offers.length, 'sin repetir');
    assert.ok(offers.every((k) => pool.includes(k)), 'solo del repertorio disponible');
  }
  assert.equal(F.rollOffers(pool, 'e', [])[0], 'e', 'la reservada se mantiene');
  assert.ok(!F.rollOffers(pool, 'z', []).includes('z'), 'una reservada ya al máximo no vuelve');
  const fresh = F.rollOffers(pool, null, ['a', 'b', 'c']);
  assert.deepEqual([...fresh].sort(), ['d', 'e', 'f'], 'volver a tirar trae otras si las hay');
  assert.deepEqual([...F.rollOffers(['a', 'b'], null, [])].sort(), ['a', 'b'], 'con pocas, las que queden');
});

test('taller: cada tirada trae al menos una mejora base (daño, cadencia, cañón o vida)', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const core = [...F.CORE_UPGRADES];
  const all = F.COMMON.map((u) => u[0]);
  assert.ok(
    core.every((k) => all.includes(k)),
    'las mejoras base existen',
  );
  const hasCore = (offers) => offers.some((k) => core.includes(k));
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const offers = F.rollOffers(all, null, []);
    assert.equal(offers.length, 3);
    assert.equal(new Set(offers).size, 3, 'sin repetir');
    assert.ok(hasCore(offers), 'tirada sin mejora base: ' + offers);
    offers.forEach((k) => seen.add(k));
  }
  assert.equal(seen.size, all.length, 'la garantía no tapa al resto del bombo');
  // Con una reservada que no es base, la base sigue llegando.
  for (let i = 0; i < 50; i++) {
    const offers = F.rollOffers(all, 'contra', []);
    assert.equal(offers[0], 'contra');
    assert.ok(hasCore(offers));
  }
  // Volver a tirar prefiere una base distinta de la que ya había...
  for (let i = 0; i < 50; i++) {
    const offers = F.rollOffers(all, null, ['dmg', 'contra', 'cat']);
    assert.ok(offers.some((k) => core.includes(k) && k !== 'dmg'));
  }
  // ...pero si la única base que queda ya salió, repite antes que faltar.
  const onlyDmg = all.filter((k) => k === 'dmg' || !core.includes(k));
  for (let i = 0; i < 50; i++) assert.ok(F.rollOffers(onlyDmg, null, ['dmg']).includes('dmg'));
  // Con todas las base al máximo no hay nada que garantizar.
  const noCore = all.filter((k) => !core.includes(k));
  assert.equal(F.rollOffers(noCore, null, []).length, 3);
});

test('taller: la tirada se mantiene al comprar, cambia en cada visita y recargar no la regala', () => {
  const first = loadGame();
  const F = first.sandbox.Farola;
  clearedFirstWave(F);
  const shop = F.G.runR.shop;
  assert.equal(shop.wave, 1);
  assert.equal(shop.offers.length, 3);
  const offers = [...shop.offers];
  // Comprar una mejora común no cambia la tirada de esta visita.
  F.G.runR.scrap = 200;
  const [, name] = F.COMMON.find((u) => u[0] === offers[0]);
  // La partida de prueba trae Munición pesada en rango 2: se compara
  // con el rango previo, no con 0 (la primera oferta puede ser esa).
  const before = F.G.runR.lvl[offers[0]] || 0;
  button(first.elements, name).onclick();
  assert.equal(F.G.runR.lvl[offers[0]], before + 1, 'comprada');
  assert.deepEqual([...F.G.runR.shop.offers], offers, 'misma tirada tras comprar');
  // Cerrar y continuar: la misma tirada, no una nueva gratis.
  const again = loadGame(first.storage);
  again.sandbox.Farola.resumeRun();
  assert.deepEqual([...again.sandbox.Farola.G.runR.shop.offers], offers);
  // La visita siguiente tira de nuevo.
  F.G.wave = 2;
  F.workbench();
  assert.equal(F.G.runR.shop.wave, 2);
  assert.equal(F.G.runR.shop.rolls, 0);
});

test('taller: volver a tirar cuesta 3 y luego 5, cobra y respeta la reservada', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  clearedFirstWave(F);
  const q = F.G.runR;
  q.scrap = 20;
  F.workbench();
  // Reservar la primera común.
  button(elements, 'Reservar una mejora').onclick();
  const keep = q.shop.offers[0];
  const [, keepName] = F.COMMON.find((u) => u[0] === keep);
  button(elements, keepName).onclick();
  assert.equal(q.shop.keep, keep);
  assert.ok(button(elements, '📌 ' + keepName), 'el taller marca la reservada');
  const before = q.shop.offers.filter((k) => k !== keep);
  button(elements, 'Volver a tirar').onclick();
  assert.equal(q.scrap, 17);
  assert.ok(q.shop.offers.includes(keep), 'la reservada sigue');
  assert.ok(before.every((k) => !q.shop.offers.includes(k)), 'las demás cambian');
  assert.equal(F.rerollCost(), 5);
  button(elements, 'Volver a tirar').onclick();
  assert.equal(q.scrap, 12);
  // Sin chatarra no cobra ni tira (el bloqueo visual del botón lo pone
  // addLock con querySelectorAll, que el DOM simulado no tiene).
  q.scrap = 2;
  F.workbench();
  const offersNow = [...q.shop.offers];
  button(elements, 'Volver a tirar').onclick();
  assert.equal(q.scrap, 2);
  assert.deepEqual([...q.shop.offers], offersNow);
});

test('avisos: lo ya visto no se repite en otra partida, va en la copia y vuelve al borrar el progreso', () => {
  const storage = {};
  const { sandbox } = loadGame(storage);
  const F = sandbox.Farola;
  // Arranca una expedición sin avisos pendientes y lanza uno nuevo.
  const fresh = () => {
    F.start('rogue', 0, 'marks', false, 'normal');
    F.G.modalQ = [];
    while (F.G.modal) F.confirmHint();
  };
  const shows = (Fx) => {
    Fx.hint('t-prueba', 'Aviso de prueba', 'Texto');
    const seen = Fx.G.modal?.title === 'Aviso de prueba';
    while (Fx.G.modal) Fx.confirmHint();
    return seen;
  };
  fresh();
  assert.ok(shows(F), 'la primera vez sale');
  assert.ok(JSON.parse(storage.farolaRogue3).taught.includes('t-prueba'), 'y se guarda');
  fresh();
  assert.ok(!shows(F), 'en la expedición siguiente, no');
  // Recargando el juego con el mismo guardado, tampoco.
  const again = loadGame(storage).sandbox.Farola;
  again.start('rogue', 0, 'marks', false, 'normal');
  again.G.modalQ = [];
  while (again.G.modal) again.confirmHint();
  assert.ok(!shows(again));
  // La copia de seguridad lo lleva a otro dispositivo.
  const other = {};
  const O = loadGame(other).sandbox.Farola;
  O.applyBackup(O.readBackup(F.exportProgress()));
  O.start('rogue', 0, 'marks', false, 'normal');
  O.G.modalQ = [];
  while (O.G.modal) O.confirmHint();
  assert.ok(!shows(O), 'importado con la copia');
  // Borrar el progreso lo vuelve a enseñar todo.
  F.resetScreen(F.home);
  F.menuOptions().find((o) => o[0].startsWith('Sí, borrarlo todo'))[1]();
  assert.deepEqual([...F.META.taught], []);
  assert.deepEqual(JSON.parse(storage.farolaRogue3).taught, []);
  fresh();
  assert.ok(shows(F), 'tras borrar el progreso, sale otra vez');
  // Un guardado anterior, sin el campo, no ha visto ninguno.
  const old = JSON.parse(storage.farolaRogue3);
  delete old.taught;
  const O2 = loadGame({ farolaRogue3: JSON.stringify(old) }).sandbox.Farola;
  assert.deepEqual([...O2.META.taught], []);
});

test('jefe: la barra baja si el HUD ocupa más (móvil estrecho con objetivo), sin medir en cada fotograma', () => {
  let observed = null, notify = null;
  class ResizeObserver {
    constructor(fn) { notify = fn; }
    observe(el) { observed = el; }
  }
  const { sandbox, elements } = loadGame({}, { globals: { ResizeObserver } });
  const F = sandbox.Farola;
  assert.equal(observed, elements.hud, 'vigila el HUD');
  assert.equal(F.bossBarTop(), 104, 'sin medir aún, donde siempre');
  // A 360 px el objetivo baja a una segunda fila que acaba en 106 px.
  elements.hud.children = [{ getBoundingClientRect: () => ({ bottom: 48 }) }, { getBoundingClientRect: () => ({ bottom: 106 }) }];
  notify();
  assert.equal(F.bossBarTop(), 124, 'debajo del HUD, con sitio para el nombre');
  // Con el HUD en una fila, la de siempre.
  elements.hud.children = [{ getBoundingClientRect: () => ({ bottom: 55 }) }];
  notify();
  assert.equal(F.bossBarTop(), 104);
  // La medida es en px CSS: con la vista ampliada se pasa a px de mundo.
  elements.hud.children = [{ getBoundingClientRect: () => ({ bottom: 162 }) }];
  notify();
  F.G.zoom = 1.35;
  assert.equal(F.bossBarTop(), Math.ceil(162 / 1.35) + 18);
});

test('farola: es un actor más, ordenada por la base con el soldado', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  // La imagen del poste «cargada» (en Node no hay imágenes de verdad).
  F.IMG.lamp.width = 69;
  F.IMG.lamp.height = 256;
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.modalQ = [];
  while (F.G.modal) F.confirmHint();
  F.G.engine = 'phaser'; // así draw() deja la lista de actores en G.actors
  const l = F.loc();
  const order = (dy) => {
    F.G.p.x = l.x;
    F.G.p.y = l.y + dy;
    F.draw(0.016);
    const lamp = F.G.actors.findIndex((a) => a === F.lampSpec());
    const soldier = F.G.actors.findIndex((a) => a.dynamic);
    assert.ok(lamp >= 0 && soldier >= 0, 'los dos en la lista');
    return lamp < soldier ? 'soldado delante' : 'farola delante';
  };
  assert.equal(order(30), 'soldado delante', 'por debajo de la base, el soldado tapa el poste');
  assert.equal(order(-26), 'farola delante', 'por encima, el poste tapa al soldado');
  // Mismo objeto cada fotograma: nada nuevo en el bucle.
  assert.equal(F.lampSpec(), F.lampSpec());
  assert.equal(F.lampSpec().depth, l.y + 8, 'la base del poste');
});

test('menús: al llegar desde el juego, los toques de los primeros 400 ms no cuentan', () => {
  let now = 1000;
  const { sandbox, elements } = loadGame({}, { globals: { performance: { now: () => now } } });
  const F = sandbox.Farola;
  clearedFirstWave(F);
  const q = F.G.runR;
  const scrap = q.scrap;
  // El dedo que esquivaba cae en «Volver a tirar» al aparecer el taller.
  now += 120;
  button(elements, 'Volver a tirar').onclick();
  assert.equal(q.scrap, scrap, 'no cobra');
  assert.equal(q.shop.rolls, 0, 'ni tira');
  now += 300;
  button(elements, 'Volver a tirar').onclick();
  assert.equal(q.scrap, scrap - 3, 'pasado el momento, sí');
  assert.equal(q.shop.rolls, 1);
  // Dentro del menú, de pantalla en pantalla, no hay espera.
  button(elements, 'Reservar una mejora').onclick();
  assert.ok(button(elements, 'Volver'), 'sin espera entre pantallas');
  // Sin partida detrás (el inicio), tampoco.
  F.home();
  now += 10;
  button(elements, 'Ajustes').onclick();
  assert.ok(!F.menuOptions().some((o) => o[0].startsWith('Nueva expedición')), 'del inicio a Ajustes al momento');
});

test('mejoras nuevas: luz, chatarra, esquiva y rebote hacen lo que dicen', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  const q = F.G.runR;
  const lamp = F.loc();
  const inside = { x: lamp.x + 10, y: lamp.y };
  const outside = { x: lamp.x + 900, y: lamp.y };
  assert.ok(F.underLamp(inside) && !F.underLamp(outside));
  assert.equal(F.upgradeDamage(inside), 1, 'sin mejoras, nada cambia');
  // Contraluz: +12 % por rango, solo dentro de la luz.
  q.lvl.contra = 2;
  assert.ok(Math.abs(F.upgradeDamage(inside) - 1.24) < 1e-9);
  assert.equal(F.upgradeDamage(outside), 1);
  q.lvl.contra = 0;
  // Chatarra al rojo: +4 % por carga y rango, se apaga a los 4 s.
  q.lvl.hot = 1;
  F.G.lamp.energy = 20;
  F.takeScrap({ x: 0, y: 0, val: 2, t0: 0 });
  F.takeScrap({ x: 0, y: 0, val: 2, t0: 0 });
  assert.equal(q.heat, 2);
  assert.ok(Math.abs(F.upgradeDamage(outside) - 1.08) < 1e-9);
  F.tickRogue(4.1);
  assert.equal(q.heat, 0, 'las cargas se enfrían');
  q.lvl.hot = 0;
  // Mecha de repuesto: +3 % de luz por rango en cada recogida.
  q.lvl.spare = 2;
  F.G.lamp.energy = 20;
  F.takeScrap({ x: 0, y: 0, val: 2, t0: 0 });
  assert.equal(F.G.lamp.energy, 20 + F.scrapLightGain(2) + 6);
  // Pacto de sombra: +35 % de daño.
  q.lvl.pact = 1;
  assert.ok(Math.abs(F.upgradeDamage(outside) - 1.35) < 1e-9);
  q.lvl.pact = 0;
  // Ojos de gato: fuera de la luz recarga un 8 % antes por rango.
  q.lvl.cat = 2;
  F.G.p.x = outside.x;
  F.G.p.y = outside.y;
  assert.ok(Math.abs(F.fireRateMult() - 0.84) < 1e-9);
  F.G.p.x = inside.x;
  F.G.p.y = inside.y;
  assert.equal(F.fireRateMult(), 1);
  // Reflejos: la esquiva perfecta da chatarra e invulnerabilidad.
  q.lvl.reflex = 2;
  const scrap = q.scrap,
    inv = F.G.fx.inv;
  F.rogueDash(1);
  assert.equal(q.scrap, scrap + 2);
  assert.ok(Math.abs(F.G.fx.inv - (inv + 0.6)) < 1e-9);
  F.rogueDash(0);
  assert.equal(q.scrap, scrap + 2, 'una esquiva normal no da nada');
  // Rebote: las balas nacen con sus rebotes y se reflejan en el borde.
  q.lvl.rebound = 2;
  F.G.B = [];
  F.shoot(0);
  assert.equal(F.G.B[0].bounce, 2);
  const b = { x: 95, y: 100, vx: 560, vy: 0, mx: 1, my: 1 };
  F.bounceOff(b, { x: 110, y: 100, r: 20 });
  assert.ok(b.vx < 0, 'vuelve hacia atrás');
  assert.ok(Math.hypot(b.x - 110, b.y - 100) > 20, 'queda fuera del obstáculo');
  assert.equal(b.mx, undefined, 'la boca del arma ya no la oculta');
});

/* ===== Noches ===== */

test('noches: sin noche, el juego base queda exactamente igual', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  assert.equal(F.G.runR.night, 0);
  assert.equal(F.lightFloor(), 16);
  assert.equal(F.nightDrain(), 1);
  assert.equal(F.dimmerWave(), 6);
  assert.equal(F.nightHorde(), 1);
  assert.equal(F.nightHp(), 1);
  assert.equal(F.nightBombCut(), 0);
  assert.equal(F.G.runR.waveSize, F.waveSizeFor(1, null, 'normal'));
  assert.equal(F.fichaFactor('normal', 0), 1);
  assert.equal(F.fichaFactor('pesadilla', 0), 1.5);
});

test('noches: cada noche suma su regla y paga un 20 % más de fichas', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal', undefined, 5);
  assert.equal(F.G.runR.night, 5);
  assert.equal(F.lightFloor(), 10);
  assert.equal(F.nightDrain(), 1.2);
  assert.equal(F.dimmerWave(), 3);
  assert.equal(F.G.runR.waveSize, Math.round(F.waveSizeFor(1, null, 'normal') * 1.15), 'horda espesa');
  // Carne dura: el zapador (vida fija) sale un 12 % más duro.
  const z = { sapper: true, push: 0, x: 0, y: 0, r: 15, kind: 'sapper' };
  F.rogueEnemy(z);
  assert.ok(Math.abs(z.hp - 105 * 1.12) < 1e-9);
  // Reloj corto: las bombas con 12 s menos.
  F.G.wave = 4;
  F.rogueBegin();
  assert.equal(F.G.runR.bomb.t, 78);
  // Mecha corta: la luz baja hasta el 10 %.
  F.G.runR.bomb = null;
  F.G.p.x = F.loc().x + 900;
  F.G.lamp.energy = 11;
  F.tickRogue(1);
  assert.equal(F.G.lamp.energy, 10);
  assert.ok(Math.abs(F.fichaFactor('normal', 5) - 2) < 1e-9);
  assert.ok(Math.abs(F.fichaFactor('pesadilla', 2) - 2.1) < 1e-9);
  // El laboratorio nunca juega de noche.
  F.start('rogue', 0, 'marks', true, 'normal', undefined, 3);
  assert.equal(F.G.runR.night, 0);
});

test('noches: ganar abre la siguiente; perder o practicar, no; el guardado viejo carga', () => {
  // Guardado de antes de las Noches: sin el campo, empieza en 0.
  const old = JSON.stringify({ v: 1, bank: 5, best: 7, wins: 1, opened: { marks: true, coil: true } });
  const { sandbox, storage, elements } = loadGame({ farolaRogue3: old });
  const F = sandbox.Farola;
  assert.equal(F.META.nights, 0);
  assert.equal(F.META.bank, 5);
  assert.equal(F.META.opened.coil, true);
  // Sin noches desbloqueadas no hay selector.
  F.pickKit(false);
  assert.equal(button(elements, 'Sin noche'), undefined);
  // Perder no abre nada; ganar sin noche abre la Noche 1.
  F.start('rogue', 0, 'marks', false, 'normal');
  F.payRogue(2, false);
  assert.equal(F.META.nights, 0);
  F.start('rogue', 0, 'marks', false, 'normal');
  F.payRogue(2, true);
  assert.equal(F.META.nights, 1);
  assert.equal(JSON.parse(storage.farolaRogue3).nights, 1, 'queda guardado');
  // Ganar una noche más baja que la desbloqueada no abre otra.
  F.start('rogue', 0, 'marks', false, 'normal');
  F.payRogue(2, true);
  assert.equal(F.META.nights, 1);
  // Practicar no cuenta.
  F.start('rogue', 0, 'marks', true, 'normal');
  F.payRogue(0, true);
  assert.equal(F.META.nights, 1);
  // El selector aparece y rota entre las desbloqueadas.
  F.pickKit(false);
  button(elements, 'Sin noche').onclick();
  assert.equal(F.G.nightSel, 1);
  assert.ok(button(elements, '🌙 Noche 1'));
  button(elements, '🌙 Noche 1').onclick();
  assert.equal(F.G.nightSel, 0);
  // Ganar la noche más alta abre la siguiente, con tope en la 5.
  for (let n = 1; n <= 6; n++) {
    F.start('rogue', 0, 'marks', false, 'normal', undefined, Math.min(n, 5));
    F.payRogue(1, true);
  }
  assert.equal(F.META.nights, F.MAX_NIGHT);
});

test('noches: la partida guardada conserva su noche', () => {
  const first = loadGame();
  const F = first.sandbox.Farola;
  F.start('rogue', 0, 'coil', false, 'normal', undefined, 2);
  F.G.Z = [];
  F.G.left = 0;
  F.rogueClear();
  const again = loadGame(first.storage);
  const resume = button(again.elements, 'Continuar expedición');
  assert.match(label(resume), /Noche 2/);
  resume.onclick();
  assert.equal(again.sandbox.Farola.G.runR.night, 2);
  assert.equal(again.sandbox.Farola.G.nightSel, 2);
});

/* ===== Potenciadores eternos ===== */

/* Copia al reino de los tests: los objetos del sandbox tienen otro
   Object.prototype y deepEqual estricto los distinguiría. */
const plain = (o) => JSON.parse(JSON.stringify(o));
const metaWith = (extra) =>
  JSON.stringify({ v: 1, bank: 0, best: 0, wins: 0, nights: 0, opened: { marks: true }, ...extra });

test('ajustes: borrar progreso pide confirmación, lo deja todo a cero y respeta los ajustes', () => {
  const meta = metaWith({
    bank: 91,
    best: 22,
    wins: 2,
    nights: 3,
    opened: { marks: true, coil: true, drone: true },
    perm: { hide: 2, pockets: 1 },
    prestige: { xp: 500, marks: { fuerza: 2 } },
  });
  const opts = JSON.stringify({ v: 1, vol: 0.25, shake: 0, lite: true });
  const { sandbox, storage } = loadGame({
    farolaRogue3: meta,
    farolaS: JSON.stringify({ v: 1, pts: 300, n: 5, lv: { sp: 2 } }),
    farola2: JSON.stringify({ v: 1, best: 4200 }),
    farolaOpts: opts,
  });
  const F = sandbox.Farola;
  F.G.nightSel = 3;
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.runR.scrap = 12;
  F.storeRun('work');
  assert.ok(storage.farolaRun1, 'hay una expedición guardada');
  F.home();
  const find = (p) => F.menuOptions().find((o) => o[0].startsWith(p));
  // En la pausa no se ofrece; en el inicio, sí.
  F.G.state = 'pause';
  F.settingsScreen(() => {});
  assert.equal(find('Borrar progreso'), undefined);
  F.home();
  F.settingsScreen(F.home);
  find('Borrar progreso')[1]();
  assert.ok(F.menuOptions()[0][0].startsWith('No'), 'lo primero es no borrar');
  F.menuOptions()[0][1]();
  assert.equal(F.META.bank, 91, 'decir que no no toca nada');
  find('Borrar progreso')[1]();
  find('Sí, borrarlo todo')[1]();
  assert.equal(F.META.bank, 0);
  assert.equal(F.META.best, 0);
  assert.equal(F.META.wins, 0);
  assert.equal(F.META.nights, 0);
  assert.equal(F.META.opened.coil, false);
  assert.equal(Object.keys(F.META.perm).length, 0);
  assert.equal(F.META.prestige.lvl, 0);
  assert.equal(F.mark('fuerza'), 0);
  assert.equal(F.G.nightSel, 0, 'la siguiente expedición no empieza de noche');
  assert.equal(JSON.parse(storage.farolaRogue3).bank, 0, 'guardado');
  assert.equal(storage.farolaRun1, undefined, 'sin expedición guardada');
  assert.equal(JSON.parse(storage.farolaS).pts, 0);
  assert.equal(Object.keys(JSON.parse(storage.farolaS).lv).length, 0);
  assert.equal(JSON.parse(storage.farola2).best, 0);
  assert.equal(storage.farolaOpts, opts, 'los ajustes se quedan');
  assert.ok(F.menuOptions()[0][0].startsWith('Volver al inicio'));
});

test('eternos: el guardado viejo carga sin potenciadores y los rangos raros se descartan', () => {
  const old = JSON.stringify({ v: 1, bank: 5, best: 7, wins: 1, opened: { marks: true } });
  assert.deepEqual(plain(loadGame({ farolaRogue3: old }).sandbox.Farola.META.perm), {});
  const odd = metaWith({ perm: { hide: 2, aim: 99, bogus: 3, pockets: 'x', thick: -1, eye: 1.7 } });
  const F = loadGame({ farolaRogue3: odd }).sandbox.Farola;
  assert.deepEqual(plain(F.META.perm), { hide: 2, aim: 3, eye: 1 });
  assert.equal(F.META.bank, 0, 'el resto del progreso sigue igual');
});

test('eternos: comprar cobra fichas, sube el rango, se guarda y respeta el máximo', () => {
  const { sandbox, storage, elements } = loadGame({ farolaRogue3: metaWith({ bank: 40 }) });
  const F = sandbox.Farola;
  F.permScreen();
  const buy = (name) => button(elements, name).onclick();
  buy('Piel curtida');
  assert.equal(F.META.bank, 34);
  assert.equal(F.perm('hide'), 1);
  assert.equal(JSON.parse(storage.farolaRogue3).perm.hide, 1, 'queda guardado');
  buy('Piel curtida');
  buy('Piel curtida');
  assert.equal(F.perm('hide'), 3);
  assert.equal(F.META.bank, 2, '6 + 12 + 20');
  assert.ok(label(button(elements, 'Piel curtida')).includes('Al máximo'));
  F.META.bank = 100;
  buy('Piel curtida');
  assert.equal(F.perm('hide'), 3, 'no pasa del máximo');
  assert.equal(F.META.bank, 100, 'ni cobra');
  F.META.bank = 29;
  buy('Segunda mecha');
  assert.equal(F.perm('second'), 0, 'sin fichas suficientes no compra');
  assert.equal(F.META.bank, 29);
  // Todos los precios suben con el rango y el total es el anunciado.
  let total = 0;
  for (const p of F.PERMS) {
    for (let i = 1; i < p.costs.length; i++) assert.ok(p.costs[i] > p.costs[i - 1], p.id);
    total += p.costs.reduce((a, b) => a + b, 0);
  }
  assert.equal(total, 223);
});

test('eternos: vida, daño y chatarra al empezar, también en el laboratorio', () => {
  const base = loadGame().sandbox.Farola;
  base.start('rogue', 0, 'marks', false, 'normal');
  const F = loadGame({ farolaRogue3: metaWith({ perm: { hide: 3, aim: 2, pockets: 3 } }) }).sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  assert.equal(F.G.p.max, base.G.p.max + 30);
  assert.equal(F.G.p.hp, F.G.p.max);
  assert.equal(F.G.p.dmg, base.G.p.dmg + 2);
  assert.equal(F.G.runR.scrap, base.G.runR.scrap + 15);
  base.start('rogue', 0, 'coil', true, 'normal');
  F.start('rogue', 0, 'coil', true, 'normal');
  assert.equal(F.G.runR.scrap, base.G.runR.scrap + 15, 'laboratorio');
  assert.equal(F.G.p.max, base.G.p.max + 30, 'laboratorio');
});

test('eternos: luz al empezar oleada, primera tirada gratis y cuarta oferta', () => {
  const F = loadGame({ farolaRogue3: metaWith({ perm: { thick: 3, eye: 1, counter: 1 } }) }).sandbox.Farola;
  const base = loadGame().sandbox.Farola;
  for (const G of [F, base]) {
    G.start('rogue', 0, 'marks', false, 'normal');
    G.G.lamp.energy = 10;
    G.rogueBegin();
  }
  assert.equal(base.G.lamp.energy, 80);
  assert.equal(F.G.lamp.energy, 95);
  const game = loadGame({ farolaRogue3: metaWith({ perm: { eye: 1, counter: 1 } }) });
  const E = game.sandbox.Farola;
  clearedFirstWave(E);
  assert.equal(E.G.runR.shop.offers.length, 4, 'Mostrador ancho');
  assert.equal(E.rerollCost(), 0, 'Ojo de chatarrero');
  const scrap = E.G.runR.scrap;
  button(game.elements, 'Volver a tirar').onclick();
  assert.equal(E.G.runR.scrap, scrap, 'la primera tirada no cobra');
  assert.equal(E.G.runR.shop.rolls, 1);
  assert.equal(E.G.runR.shop.offers.length, 4);
  assert.equal(E.rerollCost(), 5, 'la siguiente cuesta como siempre');
});

test('eternos: la segunda mecha te levanta una vez por expedición y se guarda', () => {
  const plainGame = loadGame().sandbox.Farola;
  plainGame.start('rogue', 0, 'marks', false, 'normal');
  plainGame.G.p.hp = 0;
  plainGame.lose();
  assert.equal(plainGame.G.state, 'over', 'sin el potenciador, caer termina la expedición');

  const first = loadGame({ farolaRogue3: metaWith({ perm: { second: 1 } }) });
  const F = first.sandbox.Farola;
  clearedFirstWave(F);
  F.next();
  assert.equal(F.G.state, 'play');
  F.G.p.hp = 0;
  F.lose();
  assert.equal(F.G.state, 'play', 'te levanta');
  assert.equal(F.G.p.hp, Math.ceil(F.G.p.max * 0.4));
  assert.ok(F.G.fx.inv >= 2.5, 'con invulnerabilidad para salir');
  assert.equal(F.G.runR.revived, true);
  // Salir a media oleada y continuar repite la oleada, pero sin
  // devolver la segunda mecha: también queda gastada en lo guardado.
  assert.equal(F.loadRun().revived, true);
  // Si cae la farola (asedio) con el jugador vivo, no hay nada que levantar.
  assert.equal(F.secondWick(), false);
  // Se guarda gastada en el taller y continuar la respeta.
  F.G.Z = [];
  F.G.left = 0;
  F.rogueClear();
  assert.equal(F.loadRun().revived, true);
  const saved = JSON.parse(first.storage.farolaRun1);
  const again = loadGame(first.storage).sandbox.Farola;
  again.resumeRun();
  assert.equal(again.G.runR.revived, true);
  again.next();
  again.G.p.hp = 0;
  again.lose();
  assert.equal(again.G.state, 'over', 'la segunda caída termina la expedición');
  assert.equal(first.storage.farolaRun1, undefined, 'caer borra la partida guardada');
  // Un valor raro en el guardado descarta la partida.
  assert.equal(F.validRunSave(saved), true);
  assert.equal(F.validRunSave({ ...saved, revived: 'sí' }), false);
});

/* ===== Legados ===== */

/* Botones de legado del menú simulado (en una partida nueva solo los
   pinta la pantalla de caída). */
const optLabels = (F) => F.menuOptions().map((o) => o[0]);
const pickOpt = (F, re) => F.menuOptions().find((o) => re.test(o[0]));

test('amenaza: la horda crece por acto, el asedio aligera el relleno y los jefes muerden según su acto', () => {
  const { sandbox } = loadGame();
  const F = sandbox.Farola;
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  // Cada oleada multiplica la vida por el crecimiento de su acto.
  assert.equal(F.threat(1), 1);
  assert.ok(near(F.threat(3), F.TUNE.growth[0] ** 2));
  assert.ok(near(F.threat(12) / F.threat(10), F.TUNE.growth[1] ** 2));
  assert.ok(near(F.threat(22) / F.threat(20), F.TUNE.growth[2] ** 2));
  assert.ok(F.TUNE.growth[0] > F.TUNE.growth[1] && F.TUNE.growth[1] > F.TUNE.growth[2], 'la calle crece más deprisa');
  assert.ok(near(F.zombieHpFor(6, 'normal', 'siege') / F.zombieHpFor(6), 0.6), 'relleno del asedio');
  // Zapadores: los de la calle como siempre; los del parque crecen con la amenaza.
  F.start('rogue', 0, 'marks', false, 'normal');
  for (const [wave, k] of [[6, 1], [16, F.threat(16) / F.threat(6)]]) {
    F.G.wave = wave;
    const z = { sapper: true, push: 0, x: 0, y: 0, r: 15, kind: 'sapper' };
    F.rogueEnemy(z);
    assert.ok(near(z.hp, 105 * k), `zapador de la oleada ${wave}: ${z.hp}`);
  }
  // Jefes: más vida de menos a más, y el Devorador es el que más muerde.
  const hp = F.BOSS_HP.map((h, i) => h * F.TUNE.boss[i]);
  assert.ok(hp[0] < hp[1] && hp[1] < hp[2], `vida: ${hp}`);
  assert.ok(F.TUNE.bite[2] >= Math.max(F.TUNE.bite[0], F.TUNE.bite[1]));
  assert.equal(F.bossChargeDamage(), 32 * F.TUNE.bite[0]);
});

test('prestigio: la experiencia crece con la oleada y premia a los jefes', () => {
  const F = loadGame().sandbox.Farola;
  assert.equal(F.runXp(0), 0);
  assert.equal(F.runXp(7), 28, 'oleadas 1 a 7');
  assert.equal(F.runXp(9), 45);
  assert.equal(F.runXp(10), 55 + 20, 'el Capataz da 20 más');
  assert.equal(F.runXp(20), 210 + 20 + 40);
  assert.equal(F.runXp(30), 465 + 20 + 40 + 80);
  assert.ok(F.runXp(8) > F.runXp(3) * 4, 'caer pronto aposta no compensa');
  for (let n = 0; n < 40; n++) {
    assert.equal(F.levelOf(F.xpForLevel(n)), n);
    assert.equal(F.levelOf(F.xpForLevel(n + 1) - 1), n);
    assert.equal(F.xpForLevel(n + 1) - F.xpForLevel(n), F.levelNeed(n));
  }
  // Una primera expedición que cae hacia la oleada 8 da un nivel.
  assert.equal(F.levelOf(F.runXp(7)), 1);
});

test('prestigio: al caer se gana nivel y se elige una mejora entre tres; el laboratorio no da', () => {
  const { sandbox, storage } = loadGame();
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.wave = 8;
  F.G.runR.cleared = 7;
  F.G.p.hp = 0;
  F.lose();
  assert.equal(F.G.state, 'over');
  assert.equal(F.META.prestige.xp, 28);
  assert.equal(F.META.prestige.lvl, 1);
  assert.equal(F.META.prestige.pending, 1);
  assert.match(F.menuOptions()[0][0], /^✦ Elegir mejora de prestigio/);
  assert.ok(pickOpt(F, /^Otra expedición/), 'también se puede seguir sin elegir');
  F.menuOptions()[0][1]();
  const offer = [...F.META.prestige.offer];
  assert.equal(offer.length, 3);
  assert.equal(new Set(offer).size, 3, 'distintas');
  assert.deepEqual(JSON.parse(storage.farolaRogue3).prestige.offer, offer, 'la tirada queda guardada');
  // Salir y volver no da otra tirada.
  const again = loadGame({ ...storage }).sandbox.Farola;
  again.prestigeScreen(() => {});
  assert.deepEqual([...again.META.prestige.offer], offer);
  const id = offer[1],
    name = F.MARKS.find((m) => m.id === id).name;
  pickOpt(F, new RegExp('^' + name + ' · '))[1]();
  assert.equal(F.META.prestige.marks[id], 1);
  assert.equal(F.META.prestige.pending, 0);
  assert.equal(JSON.parse(storage.farolaRogue3).prestige.marks[id], 1, 'queda guardada');
  assert.ok(pickOpt(F, /^Otra expedición/));
  // Las tres salen del repertorio completo, al azar, y nunca una al máximo.
  const seen = new Set();
  for (let i = 0; i < 300; i++) F.rollMarks(Math.random, {}).forEach((k) => seen.add(k));
  assert.equal(seen.size, F.MARKS.length);
  const full = Object.fromEntries(F.MARKS.map((m) => [m.id, m.max]));
  delete full.canon;
  assert.deepEqual([...F.rollMarks(Math.random, full)], ['canon']);
  // En el laboratorio no se gana prestigio.
  const lab = loadGame().sandbox.Farola;
  lab.start('rogue', 0, 'marks', true, 'normal');
  lab.G.runR.cleared = 9;
  lab.G.p.hp = 0;
  lab.lose();
  assert.equal(lab.META.prestige.xp, 0);
  assert.ok(!optLabels(lab).some((l) => /prestigio/.test(l)));
});

test('prestigio: un guardado raro se corrige y uno viejo empieza en cero', () => {
  const old = JSON.stringify({ v: 1, bank: 5, best: 7, wins: 1, opened: { marks: true } });
  assert.deepEqual(plain(loadGame({ farolaRogue3: old }).sandbox.Farola.META.prestige), {
    xp: 0,
    lvl: 0,
    pending: 0,
    offer: [],
    marks: {},
  });
  const odd = metaWith({
    prestige: {
      xp: 100.7,
      lvl: 99,
      pending: 50,
      offer: ['canon', 'canon', 'bogus', 'sierras', 7, 'vida', 'fuerza'],
      marks: { fuerza: 2, canon: 9, sierras: 1, bogus: 3, vida: 'x', regen: -1 },
    },
  });
  const pr = loadGame({ farolaRogue3: odd }).sandbox.Farola.META.prestige;
  assert.equal(pr.xp, 100);
  assert.equal(pr.lvl, 4, 'el nivel sale de la experiencia');
  assert.deepEqual(plain(pr.marks), { fuerza: 2, canon: 2, sierras: 1 });
  assert.equal(pr.pending, 0, 'no puede haber más pendientes que niveles sin gastar');
  assert.deepEqual([...pr.offer], []);
  const ok = metaWith({ prestige: { xp: 100, pending: 2, offer: ['canon', 'canon', 'bogus', 'vida', 'fuerza'], marks: { fuerza: 1 } } });
  const pr2 = loadGame({ farolaRogue3: ok }).sandbox.Farola.META.prestige;
  assert.equal(pr2.pending, 2);
  assert.deepEqual([...pr2.offer], ['canon', 'vida', 'fuerza'], 'sin repetidas ni desconocidas');
});

test('prestigio: las mejoras de inicio se aplican en la expedición, el laboratorio y el banco', () => {
  const base = loadGame().sandbox.Farola;
  base.start('rogue', 0, 'marks', false, 'normal');
  const marks = { vida: 2, canon: 1, cadencia: 2, fondos: 1, sierras: 1, blindaje: 1, critico: 1, gemelo: 1 };
  for (const practice of [false, true]) {
    const F = loadGame({ farolaRogue3: metaWith({ prestige: { xp: 500, marks } }) }).sandbox.Farola;
    F.start('rogue', 0, 'marks', practice, 'normal');
    assert.equal(F.G.p.max, base.G.p.max + 40);
    assert.equal(F.G.p.hp, F.G.p.max);
    assert.equal(F.G.p.shots, base.G.p.shots + 1);
    assert.ok(Math.abs(F.G.p.rate - base.G.p.rate * 0.81) < 1e-9);
    assert.equal(F.G.runR.scrap, base.G.runR.scrap + (practice ? 22 : 0) + 20);
    assert.equal(F.G.p.saw, 1);
    assert.ok(Math.abs(F.G.p.arm - 0.92) < 1e-9);
    assert.ok(Math.abs(F.G.p.crit - (base.G.p.crit + 0.06)) < 1e-9);
    assert.equal(F.G.p.twin, 1);
  }
  const B = loadGame({ farolaRogue3: metaWith({ prestige: { xp: 500, marks } }) }).sandbox.Farola;
  B.benchStart(1);
  assert.equal(B.G.p.shots, base.G.p.shots + 1 + (B.G.runR.lvl.barrel || 0), 'el banco lleva tu prestigio');
});

test('prestigio: el banco puede simular un prestigio sin tocar el tuyo', () => {
  const { sandbox, storage } = loadGame();
  const F = sandbox.Farola;
  // Reparto: N rangos, sin pasar del máximo; con todo, se llenan los 62.
  for (const n of [1, 10, 30, 45, 999]) {
    const m = F.simulatedMarks(n);
    const total = Object.values(m).reduce((a, b) => a + b, 0);
    assert.equal(total, Math.min(n, 62), `nivel ${n}`);
    for (const [id, r] of Object.entries(m)) assert.ok(r <= F.MARKS.find((x) => x.id === id).max, id);
  }
  assert.deepEqual(Object.keys(F.simulatedMarks(3)), ['fuerza', 'vida', 'cadencia'], 'daño y aguante primero');
  // Sin prestigio, el banco simulado de nivel 10 lleva sus mejoras.
  F.start('rogue', 0, 'marks', false, 'normal');
  const base = F.G.p.max;
  F.benchStart(1);
  const benchBase = F.G.p.max;
  F.bossBench();
  const toggle = () => F.menuOptions().find((o) => o[0].startsWith('Prestigio: '));
  assert.ok(toggle()[0].includes('el tuyo'));
  toggle()[1]();
  assert.ok(toggle()[0].includes('simulado, nivel ' + F.BENCH_PRESTIGE[1]));
  F.benchStart(1);
  const sim = F.simulatedMarks(F.BENCH_PRESTIGE[1]);
  assert.equal(F.mark('fuerza'), sim.fuerza);
  assert.equal(F.G.p.max, benchBase + 20 * sim.vida, 'Corazón de hierro simulado');
  // No se guarda ni vale fuera del banco.
  assert.equal(Object.keys(F.META.prestige.marks).length, 0);
  assert.ok(!/fuerza/.test(storage.farolaRogue3 || ''));
  F.start('rogue', 0, 'marks', false, 'normal');
  assert.equal(F.mark('fuerza'), 0);
  assert.equal(F.G.p.max, base);
});

test('prestigio: Mano dura y Cazajefes multiplican el daño, Ojo para la chatarra paga más', () => {
  const F = loadGame({ farolaRogue3: metaWith({ prestige: { xp: 500, marks: { fuerza: 2, jefes: 1, botin: 2 } } }) })
    .sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  const z = { x: 9999, y: 9999, r: 14, hp: 1000, max: 1000, hit: 0 };
  F.G.Z = [z];
  F.hurt(z, 100);
  assert.ok(Math.abs(z.hp - (1000 - 130)) < 1e-9, '+30 %');
  const b = { x: 9999, y: 9999, r: 35, hp: 1000, max: 1000, hit: 0, boss: 1, bossState: 'idle' };
  F.G.Z = [b];
  F.hurt(b, 100);
  assert.ok(Math.abs(b.hp - (1000 - 130 * 1.25)) < 1e-9, 'y +25 % al jefe');
  const before = F.G.runR.scrap;
  F.takeScrap({ x: 10, y: 10, val: 2, t0: 0 });
  assert.equal(F.G.runR.scrap, before + 4);
  // Sin prestigio, todo igual que antes.
  const P = loadGame().sandbox.Farola;
  P.start('rogue', 0, 'marks', false, 'normal');
  const w = { x: 9999, y: 9999, r: 14, hp: 1000, max: 1000, hit: 0 };
  P.G.Z = [w];
  P.hurt(w, 100);
  assert.equal(w.hp, 900);
});

test('prestigio: el Fénix levanta una vez más por rango, también tras la segunda mecha', () => {
  const { sandbox, storage } = loadGame({
    farolaRogue3: metaWith({ perm: { second: 1 }, prestige: { xp: 500, marks: { fenix: 1 } } }),
  });
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  F.storeRun('work');
  F.G.p.hp = 0;
  F.lose();
  assert.equal(F.G.state, 'play');
  assert.ok(F.G.runR.revived, 'primero la segunda mecha');
  F.G.p.hp = 0;
  F.lose();
  assert.equal(F.G.state, 'play');
  assert.equal(F.G.runR.rises, 1, 'luego el Fénix');
  assert.equal(JSON.parse(storage.farolaRun1).rises, 1, 'y la partida guardada lo sabe');
  F.G.p.hp = 0;
  F.lose();
  assert.equal(F.G.state, 'over');
});

test('prestigio: Arsenal empieza cada oleada con un powerup que dura', () => {
  const F = loadGame({ farolaRogue3: metaWith({ prestige: { xp: 500, marks: { arsenal: 2 } } }) }).sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  const active = Object.keys(F.PW).filter((k) => F.G.fx[k] > 0);
  assert.ok(active.length >= 1 && active.length <= 2, 'uno o dos (pueden coincidir)');
  assert.ok(!active.some((k) => k === 'bomba' || k === 'vida' || k === 'empuje'));
});

test('legados: se gastan al empezar la siguiente expedición, cada uno con su efecto', () => {
  const base = loadGame().sandbox.Farola;
  base.start('rogue', 0, 'marks', false, 'normal');
  const withLegacy = (id) => {
    const game = loadGame({ farolaRogue3: metaWith({ legacy: id }) });
    const F = game.sandbox.Farola;
    assert.equal(F.META.legacy, id);
    F.start('rogue', 0, 'marks', false, 'normal');
    assert.equal(F.G.runR.legacy, id);
    assert.equal(F.META.legacy, null, 'se gasta');
    assert.equal(JSON.parse(game.storage.farolaRogue3).legacy, null);
    return F;
  };
  assert.equal(withLegacy('stash').G.runR.scrap, base.G.runR.scrap + 15);
  const band = withLegacy('bandage');
  assert.equal(band.G.p.max, base.G.p.max + 25);
  assert.equal(band.G.p.hp, band.G.p.max);
  const heir = withLegacy('heirloom');
  const coreRanks = heir.CORE_UPGRADES.map((k) => heir.G.runR.lvl[k] || 0);
  assert.equal(
    coreRanks.reduce((a, b) => a + b, 0),
    1,
    'un rango de una mejora base',
  );
  const oil = withLegacy('oilcan');
  oil.G.lamp.energy = 20;
  oil.takeScrap({ x: 0, y: 0, val: 2, t0: 0 });
  assert.equal(oil.G.lamp.energy, 20 + oil.scrapLightGain(2, oil.G.wave) + 3);
  assert.ok(Math.abs(withLegacy('oath').fichaMult() - 1.25) < 1e-9);
  const deal = withLegacy('deal');
  assert.equal(deal.rerollCost(), 1, '3 − 2');
  deal.G.runR.shop.rolls = 1;
  assert.equal(deal.rerollCost(), 3, '5 − 2');
  // El laboratorio no lo gasta.
  const lab = loadGame({ farolaRogue3: metaWith({ legacy: 'stash' }) }).sandbox.Farola;
  lab.start('rogue', 0, 'marks', true, 'normal');
  assert.equal(lab.G.runR.legacy, null);
  assert.equal(lab.META.legacy, 'stash');
});

test('legados: la partida guardada recuerda el suyo, continuar no gasta otro y el guardado viejo carga', () => {
  assert.equal(loadGame().sandbox.Farola.META.legacy, null);
  assert.equal(loadGame({ farolaRogue3: metaWith({ legacy: 'inventado' }) }).sandbox.Farola.META.legacy, null);
  const first = loadGame({ farolaRogue3: metaWith({ legacy: 'oath' }) });
  const F = first.sandbox.Farola;
  clearedFirstWave(F);
  const saved = F.loadRun();
  assert.equal(saved.legacy, 'oath');
  // Con otro legado pendiente, continuar la partida guardada no lo gasta.
  const again = loadGame(first.storage).sandbox.Farola;
  again.META.legacy = 'stash';
  again.resumeRun();
  assert.equal(again.G.runR.legacy, 'oath');
  assert.equal(again.META.legacy, 'stash', 'el pendiente sigue para la próxima nueva');
  assert.ok(Math.abs(again.fichaMult() - 1.5 * 1.25) < 1e-9, 'Pesadilla y Deuda de honor');
  assert.equal(F.validRunSave({ ...JSON.parse(first.storage.farolaRun1), legacy: 'inventado' }), false);
  assert.equal(F.validRunSave({ ...JSON.parse(first.storage.farolaRun1), legacy: null }), true);
});

/* ===== Campaña de 30 oleadas en tres actos ===== */

test('campaña: tres actos de diez oleadas con jefe al final de cada uno', () => {
  const F = loadGame().sandbox.Farola;
  assert.equal(F.CAMPAIGN_WAVES, 30);
  assert.deepEqual([1, 10, 11, 20, 21, 30].map(F.actOf), [1, 1, 2, 2, 3, 3]);
  assert.deepEqual([1, 10, 11, 13, 29].map(F.actWave), [1, 10, 1, 3, 9]);
  const bosses = [];
  for (let w = 1; w <= 31; w++) if (F.bossWave(w)) bosses.push(w);
  assert.deepEqual(bosses, [10, 20, 30]);
  // Contratos en la 3, 6 y 9 de cada acto; caravana en la 8, 18 y 28.
  for (const w of [3, 6, 9, 13, 16, 19, 23, 26, 29]) assert.ok(F.contractsAt(w), 'contrato en ' + w);
  for (const w of [4, 10, 11, 20, 30, 31]) assert.equal(F.contractsAt(w), undefined, 'sin contrato en ' + w);
  assert.deepEqual([3, 6, 9, 13, 29].map(F.contractScrap), [14, 18, 22, 22, 38]);
});

test('campaña: el jefe de cada acto aparece al final de su oleada', () => {
  const F = loadGame().sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  for (const [w, act] of [[10, 1], [20, 2], [30, 3]]) {
    F.G.wave = w;
    F.G.runR.bossDone = false;
    F.G.left = 9;
    const z = { x: 0, y: 0, r: 13, kind: 'normal', hp: 1, max: 1, sp: 1, col: '#fff', hit: 0, ph: 0 };
    F.rogueEnemy(z);
    assert.equal(z.boss, act, 'jefe del acto ' + act);
    assert.equal(z.hp, F.BOSS_HP[act - 1] * F.TUNE.boss[act - 1]);
  }
  // Fuera de las oleadas de jefe no hay jefe.
  F.G.wave = 12;
  F.G.runR.bossDone = false;
  F.G.left = 9;
  const z = { x: 0, y: 0, r: 13, kind: 'normal', hp: 1, max: 1, sp: 1, col: '#fff', hit: 0, ph: 0 };
  F.rogueEnemy(z);
  assert.ok(!z.boss);
  assert.ok(F.BOSS_HP[0] < F.BOSS_HP[1] && F.BOSS_HP[1] < F.BOSS_HP[2], 'de menos a más');
});

test('campaña: tras el primer jefe se extrae ×1 o se sigue arriesgando la mitad', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.runR.earned = 12;
  clearWave(F, 10);
  assert.equal(F.G.runR.earned, 12 + 1 + 4, 'la oleada del jefe paga 1 + 4');
  assert.equal(F.G.state, 'work');
  assert.equal(F.mustDecide(), true);
  button(elements, 'Decidir si extraer').onclick();
  assert.match(label(button(elements, 'Extraer')), /17 fichas/);
  // Seguir: desde ahora caer cobra la mitad.
  button(elements, 'Seguir hacia el parque').onclick();
  assert.equal(F.G.runR.onward, 10);
  assert.equal(F.G.wave, 11);
  assert.equal(F.stakeNow(), Math.round(17 * F.ONWARD_LOSS));
  const bank = F.META.bank;
  F.rogueFail();
  assert.equal(F.META.bank, bank + 9, 'cae en el parque: la mitad de 17, redondeada');
  assert.equal(F.META.wins, 0);
});

test('campaña: extraer tras el segundo jefe paga ×1,25 y no cuenta como victoria', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.runR.onward = 10;
  F.G.runR.earned = 35;
  clearWave(F, 20);
  button(elements, 'Decidir si extraer').onclick();
  const bank = F.META.bank;
  button(elements, 'Extraer').onclick();
  assert.equal(F.META.bank, bank + Math.round(40 * 1.25));
  assert.equal(F.META.wins, 0, 'solo ganar la expedición entera es victoria');
  assert.equal(F.META.nights, 0, 'y solo eso abre la noche siguiente');
  assert.equal(F.META.best, 20);
  assert.equal(F.loadRun(), null, 'cobrar borra la partida guardada');
});

test('campaña: superar la oleada 30 gana la expedición, paga ×1,5 y abre la noche', () => {
  const F = loadGame().sandbox.Farola;
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.runR.onward = 20;
  F.G.runR.earned = 50;
  clearWave(F, 30);
  assert.equal(F.G.state, 'royal');
  assert.equal(F.META.bank, Math.round(55 * 1.5));
  assert.equal(F.META.wins, 1);
  assert.equal(F.META.nights, 1);
  assert.equal(F.META.best, 30);
});

test('campaña: el récord admite hasta la oleada 30', () => {
  const { sandbox } = loadGame({ farolaRogue3: metaWith({ best: 27 }) });
  assert.equal(sandbox.Farola.META.best, 27);
  const capped = loadGame({ farolaRogue3: metaWith({ best: 99 }) }).sandbox.Farola;
  assert.equal(capped.META.best, 30);
});

/* ===== Jefes de acto: el Jardinero y el Devorador de luz ===== */

// Partida en la oleada del jefe del acto con el jefe ya en el campo
// y solo él: el jugador aguanta y no hay más horda que la que llame.
function actBossScene(F, act) {
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.wave = act * 10;
  F.G.runR.bossDone = false;
  F.G.left = 9;
  const z = { x: 300, y: 500, r: 13, kind: 'normal', hp: 1, max: 1, sp: 1, col: '#fff', hit: 0, ph: 0 };
  F.rogueEnemy(z);
  F.G.Z = [z];
  F.G.left = 0;
  F.G.F = [];
  F.G.p.hp = F.G.p.max = 1000;
  F.G.p.arm = 1;
  F.G.fx.inv = 0;
  // Fuera los consejos de inicio de partida que sigan en cola.
  for (let i = 0; i < 20 && F.G.modal; i++) F.confirmHint();
  return z;
}
function tickFor(F, s, until = () => false) {
  for (let t = 0; t < s && !until(); t += 0.05) F.tickActBoss(0.05);
}

test('jefes de acto: el tijeretazo del Jardinero pega en su cono y se esquiva saliendo', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 2);
  assert.equal(z.boss, 2);
  assert.equal(z.hp, F.BOSS_HP[1] * F.TUNE.boss[1]);
  const m = z.bx;
  z.x = 500; z.y = 500;
  F.G.p.x = 620; F.G.p.y = 500;
  m.b = 99;
  m.a = 0;
  z.bossState = 'idle';
  F.tickActBoss(0.016);
  assert.equal(z.bossState, 'snipwind', 'primero el aviso, no el golpe');
  assert.ok(F.bossHolds(z), 'quieto mientras avisa');
  tickFor(F, 2, () => z.bossState !== 'snipwind');
  assert.equal(F.G.p.hp, 1000 - F.GARDENER.snipDamage * F.TUNE.bite[1], 'dentro del cono: golpe');
  // Con la dirección ya fijada, ponerse detrás lo libra.
  F.G.fx.inv = 0;
  F.G.p.hp = 1000;
  F.G.p.x = 620; F.G.p.y = 500;
  z.bossState = 'idle';
  m.a = 0;
  F.tickActBoss(0.016);
  tickFor(F, 2, () => z.bossT < 0.2);
  F.G.p.x = 380;
  tickFor(F, 2, () => z.bossState !== 'snipwind');
  assert.equal(F.G.p.hp, 1000, 'fuera del cono: sin daño');
});

test('jefes de acto: los espinos del Jardinero frenan, pinchan y se marchitan', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 2);
  const m = z.bx;
  z.x = 300; z.y = 500;
  F.G.p.x = 700; F.G.p.y = 500;
  m.a = 99;
  m.b = 0;
  z.bossState = 'idle';
  F.tickActBoss(0.016);
  assert.equal(z.bossState, 'sow');
  tickFor(F, 0.6, () => z.bossState !== 'sow');
  m.b = 99;
  assert.equal(F.bossFxState().seeds, 3, 'tres semillas en el aire');
  tickFor(F, 1);
  assert.equal(F.bossFxState().patches, 3, 'caen y echan espinos');
  assert.equal(F.playerSpeedMult(), F.GARDENER.patchSlow, 'una cae a tus pies: frena');
  const hp = F.G.p.hp;
  tickFor(F, 1);
  assert.ok(hp - F.G.p.hp > F.GARDENER.patchDps * F.TUNE.bite[1] * 0.9, `pincha: ${hp - F.G.p.hp}`);
  F.G.p.x = 1200; F.G.p.y = 1100;
  assert.equal(F.playerSpeedMult(), 1, 'fuera de los espinos, a velocidad normal');
  tickFor(F, F.GARDENER.patchLife);
  assert.equal(F.bossFxState().patches, 0, 'se marchitan');
});

test('jefes de acto: el Jardinero florece a media vida y suma raíces que lo dejan enraizado', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 2);
  const m = z.bx;
  z.x = 500; z.y = 500;
  F.G.p.x = 800; F.G.p.y = 500;
  m.a = m.b = 99;
  z.hp = z.max * 0.5 + 1;
  F.tickActBoss(0.016);
  assert.equal(z.phase, 1);
  z.hp = z.max * 0.5;
  const sp = z.sp;
  F.tickActBoss(0.016);
  assert.equal(z.phase, 2);
  assert.equal(z.bossState, 'bloom');
  assert.ok(Math.abs(z.sp - sp * 1.18) < 1e-9, 'anda más rápido');
  assert.equal(F.G.modal.title, 'El Jardinero florece');
  F.confirmHint();
  // Raíces: aviso en el suelo, golpe en su línea y luego enraizado.
  z.bossState = 'idle';
  m.a = m.b = m.d = 99;
  m.c = 0;
  F.tickActBoss(0.016);
  assert.equal(z.bossState, 'rootwind');
  assert.equal(F.bossFxState().roots, true, 'la línea se ve antes de brotar');
  tickFor(F, 3, () => z.bossState === 'exposed');
  assert.equal(F.G.p.hp, 1000 - F.GARDENER.rootDamage * F.TUNE.bite[1], 'en la línea: golpe');
  assert.equal(z.bossState, 'exposed');
  assert.ok(F.bossHolds(z));
  const before = z.hp;
  F.hurt(z, 100);
  assert.ok(Math.abs(before - z.hp - 150) < 1e-9, 'enraizado recibe +50 %');
  // Saliendo de la línea durante el aviso no pega.
  F.G.fx.inv = 0;
  F.G.p.hp = 1000;
  z.bossState = 'idle';
  m.c = 0;
  F.tickActBoss(0.016);
  F.G.p.y = 760;
  tickFor(F, 3, () => z.bossState === 'exposed');
  assert.equal(F.G.p.hp, 1000, 'fuera de las tres hileras: sin daño');
  // Ningún peligro sobrevive a una partida nueva.
  F.start('rogue', 0, 'marks', false, 'normal');
  const s = F.bossFxState();
  assert.equal(s.roots || s.patches || s.seeds || s.orbs || s.flames, 0);
});

test('jefes de acto: el Devorador sale con cartel, va a por la farola y se la come hasta que le pegas', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 3);
  assert.equal(z.boss, 3);
  assert.equal(z.hp, F.BOSS_HP[2] * F.TUNE.boss[2]);
  assert.equal(z.bossState, 'intro');
  assert.equal(F.bossFxState().card, true, 'cartel de presentación');
  tickFor(F, 3, () => z.bossState !== 'intro');
  assert.equal(z.bossState, 'stalk');
  assert.equal(F.G.modal.title, 'El Devorador de luz');
  F.confirmHint();
  const l = F.loc();
  const d0 = Math.hypot(z.x - l.x, z.y - l.y);
  tickFor(F, 1);
  assert.ok(Math.hypot(z.x - l.x, z.y - l.y) < d0, 'se acerca a la farola');
  tickFor(F, 30, () => z.bossState === 'feed');
  assert.equal(z.bossState, 'feed');
  F.G.lamp.energy = 80;
  tickFor(F, 1);
  assert.ok(Math.abs(F.G.lamp.energy - (80 - F.DEVOURER.feedDrain)) < 0.3, `come luz: ${F.G.lamp.energy}`);
  tickFor(F, 30);
  assert.equal(F.G.lamp.energy, F.DEVOURER.feedFloor, 'nunca la apaga del todo: hay que dispararle');
  // Daño suficiente mientras come: suelta la luz y queda expuesto.
  F.hurt(z, z.max * F.DEVOURER.staggerFrac * 0.5);
  F.tickActBoss(0.016);
  assert.equal(z.bossState, 'feed', 'con poco daño sigue comiendo');
  F.hurt(z, z.max * F.DEVOURER.staggerFrac * 0.6);
  F.tickActBoss(0.016);
  assert.equal(z.bossState, 'stagger');
  tickFor(F, 1, () => z.bossState === 'exposed');
  assert.equal(z.bossState, 'exposed');
  assert.ok(Math.hypot(z.x - l.x, z.y - l.y) > F.DEVOURER.feedRange, 'retrocede lejos de la farola');
});

test('jefes de acto: el Devorador arde a dos tercios y llueve fuego donde estás', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 3);
  const m = z.bx;
  tickFor(F, 3, () => z.bossState !== 'intro');
  F.confirmHint();
  z.hp = z.max * 0.67;
  F.tickActBoss(0.016);
  assert.equal(z.phase, 1);
  z.hp = z.max * 0.66;
  F.tickActBoss(0.016);
  assert.equal(z.phase, 2);
  assert.equal(z.bossState, 'howl');
  assert.equal(F.G.modal.title, 'El Devorador arde');
  F.confirmHint();
  tickFor(F, 3, () => F.bossFxState().flames > 0);
  assert.equal(F.bossFxState().flames, F.DEVOURER.rainN);
  m.b = m.c = 99;
  F.G.fx.inv = 0;
  F.G.p.hp = 1000;
  tickFor(F, 1.6);
  assert.equal(F.G.p.hp, 1000 - F.DEVOURER.rainDamage * F.TUNE.bite[2], 'quieto debajo: le cae una');
  // Fuera de los círculos no cae nada.
  m.a = 0;
  F.G.fx.inv = 0;
  F.tickActBoss(0.016);
  m.b = m.c = 99;
  F.G.p.x = F.G.p.x > F.G.W / 2 ? 40 : F.G.W - 40;
  F.G.p.y = F.G.p.y > F.G.H / 2 ? 40 : F.G.H - 40;
  const hp = F.G.p.hp;
  tickFor(F, 1.6);
  assert.equal(F.G.p.hp, hp, 'apartado: sin daño');
});

test('jefes de acto: a un tercio el eclipse se traga la luz, gira espirales y abre las fauces', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 3);
  tickFor(F, 3, () => z.bossState !== 'intro');
  F.confirmHint();
  z.hp = z.max * 0.6;
  F.tickActBoss(0.016);
  F.confirmHint();
  tickFor(F, 2, () => z.bossState === 'idle');
  F.G.lamp.energy = 70;
  z.hp = z.max * 0.33;
  F.tickActBoss(0.016);
  assert.equal(z.phase, 3);
  assert.equal(z.bossState, 'eclipse');
  assert.equal(F.G.lamp.energy, 70 - F.DEVOURER.eclipseDrain);
  assert.equal(F.G.modal.title, 'Eclipse');
  F.confirmHint();
  tickFor(F, 2.5, () => z.bossState === 'spiral');
  assert.equal(z.bossState, 'spiral');
  tickFor(F, 1);
  assert.ok(F.bossFxState().orbs > 8, 'la espiral suelta orbes por tandas');
  assert.ok(F.bossFxState().eclipse > 0, 'oscurece el cielo');
  tickFor(F, 5, () => z.bossState === 'maw');
  assert.equal(z.bossState, 'maw');
  // Sin lluvia ni orbes en vuelo: solo cuenta el mordisco.
  F.clearBossFx();
  z.bx.a = z.bx.c = 99;
  // Las fauces arrastran hacia él; quien no sale, recibe el mordisco.
  F.G.p.x = z.x + 200;
  F.G.p.y = z.y;
  F.G.fx.inv = 0;
  F.G.p.hp = 1000;
  F.tickActBoss(0.1);
  assert.ok(F.G.p.x < z.x + 200, 'te arrastra');
  F.G.p.x = z.x + 60;
  F.G.p.y = z.y;
  F.G.fx.inv = 0;
  tickFor(F, 2, () => z.bossState !== 'maw');
  assert.ok(F.G.p.hp <= 1000 - F.DEVOURER.biteDamage * F.TUNE.bite[2], `mordisco: ${F.G.p.hp}`);
  assert.equal(z.bossState, 'exposed', 'tras morder queda expuesto');
});

test('jefes de acto: al caer el Devorador arde la horda, amanece y se gana la expedición', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 3);
  const extra = [1, 2].map(() => ({ x: 100, y: 100, r: 13, kind: 'normal', hp: 80, max: 80, sp: 60, col: '#fff', hit: 0, ph: 0 }));
  F.G.Z.push(...extra);
  F.G.left = 6;
  F.hurt(z, z.hp + 1);
  assert.equal(F.G.left, 0, 'no queda nadie por salir');
  assert.ok(extra.every((o) => o.hp <= 0), 'la horda arde con él');
  assert.equal(F.bossFxState().death, true);
  assert.equal(F.dawnPending(), true, 'la oleada espera al amanecer');
  tickFor(F, 4);
  assert.equal(F.dawnPending(), true);
  tickFor(F, 1);
  assert.equal(F.dawnPending(), false, 'ya ha amanecido');
  F.G.runR.active = null;
  F.G.Z = [];
  F.rogueClear();
  assert.equal(F.G.state, 'royal');
  assert.equal(F.META.wins, 1);
});

test('jefes de acto: la zancada del Jardinero cierra distancia con aviso y corta al caer', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 2);
  z.x = 200;
  z.y = 500;
  F.G.p.x = 650;
  F.G.p.y = 500;
  z.bx.a = 0;
  z.bx.b = 99;
  F.tickActBoss(0.016);
  assert.equal(z.bossState, 'lungewind', 'lejos de las tijeras, primero el carril');
  assert.ok(Math.abs(z.bx.len - (450 - F.GARDENER.lungeStop)) < 5, `largo del salto: ${z.bx.len}`);
  tickFor(F, 2, () => z.bossState === 'snipwind');
  const d = Math.hypot(F.G.p.x - z.x, F.G.p.y - z.y);
  assert.ok(d > 100 && d < 150, `cae cerca, con el cono encima: ${d}`);
  assert.equal(F.G.p.hp, 1000, 'fuera del carril el salto no pega');
  tickFor(F, 1, () => z.bossState === 'recover');
  assert.equal(1000 - F.G.p.hp, F.GARDENER.snipDamage * F.TUNE.bite[1], 'quieto en el cono: tijeretazo');
  assert.ok(z.bx.a > F.GARDENER.snipCd, 'la zancada tiene su propio enfriamiento');
});

test('jefes: el gigante y el láser no tumban a un jefe de golpe', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 3);
  z.bossState = 'stalk';
  z.x = F.G.p.x + 30;
  z.y = F.G.p.y;
  F.G.fx.gigante = 1;
  const before = z.hp;
  F.update(0.1);
  const lost = before - z.hp;
  assert.ok(lost >= F.POWER_VS_BOSS * 0.1 - 1, `el gigante le hace daño: ${lost}`);
  assert.ok(lost < 400, `pero no proporcional a su vida: ${lost}`);
  assert.ok(z.hp > 0);
});

test('jefes de acto: la red de seguridad no se lleva al Devorador mientras come la farola', () => {
  const F = loadGame().sandbox.Farola;
  const z = actBossScene(F, 3);
  const l = F.loc();
  z.x = l.x;
  z.y = l.y + 30;
  z.bossState = 'feed';
  for (let i = 0; i < 40; i++) F.tickRescue(0.5);
  assert.equal(z.x, l.x, 'sigue en la farola');
  assert.ok(!(z.rescueT > 0), 'no se le marca como atascado');
});

/* ===== Banco de jefes ===== */

test('banco de bombas: la bomba y el enigma elegidos, sin guardar ni cobrar', () => {
  const { sandbox, storage, elements } = loadGame();
  const F = sandbox.Farola;
  clearedFirstWave(F);
  const saved = storage[F.RUN_KEY];
  const bank = F.META.bank;
  F.home();
  button(elements, 'Banco de bombas').onclick();
  // Un botón por enigma; la bomba del parque se elige aparte.
  for (const k of F.PUZZLES) assert.ok(button(elements, F.PUZZLE_INFO[k][0]), k);
  button(elements, 'Bomba:').onclick();
  assert.match(label(button(elements, 'Bomba:')), /la del parque/);
  button(elements, 'La farola parpadea').onclick();
  const q = F.G.runR;
  assert.equal(F.G.state, 'play');
  assert.equal(F.G.wave, 4);
  assert.equal(q.drill.tier, 1);
  assert.equal(q.practice, true);
  assert.ok(q.invest > 0, 'con el equipo de quien llega ahí');
  assert.equal(q.bomb.puzzle, 'flash');
  assert.equal(q.bomb.faces.length, 5);
  for (let i = 0; i < 20 && F.G.modal; i++) F.confirmHint();
  // Desactivarla acaba la práctica tras un respiro, sin cobrar.
  F.G.p.x = q.bomb.x;
  F.G.p.y = q.bomb.y;
  F.update(0.02);
  assert.equal(q.bomb.open, true);
  for (const w of q.bomb.order) F.cutWire(w);
  for (let i = 0; i < 200 && F.G.state === 'play'; i++) F.update(0.02);
  assert.equal(F.G.state, 'royal');
  assert.match(elements.menu.innerHTML, /La farola parpadea · te han sobrado \d+ s/);
  assert.equal(F.META.bank, bank, 'sin fichas');
  assert.equal(storage[F.RUN_KEY], saved, 'la guardada sigue igual');
  // Repetir: la misma bomba; si explota, también se cuenta.
  button(elements, 'Repetir').onclick();
  assert.equal(F.G.runR.drill.tier, 1);
  assert.equal(F.G.runR.bomb.puzzle, 'flash');
  F.G.runR.bomb.t = 0.01;
  for (let i = 0; i < 300 && F.G.state === 'play'; i++) F.update(0.02);
  assert.equal(F.G.state, 'over');
  assert.match(elements.menu.innerHTML, /La farola parpadea · se acabó el tiempo/);
  assert.equal(storage[F.RUN_KEY], saved);
});

test('banco de jefes: empieza en el taller antes del jefe, con el equipo del acto y sin tocar la guardada', () => {
  const { sandbox, storage, elements } = loadGame();
  const F = sandbox.Farola;
  clearedFirstWave(F);
  const saved = storage[F.RUN_KEY];
  assert.ok(saved, 'hay una expedición guardada');
  F.home();
  button(elements, 'Banco de jefes').onclick();
  button(elements, 'El Jardinero').onclick();
  const q = F.G.runR;
  assert.equal(F.G.state, 'work', 'abre el taller');
  assert.equal(F.G.wave, 19, 'la oleada anterior al jefe');
  assert.equal(q.bench, 2);
  assert.equal(q.practice, true, 'es práctica: sin fichas ni legados');
  assert.equal(Object.keys(q.ev).length, 2, 'una evolución por acto');
  assert.equal(q.diff, 'pesadilla', 'la dificultad elegida (la de la última partida)');
  assert.equal(q.invest + q.scrap, F.benchBudget(2, q.diff), 'gasta el presupuesto del acto');
  assert.ok(q.lvl.dmg >= 2 && q.lvl.cad >= 2 && q.lvl.barrel >= 1, 'las mejoras base van primero');
  assert.ok(!q.lvl.pact, 'el pacto no se compra solo');
  assert.equal(F.G.p.hp, F.G.p.max);
  assert.ok(button(elements, 'Salir al inicio'), 'no promete guardar');
  assert.equal(storage[F.RUN_KEY], saved, 'la guardada sigue igual');
  // El presupuesto crece con el acto y «a tope» lo compra todo.
  assert.ok(F.benchBudget(1, 'normal') < F.benchBudget(2, 'normal'));
  assert.ok(F.benchBudget(2, 'normal') < F.benchBudget(3, 'normal'));
  F.home();
  button(elements, 'Banco de jefes').onclick();
  button(elements, 'Equipo:').onclick();
  button(elements, 'El Capataz').onclick();
  assert.equal(F.G.wave, 9);
  assert.equal(F.G.runR.lvl.dmg, 3);
  assert.equal(F.G.runR.lvl.barrel, 2);
  assert.equal(F.G.runR.scrap, 0);
  assert.equal(storage[F.RUN_KEY], saved);
});

test('banco de jefes: el jefe sale al empezar la oleada y al terminar se repite sin cobrar', () => {
  const { sandbox, storage, elements } = loadGame();
  const F = sandbox.Farola;
  clearedFirstWave(F);
  const saved = storage[F.RUN_KEY];
  F.benchStart(3);
  button(elements, 'Luchar contra el Devorador de luz · Oleada 30').onclick();
  assert.equal(F.G.wave, 30);
  assert.equal(F.G.left, F.BENCH_ESCORT + 1, 'el jefe y su escolta');
  assert.deepEqual([...F.G.runR.bursts], [], 'sin tandas por los flancos tras el jefe');
  for (let i = 0; i < 20 && F.G.modal; i++) F.confirmHint();
  for (let i = 0; i < 200 && !F.G.Z.some((z) => z.boss); i++) F.update(0.05);
  const boss = F.G.Z.find((z) => z.boss);
  assert.ok(boss, 'el jefe sale con el primer cuerpo');
  assert.equal(boss.boss, 3);
  assert.ok(F.G.taught.has('t-spit'), 'los consejos de zombis ya se dan por vistos');
  F.G.p.hp = F.G.p.max = 99999;
  for (let i = 0; i < 200 && !F.G.taught.has('devourer'); i++) F.update(0.05);
  assert.ok(F.G.taught.has('devourer'), 'el consejo del Devorador sale al terminar su entrada');
  // La pausa no ofrece abandonar la guardada (la borraría).
  F.G.modal = null;
  F.G.modalQ = [];
  elements.pz.onclick();
  assert.equal(button(elements, 'Abandonar la expedición'), undefined);
  button(elements, 'Seguir').onclick();
  // Ganar: ni fichas, ni victoria, ni amanecer de expedición.
  F.clearBossFx();
  F.G.Z = [];
  F.G.left = 0;
  F.rogueClear();
  assert.equal(F.G.state, 'royal');
  assert.match(elements.menu.innerHTML, /Has tumbado al Devorador de luz/);
  assert.ok(button(elements, 'Repetir · El Devorador de luz'));
  assert.equal(F.META.wins, 0);
  assert.equal(F.META.best, 0);
  assert.equal(F.META.bank, 0);
  assert.equal(storage[F.RUN_KEY], saved, 'la guardada sigue igual');
  // Repetir vuelve al taller del mismo jefe, sin repetir sus consejos.
  button(elements, 'Repetir').onclick();
  assert.equal(F.G.runR.bench, 3);
  assert.equal(F.G.wave, 29);
  assert.ok(F.G.taught.has('devourer') && F.G.taught.has('t-spit'), 'ni los suyos ni los de zombis');
  // Caer: sin legados y la guardada intacta.
  F.G.p.hp = 0;
  F.lose();
  assert.equal(F.G.state, 'over');
  assert.ok(button(elements, 'Repetir · El Devorador de luz'));
  assert.equal(F.META.legacy || null, null);
  assert.equal(storage[F.RUN_KEY], saved);
});

test('banco de jefes: la segunda mecha no marca la expedición guardada', () => {
  const { sandbox, storage } = loadGame({ farolaRogue3: metaWith({ perm: { second: 1 } }) });
  const F = sandbox.Farola;
  clearedFirstWave(F);
  const saved = storage[F.RUN_KEY];
  F.benchStart(1);
  F.G.p.hp = 0;
  F.lose();
  assert.equal(F.G.runR.revived, true, 'te levanta en el banco');
  assert.equal(storage[F.RUN_KEY], saved, 'la guardada no se entera');
  assert.equal(F.loadRun().revived, false);
});

test('escritorio: cambiar de ventana pausa la partida; en los menús no hace nada', () => {
  const { sandbox, listeners } = loadGame();
  const F = sandbox.Farola;
  for (const fn of listeners.blur) fn();
  assert.equal(F.G.state, 'menu');
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.modalQ = [];
  while (F.G.modal) F.confirmHint();
  F.play();
  assert.equal(F.G.state, 'play');
  for (const fn of listeners.blur) fn();
  assert.equal(F.G.state, 'pause', 'Alt+Tab pausa');
  assert.equal(F.menuOptions()[0][0], 'Seguir');
});

test('escritorio: pantalla completa con la tecla F y en Ajustes, solo si el navegador la permite', () => {
  const { sandbox, elements, listeners, docListeners } = loadGame();
  const F = sandbox.Farola;
  const find = (p) => F.menuOptions().find((o) => o[0].startsWith(p));
  // Sin Fullscreen API (iPhone, Node): ni opción ni error con la tecla.
  F.settingsScreen(F.home);
  assert.equal(find('Pantalla completa'), undefined);
  for (const fn of listeners.keydown) fn({ key: 'f', repeat: false, preventDefault() {} });
  // Con ella: la tecla y el botón entran y salen, y la línea se rehace.
  const doc = sandbox.document;
  let asked = 0;
  doc.fullscreenEnabled = true;
  doc.fullscreenElement = null;
  doc.documentElement = { requestFullscreen: () => { asked++; doc.fullscreenElement = doc.documentElement; return Promise.resolve(); } };
  doc.exitFullscreen = () => { doc.fullscreenElement = null; return Promise.resolve(); };
  F.settingsScreen(F.home);
  assert.match(find('Pantalla completa')[0], /Desactivada \(tecla F\)/);
  find('Pantalla completa')[1]();
  assert.equal(asked, 1);
  for (const fn of docListeners.fullscreenchange) fn();
  assert.match(find('Pantalla completa')[0], /Activada/, 'la línea sigue al estado real');
  for (const fn of listeners.keydown) fn({ key: 'F', repeat: false, preventDefault() {} });
  assert.equal(doc.fullscreenElement, null, 'F la quita');
  for (const fn of listeners.keydown) fn({ key: 'f', repeat: true, preventDefault() {} });
  assert.equal(asked, 1, 'mantener la tecla no la alterna');
  assert.ok(!F.G.keys.f, 'F no es una tecla de juego');
  // Fuera de Ajustes, un cambio no abre Ajustes.
  F.home();
  for (const fn of docListeners.fullscreenchange) fn();
  assert.ok(find('Nueva expedición'), 'sigue en el inicio');
  assert.ok(elements.menu);
});

test('escritorio: «Salir del juego» solo en la app instalada, y cierra la ventana', () => {
  const plain = loadGame().sandbox.Farola;
  plain.home();
  assert.equal(plain.menuOptions().find((o) => o[0] === 'Salir del juego'), undefined, 'en una pestaña, no');
  const { sandbox } = loadGame();
  sandbox.matchMedia = (q) => ({ matches: q === '(display-mode: standalone)' });
  sandbox.close = () => { sandbox.closed = true; };
  const F = sandbox.Farola;
  F.home();
  const quit = F.menuOptions().find((o) => o[0] === 'Salir del juego');
  assert.ok(quit, 'como app, sí');
  quit[1]();
  assert.equal(sandbox.closed, true);
});

test('créditos: versión, motor y licencias, y cada pista y pack de sus CREDITOS.md', () => {
  const { sandbox, elements } = loadGame();
  const F = sandbox.Farola;
  assert.match(F.VERSION, /^\d+\.\d+\.\d+/, 'versión de package.json');
  F.home();
  F.menuOptions().find((o) => o[0] === 'Créditos')[1]();
  const text = (el) => el.textContent + (el.children || []).map(text).join('\n');
  const all = elements.menu.children.map(text).join('\n');
  assert.ok(all.includes(F.VERSION), 'dice la versión');
  assert.match(all, /Phaser .*Licencia MIT/);
  assert.match(all, /SIL Open Font License/);
  const md = (dir) => readFileSync(new URL(`../public/assets/${dir}/CREDITOS.md`, import.meta.url), 'utf8');
  const music = F.creditList(md('music'));
  assert.equal(music.length, Object.keys(F.TRACKS).length, 'una línea por pista');
  for (const t of Object.values(F.TRACKS)) {
    const author = t.name.split(' · ')[1];
    assert.ok(music.some((l) => l.endsWith(', de ' + author)), 'pista de ' + author);
  }
  const packs = md('sfx').split('## Packs')[1].split('##')[0].split('\n').filter((l) => l.startsWith('- ')).length;
  assert.equal(F.creditList(md('sfx')).length, packs, 'un pack por línea, sin los ficheros sueltos');
  for (const l of [...music, ...F.creditList(md('sfx'))]) assert.ok(all.includes(l), 'en pantalla: ' + l);
  F.menuOptions().find((o) => o[0] === 'Volver')[1]();
  assert.ok(F.menuOptions().find((o) => o[0].startsWith('Nueva expedición')));
});

test('build: la licencia de Phaser va al lado de phaser.min.js', () => {
  const lic = readFileSync(new URL('../dist/vendor/phaser-LICENSE.md', import.meta.url), 'utf8');
  assert.match(lic, /MIT License/);
});

test('copia de seguridad: lo que se guarda en un dispositivo se carga en otro, entero', () => {
  // Dispositivo A, con progreso, una expedición a medias y el récord
  // clásico en su formato viejo (número pelado).
  const a = loadGame({
    farolaRogue3: metaWith({ bank: 91, best: 22, wins: 2, nights: 3, opened: { marks: true, coil: true }, prestige: { xp: 500, marks: { fuerza: 2 } } }),
    farolaS: JSON.stringify({ v: 1, pts: 300, n: 5, lv: { sp: 2 } }),
    farola2: '4200',
    farolaOpts: JSON.stringify({ v: 1, vol: 0.25, shake: 0, lite: true }),
  });
  const A = a.sandbox.Farola;
  A.start('rogue', 0, 'marks', false, 'normal');
  A.G.runR.scrap = 12;
  A.storeRun('work');
  A.home();
  const text = A.exportProgress();
  const copy = JSON.parse(text);
  assert.equal(copy.game, 'ultima-farola');
  assert.equal(copy.version, A.VERSION);
  assert.deepEqual(Object.keys(copy.saves).sort(), ['farola2', 'farolaRogue3', 'farolaRun1', 'farolaS']);
  assert.equal(copy.saves.farola2.best, 4200, 'el récord viejo va en el formato de ahora');
  assert.equal(copy.saves.farolaOpts, undefined, 'los ajustes no van');
  // Dispositivo B, con otro progreso y sus ajustes.
  const b = loadGame({
    farolaRogue3: metaWith({ bank: 5, best: 3 }),
    farolaOpts: JSON.stringify({ v: 1, vol: 1, shake: 1, lite: false }),
  });
  const B = b.sandbox.Farola;
  B.G.nightSel = 0;
  const read = B.readBackup(text);
  assert.equal(typeof read, 'object', String(read));
  assert.match(B.describeSaves(read.saves), /prestigio \d+, 91 fichas, récord en la oleada 22, 2 victorias, expedición a medias en la oleada 1/);
  assert.ok(B.applyBackup(read));
  // Se lee en su sitio, sin recargar la página.
  assert.equal(B.META.bank, 91);
  assert.equal(B.META.nights, 3);
  assert.equal(B.META.opened.coil, true);
  assert.equal(B.mark('fuerza'), 2);
  assert.equal(B.loadRun().wave, A.loadRun().wave, 'la expedición a medias llega');
  assert.equal(JSON.parse(b.storage.farolaS).pts, 300);
  assert.equal(JSON.parse(b.storage.farola2).best, 4200);
  assert.equal(JSON.parse(b.storage.farolaOpts).vol, 1, 'los ajustes de B se quedan');
  // Una copia sin expedición a medias borra la que hubiera.
  const c = loadGame({ farolaRogue3: metaWith({ bank: 7 }) }).sandbox.Farola;
  assert.ok(B.applyBackup(B.readBackup(c.exportProgress())));
  assert.equal(b.storage.farolaRun1, undefined);
  assert.equal(B.META.bank, 7);
  assert.equal(b.storage.farolaS, undefined, 'ni variantes clásicas que no trae');
});

test('copia de seguridad: una copia rota o ajena se rechaza sin tocar nada', () => {
  const { sandbox, storage } = loadGame({ farolaRogue3: metaWith({ bank: 33 }) });
  const F = sandbox.Farola;
  const before = JSON.stringify(storage);
  const good = JSON.parse(F.exportProgress());
  const variants = {
    vacío: '   ',
    'no es JSON': 'hola',
    'otro juego': JSON.stringify({ ...good, game: 'otro' }),
    'formato futuro': JSON.stringify({ ...good, format: 2 }),
    'sin progreso': JSON.stringify({ ...good, saves: {} }),
    'META dañada': JSON.stringify({ ...good, saves: { farolaRogue3: { v: 1, bank: 'muchas', best: 0, opened: {} } } }),
    'versión de guardado ajena': JSON.stringify({ ...good, saves: { farolaRogue3: { ...good.saves.farolaRogue3, v: 9 } } }),
    'expedición dañada': JSON.stringify({ ...good, saves: { ...good.saves, farolaRun1: { v: 1, kit: 'láser', wave: 99 } } }),
    enorme: 'x'.repeat(300 * 1024),
  };
  for (const [name, text] of Object.entries(variants)) {
    const r = F.readBackup(text);
    assert.equal(typeof r, 'string', name);
    F.confirmScreen(text, F.home);
    assert.match(F.menuOptions()[0][0], /Guardar en un fichero/, name + ': vuelve a la copia de seguridad');
  }
  assert.equal(JSON.stringify(storage), before, 'nada tocado');
  assert.equal(F.META.bank, 33);
  // Claves que esta versión no conoce: se ignoran, no rompen la copia.
  const extra = JSON.stringify({ ...good, saves: { ...good.saves, farolaFuturo: { v: 1 } } });
  assert.equal(typeof F.readBackup(extra), 'object');
});

test('copia de seguridad: en Ajustes desde el inicio, pegar y confirmar con «No» primero', () => {
  const src = loadGame({ farolaRogue3: metaWith({ bank: 64 }) }).sandbox.Farola.exportProgress();
  const { sandbox, elements, listeners } = loadGame({ farolaRogue3: metaWith({ bank: 2 }) });
  const F = sandbox.Farola;
  const find = (p) => F.menuOptions().find((o) => o[0].startsWith(p));
  F.G.state = 'pause';
  F.settingsScreen(() => {});
  assert.equal(find('Copia de seguridad'), undefined, 'a media partida no se ofrece');
  F.home();
  F.settingsScreen(F.home);
  find('Copia de seguridad')[1]();
  assert.ok(find('Guardar en un fichero') && find('Copiar como texto') && find('Cargar un fichero'));
  find('Pegar un texto')[1]();
  const ta = elements.menu.children.findLast((el) => el.className === 'paste');
  assert.ok(ta, 'campo para pegar');
  // Escribir en el campo no mueve el menú ni pone pantalla completa.
  for (const fn of listeners.keydown) fn({ key: 'f', target: { tagName: 'TEXTAREA' }, preventDefault() {} });
  assert.ok(!F.G.keys.f);
  ta.value = src;
  find('Cargar el texto pegado')[1]();
  assert.equal(F.menuOptions()[0][0], 'No, volver', 'lo primero es no cargar');
  F.menuOptions()[0][1]();
  assert.equal(F.META.bank, 2, 'decir que no no toca nada');
  find('Pegar un texto')[1]();
  elements.menu.children.findLast((el) => el.className === 'paste').value = src;
  find('Cargar el texto pegado')[1]();
  find('Sí, cargar la copia')[1]();
  assert.equal(F.META.bank, 64);
  assert.ok(find('Guardar en un fichero'), 'vuelve a la copia de seguridad');
  find('Volver')[1]();
  assert.ok(find('Copia de seguridad'), 'y de ahí a Ajustes');
});

test('mando: stick con zona muerta, esquiva al pulsar (no al mantener), Start pausa y B sigue', () => {
  const { sandbox, listeners } = loadGame();
  const F = sandbox.Farola;
  const pad = { connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
  let asked = 0;
  sandbox.navigator = { getGamepads: () => (asked++, [null, pad]) };
  F.tickGamepad(1 / 60);
  assert.equal(asked, 0, 'sin mando conectado ni se pregunta');
  for (const fn of listeners.gamepadconnected) fn();
  F.start('rogue', 0, 'marks', false, 'normal');
  F.G.modalQ = [];
  while (F.G.modal) F.confirmHint();
  F.play();
  const press = (i, on = true) => { pad.buttons[i].pressed = on; F.tickGamepad(1 / 60); };
  // Stick: dentro de la zona muerta, quieto; fuera, reescalado.
  pad.axes = [0.12, -0.1];
  F.tickGamepad(1 / 60);
  assert.equal(F.G.pad.x, 0);
  pad.axes = [0.9, 0];
  F.tickGamepad(1 / 60);
  assert.ok(Math.abs(F.G.pad.x - (0.9 - 0.25) / 0.75) < 1e-9, `x ${F.G.pad.x}`);
  F.update(1 / 60);
  assert.equal(F.G.p.mx, F.G.pad.x, 'mueve al jugador');
  pad.axes = [0, 0];
  press(15);
  assert.equal(F.G.pad.x, 1, 'la cruceta manda');
  press(15, false);
  // A esquiva una vez por pulsación.
  F.G.fx.dcd = 0;
  press(0);
  assert.ok(F.G.fx.dcd > 0, 'esquiva');
  F.G.fx.dcd = 0;
  F.tickGamepad(1 / 60);
  assert.equal(F.G.fx.dcd, 0, 'mantener A no repite');
  press(0, false);
  press(5);
  assert.ok(F.G.fx.dcd > 0, 'RB también');
  press(5, false);
  // Start pausa y vuelve; B sigue desde la pausa.
  press(9);
  assert.equal(F.G.state, 'pause');
  assert.equal(F.G.pad.x, 0, 'en la pausa no hay movimiento');
  press(9, false);
  press(9);
  assert.equal(F.G.state, 'play');
  press(9, false);
  press(9);
  press(9, false);
  press(1);
  assert.equal(F.G.state, 'play', 'B sigue');
  press(1, false);
  // Con un aviso abierto, A lo cierra y no esquiva.
  F.G.modal = { id: 'prueba' };
  F.G.fx.dcd = 0;
  press(0);
  assert.equal(F.G.modal, null);
  assert.equal(F.G.fx.dcd, 0);
  press(0, false);
  // Desconectado: quieto.
  pad.axes = [1, 0];
  F.tickGamepad(1 / 60);
  for (const fn of listeners.gamepaddisconnected) fn();
  assert.equal(F.G.pad.x, 0);
});

/* ===== App instalable (PWA) ===== */
const distFile = (f) => new URL('../dist/' + f, import.meta.url);
const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];
function swSource() {
  return readFileSync(distFile('sw.js'), 'utf8');
}
function swFiles() {
  return JSON.parse(/const FILES = (\[.*?\]);/.exec(swSource())[1]);
}
function distList(dir = '') {
  return readdirSync(distFile(dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? distList(dir + d.name + '/') : [dir + d.name],
  );
}

test('pwa: manifiesto con iconos que existen y miden lo que dicen; index.html lo enlaza', () => {
  const html = readFileSync(distFile('index.html'), 'utf8');
  assert.match(html, /<link rel="manifest" href="manifest.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon.png">/);
  const m = JSON.parse(readFileSync(distFile('manifest.webmanifest'), 'utf8'));
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'fullscreen');
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'), 'icono para Android');
  for (const icon of m.icons) {
    const [w, h] = pngSize(readFileSync(distFile(icon.src)));
    assert.equal(w + 'x' + h, icon.sizes, icon.src);
  }
  for (const f of ['icons/apple-touch-icon.png', 'icons/favicon-64.png']) assert.ok(readFileSync(distFile(f)).length > 0);
});

test('pwa: el service worker guarda todo el build menos la música, con cachés por contenido', () => {
  const src = swSource();
  assert.ok(!/'__|= __/.test(src), 'sin huecos sin rellenar');
  assert.match(src, /const CACHE = 'farola-[0-9a-f]{12}'/);
  assert.match(src, /const MUSIC_CACHE = 'farola-musica-[0-9a-f]{12}'/);
  const files = swFiles();
  const all = distList().filter((f) => f !== 'sw.js');
  const music = all.filter((f) => /^assets\/music\/.*\.mp3$/.test(f));
  assert.ok(music.length >= 8, 'hay música');
  assert.ok(files.includes('./') && files.includes('index.html'));
  for (const f of all) {
    if (music.includes(f)) assert.ok(!files.includes(f), 'la música se guarda al sonar: ' + f);
    else assert.ok(files.includes(f), 'guardado al instalar: ' + f);
  }
  for (const f of files) if (f !== './') assert.ok(all.includes(f), 'existe: ' + f);
});

/* Ejecuta dist/sw.js con cachés y red simuladas (Request y Response de
   Node) y devuelve cómo responde. */
function loadSW(net) {
  const handlers = {};
  const stores = new Map();
  const store = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };
  const keyOf = (r, ignoreSearch) => {
    const u = new URL(typeof r === 'string' ? r : r.url);
    if (ignoreSearch) u.search = '';
    return u.href;
  };
  const added = [];
  const cacheObj = (name) => ({
    addAll: async (reqs) => {
      for (const r of reqs) {
        const req = typeof r === 'string' ? new Request(new URL(r, 'https://juego.test/farola/sw.js')) : r;
        added.push(req);
        store(name).set(req.url, await net(req));
      }
    },
    put: async (k, r) => void store(name).set(keyOf(k), r),
  });
  const caches = {
    open: async (name) => cacheObj(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (r, { cacheName, ignoreSearch } = {}) => {
      const hit = stores.get(cacheName)?.get(keyOf(r, ignoreSearch));
      return hit ? hit.clone() : undefined;
    },
  };
  let skipped = false, claimed = false;
  const self = {
    location: new URL('https://juego.test/farola/sw.js'),
    registration: { scope: 'https://juego.test/farola/' },
    clients: { claim: async () => { claimed = true; } },
    skipWaiting: async () => { skipped = true; },
    addEventListener: (t, fn) => (handlers[t] = fn),
  };
  const sandbox = { self, caches, fetch: (r) => net(typeof r === 'string' ? new Request(r) : r), URL, Request, Response, Headers, Promise, Set };
  vm.createContext(sandbox);
  vm.runInContext(swSource(), sandbox);
  const lifecycle = async (type) => {
    let wait;
    handlers[type]({ waitUntil: (p) => (wait = p) });
    await wait;
  };
  const request = async (url, init = {}, mode) => {
    const req = new Request('https://juego.test/farola/' + url, init);
    if (mode) Object.defineProperty(req, 'mode', { value: mode });
    let res;
    const waits = [];
    handlers.fetch({ request: req, respondWith: (p) => (res = p), waitUntil: (p) => waits.push(p) });
    const out = res ? await res : 'red';
    await Promise.all(waits);
    return out;
  };
  return { stores, added, lifecycle, request, state: () => ({ skipped, claimed }) };
}

test('pwa: el service worker responde sin red, y la música por trozos (206) desde la caché', async () => {
  const bytes = Uint8Array.from({ length: 100 }, (_, i) => i);
  let online = true, netHits = [];
  const net = async (req) => {
    netHits.push(new URL(req.url).pathname + (req.headers.get('range') ? ' ' + req.headers.get('range') : ''));
    if (!online) throw new TypeError('sin red');
    if (req.url.endsWith('.mp3')) return new Response(bytes, { headers: { 'Content-Type': 'audio/mpeg' } });
    return new Response('fichero ' + new URL(req.url).pathname);
  };
  const sw = loadSW(net);
  await sw.lifecycle('install');
  const cache = [...sw.stores.keys()].find((k) => /^farola-[0-9a-f]{12}$/.test(k));
  assert.ok(cache, 'caché del build');
  assert.equal(sw.stores.get(cache).size, swFiles().length, 'todo guardado al instalar');
  // A la red, no a la caché HTTP: un index.html viejo dejaría el juego en blanco.
  assert.equal(sw.added.length, swFiles().length);
  assert.deepEqual(sw.added.filter((r) => r.cache !== 'reload').map((r) => r.url), [], 'al instalar, nada de la caché HTTP');
  assert.ok(sw.state().skipped, 'toma el control sin esperar');
  sw.stores.set('farola-viejo', new Map());
  await sw.lifecycle('activate');
  assert.ok(!sw.stores.has('farola-viejo'), 'borra las cachés de otras versiones');
  assert.ok(sw.state().claimed);

  online = false;
  netHits = [];
  const page = await sw.request('?render=webgl', {}, 'navigate');
  assert.equal(await page.text(), 'fichero /farola/index.html', 'la página, sin red y con parámetros');
  const js = swFiles().find((f) => f.endsWith('.js') && f.startsWith('assets/'));
  assert.equal(await (await sw.request(js)).text(), 'fichero /farola/' + js);
  assert.deepEqual(netHits, [], 'nada a la red');

  // Música: la primera vez va a la red y se guarda entera aparte.
  online = true;
  const first = await sw.request('assets/music/act1.mp3', { headers: { range: 'bytes=0-' } });
  assert.equal(first.status, 200, 'de la red');
  assert.ok(netHits.includes('/farola/assets/music/act1.mp3'), 'y se baja entera para guardarla');
  const music = [...sw.stores.keys()].find((k) => k.startsWith('farola-musica-'));
  assert.ok(sw.stores.get(music).has('https://juego.test/farola/assets/music/act1.mp3'));
  // Sin red, de la caché y por trozos.
  online = false;
  const part = async (range) => {
    const r = await sw.request('assets/music/act1.mp3', { headers: { range } });
    return { status: r.status, cr: r.headers.get('content-range'), len: r.headers.get('content-length'), body: [...new Uint8Array(await r.arrayBuffer())] };
  };
  assert.deepEqual(await part('bytes=10-13'), { status: 206, cr: 'bytes 10-13/100', len: '4', body: [10, 11, 12, 13] });
  assert.deepEqual((await part('bytes=97-')).body, [97, 98, 99]);
  assert.deepEqual((await part('bytes=-2')).body, [98, 99]);
  assert.equal((await part('bytes=200-')).status, 416);
  const whole = await sw.request('assets/music/act1.mp3');
  assert.equal((await whole.arrayBuffer()).byteLength, 100, 'sin Range, entera');
  // Una pista que nunca ha sonado, sin red: error, y el juego toca la generada.
  await assert.rejects(sw.request('assets/music/boss3.mp3', { headers: { range: 'bytes=0-' } }));
});

test('pwa: «Instalar como app» lanza el aviso del navegador o explica cómo', async () => {
  const { sandbox, listeners } = loadGame();
  const F = sandbox.Farola;
  const find = (p) => F.menuOptions().find((o) => o[0].startsWith(p));
  F.settingsScreen(F.home);
  find('Instalar como app')[1]();
  assert.ok(find('Volver'), 'sin aviso del navegador: cómo instalar');
  assert.ok(F.menuOptions().length === 1);
  // Chrome avisa: se guarda y se lanza desde el botón.
  let prompted = 0, prevented = false;
  const ev = { preventDefault: () => (prevented = true), prompt: async () => void prompted++, userChoice: Promise.resolve({ outcome: 'accepted' }) };
  for (const fn of listeners.beforeinstallprompt) fn(ev);
  assert.ok(prevented, 'el navegador no lo enseña solo');
  assert.ok(F.canPromptInstall());
  F.settingsScreen(F.home);
  find('Instalar como app')[1]();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(prompted, 1);
  assert.ok(!F.canPromptInstall(), 'el aviso solo vale una vez');
  // Ya instalada: no se ofrece.
  sandbox.matchMedia = (q) => ({ matches: q === '(display-mode: standalone)' });
  F.settingsScreen(F.home);
  assert.equal(find('Instalar como app'), undefined);
});

test('pwa: dentro de otra página (un iframe) explica que no se puede instalar desde ahí', () => {
  const { sandbox, elements } = loadGame({}, { globals: { top: {} } });
  const F = sandbox.Farola;
  F.settingsScreen(F.home);
  F.menuOptions().find((o) => o[0].startsWith('Instalar como app'))[1]();
  assert.match(elements.menu.innerHTML, /desde aquí no se puede/);
  assert.doesNotMatch(elements.menu.innerHTML, /Añadir a pantalla de inicio/, 'sin instrucciones que añadirían la otra página');
  // Fuera de un marco, las instrucciones de siempre.
  const plain = loadGame();
  plain.sandbox.Farola.settingsScreen(plain.sandbox.Farola.home);
  plain.sandbox.Farola.menuOptions().find((o) => o[0].startsWith('Instalar como app'))[1]();
  assert.match(plain.elements.menu.innerHTML, /Añadir a pantalla de inicio/);
});

test('pwa: el modo sin conexión se registra y una versión nueva se ofrece en el inicio', () => {
  const swListeners = {};
  let registered = null;
  const serviceWorker = {
    controller: {},
    addEventListener: (t, fn) => (swListeners[t] = fn),
    register: (url) => ((registered = url), Promise.resolve()),
  };
  let reloaded = 0;
  const location = { protocol: 'https:', hostname: 'damoncaos.github.io', reload: () => reloaded++ };
  const { sandbox } = loadGame({}, { globals: { navigator: { serviceWorker }, location } });
  const F = sandbox.Farola;
  assert.equal(registered, './sw.js');
  assert.ok(!F.menuOptions().some((o) => o[0].startsWith('Versión nueva')));
  swListeners.controllerchange();
  assert.ok(F.updateWaiting());
  const opt = F.menuOptions().find((o) => o[0].startsWith('Versión nueva'));
  assert.ok(opt, 'el inicio a la vista se rehace con el aviso');
  opt[1]();
  assert.equal(reloaded, 1);
  // Sin https (ni localhost) no se registra.
  let again = null;
  loadGame({}, { globals: { navigator: { serviceWorker: { ...serviceWorker, register: (u) => ((again = u), Promise.resolve()) } }, location: { protocol: 'http:', hostname: '192.168.1.5' } } });
  assert.equal(again, null);
});
