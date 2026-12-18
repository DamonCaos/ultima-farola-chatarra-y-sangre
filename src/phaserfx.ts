// Efectos con Phaser: partículas, restos que botan y tweens. Recibe
// los avisos del bus (fxbus.ts) y solo dibuja: no toca vida, daño,
// posiciones ni tiempos de juego. Todo sale de reservas creadas una
// vez (emisores con su propio pool de partículas y restos en un pool
// fijo), así que en partida no se crean objetos por fotograma.
import Phaser from 'phaser';
import type { FxEvent } from './fxbus';
import { OPTS } from './settings';
import { G } from './state';

/* Profundidades: el polvo, a ras de suelo bajo los actores; los restos
   en el suelo, sobre los cadáveres y bajo los vivos; las chispas, por
   encima de la capa de noche para que brillen. */
export const FX_DEPTH = { dust: -2e6 + 1, bits: -5e5, spark: 1e7 + 1 };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/* Un resto con altura sobre el suelo: vuela, bota, se queda un rato y
   se funde. x, y son el punto del suelo; h, la altura. */
type Bit = {
  img: Phaser.GameObjects.Image;
  on: boolean;
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  vh: number;
  rot: number;
  spin: number;
  bounces: number;
  rest: number;
  fade: number;
};

export class Effects {
  private dust: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private bits: Bit[] = [];
  private nextBit = 0;
  private dir = 0;
  private push = 0;
  private lastP: object | undefined;

  constructor(private scene: Phaser.Scene) {
    makeTextures(scene);
    // Polvo: bocanadas suaves que crecen y se desvanecen, empujadas un
    // poco hacia atrás respecto a la marcha.
    this.dust = scene.add
      .particles(0, 0, 'fx-dust', {
        emitting: false,
        lifespan: { min: 380, max: 620 },
        speedX: { onEmit: () => this.push * rnd(0.6, 1) + rnd(-14, 14) },
        speedY: { min: -16, max: 3 },
        scale: { start: 0.26, end: 0.75 },
        alpha: { start: 0.6, end: 0 },
        maxAliveParticles: 90,
      })
      .setDepth(FX_DEPTH.dust);
    // Chispas de boca: aditivas, en abanico hacia donde dispara.
    this.sparks = scene.add
      .particles(0, 0, 'fx-spark', {
        emitting: false,
        lifespan: { min: 70, max: 150 },
        speed: { min: 140, max: 330 },
        angle: { onEmit: () => this.dir + rnd(-22, 22) },
        scale: { start: 0.55, end: 0 },
        alpha: { start: 1, end: 0.2 },
        blendMode: Phaser.BlendModes.ADD,
        maxAliveParticles: 60,
      })
      .setDepth(FX_DEPTH.spark);
    for (let i = 0; i < 96; i++)
      this.bits.push({
        img: scene.add.image(0, 0, 'fx-shell').setVisible(false).setScale(0.5),
        on: false,
        x: 0,
        y: 0,
        h: 0,
        vx: 0,
        vy: 0,
        vh: 0,
        rot: 0,
        spin: 0,
        bounces: 0,
        rest: 0,
        fade: 0,
      });
  }

  /* Cantidad según Ajustes: con efectos reducidos, menos de la mitad. */
  private n(count: number) {
    return OPTS.lite ? Math.max(1, Math.round(count * 0.4)) : count;
  }

  handle(e: FxEvent) {
    if (e.t === 'step') {
      this.push = -e.vx * 0.15;
      this.dust.explode(this.n(e.heavy ? 7 : 3), e.x, e.y);
    } else if (e.t === 'shot') {
      this.dir = Phaser.Math.RadToDeg(e.a);
      this.sparks.explode(this.n(5), e.x, e.y);
      this.shell(e.a);
    }
  }

  /* Casquillo: sale del arma hacia un lado del disparo, gira, bota
     dos veces en el asfalto y se queda un momento. */
  private shell(a: number) {
    const p = G.p;
    if (!p) return;
    const side = Math.cos(a) < 0 ? -1 : 1,
      ground = p.y + 14,
      out = a - (side * Math.PI) / 2 + rnd(-0.35, 0.35),
      sp = rnd(45, 95);
    this.bit('fx-shell', p.x + Math.cos(a) * 6, ground, 24, {
      vx: Math.cos(out) * sp - Math.cos(a) * 18,
      vy: Math.sin(out) * sp * 0.5,
      vh: rnd(120, 190),
      spin: rnd(14, 26) * (Math.random() < 0.5 ? -1 : 1),
      rest: rnd(0.5, 0.9),
    });
  }

