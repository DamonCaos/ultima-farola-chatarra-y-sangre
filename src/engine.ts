// Motor: Phaser 3 lleva el bucle de juego, la entrada (teclado y
// táctil), el escalado a la pantalla y el dibujo en WebGL (o canvas
// si no hay WebGL). La lógica sigue en los módulos de siempre, sobre
// el estado compartido G; la escena llama a tick() en cada update.
import Phaser from 'phaser';
import { keyDown, keyUp, pointerDown, pointerMove, pointerUp, releaseAll } from './input';
import { tick } from './render';
import { size } from './sprites';
import { G, c, hud } from './state';

const dpr = () => Math.min(2, devicePixelRatio || 1);

/* Devuelve false si Phaser no está disponible (tests de humo en Node,
   o el fichero vendor no ha cargado): entonces main.ts usa el bucle
   de respaldo con el canvas del DOM. */
export function bootPhaser(): boolean {
  if (!Phaser?.Game) return false;

  class FarolaScene extends Phaser.Scene {
    private fx!: Phaser.Textures.CanvasTexture;
    private view!: Phaser.GameObjects.Image;

    constructor() {
      super('farola');
    }
    create() {
      // El canvas del juego ya no va en el DOM: es una textura más.
      c.remove();
      this.fx = this.textures.addCanvas('fx', c)!;
      this.view = this.add.image(0, 0, 'fx').setOrigin(0);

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
        this.fx.setSize(c.width, c.height);
      };
      addEventListener('resize', resize);
      resize();
    }
    update(_time: number, delta: number) {
      tick(delta / 1000);
      this.fx.refresh();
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
