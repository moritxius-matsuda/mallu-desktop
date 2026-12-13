import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Fester Port, Tauri lädt im Entwicklungsmodus http://localhost:1420.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
