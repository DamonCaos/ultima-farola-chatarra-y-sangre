// Entrada del juego: estilos, entrada de teclado/táctil y arranque.
// El resto son módulos ES por responsabilidad (core, expedition,
// sprites, classic, loop, render) sobre el estado compartido de state.ts.
import './style.css';
import { G, c, loadSave, storeSave } from './state';
import {
  BOMB_WAVE,
  bombBlocksWaveClear,
  bombOpen,
  bombTime,
  closeBomb,
  cutWire,
  explodeBomb,
  openBomb,
  shuffledOrder,
  spawnBomb,
  threatLevel,
  tickBomb,
} from './bomb';
import { confirmHint, hint, lose } from './core';
import { LEGACIES, PERMS, cleanPerms, permCost, rollLegacies } from './eternal';
import { keyDown, keyUp, pointerDown, pointerMove, pointerUp, releaseAll } from './input';
import { bootPhaser } from './engine';
import { fx, fxOn, onFx } from './fxbus';
import { cameraTarget, inView, snapCamera, updateCamera, worldSize } from './camera';
import { clearLog, installErrorCapture, logEvent, logText, readLog } from './diag';
import {
  EVO_SWAP_SCRAP,
  KITS,
  evolutionShop,
  caravanReward,
  dimmerChanneling,
  dimmerDrain,
  dimmerRange,
  home,
  keeperBurnDps,
  lampDrain,
  scrapLightGain,
  spawnInterval,
  waveSizeFor,
  zombieHpFor,
  resumeRun,
  workbench,
  payRogue,
  rollOffers,
  CORE_UPGRADES,
  rerollCost,
  upgradeDamage,
  fireRateMult,
  takeScrap,
  rogueDash,
  tickRogue,
  loc,
  underLamp,
  COMMON,
  bonusMenu,
  rogueClear,
  MAX_NIGHT,
  NIGHTS,
  META,
  pickKit,
  rogueEnemy,
  rogueBegin,
  perm,
  permScreen,
  shopOffers,
  secondWick,
  rogueFail,
  takeLegacy,
  fichaMult,
  fichaFactor,
  lightFloor,
  nightDrain,
  dimmerWave,
  nightHorde,
  nightHp,
  nightBombCut,
} from './expedition';
import { bounceOff, nearestZombie, targetScore, tickRescue } from './loop';
import { spitMarkerRadius, teachWave } from './render';
import { RUN_KEY, applyRunSave, dropRun, loadRun, runSnapshot, storeRun, validRunSave } from './runsave';
import { classicZombieHpFor, expectedOrbsFor, hurt, orbNeedFor, shoot } from './classic';
import {
  CORPSE_TIME,
  corpseAlpha,
  corpseFall,
  dashAngle,
  layerTransform,
  next,
  playerMuzzle,
  size,
  start,
} from './sprites';
import {
  tickAnim,
  GAIT,
  advanceGait,
  artScale,
  decayShake,
  depthScale,
  frameIndex,
  lungePose,
  shakeOffset,
  turnToward,
} from './anim';
import { BOSS_FURY, bossChargeDamage, bossMiniHordeSize, tickBoss } from './boss';
import { frameSteps, loop } from './render';
import { OPTS, readOpts, saveOpts } from './settings';
import { confirmLeave, formatTime, runSummary, settingsScreen, statsLine, volumeLabel } from './menus';
import { pips } from './expedition';

// Guardado versionado expuesto en window.Farola para los tests de
// humo, que verifican el build real.
(window as unknown as { Farola: object }).Farola = {
  loadSave,
  storeSave,
  KITS,
  keeperBurnDps,
  dimmerDrain,
  dimmerRange,
  dimmerChanneling,
  caravanReward,
  waveSizeFor,
  spawnInterval,
  lampDrain,
  scrapLightGain,
  zombieHpFor,
  classicZombieHpFor,
  orbNeedFor,
  expectedOrbsFor,
  G,
  hint,
  confirmHint,
  teachWave,
  GAIT,
  advanceGait,
  depthScale,
  frameIndex,
  lungePose,
  turnToward,
  BOSS_FURY,
  bossChargeDamage,
  bossMiniHordeSize,
  tickBoss,
  tickRescue,
  spitMarkerRadius,
  logEvent,
  readLog,
  clearLog,
  logText,
  EVO_SWAP_SCRAP,
  evolutionShop,
  size,
  shakeOffset,
  decayShake,
  artScale,
  corpseFall,
  corpseAlpha,
  CORPSE_TIME,
  hurt,
  frameSteps,
  dashAngle,
  targetScore,
  nearestZombie,
  readOpts,
  OPTS,
  saveOpts,
  settingsScreen,
  volumeLabel,
  runSummary,
  statsLine,
  formatTime,
  pips,
  confirmLeave,
  worldSize,
  cameraTarget,
  updateCamera,
  snapCamera,
  inView,
  onFx,
  fxOn,
  tickAnim,
  fx,
  playerMuzzle,
  shoot,
  layerTransform,
  BOMB_WAVE,
  bombTime,
  spawnBomb,
  shuffledOrder,
  tickBomb,
  cutWire,
  openBomb,
  closeBomb,
  explodeBomb,
  bombOpen,
  bombBlocksWaveClear,
  threatLevel,
  RUN_KEY,
  runSnapshot,
  storeRun,
  loadRun,
  dropRun,
  validRunSave,
  applyRunSave,
  start,
  resumeRun,
  workbench,
  home,
  payRogue,
  bonusMenu,
  rogueClear,
  rollOffers,
  rerollCost,
  upgradeDamage,
  fireRateMult,
  takeScrap,
  rogueDash,
  tickRogue,
  loc,
  underLamp,
  COMMON,
  bounceOff,
  MAX_NIGHT,
  NIGHTS,
  META,
  pickKit,
  rogueEnemy,
  rogueBegin,
  fichaFactor,
  lightFloor,
  nightDrain,
  dimmerWave,
  nightHorde,
  nightHp,
  nightBombCut,
  CORE_UPGRADES,
  lose,
  PERMS,
  cleanPerms,
  permCost,
  perm,
  permScreen,
  shopOffers,
  secondWick,
  rogueFail,
  next,
  LEGACIES,
  rollLegacies,
  takeLegacy,
  fichaMult,
};

/* Phaser lleva el bucle, la entrada y el escalado (engine.ts). Si no
   está (tests de humo en Node) o no arranca, el juego sigue con el
   canvas del DOM, requestAnimationFrame y escuchadores propios. */
function domFallback() {
  addEventListener('keydown', keyDown);
  addEventListener('keyup', keyUp);
  c.onpointerdown = (e) => {
    if (pointerDown(e.pointerId, e.clientX, e.clientY)) c.setPointerCapture(e.pointerId);
  };
  c.onpointermove = (e) => pointerMove(e.pointerId, e.clientX, e.clientY);
  c.onpointerup = c.onpointercancel = (e) => pointerUp(e.pointerId);
  addEventListener('blur', releaseAll);
  addEventListener('resize', size);
  requestAnimationFrame(loop);
}

installErrorCapture();
size();
home();
if (!bootPhaser()) domFallback();
