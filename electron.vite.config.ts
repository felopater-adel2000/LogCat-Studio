import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
export default defineConfig({
  main: { build: { rollupOptions: { input: { index: resolve('src/main/index.ts'), worker: resolve('src/capture/worker.ts') }, output: { entryFileNames: '[name].js' } } } },
  preload: { build: { rollupOptions: { input: resolve('src/preload/index.ts'), output: { format: 'cjs', entryFileNames: 'index.cjs' } } } },
  renderer: { root: 'src/renderer', plugins: [react()], server: { port: 5173, strictPort: true }, build: { minify: true, rollupOptions: { input: resolve('src/renderer/index.html') } } }
});
