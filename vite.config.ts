import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflare } from '@cloudflare/vite-plugin';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), cloudflare()],
  build: {
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            return 'vendor';
          }
          if (id.includes('cet6ExtendedWords.json') || id.includes('cet6ExtendedPhrases.json')) {
            return 'cet6-lexicon';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
