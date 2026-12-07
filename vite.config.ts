import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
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
        start_url: '/',
        theme_color: '#faf8f7',
        background_color: '#faf8f7',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
        file_handlers: [{
          action: '/',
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
});