  /* Lanza un resto de la reserva (el más antiguo si están todos en uso). */
  bit(
    tex: string,
    x: number,
    y: number,
    h: number,
    v: { vx: number; vy: number; vh: number; spin: number; rest: number },
  ) {
    const b = this.bits[this.nextBit];
    this.nextBit = (this.nextBit + 1) % this.bits.length;
    b.on = true;
    b.x = x;
    b.y = y;
    b.h = h;
    b.vx = v.vx;
    b.vy = v.vy;
    b.vh = v.vh;
    b.spin = v.spin;
    b.rot = rnd(0, Math.PI * 2);
    b.bounces = 0;
    b.rest = v.rest;
    b.fade = 0.35;
    b.img.setTexture(tex).setVisible(true).setAlpha(1);
  }

  /* Un paso: física de los restos y pausa de partículas y tweens con
     el juego (pausa, aviso abierto, parón de impacto). */
  update(dt: number, running: boolean) {
    // Partida nueva o de vuelta al menú: fuera los restos de la anterior.
    if (G.p !== this.lastP) {
      this.lastP = G.p;
      this.clear();
    }
    const ts = running ? 1 : 0;
    this.dust.timeScale = ts;
    this.sparks.timeScale = ts;
    this.scene.tweens.timeScale = ts;
    if (!running) return;
    const drag = Math.pow(0.04, dt);
    for (const b of this.bits) {
      if (!b.on) continue;
      if (b.h > 0 || b.vh > 0) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.h += b.vh * dt;
        b.vh -= 900 * dt;
        b.rot += b.spin * dt;
        if (b.h <= 0) {
          b.h = 0;
          // Bota perdiendo fuerza; al tercer toque se queda quieto.
          if (b.bounces < 2 && b.vh < -60) {
            b.vh = -b.vh * 0.36;
            b.vx *= 0.5;
            b.vy *= 0.5;
            b.spin *= 0.45;
            b.bounces++;
          } else b.vh = b.vx = b.vy = b.spin = 0;
        }
      } else {
        b.vx *= drag;
        b.vy *= drag;
        if ((b.rest -= dt) <= 0 && (b.fade -= dt) <= 0) {
          b.on = false;
          b.img.setVisible(false);
          continue;
        }
      }
      b.img
        .setPosition(b.x, b.y - b.h)
        .setRotation(b.rot)
        .setDepth(FX_DEPTH.bits + b.y)
        .setAlpha(b.rest > 0 ? 1 : Math.max(0, b.fade / 0.35));
    }
  }

  clear() {
    for (const b of this.bits) {
      b.on = false;
      b.img.setVisible(false);
    }
    this.dust.killAll();
    this.sparks.killAll();
  }
}

/* Texturas de los efectos, dibujadas una vez al doble de resolución
   (se muestran a escala 0,5) para que se vean nítidas en móvil. El
   renderizador canvas de Phaser no tiñe, así que cada color es su
   propia textura. */
function makeTextures(scene: Phaser.Scene) {
  const g = scene.make.graphics({}, false);
  const tex = (key: string, w: number, h: number, draw: () => void) => {
    if (scene.textures.exists(key)) return;
    g.clear();
    draw();
    g.generateTexture(key, w, h);
  };
  tex('fx-dust', 48, 48, () => {
    for (let r = 24; r > 0; r -= 3) {
      g.fillStyle(0x9a8a6e, 0.07 + (0.22 * (24 - r)) / 24);
      g.fillCircle(24, 24, r);
    }
  });
  tex('fx-spark', 10, 10, () => {
    g.fillStyle(0xffb13b, 0.9);
    g.fillCircle(5, 5, 5);
    g.fillStyle(0xfff3cf, 1);
    g.fillCircle(5, 5, 2.6);
  });
  tex('fx-shell', 14, 6, () => {
    g.fillStyle(0xb8862b, 1);
    g.fillRect(0, 0, 14, 6);
    g.fillStyle(0xf3cf6a, 1);
    g.fillRect(2, 1, 9, 2);
    g.fillStyle(0x6e4a12, 1);
    g.fillRect(11, 0, 3, 6);
  });
  for (const [key, w, h, c] of [
    ['fx-gib0', 14, 10, 0x6e0c12],
    ['fx-gib1', 10, 12, 0x86121a],
    ['fx-gib2', 12, 8, 0x4f2a2a],
  ] as [string, number, number, number][])
    tex(key, w, h, () => {
      g.fillStyle(c, 1);
      g.fillEllipse(w / 2, h / 2, w, h);
      g.fillStyle(0xd8343f, 0.55);
      g.fillEllipse(w * 0.4, h * 0.38, w * 0.45, h * 0.4);
    });
  tex('fx-drop', 8, 8, () => {
    g.fillStyle(0x9a0f1a, 1);
    g.fillCircle(4, 4, 4);
  });
  g.destroy();
}
