import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve, sep } from 'node:path';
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

/* App instalable: escribe dist/sw.js desde src/sw.template.js con la
   lista de ficheros del build (todos menos la música, que se guarda al
   sonar) y dos nombres de caché que salen del contenido: uno de todo lo
   demás y otro solo de la música, para que un cambio en el código no
   obligue a bajar otra vez los 14 MB de música. */
function pwa(): Plugin {
  let outDir = 'dist';
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  const hash = (root: string, files: string[]) => {
    const h = createHash('sha256');
    for (const f of files) h.update(f).update(readFileSync(join(root, f)));
    return h.digest('hex').slice(0, 12);
  };
  return {
    name: 'pwa',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      const all = walk(outDir)
        .map((p) => relative(outDir, p).split(sep).join('/'))
        .filter((f) => f !== 'sw.js')
        .sort();
      const music = all.filter((f) => f.startsWith('assets/music/') && f.endsWith('.mp3'));
      const files = all.filter((f) => !music.includes(f));
      const sw = readFileSync(new URL('./src/sw.template.js', import.meta.url), 'utf8')
        .replace("const CACHE = '__CACHE__'", `const CACHE = 'farola-${hash(outDir, files)}'`)
        .replace("const MUSIC_CACHE = '__MUSIC_CACHE__'", `const MUSIC_CACHE = 'farola-musica-${hash(outDir, music)}'`)
        .replace('const FILES = __FILES__', 'const FILES = ' + JSON.stringify(['./', ...files]));
      if (sw.includes("'__")) throw new Error('sw.template.js: falta rellenar algún hueco');
      writeFileSync(join(outDir, 'sw.js'), sw);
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
  plugins: [phaserVendor(), pwa()],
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
