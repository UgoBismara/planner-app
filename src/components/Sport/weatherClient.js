import { useEffect, useSyncExternalStore } from 'react';
import { dateKey } from '../../data/today';
import { forecastUrl, geocodingUrl, placesFrom, roundCoord, summarizeForecast } from '../../data/sportWeather';

// La météo des séances, côté appli. Le lieu reste sur l'appareil (jamais dans le cloud) :
// sport_weather_place = { lat, lon, name, by: 'gps' | 'city' }. Seul Open-Meteo le reçoit,
// arrondi à 1 km, pour la prévision. Avec « Ma position », la position se relit à chaque
// prévision si le navigateur l'autorise déjà (sans redemander) : pendant le vélo trip, la
// météo suit le voyage.
const PLACE_KEY = 'sport_weather_place';
const CACHE_KEY = 'sport_weather_cache';
const FRESH = 2 * 60 * 60 * 1000;
// Version du cache : la 2 garde les créneaux heure par heure (31/12)
const CACHE_VERSION = 2;
const TIMEOUT = 10000;

const read = (key) => {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage indisponible
  }
};

const validPlace = (p) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? p : null);
const readCache = () => {
  const c = read(CACHE_KEY);
  return c?.v === CACHE_VERSION ? c : null;
};
const cached = readCache();
let state = {
  place: validPlace(read(PLACE_KEY)),
  days: cached?.days ?? {},
  at: cached?.at ?? null,
  busy: false,
  error: null,
};
const listeners = new Set();
const set = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const WEATHER_ERRORS = {
  denied: 'La position n’est pas autorisée sur cet appareil : choisis plutôt une ville.',
  position: 'Position introuvable pour l’instant : réessaie, ou choisis une ville.',
  failed: 'La météo ne répond pas : nouvel essai à la prochaine ouverture.',
  search: 'La recherche ne répond pas : réessaie dans un instant.',
};

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Open-Meteo : ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const locate = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(Object.assign(new Error('pas de géolocalisation'), { code: 'denied' }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: roundCoord(pos.coords.latitude), lon: roundCoord(pos.coords.longitude) }),
      (err) => reject(Object.assign(new Error(err.message), { code: err.code === 1 ? 'denied' : 'position' })),
      { enableHighAccuracy: false, timeout: TIMEOUT, maximumAge: 30 * 60 * 1000 },
    );
  });

const granted = async () => {
  try {
    return (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted';
  } catch {
    return false;
  }
};

const savePlace = (place) => {
  write(PLACE_KEY, place);
  set({ place });
};

let inflight = null;
// La prévision du lieu choisi ; rien à faire si elle a moins de 2 h et couvre aujourd'hui
export function refreshWeather({ force = false } = {}) {
  if (inflight) return inflight;
  inflight = (async () => {
    let { place } = state;
    if (!place) return;
    if (place.by === 'gps' && (await granted())) {
      const here = await locate().catch(() => null);
      if (here && (here.lat !== place.lat || here.lon !== place.lon)) {
        place = { ...place, ...here };
        savePlace(place);
      }
    }
    const cache = readCache();
    const fresh =
      cache &&
      cache.lat === place.lat &&
      cache.lon === place.lon &&
      Date.now() - Date.parse(cache.at) < FRESH &&
      cache.days?.[dateKey(new Date())];
    if (fresh && !force) return;
    set({ busy: true, error: null });
    try {
      const days = summarizeForecast(await getJson(forecastUrl(place)));
      const at = new Date().toISOString();
      write(CACHE_KEY, { v: CACHE_VERSION, lat: place.lat, lon: place.lon, at, days });
      set({ days, at, busy: false });
    } catch {
      set({ busy: false, error: 'failed' });
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

export async function locateMe() {
  set({ busy: true, error: null });
  try {
    const here = await locate();
    savePlace({ ...here, name: null, by: 'gps' });
  } catch (e) {
    set({ busy: false, error: e.code === 'denied' ? 'denied' : 'position' });
    return false;
  }
  set({ busy: false });
  await refreshWeather({ force: true });
  return true;
}

export async function searchPlaces(name) {
  if (!name.trim()) return [];
  set({ error: null });
  try {
    return placesFrom(await getJson(geocodingUrl(name)));
  } catch {
    set({ error: 'search' });
    return [];
  }
}

export async function choosePlace({ lat, lon, name }) {
  savePlace({ lat: roundCoord(lat), lon: roundCoord(lon), name, by: 'city' });
  await refreshWeather({ force: true });
}

export function forgetPlace() {
  write(PLACE_KEY, null);
  write(CACHE_KEY, null);
  set({ place: null, days: {}, at: null, error: null });
}

// La météo partagée par l'onglet Sport et la carte d'Aujourd'hui ; relue à l'ouverture et au
// retour sur l'appli
export function useSportWeather() {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    refreshWeather();
    const onVisible = () => document.visibilityState === 'visible' && refreshWeather();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  return snapshot;
}
