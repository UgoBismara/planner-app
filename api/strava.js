// Strava : relie le planner au compte Strava d'Ugo, pour que les séances de l'onglet Sport
// se cochent toutes seules après chaque activité.
//
// GET  /api/strava?action=login              → la page d'autorisation de Strava, qui revient
//                                               sur /?state=…&code=…&scope=… (la racine, sans
//                                               paramètre à nous : passé par l'appli Strava de
//                                               l'iPhone, le retour perd les siens)
// POST { action: 'exchange', code, state }    → { link } : le code du retour contre le lien
//                                               chiffré
// POST { action: 'activities', link, after }  → { activities, link? } : les activités depuis
//                                               after (secondes) ; link quand Strava a changé
//                                               de jeton
// POST { action: 'disconnect', link }         → Strava retire l'accès du planner
//
// Le lien est le jeton de renouvellement de Strava, chiffré (AES-GCM) avec une clé tirée de
// STRAVA_CLIENT_SECRET. Il peut donc vivre dans planner_strava, que Firestore laisse lire sans
// compte, sans rien donner à qui le lit : seul ce serveur sait l'ouvrir. Et il ne rend de
// chaque activité que le sport, l'heure de départ, la durée et la distance : ni nom, ni tracé.
//
// Variables Vercel : STRAVA_CLIENT_ID et STRAVA_CLIENT_SECRET, de l'appli créée sur
// strava.com/settings/api (domaine de rappel : planner-app-eta-six.vercel.app).

import crypto from 'node:crypto';

const OAUTH = 'https://www.strava.com/oauth';
const API = 'https://www.strava.com/api/v3';
const SCOPE = 'read,activity:read_all';
const STATE_TTL = 30 * 60 * 1000; // le temps de se connecter sur Strava
const PER_PAGE = 100;
const PAGES = 3;
const TIMEOUT = 10000;

const config = () => ({ id: process.env.STRAVA_CLIENT_ID || '', secret: process.env.STRAVA_CLIENT_SECRET || '' });
const keyOf = (secret, use) => crypto.createHash('sha256').update(`planner-strava:${use}:${secret}`).digest();

// ── Le lien chiffré ──
export function sealLink(data, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyOf(secret, 'link'), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function openLink(link, secret) {
  try {
    const raw = Buffer.from(String(link ?? ''), 'base64url');
    if (raw.length <= 28) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyOf(secret, 'link'), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    return typeof data?.r === 'string' && data.r ? data : null;
  } catch {
    return null;
  }
}

// ── L'aller-retour par Strava : state signé, rien à garder entre les deux ──
// (sur l'iPhone, l'appli installée et la page de retour n'ont pas le même stockage)
const sign = (text, secret) => crypto.createHmac('sha256', keyOf(secret, 'state')).update(text).digest('base64url');

export const makeState = (secret, now = Date.now()) => {
  const t = now.toString(36);
  return `${t}.${sign(t, secret)}`;
};

export function checkState(state, secret, now = Date.now()) {
  const [t, sig] = String(state ?? '').split('.');
  const at = parseInt(t, 36);
  if (!t || !sig || !Number.isFinite(at) || now - at > STATE_TTL || at - now > 60000) return false;
  const want = Buffer.from(sign(t, secret));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// Une activité, réduite à ce que la coche demande
export const slim = (a) => ({
  id: String(a.id),
  sport: String(a.sport_type || a.type || ''),
  start: String(a.start_date_local ?? '').replace(/Z$/, ''),
  moving: Number(a.moving_time) || 0,
  distance: Math.round(Number(a.distance) || 0),
  commute: Boolean(a.commute),
});

class StravaError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function stravaJson(url, init = {}) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new StravaError(502, 'unreachable', 'Strava ne répond pas');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 429) throw new StravaError(503, 'busy', 'Strava : trop de demandes, plus tard');
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new StravaError(401, 'revoked', 'Strava refuse ce lien');
  }
  if (!res.ok) throw new StravaError(502, 'failed', `Strava : ${res.status}`);
  return data;
}

const token = (params, { id, secret }) =>
  stravaJson(`${OAUTH}/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
  });

const originOf = (req) => {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? `http://${host}` : `https://${host}`;
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const cfg = config();
  const query = req.query ?? Object.fromEntries(new URL(req.url, 'http://x').searchParams);

  if (req.method === 'GET') {
    if (query.action !== 'login') return res.status(400).send('action inconnue');
    res.statusCode = 302;
    // Sans les clés, retour dans l'onglet avec un message plutôt qu'une page d'erreur
    if (!cfg.id || !cfg.secret) {
      res.setHeader('Location', `${originOf(req)}/?tab=sport&strava=1&error=setup`);
      return res.end();
    }
    const params = new URLSearchParams({
      client_id: cfg.id,
      response_type: 'code',
      redirect_uri: `${originOf(req)}/`,
      approval_prompt: 'auto',
      scope: SCOPE,
      state: makeState(cfg.secret),
    });
    res.setHeader('Location', `${OAUTH}/authorize?${params}`);
    return res.end();
  }

  if (req.method !== 'POST') return res.status(405).send('GET ou POST seulement');
  // Réservé au planner lui-même (le navigateur dit d'où vient la demande)
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return res.status(403).json({ code: 'forbidden', error: 'Non autorisé' });
  if (!cfg.id || !cfg.secret) return res.status(500).json({ code: 'setup', error: 'Clés Strava manquantes sur Vercel' });
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
  } catch {
    return res.status(400).json({ code: 'bad', error: 'JSON invalide' });
  }

  try {
    if (body.action === 'exchange') {
      if (!checkState(body.state, cfg.secret)) return res.status(400).json({ code: 'state', error: 'Retour de Strava trop ancien ou étranger' });
      if (!body.code) return res.status(400).json({ code: 'bad', error: 'code manquant' });
      const t = await token({ code: String(body.code), grant_type: 'authorization_code' }, cfg);
      if (!t?.refresh_token) throw new StravaError(502, 'failed', 'Strava : pas de jeton');
      return res.status(200).json({ link: sealLink({ r: t.refresh_token }, cfg.secret) });
    }

    if (body.action === 'activities' || body.action === 'disconnect') {
      const data = openLink(body.link, cfg.secret);
      if (!data) return res.status(401).json({ code: 'revoked', error: 'Lien Strava illisible' });
      const t = await token({ refresh_token: data.r, grant_type: 'refresh_token' }, cfg);
      const auth = { Authorization: `Bearer ${t.access_token}` };
      const link = t.refresh_token && t.refresh_token !== data.r ? sealLink({ ...data, r: t.refresh_token }, cfg.secret) : null;

      if (body.action === 'disconnect') {
        await stravaJson(`${OAUTH}/deauthorize`, { method: 'POST', headers: auth });
        return res.status(200).json({ ok: true });
      }

      const after = Math.max(0, Math.floor(Number(body.after) || 0));
      const activities = [];
      for (let page = 1; page <= PAGES; page++) {
        const list = await stravaJson(`${API}/athlete/activities?after=${after}&per_page=${PER_PAGE}&page=${page}`, { headers: auth });
        if (!Array.isArray(list)) break;
        activities.push(...list.map(slim));
        if (list.length < PER_PAGE) break;
      }
      return res.status(200).json({ activities, link });
    }

    return res.status(400).json({ code: 'bad', error: 'action inconnue' });
  } catch (e) {
    if (e instanceof StravaError) return res.status(e.status).json({ code: e.code, error: e.message });
    return res.status(500).json({ code: 'failed', error: 'Erreur du serveur' });
  }
}
