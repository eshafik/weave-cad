import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  // Relative asset paths, so the built site works whether it is served from a
  // domain root (a custom domain like weave-cad.technurah.com) OR from a project
  // sub-path (https://eshafik.github.io/weave-cad/). An absolute base would break
  // one of the two.
  base: './',
});
