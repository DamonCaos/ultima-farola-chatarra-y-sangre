// Motor: Phaser 3 lleva el bucle de juego, la entrada (teclado y
// táctil), el escalado a la pantalla, la cámara y el dibujo: suelo
// del mundo, sprites de actores ordenados por profundidad y dos capas
// de canvas 2D (suelo y luz). La lógica sigue en los módulos de
// siempre, sobre el estado compartido G; la escena llama a tick().
import Phaser from 'phaser';
import { onFx } from './fxbus';
import { Effects } from './phaserfx';
import { menuSceneCovers } from './menubg';
import { keyDown, keyUp, pointerDown, pointerMove, pointerUp, releaseAll } from './input';
import { tick } from './render';
import { groundRes, layerTransform, size, texKey } from './sprites';
import type { ActorSpec, Prim } from './sprites';
import { CU, G, S, c, hud } from './state';

const dpr = () => Math.min(2, devicePixelRatio || 1);
// Px físicos por px de mundo: el dpr por el zoom de la vista (camera.ts).
const worldPx = () => dpr() * G.zoom;
const DEPTH_GROUND = -3e6,
  DEPTH_UNDER = -2e6,
  DEPTH_OVER = 1e7;

type Slot = {
  sprite: Phaser.GameObjects.Image;
  flash: Phaser.GameObjects.Image;
  pre: Phaser.GameObjects.Graphics;
  post: Phaser.GameObjects.Graphics;
};
/* Coloca un sprite como drawSpec en canvas: ancla en los pies,
   tamaño w×h, giro y escala extra (con volteo si sx es negativa). */
function place(img: Phaser.GameObjects.Image, s: ActorSpec, alpha: number, depth: number) {
  img.setVisible(true).setPosition(s.x, s.y).setRotation(s.rot).setAlpha(alpha).setDepth(depth);
  img.setScale((s.w / img.width) * s.sx, (s.h / img.height) * s.sy);
}
/* Sombras, ojos y cañón: formas sueltas en un Graphics por actor. */
function shapes(g: Phaser.GameObjects.Graphics, prims: Prim[], alpha: number, depth: number) {
  g.clear()
    .setDepth(depth)
    .setVisible(prims.length > 0);
  for (const p of prims) {
    const a = p.a * alpha;
    if (p.t === 'ellipse') {
      g.fillStyle(p.c, a);
      if (p.rot) {
        g.save();
        g.translateCanvas(p.x, p.y);
        g.rotateCanvas(p.rot);
        g.fillEllipse(0, 0, p.rx * 2, p.ry * 2);
        g.restore();
      } else g.fillEllipse(p.x, p.y, p.rx * 2, p.ry * 2);
    } else if (p.t === 'circle') {
      g.fillStyle(p.c, a);
      g.fillCircle(p.x, p.y, p.r);
    } else if (p.t === 'ring') {
      g.lineStyle(p.w, p.c, a);
      g.strokeCircle(p.x, p.y, p.r);
    } else {
      g.lineStyle(p.w, p.c, a);
      g.lineBetween(p.x1, p.y1, p.x2, p.y2);
    }
  }
}

/* Devuelve false si Phaser no está disponible (tests de humo en Node,
   o el fichero vendor no ha cargado): entonces main.ts usa el bucle
   de respaldo con el canvas del DOM. */
