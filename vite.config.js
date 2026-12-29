import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  server: { host: true },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Mon Planner',
        short_name: 'Planner',
        description: 'Planificateur hebdomadaire personnel',
        theme_color: '#1a1a2e',
        background_color: '#1a1a2e',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: '/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Affichage des notifications du téléphone (onglet Aujourd'hui)
        importScripts: ['push-sw.js'],
        // Page de récupération, retour de la connexion Spotify et fonctions du serveur (le
        // bouton « Brancher Strava » ouvre /api/strava, qui renvoie vers Strava) : jamais
        // remplacés par l'appli
        navigateFallbackDenylist: [/^\/recuperer/, /^\/spotify-callback/, /^\/api\//],
        // Police : seuls les sous-ensembles latins servent au français. Polices KaTeX :
        // l'onglet Maths doit afficher ses formules hors ligne.
        globPatterns: [
          '**/*.{js,css,html,ico,png,svg}',
          '**/inter-latin*-wght-normal-*.woff2',
          '**/KaTeX_*.woff2',
        ],
      },
    }),
  ],
})
