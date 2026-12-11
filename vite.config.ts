import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const base = mode === 'pages' ? '/Yomu-MarkdownViewer/' : '/';
  const isPwa = mode === 'pwa' || mode === 'pages';
  const outDir = mode === 'pwa'
    ? 'dist/pwa/root'
    : mode === 'pages'
      ? 'dist/pwa/pages'
      : 'dist/web';

  return {
    base,
    plugins: [
      svelte(),
      ...(isPwa ? [VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon-192.png', 'icon-512.png', 'icon.svg'],
        manifest: {
          id: base,
          name: 'Yomu',
          short_name: 'Yomu',
          description: 'ローカル文書を読むための軽量ビューア',
          lang: 'ja',
          display: 'standalone',
          start_url: base,
          scope: base,
          theme_color: '#faf8f7',
          background_color: '#faf8f7',
          icons: [
            { src: `${base}icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: `${base}icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: `${base}icon.svg`, sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
          ],
          file_handlers: [{
            action: base,
            accept: {
              'text/markdown': ['.md', '.markdown'],
              'text/plain': ['.txt'],
              'application/json': ['.json'],
              'text/csv': ['.csv'],
              'text/tab-separated-values': ['.tsv']
            }
          }]
        }
      })] : [])
    ],
    build: { outDir },
    clearScreen: false,
    server: { port: 1420, strictPort: true }
  };
});
