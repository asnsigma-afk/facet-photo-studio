import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the built renderer also loads from the Electron file:// URL.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
