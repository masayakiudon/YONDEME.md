import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const base = mode === 'pages' ? '/Yomu-MarkdownViewer/' : '/';

  return {
    base,
    plugins: [
      svelte(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: 'Markdown Viewer',
          short_name: 'Markdown',
          description: 'A lightweight local-first document viewer',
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
              'application/json': ['.json']
            }
          }]
        }
      })
    ],
    clearScreen: false,
    server: { port: 1420, strictPort: true }
  };
});
