// Efectos con Phaser: partículas, restos que botan y tweens. Recibe
// los avisos del bus (fxbus.ts) y solo dibuja: no toca vida, daño,
// posiciones ni tiempos de juego. Todo sale de reservas creadas una
// vez (emisores con su propio pool de partículas y restos en un pool
// fijo), así que en partida no se crean objetos por fotograma.
import Phaser from 'phaser';
import type { FxEvent } from './fxbus';
import { OPTS } from './settings';
import { zombieSpec } from './sprites';
import { G, REDUCED } from './state';
import type { Zombie } from './types';

/* Profundidades: el polvo, a ras de suelo bajo los actores; los restos
   en el suelo, sobre los cadáveres y bajo los vivos; las chispas, por
   encima de la capa de noche para que brillen. */
export const FX_DEPTH = { dust: -2e6 + 1, bits: -5e5, spark: 1e7 + 1 };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/* Un resto con altura sobre el suelo: vuela, bota, se queda un rato y
   se funde. x, y son el punto del suelo; h, la altura. */
/* Cadáver animado con tweens: los tweens mueven estos números y cada
   fotograma se copian a la imagen (suelo gx, gy; salto h; giro;
   aplastamiento sq; transparencia). */
type Corpse = {
  img: Phaser.GameObjects.Image;
  on: boolean;
  gx: number;
  gy: number;
  h: number;
  rot: number;
  sq: number;
  a: number;
  sx: number;
  sy: number;
  w: number;
};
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
  private corpses: Corpse[] = [];
  private nextCorpse = 0;
  private shadows: Phaser.GameObjects.Graphics;

  constructor(
    private scene: Phaser.Scene,
    // Clave de textura de Phaser para una imagen del juego (engine.ts).
    private texture: (img: HTMLImageElement | HTMLCanvasElement, pixel: boolean) => string,
  ) {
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
    for (let i = 0; i < 24; i++)
      this.corpses.push({
        img: scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1).setVisible(false),
        on: false,
        gx: 0,
        gy: 0,
        h: 0,
        rot: 0,
        sq: 1,
        a: 1,
        sx: 1,
        sy: 1,
        w: 0,
      });
    // Sombras de los cadáveres: un único Graphics redibujado.
    this.shadows = scene.add.graphics().setDepth(-1e6 - 1);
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

  /* Zoom extra de la cámara (0 = normal); lo mueve un tween. */
  zoom = 0;

  handle(e: FxEvent) {
    if (e.t === 'kill') this.death(e.z, e.crit);
    else if (e.t === 'punch') {
      // Con la sacudida a 0 o movimiento reducido, sin tirones.
      const k = e.k * OPTS.shake;
      if (REDUCED || k <= 0 || k < this.zoom) return;
      this.scene.tweens.killTweensOf(this);
      this.zoom = k;
      this.scene.tweens.add({ targets: this, zoom: 0, duration: 220, ease: 'Quad.Out' });
    } else if (e.t === 'spawn') {
      // Sale del suelo: bocanada de polvo y terrones a sus pies.
      const fy = e.z.y + e.z.r * 0.95;
      this.push = 0;
      this.dust.explode(this.n(9), e.z.x, fy);
      for (let i = this.n(5); i > 0; i--) {
        const d = rnd(0, Math.PI * 2),
          sp = rnd(30, 90);
        this.bit('fx-dirt', e.z.x, fy, 2, {
          vx: Math.cos(d) * sp,
          vy: Math.sin(d) * sp * 0.5,
          vh: rnd(90, 180),
          spin: rnd(-10, 10),
          rest: rnd(0.4, 0.8),
        });
      }
    } else if (e.t === 'step') {
      this.push = -e.vx * 0.15;
      this.dust.explode(this.n(e.heavy ? 7 : 3), e.x, e.y);
    } else if (e.t === 'shot') {
      this.dir = Phaser.Math.RadToDeg(e.a);
      this.sparks.explode(this.n(5), e.x, e.y);
      this.shell(e.a);
    }
  }

  /* Muerte en secuencia: aplastamiento por el impacto, sale despedido
     hacia donde iba la bala (menos cuanto más pesa), salto corto,
     caída girando que rebota contra el suelo, polvo al aterrizar y
     fundido. Sangre en gotas que botan y, en críticos y con el
     Capataz, vísceras. Los tweens se crean al morir, no por fotograma. */
  private death(z: Zombie, crit: boolean) {
    const s = zombieSpec(z, '', 0);
    const key = s && this.texture(s.img, s.pixel);
    const a = z.hitA ?? Math.atan2(z.y - (G.p?.y ?? z.y), z.x - (G.p?.x ?? z.x));
    const big = crit || !!z.boss;
    if (s && key) {
      const c = this.corpses[this.nextCorpse];
      this.nextCorpse = (this.nextCorpse + 1) % this.corpses.length;
      this.scene.tweens.killTweensOf(c);
      const weight = Math.min(1, 13 / Math.max(13, z.r)),
        push = (crit ? 44 : 24) * weight * (z.boss ? 0.4 : 1),
        side = Math.cos(a) >= 0 ? 1 : -1;
      c.on = true;
      c.gx = s.x;
      c.gy = s.y;
      c.h = 0;
      c.rot = s.rot;
      c.sq = 1;
      c.a = 1;
      c.sx = s.sx * (s.w / c.img.setTexture(key).width);
      c.sy = s.sy * (s.h / c.img.height);
      c.w = s.w;
      c.img.setVisible(true);
      const tw = this.scene.tweens;
      tw.add({ targets: c, sq: 0.78, duration: 70, yoyo: true, ease: 'Quad.Out' });
      tw.add({
        targets: c,
        gx: s.x + Math.cos(a) * push,
        gy: s.y + Math.sin(a) * push * 0.55,
        duration: 380,
        ease: 'Cubic.Out',
      });
      tw.add({ targets: c, h: (big ? 16 : 9) * weight, duration: 160, yoyo: true, ease: 'Quad.Out' });
      tw.add({
        targets: c,
        rot: s.rot + side * 1.45,
        duration: 340,
        ease: 'Bounce.Out',
        onComplete: () => this.dust.explode(this.n(big ? 7 : 4), c.gx, c.gy),
      });
      tw.add({
        targets: c,
        a: 0,
        delay: 900,
        duration: 480,
        ease: 'Quad.In',
        onComplete: () => {
          c.on = false;
          c.img.setVisible(false);
        },
      });
    }
    // Gotas de sangre desde el torso, en abanico hacia el disparo.
    const torso = z.r * 2.2;
    for (let i = this.n(big ? 9 : 5); i > 0; i--) {
      const d = a + rnd(-0.7, 0.7),
        sp = rnd(40, 170);
      this.bit('fx-drop', z.x, z.y + z.r * 0.95, torso, {
        vx: Math.cos(d) * sp,
        vy: Math.sin(d) * sp * 0.55,
        vh: rnd(40, 200),
        spin: 0,
        rest: rnd(0.5, 1.1),
      });
    }
    if (big)
      for (let i = this.n(z.boss ? 10 : 6); i > 0; i--) {
        const d = a + rnd(-0.9, 0.9),
          sp = rnd(60, 210);
        this.bit('fx-gib' + (i % 3), z.x, z.y + z.r * 0.95, torso * 1.15, {
          vx: Math.cos(d) * sp,
          vy: Math.sin(d) * sp * 0.55,
          vh: rnd(140, 300),
          spin: rnd(-18, 18),
          rest: rnd(1.1, 2),
        });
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
    // Cadáveres: de los números de los tweens a la imagen y su sombra.
    this.shadows.clear();
    for (const c of this.corpses) {
      if (!c.on) continue;
      c.img
        .setPosition(c.gx, c.gy - c.h)
        .setRotation(c.rot)
        .setScale(c.sx * (1 + (1 - c.sq) * 0.6), c.sy * c.sq)
        .setAlpha(c.a)
        .setDepth(-1e6 + c.gy);
      this.shadows.fillStyle(0x000000, 0.38 * c.a * Math.max(0.3, 1 - c.h / 30));
      this.shadows.fillEllipse(c.gx + 2, c.gy, c.w * 0.62, c.w * 0.2);
    }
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
    this.scene.tweens.killTweensOf(this);
    this.zoom = 0;
    for (const c of this.corpses) {
      this.scene.tweens.killTweensOf(c);
      c.on = false;
      c.img.setVisible(false);
    }
    this.shadows.clear();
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
  tex('fx-dirt', 10, 8, () => {
    g.fillStyle(0x3b3128, 1);
    g.fillEllipse(5, 4, 10, 8);
    g.fillStyle(0x6b5a48, 1);
    g.fillEllipse(4, 3, 5, 3);
  });
  tex('fx-drop', 8, 8, () => {
    g.fillStyle(0x9a0f1a, 1);
    g.fillCircle(4, 4, 4);
  });
  g.destroy();
}
