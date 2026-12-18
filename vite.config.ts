import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';

/* Phaser va en su propio fichero (vendor/phaser.min.js) en vez de
   dentro del bundle del juego: el navegador lo cachea aparte y los
   tests de humo pueden cargar el bundle en Node sin Phaser (el juego
   detecta que falta y usa su bucle de respaldo). En desarrollo Vite
   resuelve `import Phaser from 'phaser'` desde node_modules. */
function phaserVendor(): Plugin {
  const file = createRequire(import.meta.url).resolve('phaser/dist/phaser.min.js');
  return {
    name: 'phaser-vendor',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'script', attrs: { src: './vendor/phaser.min.js' }, injectTo: 'head-prepend' },
    ],
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'vendor/phaser.min.js', source: readFileSync(file) });
    },
  };
}

// base './' para que la demo funcione en la subruta de GitHub Pages
// (damoncaos.github.io/ultima-farola-chatarra-y-sangre/) y en local.
export default defineConfig({
  base: './',
  plugins: [phaserVendor()],
  build: {
    rollupOptions: {
      external: ['phaser'],
      output: {
        format: 'iife',
        // window.Phaser y no Phaser a secas: si falta (tests), queda
        // undefined en vez de lanzar ReferenceError al cargar.
        globals: { phaser: 'window.Phaser' },
      },
    },
  },
});
