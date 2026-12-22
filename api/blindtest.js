// Blind test mené par le serveur : la partie continue écran verrouillé ou dans une autre
// appli (voir src/data/blindConductor.js).
//
// POST { action: 'start', token, deviceId, runId, gameAt, first, rounds, total, push }
//      (envoyé par le planner) : répond tout de suite, puis joue les extraits.
// POST { action: 'continue', payload, sig } : envoyé par ce même serveur à lui-même toutes
//      les ~30 s (un appel ne dure pas plus d'une minute) ; signé avec un secret Vercel.
//
// Le jeton d'accès Spotify ne fait que passer : il n'est écrit nulle part. Firestore
// (planner/blindtest_live) ne reçoit que l'avancement de la partie.
import crypto from 'node:crypto';
import webpush from 'web-push';
import { waitUntil } from '@vercel/functions';
import { PUSH_KEY } from '../src/data/pushPlan.js';
import { LIVE_DOC, checkStart, conduct } from '../src/data/blindConductor.js';

const PROJECT = 'planner-app-83b8b';
const API_KEY = 'AIzaSyAXdi1h53I67xY4EZ0oHKtI6wtmoXR6hM8';
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || 'BL_A9qBVLAiqyk5vMO6xca_09ck41bxrBmxD0ubfXG96v4diuIWOruSQ9ayAQ1KpGAWMd_Lm4j67S3nb2jNyJbE';
const SPOTIFY = 'https://api.spotify.com/v1';
const CHAIN_MAX_AGE = 2 * 60 * 60 * 1000;

const docUrl = (key, query = '') =>
  `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/planner/${key}?key=${API_KEY}${query}`;

const secret = () => process.env.CRON_SECRET || process.env.VAPID_PRIVATE_KEY || '';
const sign = (payload) => crypto.createHmac('sha256', secret()).update(payload).digest('hex');
const validSig = (payload, sig) => {
  if (typeof payload !== 'string' || typeof sig !== 'string' || !secret()) return false;
  const a = Buffer.from(sign(payload));
  const b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

async function readField(key, field) {
  const res = await fetch(docUrl(key));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore ${key} : ${res.status}`);
  const json = await res.json();
  return json.fields?.[field]?.stringValue ?? null;
}

async function readPushSubs() {
  const raw = await readField(PUSH_KEY, 'v').catch(() => null);
  try {
    const list = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// N'écrit que le champ run : le champ stop, écrit par le planner, reste tel quel
async function writeRun(run) {
  const res = await fetch(docUrl(LIVE_DOC, '&updateMask.fieldPaths=run'), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { run: { stringValue: JSON.stringify(run) } } }),
  });
  if (!res.ok) throw new Error(`Firestore ${LIVE_DOC} (écriture) : ${res.status}`);
}

async function readControl() {
  const res = await fetch(docUrl(LIVE_DOC));
  if (res.status === 404) return { runId: null, stop: null };
  if (!res.ok) throw new Error(`Firestore ${LIVE_DOC} : ${res.status}`);
  const json = await res.json();
  let run = null;
  try {
    run = JSON.parse(json.fields?.run?.stringValue ?? 'null');
  } catch {
    run = null;
  }
  return { runId: run?.runId ?? null, stop: json.fields?.stop?.stringValue ?? null };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function depsFor(state, origin) {
  const spotify = async (path, { method = 'GET', body } = {}) => {
    const res = await fetch(SPOTIFY + path, {
      method,
      headers: {
        Authorization: `Bearer ${state.token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { status: res.status, data };
  };

  // Seulement l'appareil qui a lancé la partie, s'il est abonné aux notifications
  let target;
  const notify = async (title, body) => {
    if (!state.push || !process.env.VAPID_PRIVATE_KEY) return;
    if (target === undefined) target = (await readPushSubs()).find((s) => s.endpoint === state.push) ?? null;
    if (!target) return;
    await webpush.sendNotification(
      { endpoint: target.endpoint, keys: target.keys },
      JSON.stringify({ kind: 'blindtest', tag: `blindtest-${Date.now()}`, replace: 'blindtest-', title, body, url: '/?tab=blindtest' }),
      { TTL: 60, urgency: 'high' },
    );
  };

  const chain = async (next) => {
    const payload = JSON.stringify({ ...next, token: state.token, push: state.push, exp: state.exp });
    const res = await fetch(`${origin}/api/blindtest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'continue', payload, sig: sign(payload) }),
    });
    if (!res.ok) throw new Error(`relais : ${res.status}`);
  };

  return { spotify, sleep, now: Date.now, control: readControl, report: writeRun, notify, chain };
}

async function run(state, origin) {
  try {
    await conduct({ ...state, deps: depsFor(state, origin) });
  } catch (e) {
    // Le relais vers l'appel suivant a échoué : la page le verra (partie interrompue)
    console.error('blindtest', e?.message ?? e);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('POST seulement');
  if (!secret()) return res.status(500).send('CRON_SECRET manquant sur Vercel');
  if (process.env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || `https://${req.headers.host}`, VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  }
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
  } catch {
    return res.status(400).send('JSON invalide');
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const origin = `${host?.startsWith('localhost') || host?.startsWith('127.') ? 'http' : 'https'}://${host}`;

  let state;
  if (body.action === 'start') {
    const problem = checkStart(body);
    if (problem) return res.status(400).send(problem);
    state = {
      token: body.token,
      deviceId: body.deviceId,
      runId: body.runId,
      gameAt: body.gameAt,
      first: body.first,
      total: Number.isInteger(body.total) ? body.total : body.first + body.rounds.length,
      rounds: body.rounds.map((r) => ({ uri: r.uri, positionMs: r.positionMs, lengthMs: r.lengthMs })),
      push: body.push ?? null,
      trace: [],
      exp: Date.now() + CHAIN_MAX_AGE,
    };
    try {
      await writeRun({
        runId: state.runId,
        gameAt: state.gameAt,
        deviceId: state.deviceId,
        total: state.total,
        phase: 'starting',
        index: state.first,
        played: state.first,
        at: Date.now(),
      });
    } catch (e) {
      return res.status(502).send(e.message);
    }
  } else if (body.action === 'continue') {
    if (!validSig(body.payload, body.sig)) return res.status(401).send('Non autorisé');
    state = JSON.parse(body.payload);
    if (!(state.exp > Date.now())) return res.status(410).send('Partie trop ancienne');
  } else {
    return res.status(400).send('action inconnue');
  }

  waitUntil(run(state, origin));
  return res.status(202).json({ ok: true });
}
