import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
  esbuild: {
    jsx: 'automatic',
  },
  build: {
    rollupOptions: {
      input: resolve(process.cwd(), 'index.html'),
    },
  },
});
