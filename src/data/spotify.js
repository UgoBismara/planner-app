// Connexion à Spotify et appels à son API (Web API, offre « Personal » : ex-mode
// développement, réservé aux comptes Premium depuis février 2026).
//
// Connexion PKCE, sans serveur ni secret. Les jetons restent sur l'appareil, dans un
// localStorage simple : jamais dans Firestore, qui se lit sans compte.
//
// Sur l'iPhone, l'appli installée ouvre la page de Spotify dans une fenêtre à part, qui
// n'a peut-être pas le même stockage qu'elle. La page de retour (public/spotify-callback.html)
// échange le code elle-même si elle trouve le vérificateur PKCE ; sinon elle dépose le code
// dans Firestore (planner/spotify_relay_<state>) et c'est l'appli qui l'échange. Ce code ne
// sert à rien sans le vérificateur, resté dans l'appli : c'est le principe de PKCE.
import { deleteDoc, doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import {
  PLAYLIST_QUERIES,
  catalogQueries,
  entryTrack,
  pickPlaylists,
  randomPageOffset,
  shuffle,
  toTrack,
} from './blindtest';

export const AUTH_KEY = 'spotify_auth';
export const PKCE_KEY = 'spotify_pkce'; // lu aussi par public/spotify-callback.html
export const AUTH_EVENT = 'planner:spotify-auth';
const RELAY_PREFIX = 'spotify_relay_';
const PKCE_MAX_AGE = 15 * 60 * 1000;
const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
  'user-library-modify', // ajouter aux titres likés à la fin d'une partie
  'user-read-playback-state',
  'user-modify-playback-state',
].join(' ');

export const redirectUri = () => `${window.location.origin}/spotify-callback.html`;
export const DASHBOARD_URL = 'https://developer.spotify.com/dashboard';

export class SpotifyError extends Error {
  constructor(status, message, reason = null) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

// Message à montrer pour une erreur Spotify ou réseau
export function describeError(e) {
  if (!(e instanceof SpotifyError)) return 'Spotify ne répond pas. Pas de réseau ?';
  if (e.status === 0) return e.message; // message déjà rédigé (connexion annulée…)
  if (e.reason === 'auth' || e.status === 401) return 'La connexion à Spotify a expiré : relie-le à nouveau.';
  if (e.status === 403) {
    return `Spotify refuse l’accès (« ${e.message} »). Vérifie que le compte relié est bien dans « User Management » de ton appli Spotify, et que le créateur de l’appli est Premium.`;
  }
  if (e.status === 429) return 'Spotify demande de patienter un peu. Réessaie dans une minute.';
  return `Spotify a répondu : ${e.message}`;
}

// ── Stockage local ───────────────────────────────────────────────
const readJson = (key) => {
  try {
    return JSON.parse(window.localStorage.getItem(key));
  } catch {
    return null;
  }
};
const announce = () => window.dispatchEvent(new Event(AUTH_EVENT));

export const readAuth = () => {
  const auth = readJson(AUTH_KEY);
  return auth?.accessToken && auth?.refreshToken ? auth : null;
};

export function logout() {
  window.localStorage.removeItem(AUTH_KEY);
  announce();
}

function saveTokens(data, clientId, previous = null) {
  const auth = {
    clientId,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? previous?.refreshToken,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    scope: data.scope ?? previous?.scope ?? null, // autorisations accordées (inconnues avant le 22/12)
  };
  window.localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
  announce();
  return auth;
}

export const readPendingLogin = () => {
  const p = readJson(PKCE_KEY);
  return p?.state && p?.verifier && Date.now() - (p.at ?? 0) < PKCE_MAX_AGE ? p : null;
};

// ── Connexion PKCE ───────────────────────────────────────────────
const b64url = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const randomString = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));

// Préparée d'avance : l'ouverture de la fenêtre doit suivre le toucher sans attente,
// sinon le navigateur la bloque
export async function createLoginRequest(clientId) {
  const verifier = randomString(64);
  const state = randomString(16);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: b64url(new Uint8Array(hash)),
    state,
    scope: SCOPES,
  });
  return { state, verifier, clientId, redirectUri: redirectUri(), url: `${ACCOUNTS}/authorize?${params}` };
}

export function openLogin(request) {
  const { url, ...pending } = request;
  window.localStorage.setItem(PKCE_KEY, JSON.stringify({ ...pending, at: Date.now() }));
  const win = window.open(url, '_blank');
  if (!win) window.location.assign(url);
}

