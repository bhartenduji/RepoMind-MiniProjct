import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, process.cwd(), '').REPOMIND_API_ORIGIN || 'http://127.0.0.1:8001';
  return ({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src/console'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5176,
    strictPort: true,
    watch: { ignored: ['**/backend/**', '**/.venv/**', '**/.integration/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/backend/**', '**/.venv/**', '**/.integration/**', '**/*.db*'] },
    proxy: {
      '/api-docs': { target, rewrite: () => '/docs' },
      '/openapi.json': { target },
      '/api': {
        target,
        changeOrigin: true,
      },
    },
  },
  });
});
