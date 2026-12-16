import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Standalone dev server for the Flight Simulator. The API is proxied to the independent flight backend.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: env.VITE_BASE_PATH || '/',
    plugins: [react()],
    server: { port: 5190, host: true, allowedHosts: true, proxy: { '/api': { target: env.VITE_API_TARGET || 'http://localhost:3051', changeOrigin: true } } },
    preview: { host: true, allowedHosts: true },
    optimizeDeps: { include: ['@s28a/flight-contracts'] },
  };
});
