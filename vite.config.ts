import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {writeSeoPages} from './scripts/buildSeoPages.mjs';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [react(), tailwindcss(), {
      name: 'firekeeper-public-canonicals',
      apply: 'build',
      writeBundle({dir}) {
        if (!dir) throw new Error('FIRE KEEPER SEO pages require an output directory');
        writeSeoPages(dir, process.env.FIREKEEPER_PREVIEW_NOINDEX === '1');
      },
    }],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      outDir: path.resolve(__dirname, process.env.FIREKEEPER_STAGING_BUILD === '1' ? 'dist/staging-client' : 'dist/client'),
      rollupOptions: {
        output: {
          // Keep large, stable third-party libraries out of the application chunk.
          // This improves browser caching and keeps feature code easier to inspect.
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/scheduler/')
            ) return 'react-vendor';
            if (
              id.includes('/react-markdown/') ||
              id.includes('/remark-') ||
              id.includes('/rehype-') ||
              id.includes('/katex/')
            ) return 'markdown';
            if (id.includes('/lucide-react/') || id.includes('/motion/')) return 'ui-vendor';
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
