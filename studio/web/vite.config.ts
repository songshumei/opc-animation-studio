import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// The web app reuses the render project's components (src/shot.tsx etc.) so the browser preview
// is the very same code the server renders.
export default defineConfig({
  root: __dirname,
  plugins: [react()],
  resolve: {
    alias: {'@render': path.resolve(__dirname, '../render/src')},
    dedupe: ['react', 'react-dom', 'remotion', 'three', '@react-three/fiber'],
  },
  build: {outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 6000},
  server: {
    port: 5173,
    proxy: {'/api': {target: 'http://127.0.0.1:8686', ws: true}, '/files': 'http://127.0.0.1:8686', '/rp': 'http://127.0.0.1:8686', '/login': 'http://127.0.0.1:8686'},
  },
});
