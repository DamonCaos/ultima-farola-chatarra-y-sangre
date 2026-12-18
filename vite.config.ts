import { defineConfig } from 'vite';

// base './' para que la demo funcione en la subruta de GitHub Pages
// (damoncaos.github.io/ultima-farola-chatarra-y-sangre/) y en local.
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        format: 'iife',
      },
    },
  },
});
