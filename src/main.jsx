import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import App from './App.jsx'

if ('serviceWorker' in navigator) {
  // Nouvelle version en ligne : la page se recharge dès que le nouveau service worker
  // prend la main. Sans ça, un onglet resté ouvert gardait son ancien code des jours
  // durant (c'est un vieil onglet qui a écrasé la liste Aujourd'hui les 7 et 8 décembre).
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // première installation : rien à recharger
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      const check = () => {
        if (navigator.onLine) registration.update().catch(() => {});
      };
      // Au retour sur l'appli (réveil du PC, iPhone qui la rouvre), et toutes les 30 min
      // en arrière-plan seulement, pour ne pas recharger en pleine saisie
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      window.addEventListener('online', check);
      setInterval(() => {
        if (document.visibilityState === 'hidden') check();
      }, 30 * 60 * 1000);
    });
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
