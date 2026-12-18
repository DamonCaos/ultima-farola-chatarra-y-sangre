// Entrada del juego: estilos, entrada de teclado/táctil y arranque.
// El resto son módulos ES por responsabilidad (core, expedition,
// sprites, classic, loop, render) sobre el estado compartido de state.ts.
import './style.css';
import { G, c, loadSave, storeSave } from './state';
import { confirmHint, hint } from './core';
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
} from './expedition';
import { nearestZombie, targetScore, tickRescue } from './loop';
import { spitMarkerRadius, teachWave } from './render';
import { classicZombieHpFor, expectedOrbsFor, hurt, orbNeedFor } from './classic';
import { CORPSE_TIME, corpseAlpha, corpseFall, dash, dashAngle, pause, play, size } from './sprites';
import {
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
import {
  confirmLeave,
  formatTime,
  moveMenuFocus,
  runSummary,
  settingsScreen,
  statsLine,
  volumeLabel,
} from './menus';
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
};

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  // Con un aviso emergente abierto, Enter/Espacio confirman el OK y
  // nada más: el Espacio que confirma no debe disparar la esquiva.
  if (G.modal) {
    if (k == 'enter' || k == ' ') {
      e.preventDefault();
      if (!e.repeat) confirmHint();
    }
    return;
  }
  // Menús: flechas arriba/abajo recorren los botones; Enter o Espacio
  // pulsan el que tiene el foco (comportamiento nativo del botón).
  if (G.state != 'play' && (k == 'arrowdown' || k == 'arrowup')) {
    e.preventDefault();
    moveMenuFocus(k == 'arrowdown' ? 1 : -1);
    return;
  }
  if (k == 'p' || k == 'escape') {
    if (G.state == 'pause') play();
    else pause();
  } else if (k == ' ' && G.state == 'play') {
    e.preventDefault();
    dash();
  } else G.keys[k] = 1;
});
addEventListener('keyup', (e) => {
  G.keys[e.key.toLowerCase()] = 0;
});
c.onpointerdown = (e) => {
  // Un segundo dedo no roba el joystick al primero.
  if (G.joy) return;
  G.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
  c.setPointerCapture(e.pointerId);
};
c.onpointermove = (e) => {
  if (G.joy && e.pointerId == G.joy.id) {
    const dx = e.clientX - G.joy.ox,
      dy = e.clientY - G.joy.oy;
    const k = Math.min(1, 40 / (Math.hypot(dx, dy) || 1));
    G.joy.x = G.joy.ox + dx * k;
    G.joy.y = G.joy.oy + dy * k;
  }
};
c.onpointerup = c.onpointercancel = (e) => {
  if (G.joy && e.pointerId == G.joy.id) G.joy = null;
};
// Al cambiar de ventana con una tecla pulsada el keyup no llega:
// sin esto el personaje seguiría andando solo al volver.
addEventListener('blur', () => {
  G.keys = {};
  G.joy = null;
});

installErrorCapture();
size();
home();
requestAnimationFrame(loop);
