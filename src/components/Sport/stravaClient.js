import { useSyncExternalStore } from 'react';
import { useLocalStorage } from '../../hooks/useLocalStorage';

// Le branchement Strava côté appli. planner_strava (synchronisé) : { link, at } ;
// link est le lien chiffré par /api/strava, que seul le serveur sait ouvrir. Il suffit de
// brancher Strava sur un appareil : les autres lisent le même lien. L'heure de la dernière
// synchro, elle, reste propre à chaque appareil.
export const STRAVA_KEY = 'planner_strava';
const LAST_KEY = 'strava_last_sync';
export const AUTO_EVERY = 15 * 60 * 1000;
export const SYNC_EVENT = 'planner:strava-sync';
export const LOGIN_URL = '/api/strava?action=login';

export const useStravaConnection = () => useLocalStorage(STRAVA_KEY, null);

export const readLastSync = () => {
  try {
    return window.localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
};
export const writeLastSync = (iso) => {
  try {
    if (iso) window.localStorage.setItem(LAST_KEY, iso);
    else window.localStorage.removeItem(LAST_KEY);
  } catch {
    // stockage indisponible
  }
};

// État de la synchro, partagé entre la synchro (montée une fois dans l'appli) et l'onglet
let status = { busy: false, error: null, notice: null, at: null, checked: 0 };
const listeners = new Set();
export const setStravaStatus = (patch) => {
  status = { ...status, ...patch };
  listeners.forEach((fn) => fn());
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useStravaStatus = () => useSyncExternalStore(subscribe, () => status);
export const requestStravaSync = () => window.dispatchEvent(new Event(SYNC_EVENT));

export const ERRORS = {
  revoked: 'Strava a retiré l’accès du planner : rebranche-le.',
  scope: 'Strava n’a pas donné l’accès aux activités : rebranche-le en laissant cochées les cases des activités.',
  refused: 'Branchement annulé sur Strava.',
  state: 'Le retour de Strava a expiré : recommence le branchement.',
  setup: 'Le serveur n’a pas encore les clés de l’appli Strava.',
  failed: 'Strava ne répond pas : nouvel essai à la prochaine ouverture.',
};
// Après le retour de Strava. Sur l'iPhone, la page de retour s'ouvre souvent dans le
// navigateur intégré, par-dessus l'appli installée : le lien doit être dans le cloud avant
// qu'elle se ferme, l'appli le lit de là.
export const NOTICES = {
  linking: 'Branchement de Strava…',
  linked: 'Strava est branché.',
  linkedClose: 'Strava est branché : tu peux fermer cette page et revenir dans l’appli.',
  linkPending: 'Strava est branché sur cette page, mais l’envoi vers l’appli n’est pas encore passé : garde-la ouverte un instant.',
};
export const isInstalledApp = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

export const errorCode = (e) => (ERRORS[e?.code] && e.code !== 'scope' && e.code !== 'refused' ? e.code : 'failed');

export async function callStrava(body) {
  let res;
  try {
    res = await fetch('/api/strava', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error('hors ligne'), { code: 'failed' });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error || `Strava : ${res.status}`), { code: data?.code || 'failed' });
  return data;
}

// Le retour de la page d'autorisation : /?tab=sport&strava=1&code=…&state=…&scope=…
export const readStravaReturn = (search) => {
  const p = new URLSearchParams(search);
  if (p.get('strava') !== '1') return null;
  return { code: p.get('code'), state: p.get('state'), scope: p.get('scope') ?? '', error: p.get('error') };
};