export function bootPhaser(): boolean {
  if (!Phaser?.Game) return false;

  class FarolaScene extends Phaser.Scene {
    private fx!: Phaser.Textures.CanvasTexture;
    private view!: Phaser.GameObjects.Image;
    private under!: Phaser.Textures.CanvasTexture;
    private underView!: Phaser.GameObjects.Image;
    private pool: Slot[] = [];
    private ground!: Phaser.GameObjects.Image;
    private effects!: Effects;
    private groundKey = '';
    private groundV = -1;

    constructor() {
      super('farola');
    }
    create() {
      // El canvas del juego ya no va en el DOM: es una textura más.
      c.remove();
      // Capas: el suelo del mundo entero, que mueve la cámara, y encima
      // la capa de efectos y luz del tamaño de la pantalla (fija).
      // Orden: suelo del mundo, capa de suelo (marcas a ras de suelo),
      // actores como sprites ordenados por la y de los pies, y encima
      // la capa de noche, luz y efectos.
      this.ground = this.add.image(0, 0, '__DEFAULT').setOrigin(0).setDepth(DEPTH_GROUND);
      this.under = this.textures.addCanvas('under', CU)!;
      this.underView = this.add.image(0, 0, 'under').setOrigin(0).setScrollFactor(0).setDepth(DEPTH_UNDER);
      this.fx = this.textures.addCanvas('fx', c)!;
      this.view = this.add.image(0, 0, 'fx').setOrigin(0).setScrollFactor(0).setDepth(DEPTH_OVER);
      // Origen de la cámara en la esquina: scroll = esquina superior
      // izquierda de la vista en px CSS del mundo, también con zoom.
      this.cameras.main.setOrigin(0, 0);
      // Efectos (partículas, restos, tweens) que escuchan a la lógica.
      this.effects = new Effects(this, (img, pixel) => this.texture(img, pixel));
      onFx((e) => this.effects.handle(e));

      const kb = this.input.keyboard!;
      kb.on('keydown', (e: KeyboardEvent) => keyDown(e));
      kb.on('keyup', (e: KeyboardEvent) => keyUp(e));
      // Pointer de Phaser en px del juego (CSS × dpr) -> px CSS.
      const css = (p: Phaser.Input.Pointer) => [p.x / dpr(), p.y / dpr()] as const;
      this.input.on('pointerdown', (p: Phaser.Input.Pointer) => pointerDown(p.id, ...css(p)));
      this.input.on('pointermove', (p: Phaser.Input.Pointer) => pointerMove(p.id, ...css(p)));
      this.input.on('pointerup', (p: Phaser.Input.Pointer) => pointerUp(p.id));
      this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => pointerUp(p.id));
      this.game.events.on(Phaser.Core.Events.BLUR, releaseAll);
      this.game.events.on(Phaser.Core.Events.HIDDEN, releaseAll);

      const resize = () => {
        size();
        this.scale.resize(c.width, c.height);
        this.scale.setZoom(1 / dpr());
        this.cameras.main.setSize(c.width, c.height).setZoom(worldPx());
        // setSize reasigna width/height y eso borra la escala de los
        // contextos: se repone aquí y, por si acaso, en cada draw().
        this.fx.setSize(c.width, c.height);
        this.under.setSize(CU.width, CU.height);
        layerTransform();
        // Las capas miden la pantalla en px físicos y la cámara las
        // amplía por worldPx: se compensa para que la cubran justo.
        this.view.setScale(1 / worldPx());
        this.underView.setScale(1 / worldPx());
      };
      addEventListener('resize', resize);
      resize();
    }
    update(_time: number, delta: number) {
      tick(delta / 1000);
      // Con el fondo vivo de los menús tapándolo todo, la escena del
      // juego no se ve: no se pinta (en el móvil es la mitad del coste).
      this.sys.setVisible(!menuSceneCovers());
      // En pausa, aviso abierto o parón de impacto los efectos se
      // congelan con el juego.
      const running = !!G.p && G.state === 'play' && !G.modal && !(G.fx && G.fx.stop > 0);
      this.effects.update(Math.min(0.1, delta / 1000), running);
      this.syncGround();
      this.syncActors(G.p && G.state !== 'menu' ? G.actors : []);
      // Misma posición con la que se ha dibujado la capa de efectos,
      // redondeada al píxel físico para que el suelo no tiemble.
      const d = worldPx();
      // Tirón de zoom (golpes fuertes): acerca la cámara sobre el centro
      // de la vista y desplaza las capas de canvas para que encajen.
      const k = 1 + this.effects.zoom,
        sx = (G.VW / 2) * (1 - 1 / k),
        sy = (G.VH / 2) * (1 - 1 / k);
      this.cameras.main.setZoom(d * k);
      if (k === 1) this.cameras.main.setScroll(Math.round(G.view.x * d) / d, Math.round(G.view.y * d) / d);
      else this.cameras.main.setScroll(G.view.x + sx, G.view.y + sy);
      this.view.setPosition(-sx, -sy);
      this.underView.setPosition(-sx, -sy);
      this.fx.refresh();
      this.under.refresh();
    }
    /* Textura de Phaser para una imagen del juego (original o teñida),
       creada la primera vez; el pixel art sin suavizado. */
    private texture(img: HTMLImageElement | HTMLCanvasElement, pixel: boolean) {
      const key = texKey(img);
      if (!key) return '';
      if (!this.textures.exists(key)) {
        const t =
          img instanceof HTMLCanvasElement
            ? this.textures.addCanvas(key, img)
            : this.textures.addImage(key, img);
        if (pixel) t?.setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
      return key;
    }
    /* Un sprite (más destello y formas) por actor, reutilizados entre
       fotogramas; los que sobran se ocultan. */
    private fresh = new Map<string, number>();
    private syncActors(list: ActorSpec[]) {
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const slot = this.pool[i] || (this.pool[i] = this.slot());
        const key = this.texture(s.img, s.pixel);
        if (!key) {
          this.hide(slot);
          continue;
        }
        // Lienzo dibujado este fotograma (el soldado): se refresca una
        // vez aunque lo usen también los clones.
        if (s.dynamic && this.fresh.get(key) !== this.game.loop.frame) {
          this.fresh.set(key, this.game.loop.frame);
          (this.textures.get(key) as Phaser.Textures.CanvasTexture).refresh();
        }
        place(slot.sprite.setTexture(key), s, s.alpha, s.depth);
        // Saliendo del suelo: solo se ve la parte de arriba, hundida.
        if (s.rise !== undefined && s.rise < 1) {
          const spr = slot.sprite;
          spr.setCrop(0, 0, spr.width, spr.height * s.rise);
          spr.y += s.h * Math.abs(s.sy) * (1 - s.rise);
        } else slot.sprite.setCrop();
        if (s.flash) {
          const fk = this.texture(s.flash.img, s.pixel);
          place(slot.flash.setTexture(fk), s, s.alpha * s.flash.a, s.depth + 0.0002);
        } else slot.flash.setVisible(false);
        shapes(slot.pre, s.pre, s.alpha, s.depth - 0.0001);
        shapes(slot.post, s.post, s.alpha, s.depth + 0.0003);
      }
      for (let i = list.length; i < this.pool.length; i++) this.hide(this.pool[i]);
    }
    private slot(): Slot {
      return {
        sprite: this.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1),
        flash: this.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD),
        pre: this.add.graphics(),
        post: this.add.graphics(),
      };
    }
    private hide(s: Slot) {
      s.sprite.setVisible(false);
      s.flash.setVisible(false);
      s.pre.clear().setVisible(false);
      s.post.clear().setVisible(false);
    }
    /* El suelo solo se sube a la GPU cuando se repinta (cada oleada o
       al cambiar el tamaño); su canvas ya mide lo nuevo, así que se
       registra como textura nueva en vez de redimensionar la vieja. */
    private syncGround() {
      if (this.groundV === G.groundV || !S.width) return;
      this.groundV = G.groundV;
      const old = this.groundKey;
      this.groundKey = 'ground' + G.groundV;
      this.textures.addCanvas(this.groundKey, S);
      this.ground.setTexture(this.groundKey).setScale(1 / groundRes());
      if (old) this.textures.remove(old);
    }
  }

  new Phaser.Game({
    // Renderizador canvas de Phaser: la noche, la luz y los efectos se
    // pintan en canvas 2D, y en WebGL había que subir dos capas del
    // tamaño de la pantalla a la GPU en cada fotograma (medido: 23 fps
    // frente a 60 con WebGL por software). ?render=webgl lo fuerza
    // para probar.
    type: /[?&]render=webgl/.test(location.search) ? Phaser.WEBGL : Phaser.CANVAS,
    parent: document.body,
    backgroundColor: '#080e18',
    banner: false,
    // El sonido es síntesis propia con Web Audio (settings.ts).
    audio: { noAudio: true },
    input: { activePointers: 3 },
    scale: { mode: Phaser.Scale.NONE, width: c.width, height: c.height, zoom: 1 / dpr() },
    scene: FarolaScene,
    callbacks: {
      // Debajo del HUD y los menús del DOM, como el canvas de antes.
      postBoot: (game) => document.body.insertBefore(game.canvas, hud),
    },
  });
  G.engine = 'phaser';
  return true;
}
