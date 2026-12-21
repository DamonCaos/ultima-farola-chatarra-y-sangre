import { execSync } from 'node:child_process';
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
  // El .min.js no lleva la licencia MIT, que pide ir con cada copia:
  // va al lado (los créditos del juego la nombran).
  const license = createRequire(import.meta.url).resolve('phaser/LICENSE.md');
  return {
    name: 'phaser-vendor',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'script', attrs: { src: './vendor/phaser.min.js' }, injectTo: 'head-prepend' },
    ],
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'vendor/phaser.min.js', source: readFileSync(file) });
      this.emitFile({ type: 'asset', fileName: 'vendor/phaser-LICENSE.md', source: readFileSync(license) });
    },
  };
}

/* Versión del juego: la de package.json y el commit del que sale el
   build (en Pages, el de main). Se ve en el inicio, en Ajustes y en el
   registro de errores, para saber qué versión tiene quien avisa de un
   fallo. Para sacar una versión nueva, se sube "version" en
   package.json. */
function version() {
  const v = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
  try {
    return v + ' · ' + execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return v;
  }
}

// base './' para que la demo funcione en la subruta de GitHub Pages
// (damoncaos.github.io/ultima-farola-chatarra-y-sangre/) y en local.
export default defineConfig({
  base: './',
  plugins: [phaserVendor()],
  define: { __VERSION__: JSON.stringify(version()) },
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
