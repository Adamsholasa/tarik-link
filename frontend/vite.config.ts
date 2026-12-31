import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const VALID_CATCHMAIL_RE = /^[a-z0-9][a-z0-9._-]{0,62}@catchmail\.io$/;
const VALID_MSG_ID_RE = /^[a-zA-Z0-9._=-]{1,160}$/;

function rewriteTempMailProxyPath(rawPath: string): string {
  const qIndex = rawPath.indexOf('?');
  const params = new URLSearchParams(qIndex >= 0 ? rawPath.slice(qIndex + 1) : '');
  const action = (params.get('action') ?? '').trim().toLowerCase();

  if (action === 'mailbox') {
    const address = (params.get('address') ?? '').trim().toLowerCase();
    if (VALID_CATCHMAIL_RE.test(address)) {
      return `/api/v1/mailbox?address=${encodeURIComponent(address)}`;
    }
  } else if (action === 'message' || action === 'delete') {
    const id = (params.get('id') ?? '').trim();
    const mailbox = (params.get('mailbox') ?? '').trim().toLowerCase();
    if (VALID_MSG_ID_RE.test(id) && VALID_CATCHMAIL_RE.test(mailbox)) {
      return `/api/v1/message/${encodeURIComponent(id)}?mailbox=${encodeURIComponent(mailbox)}`;
    }
  }

  return '/api/v1/invalid-tempmail-request';
}

const tempMailProxy: Record<string, ProxyOptions> = {
  '/api/tempmail': {
    target: 'https://api.catchmail.io',
    changeOrigin: true,
    rewrite: rewriteTempMailProxyPath,
  },
};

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
    proxy: tempMailProxy,
  },
  preview: {
    proxy: tempMailProxy,
  },
});
