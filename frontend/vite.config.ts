import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'brand/favicon.ico',
        'brand/favicon-16x16.png',
        'brand/favicon-32x32.png',
        'brand/apple-touch-icon.png',
        'brand/sholix-symbol.png',
        'brand/sholix-wordmark-light.png',
        'brand/sholix-wordmark-dark.png',
      ],
      manifest: {
        name: 'SHOLIX',
        short_name: 'SHOLIX',
        description: 'All your tools. One place.',
        lang: 'id',
        start_url: '/',
        display: 'standalone',
        theme_color: '#171827',
        background_color: '#F5F3EE',
        icons: [
          {
            src: '/brand/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/brand/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/brand/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        share_target: {
          action: '/',
          method: 'GET',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
          },
        },
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
  },
});
