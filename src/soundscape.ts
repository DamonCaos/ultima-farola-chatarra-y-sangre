// Paisaje sonoro de la partida: lo que suena según el estado y no por
// un suceso concreto, y qué sonido toca cada kit o tipo de zombi.
//
// - Gruñidos: de vez en cuando gruñe un zombi a la vista, con la voz de
//   su tipo y desde su lado de la pantalla; más a menudo cuantos más
//   haya.
// - El Apagador que drena la farola zumba mientras lo hace.
// - Daño: en vez de un sonido en cada sitio que quita vida (mordiscos,
//   ácido, jefes, bomba), se mira cuánta vida se ha perdido: los
//   mordiscos continuos se acumulan hasta sonar.
// - Latido con poca vida, más rápido cuanto menos queda.
//
// Solo lee el estado: no cambia nada de la partida y su azar es el del
// sonido (soundRand), así que no consume R().
import { type SfxName, sfx, sfxAt, soundRand } from './audio';
import { G } from './state';
import type { KitId, Zombie } from './types';

const KIT_SHOT: Record<KitId, SfxName> = {
  marks: 'shotFire',
  coil: 'shotCoil',
  drone: 'shotScrap',
  keeper: 'shotLamp',
};
/* Disparo del jugador: el de su kit; con el powerup de fuego, el del
   Piromante; en las variantes clásicas, el de siempre. */
export function shotSound() {
  sfx(G.fx.fuego > 0 ? 'shotFire' : G.runR ? KIT_SHOT[G.runR.kit] : 'shot');
}

/* Tono según el tipo: los rápidos, más agudos; los grandes, más graves. */
function kindPitch(z: Zombie) {
  return z.boss ? 0.55 : z.kind === 'fast' ? 1.25 : z.kind === 'brute' ? 0.7 : z.sapper ? 0.85 : 1;
}

/* Bala que da y no mata (lo que mata ya suena con la baja). */
export function hitSound(z: Zombie) {
  if (z.hp > 0) sfxAt('zHit', z.x, z.y, kindPitch(z));
}

export function critSound(z: Zombie) {
  if (z.hp > 0) sfxAt('crit', z.x, z.y);
}

/* Baja según el tipo. Los jefes tienen la suya (bossDown). */
export function killSound(z: Zombie) {
  if (z.boss) return;
  if (z.kind === 'brute') sfxAt('killBig', z.x, z.y);
  else if (z.kind === 'spit') sfxAt('killSpit', z.x, z.y);
  else if (z.kind === 'dimmer') sfxAt('killDimmer', z.x, z.y);
  else sfxAt('kill', z.x, z.y, kindPitch(z));
}

function groanOf(z: Zombie): SfxName {
  return z.kind === 'brute'
    ? 'groanBig'
    : z.kind === 'spit'
      ? 'gurgle'
      : z.kind === 'dimmer'
        ? 'whisper'
        : 'groan';
}

const VIEW_MARGIN = 80;
function nearView(z: Zombie) {
  return (
    z.x > G.view.x - VIEW_MARGIN &&
    z.x < G.view.x + G.VW + VIEW_MARGIN &&
    z.y > G.view.y - VIEW_MARGIN &&
    z.y < G.view.y + G.VH + VIEW_MARGIN
  );
}

let groanT = 1.5;
let drainT = 0;
let beatT = 0;
let lastP: unknown = null;
let lastHp = 0;
let pain = 0;
let painT = 0;

/* Una vez por paso de update(), solo en juego. */
export function tickSoundscape(dt: number) {
  const p = G.p;
  if (!p) return;
  if (p !== lastP) {
    lastP = p;
    lastHp = p.hp;
    pain = 0;
  }

  // Daño recibido: se acumula y suena al pasar de un umbral, con un
  // respiro entre dos; lo acumulado se va olvidando.
  if (p.hp < lastHp) pain += lastHp - p.hp;
  lastHp = p.hp;
  pain = Math.max(0, pain - 8 * dt);
  painT -= dt;
  if (pain >= 5 && painT <= 0 && p.hp > 0) {
    sfx('hurt', 1, Math.min(1.4, 0.7 + pain / 30));
    pain = 0;
    painT = 0.3;
  }

  // Latido por debajo del 30 % de vida.
  const life = p.max > 0 ? p.hp / p.max : 1;
  if (p.hp > 0 && life < 0.3) {
    beatT -= dt;
    if (beatT <= 0) {
      beatT = 0.6 + life * 1.2;
      sfx('heart', 1, 0.8 + (0.3 - life));
    }
  } else beatT = 0;

  const n = G.Z.length;
  if (!n) return;

  // Gruñidos: un zombi al azar (del azar del sonido) cerca de la vista.
  groanT -= dt;
  if (groanT <= 0) {
    groanT = (1.2 + soundRand() * 2.4) / Math.min(2.2, 1 + n / 25);
    const z = G.Z[Math.floor(soundRand() * n)];
    if (z && !z.boss && z.hp > 0 && nearView(z)) sfxAt(groanOf(z), z.x, z.y);
  }

  // Apagador drenando la farola.
  drainT -= dt;
  if (drainT <= 0) {
    for (let i = 0; i < n; i++) {
      const z = G.Z[i];
      if (z.kind === 'dimmer' && z.channel) {
        sfxAt('dimmerDrain', z.x, z.y);
        drainT = 1.1;
        break;
      }
    }
  }
}
