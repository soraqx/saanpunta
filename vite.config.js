import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  base: process.env.VITE_BASE_PATH || (command === 'build' ? '/saanpunta/' : '/'),
  esbuild: {
    jsx: 'automatic',
  },
  build: {
    rollupOptions: {
      input: resolve(process.cwd(), 'index.html'),
    },
  },
}));
