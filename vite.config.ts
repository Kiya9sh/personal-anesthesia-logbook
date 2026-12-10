import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // GitHub Pages serves the app from /<repository>/; the deploy workflow sets VITE_BASE.
  base: process.env.VITE_BASE ?? '/',
  plugins: [
    VitePWA({
      // The user decides when to reload: a new version waits behind an update prompt.
      registerType: 'prompt',
      manifest: {
        name: 'Personal Anesthesia Practice Logbook',
        short_name: 'Logbook',
        description: 'Offline-first logbook for anesthesiology activity',
        lang: 'en',
        dir: 'ltr',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        theme_color: '#0f766e',
        background_color: '#ffffff',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // Only the application shell is precached. Data lives in IndexedDB and is never cached here.
        globPatterns: ['**/*.{js,css,html,svg,webmanifest}'],
      },
    }),
  ],
});