async function tokenRequest(params) {
  const res = await fetch(`${ACCOUNTS}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new SpotifyError(res.status, data.error_description || data.error || 'refus', 'auth');
  return data;
}

export async function exchangeCode({ code, verifier, clientId, redirectUri: uri }) {
  const data = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: uri,
    client_id: clientId,
    code_verifier: verifier,
  });
  window.localStorage.removeItem(PKCE_KEY);
  return saveTokens(data, clientId);
}

// Attend le code déposé dans Firestore par la page de retour (connexion depuis l'appli
// installée sur l'iPhone). onDone(erreur ou null).
export function watchLoginRelay(onDone) {
  const pending = readPendingLogin();
  if (!pending) return () => {};
  const ref = doc(db, 'planner', RELAY_PREFIX + pending.state);
  let done = false;
  const unsub = onSnapshot(
    ref,
    async (snap) => {
      if (done || !snap.exists()) return;
      done = true;
      unsub();
      const { code, error } = snap.data();
      deleteDoc(ref).catch(() => {});
      if (!code) {
        window.localStorage.removeItem(PKCE_KEY);
        onDone(new SpotifyError(0, error === 'access_denied' ? 'Connexion annulée.' : `Connexion refusée (${error}).`));
        return;
      }
      try {
        await exchangeCode({ code, ...pending });
        onDone(null);
      } catch (e) {
        onDone(e);
      }
    },
    () => {},
  );
  return () => {
    done = true;
    unsub();
  };
}

// ── Jeton d'accès ────────────────────────────────────────────────
let refreshing = null;

function refreshAccess(auth) {
  if (!refreshing) {
    refreshing = tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: auth.refreshToken,
      client_id: auth.clientId,
    })
      .then((data) => saveTokens(data, auth.clientId, auth))
      .catch((e) => {
        if (e instanceof SpotifyError && e.status === 400) logout(); // jeton révoqué
        throw e;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

async function accessToken() {
  const auth = readAuth();
  if (!auth) throw new SpotifyError(401, 'non relié', 'auth');
  if (auth.expiresAt - Date.now() > 60_000) return auth.accessToken;
  return (await refreshAccess(auth)).accessToken;
}

// Jeton confié au serveur pour une partie (api/blindtest.js) : renouvelé s'il expire dans
// moins de minMs, pour tenir le plus longtemps possible (Spotify le donne pour 1 h)
export async function freshAccessToken(minMs = 50 * 60_000) {
  const auth = readAuth();
  if (!auth) throw new SpotifyError(401, 'non relié', 'auth');
  if (auth.expiresAt - Date.now() > minMs) return auth.accessToken;
  return (await refreshAccess(auth)).accessToken;
}

// keepalive : la requête part même si la page se ferme (pause quand l'écran s'éteint)
export async function api(path, { method = 'GET', body, retry = true, keepalive = false } = {}) {
  const token = await accessToken();
  const res = await fetch(API + path, {
    method,
    keepalive,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && retry) {
    const auth = readAuth();
    if (auth) {
      await refreshAccess(auth);
      return api(path, { method, body, retry: false, keepalive });
    }
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new SpotifyError(res.status, data?.error?.message ?? `erreur ${res.status}`, data?.error?.reason ?? data?.reason ?? null);
  }
  return data;
}

const nextPath = (next) => (next ? next.replace(API, '') : null);

// ── Compte, playlists et titres ──────────────────────────────────

// Le compte relié : son nom et son identifiant (pour voir lequel est connecté)
export async function getMe() {
  const me = await api('/me');
  return { id: me?.id ?? '', name: me?.display_name || me?.id || '' };
}

// ── Titres likés ─────────────────────────────────────────────────
// Depuis février 2026 : /me/library (uris, 40 au plus par appel) remplace /me/tracks pour
// ajouter, retirer et vérifier.
export const LIKE_SCOPE = 'user-library-modify';

// true / false : l'autorisation d'ajouter aux titres likés est (n'est pas) accordée ;
// null : inconnu (relié avant que le planner garde la liste des autorisations)
export function canLike() {
  const scope = readAuth()?.scope;
  return scope == null ? null : scope.split(' ').includes(LIKE_SCOPE);
}

// uri → déjà liké ou non
export async function likedStatus(uris) {
  const out = new Map();
  for (let i = 0; i < uris.length; i += 40) {
    const chunk = uris.slice(i, i + 40);
    const flags = await api(`/me/library/contains?uris=${encodeURIComponent(chunk.join(','))}`);
    chunk.forEach((u, k) => out.set(u, Boolean(flags?.[k])));
  }
  return out;
}

export const setLiked = (uri, liked) =>
  api(`/me/library?uris=${encodeURIComponent(uri)}`, { method: liked ? 'PUT' : 'DELETE' });

export async function getMyPlaylists() {
  const out = [];
  let path = '/me/playlists?limit=50';
  for (let i = 0; i < 6 && path; i++) {
    const page = await api(path);
    for (const p of page?.items ?? []) {
      if (!p?.id) continue;
      out.push({ id: p.id, name: p.name ?? 'Sans nom', total: p.items?.total ?? p.tracks?.total ?? null });
    }
    path = nextPath(page?.next);
  }
  return out;
}

// Marché fixe : « from_token » demande le pays du compte, que Spotify ne donne plus aux
// applis « Personal » (refus 403 « Insufficient client scope »)
const MARKET = 'FR';

const searchPath = (q, type, offset = 0) =>
  `/search?${new URLSearchParams({ q, type, limit: '10', offset: String(offset), market: MARKET })}`;

// Lance des appels en parallèle et garde ceux qui répondent (une playlist fermée ou une
// recherche vide ne fait pas échouer la partie)
async function settled(calls) {
  const results = await Promise.allSettled(calls);
  return {
    values: results.filter((r) => r.status === 'fulfilled').map((r) => r.value),
    error: results.find((r) => r.status === 'rejected')?.reason ?? null,
  };
}

// « Playlists les plus écoutées » : les premières playlists publiques de quelques recherches
// tirées au sort, et une page de titres au hasard dans chacune (voir PLAYLIST_QUERIES)
async function fetchPopularPool(rand = Math.random) {
  const queries = shuffle(PLAYLIST_QUERIES, rand).slice(0, 6);
  const searches = await settled(queries.map((q) => api(searchPath(q, 'playlist'))));
  const lists = pickPlaylists(
    searches.values.map((r) => r?.playlists?.items ?? []),
    6,
    rand,
  );
  const pages = await settled(
    lists.map((p) =>
      api(`/playlists/${encodeURIComponent(p.id)}/items?limit=50&offset=${randomPageOffset(p.total, rand)}&market=${MARKET}`),
    ),
  );
  let pool = pages.values.flatMap((pg) => (pg?.items ?? []).map(entryTrack)).filter(Boolean);
  const fromPlaylists = pool.length;
  // Playlists illisibles : les titres les plus écoutés d'années tirées au sort
  let fallback = null;
  if (pool.length < 30) {
    fallback = await settled(catalogQueries(rand).map(({ q, offset }) => api(searchPath(q, 'track', offset))));
    pool = pool.concat(fallback.values.flatMap((r) => (r?.tracks?.items ?? []).map(toTrack)).filter(Boolean));
  }
  if (pool.length < 5) {
    // Ce qui a coincé, étape par étape, avec la réponse de Spotify
    const step = (label, r, detail) =>
      `${label} : ${r.error ? `refus ${r.error.status} « ${r.error.message} »` : 'ok'}, ${detail}`;
    const steps = [
      step('recherche de playlists', searches, `${lists.length} playlists retenues`),
      lists.length ? step('lecture des playlists', pages, `${fromPlaylists} titres`) : null,
      fallback ? step('recherche de titres', fallback, `${pool.length - fromPlaylists} titres`) : null,
    ].filter(Boolean);
    throw new SpotifyError(0, `Pas assez de titres reçus de Spotify. ${steps.join(' ; ')}.`);
  }
  return pool;
}

// Titres d'une source, au plus maxPages pages de 50 prises au hasard (une grosse
// bibliothèque ne coûte pas des dizaines d'appels)
export async function fetchPool(source, { maxPages = 8 } = {}) {
  if (source.type === 'popular') return fetchPopularPool();
  const PAGE = 50;
  const base = source.type === 'liked' ? '/me/tracks' : `/playlists/${encodeURIComponent(source.id)}/items`;
  const page = (offset) => api(`${base}?limit=${PAGE}&offset=${offset}&market=${MARKET}`);
  const first = await page(0);
  const total = first?.total ?? first?.items?.length ?? 0;
  let offsets = Array.from({ length: Math.max(0, Math.ceil(total / PAGE) - 1) }, (_, i) => (i + 1) * PAGE);
  if (offsets.length >= maxPages) offsets = shuffle(offsets).slice(0, maxPages - 1);
  const rest = await Promise.all(offsets.map(page));
  const pool = [first, ...rest].flatMap((p) => (p?.items ?? []).map(entryTrack)).filter(Boolean);
  pool.total = total; // pour dire combien Spotify en annonce, quand trop peu sont jouables
  return pool;
}

// ── Lecture ──────────────────────────────────────────────────────

// Les appareils que Spotify voit sur ce compte (Spotify ouvert, connecté au même compte)
export async function listDevices() {
  const { devices = [] } = (await api('/me/player/devices')) ?? {};
  return devices;
}

// L'appareil où Spotify est ouvert : celui qui joue déjà, sinon le téléphone, sinon le premier.
// Sur l'iPhone, Spotify en pause à l'arrière-plan sort vite de la liste : on regarde alors
// l'appareil de la dernière lecture.
export async function findDevice() {
  const usable = (await listDevices()).filter((d) => d.id && !d.is_restricted);
  const pick = usable.find((d) => d.is_active) ?? usable.find((d) => d.type === 'Smartphone') ?? usable[0];
  if (pick) return pick;
  const state = await api('/me/player').catch(() => null);
  const last = state?.device;
  return last?.id && !last.is_restricted ? last : null;
}

const devicePath = (path, deviceId) => (deviceId ? `${path}?device_id=${encodeURIComponent(deviceId)}` : path);

export const playTrack = (deviceId, uri, positionMs) =>
  api(devicePath('/me/player/play', deviceId), {
    method: 'PUT',
    body: { uris: [uri], position_ms: Math.max(0, Math.round(positionMs)) },
  });

// deviceId null : l'appareil qui joue en ce moment
export const pausePlayback = (deviceId, { keepalive = false } = {}) =>
  api(devicePath('/me/player/pause', deviceId), { method: 'PUT', keepalive });
