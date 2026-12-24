import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const webRoot = fileURLToPath(new URL('.', import.meta.url));

/**
 * Tek proje, iki uygulama:
 *   --mode panel : yönetim paneli, merkez sunucuya (/api) bağlanır
 *   --mode pos   : satış ekranı, kasadaki Kasa Servisi'ne (/local) bağlanır
 */
export default defineConfig(({ mode }) => {
  const app = mode === 'pos' ? 'pos' : 'panel';
  const proxy: Record<string, string> =
    app === 'pos' ? { '/local': 'http://127.0.0.1:8765' } : { '/api': 'http://localhost:8080' };
  return {
    root: resolve(webRoot, 'src', app),
    publicDir: resolve(webRoot, 'public'),
    // İki geliştirme sunucusu aynı anda çalışabildiği için önbellekleri ayrı olmalı
    cacheDir: resolve(webRoot, 'node_modules', '.vite', app),
    envDir: webRoot,
    plugins: [react()],
    resolve: {
      alias: { '@shared': resolve(webRoot, 'src', 'shared') },
    },
    server: { port: app === 'pos' ? 5174 : 5173, strictPort: true, proxy },
    build: {
      outDir: resolve(webRoot, 'dist', app),
      emptyOutDir: true,
      // Arayüz kütüphanesi (Mantine) tek pakette; yerel ağda/kasada açıldığı için boyut sorun değil
      chunkSizeWarningLimit: 1000,
    },
  };
});
