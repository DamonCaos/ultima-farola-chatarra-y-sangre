// Motor: Phaser 3 lleva el bucle de juego, la entrada (teclado y
// táctil), el escalado a la pantalla y el dibujo en WebGL (o canvas
// si no hay WebGL). La lógica sigue en los módulos de siempre, sobre
// el estado compartido G; la escena llama a tick() en cada update.
import Phaser from 'phaser';
import { keyDown, keyUp, pointerDown, pointerMove, pointerUp, releaseAll } from './input';
import { tick } from './render';
import { groundRes, size } from './sprites';
import { G, S, c, hud } from './state';

const dpr = () => Math.min(2, devicePixelRatio || 1);

/* Devuelve false si Phaser no está disponible (tests de humo en Node,
   o el fichero vendor no ha cargado): entonces main.ts usa el bucle
   de respaldo con el canvas del DOM. */
export function bootPhaser(): boolean {
  if (!Phaser?.Game) return false;

  class FarolaScene extends Phaser.Scene {
    private fx!: Phaser.Textures.CanvasTexture;
    private view!: Phaser.GameObjects.Image;
    private ground!: Phaser.GameObjects.Image;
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
      this.ground = this.add.image(0, 0, '__DEFAULT').setOrigin(0);
      this.fx = this.textures.addCanvas('fx', c)!;
      this.view = this.add.image(0, 0, 'fx').setOrigin(0).setScrollFactor(0);
      // Origen de la cámara en la esquina: scroll = esquina superior
      // izquierda de la vista en px CSS del mundo, también con zoom.
      this.cameras.main.setOrigin(0, 0);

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
        this.cameras.main.setSize(c.width, c.height).setZoom(dpr());
        this.fx.setSize(c.width, c.height);
        this.view.setScale(1 / dpr());
      };
      addEventListener('resize', resize);
      resize();
    }
    update(_time: number, delta: number) {
      tick(delta / 1000);
      this.syncGround();
      // Misma posición con la que se ha dibujado la capa de efectos,
      // redondeada al píxel físico para que el suelo no tiemble.
      const d = dpr();
      this.cameras.main.setScroll(Math.round(G.view.x * d) / d, Math.round(G.view.y * d) / d);
      this.fx.refresh();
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
    type: Phaser.AUTO,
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
