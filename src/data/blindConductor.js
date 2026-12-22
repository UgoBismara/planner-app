// Déroulé d'une partie de blind test mené par le serveur (api/blindtest.js) : la page peut
// s'endormir (écran verrouillé, autre appli), Spotify continue de jouer sur le téléphone et
// le serveur lance chaque extrait. À la fin de l'extrait, la chanson continue pendant la
// réponse (notification ; dite à voix haute si le planner est affiché, voir BlindTestBoard),
// puis l'extrait suivant prend sa place.
//
// Sans dépendance au navigateur ni à Node : vérifié par scripts/check-blindtest.js.
import { answerText } from './blindtest.js';

export const LIVE_DOC = 'blindtest_live'; // planner/blindtest_live : champ run (JSON) et stop (runId)
// Passé ce temps, un nouvel appel du serveur prend la suite (appels de 300 s au plus, voir
// vercel.json). Vercel bloque une fonction qui s'appelle elle-même trop de fois de suite
// (16e relais refusé le 22/12 avec des appels de 30 s) : peu de relais, donc des appels longs.
export const ROUND_BUDGET_MS = 240_000;
export const STALE_MS = 45_000; // sans nouvelles depuis plus longtemps : la partie s'est interrompue
export const ACTIVE = ['starting', 'listen', 'answer'];

const URI = /^spotify:track:[A-Za-z0-9]{22}$/;
const RUN_ID = /^[0-9a-f]{16,32}$/;

export const isRunId = (id) => typeof id === 'string' && RUN_ID.test(id);

// Silence après la réponse, le temps que la voix du planner la dise (ou de lire la notification)
export const answerGapMs = (text) => Math.min(7000, Math.max(3000, 1800 + String(text ?? '').length * 75));

// Vérifie ce que la page envoie ; renvoie un message d'erreur, ou null si tout va bien
export function checkStart(body) {
  if (!body || typeof body !== 'object') return 'requête vide';
  if (typeof body.token !== 'string' || body.token.length < 20 || body.token.length > 2000) return 'jeton manquant';
  if (typeof body.deviceId !== 'string' || !body.deviceId || body.deviceId.length > 200) return 'appareil manquant';
  if (!isRunId(body.runId)) return 'partie inconnue';
  if (typeof body.gameAt !== 'string' || body.gameAt.length > 40) return 'partie inconnue';
  if (!Number.isInteger(body.first) || body.first < 0 || body.first > 1000) return 'numéro d’extrait invalide';
  if (!Array.isArray(body.rounds) || !body.rounds.length || body.rounds.length > 200) return 'aucun extrait';
  const bad = body.rounds.some(
    (r) =>
      !r ||
      !URI.test(r.uri) ||
      !Number.isFinite(r.positionMs) ||
      r.positionMs < 0 ||
      r.positionMs > 3_600_000 ||
      !Number.isFinite(r.lengthMs) ||
      r.lengthMs < 5000 ||
      r.lengthMs > 20000,
  );
  if (bad) return 'extrait invalide';
  if (body.push != null && (typeof body.push !== 'string' || !body.push.startsWith('https://'))) return 'abonnement invalide';
  return null;
}

// Le titre que Spotify vient de jouer, au format des titres de la partie (pour la réponse)
const playedItem = (player) => {
  const item = player?.item;
  if (!item?.name) return null;
  return { name: item.name, artists: (item.artists ?? []).map((a) => a?.name).filter(Boolean) };
};

// Spotify hoquette : on réessaie après ces délais
const RETRY_MS = [1000, 2000, 3000];
const hiccup = (status) => status === 0 || status === 429 || status >= 500;
const isTrack = (player, uri) => player?.item?.uri === uri || player?.item?.linked_from?.uri === uri;

const PAUSE_TEXT = {
  nodevice: 'Spotify n’est plus ouvert sur le téléphone. Rouvre-le, puis touche Reprendre dans le planner.',
  token: 'La connexion à Spotify a expiré. Touche Reprendre dans le planner.',
  error: 'Spotify ne répond plus. Touche Reprendre dans le planner.',
  relay: 'Le serveur du planner s’est interrompu. Touche Reprendre dans le planner.',
  notplaying:
    'Spotify ne joue plus sur le téléphone. Ouvre Spotify, lance un titre, puis touche Reprendre dans le planner.',
};

export const TRACE_MAX = 30;

// Ce que Spotify dit de la lecture, en bref (pour le journal de la partie)
const playerSummary = (res) =>
  res.status === 200
    ? {
        s: 200,
        playing: res.data?.is_playing ?? null,
        pos: res.data?.progress_ms ?? null,
        dur: res.data?.item?.duration_ms ?? null,
        track: res.data?.item?.uri?.slice(-6) ?? null,
        dev: res.data?.device?.name ?? null,
        active: res.data?.device?.is_active ?? null,
      }
    : { s: res.status, msg: res.data?.error?.message ?? null };

// Joue rounds (les extraits first, first + 1, …) sur deviceId.
// deps : spotify(path, { method, body }) → { status, data } ; sleep(ms) ; now() ;
// control() → { runId, stop } (ce que dit le document de la partie) ; report(run) ;
// notify(title, body) ; chain(state) (un nouvel appel du serveur reprend à partir de state).
// trace : journal des échanges avec Spotify (gardé d'un appel du serveur à l'autre), écrit
// dans le document de la partie pour comprendre ce qui coince sur le téléphone.
// Renvoie la raison de l'arrêt : 'ended', 'chained', 'stop', 'replaced', 'notplaying',
// 'nodevice', 'token', 'relay' (le relais vers l'appel suivant a échoué) ou 'error'.
export async function conduct({ runId, gameAt, deviceId, rounds, first, total, trace = [], budgetMs = ROUND_BUDGET_MS, deps }) {
  const { spotify, sleep, now, control, report, notify, chain } = deps;
  const t0 = now();
  const base = { runId, gameAt, deviceId, total };
  const journal = Array.isArray(trace) ? trace.slice(-TRACE_MAX) : [];
  const note = (ev, i, fields) => {
    journal.push({ t: now(), ev, i, ...fields });
    if (journal.length > TRACE_MAX) journal.shift();
  };
  let silent = 0; // extraits de suite où Spotify ne jouait pas à la fin
  let quiet = false; // Spotify mis en pause pour la dernière réponse
  // Appareil visé ; null : celui qui joue en ce moment (l'identifiant de l'iPhone peut
  // changer quand Spotify se réveille à l'arrière-plan)
  let target = deviceId;
  const at = (path) => (target ? `${path}?device_id=${encodeURIComponent(target)}` : path);
  const put = (fields) => report({ ...base, at: now(), trace: journal, ...fields }).catch(() => {});
  const say = (title, body) => notify(title, body).catch(() => {});

  // Le document de la partie : arrêtée depuis le planner, ou remplacée par une autre
  const checkpoint = async () => {
    const c = await control().catch(() => null);
    if (c && c.runId && c.runId !== runId) return 'replaced';
    if (c && c.stop === runId) return 'stop';
    return null;
  };

  // detail : la réponse de Spotify, pour comprendre ce qui a coincé
  const halt = async (reason, index, played, message, detail) => {
    await call(at('/me/player/pause'), { method: 'PUT' }); // l'extrait précédent jouait encore
    await put({ phase: 'paused', index, played, reason, message: message ?? null, detail: detail ?? null });
    if (PAUSE_TEXT[reason]) await say('Blind test en pause', message ?? PAUSE_TEXT[reason]);
    return reason;
  };

  // Commande Spotify, réessayée si Spotify hoquette (429, 5xx comme « Bad gateway », réseau)
  const call = async (path, opts) => {
    let res = await spotify(path, opts).catch(() => ({ status: 0, data: null }));
    for (const wait of RETRY_MS) {
      if (!hiccup(res.status)) break;
      await sleep(wait);
      res = await spotify(path, opts).catch(() => ({ status: 0, data: null }));
    }
    return res;
  };
  const failure = (res) => {
    const msg = res.data?.error?.message;
    if (res.status === 404) return { reason: 'nodevice', detail: msg ?? 'erreur 404' };
    if (res.status === 401) return { reason: 'token' };
    return { reason: 'error', message: msg ? `Spotify refuse (« ${msg} »). Touche Reprendre dans le planner.` : null };
  };

  for (let k = 0; k < rounds.length; k++) {
    const index = first + k;
    if (k > 0 && now() - t0 > budgetMs) {
      try {
        await chain({ runId, gameAt, deviceId: target, rounds: rounds.slice(k), first: index, total, trace: journal });
        return 'chained';
      } catch (e) {
        return halt('relay', index, index, null, String(e?.message ?? e).slice(0, 200));
      }
    }
    const before = await checkpoint();
    if (before) {
      if (before === 'stop') await put({ phase: 'paused', index, played: index, reason: 'stop' });
      return before;
    }

    // La chanson précédente joue-t-elle encore ? (noté seulement : si Spotify s'est arrêté
    // pendant la réponse, l'extrait suivant le relance)
    if (k > 0) note('avant', index, playerSummary(await call('/me/player', { method: 'GET' })));

    const round = rounds[k];
    const body = { uris: [round.uri], position_ms: Math.max(0, Math.round(round.positionMs)) };
    let play = await call(at('/me/player/play'), { method: 'PUT', body });
    if (play.status === 404 && target) {
      target = null; // appareil introuvable : on essaie sur celui qui joue
      base.deviceId = null;
      play = await call(at('/me/player/play'), { method: 'PUT', body });
    }
    note('play', index, { s: play.status, msg: play.data?.error?.message ?? null, dev: target ? 'visé' : 'actif' });
    // Spotify répond « Bad gateway » alors que le titre est souvent bien parti : on regarde
    if (hiccup(play.status)) {
      const check = await call('/me/player', { method: 'GET' });
      if (check.status === 200 && isTrack(check.data, round.uri)) {
        note('lancé', index, { s: check.status });
        play = { status: 204, data: null };
      }
    }
    if (play.status < 200 || play.status >= 300) {
      const f = failure(play);
      return halt(f.reason, index, index, f.message, f.detail);
    }
    await put({ phase: 'listen', index, played: index, lengthMs: round.lengthMs });
    await sleep(round.lengthMs);

    const after = await checkpoint();
    if (after) {
      if (after === 'stop') await put({ phase: 'paused', index, played: index, reason: 'stop' });
      return after;
    }
    const state = await call('/me/player', { method: 'GET' });
    note('fin', index, playerSummary(state));
    if (state.status === 401) return halt('token', index, index);
    // Spotify ne jouait pas à la fin de l'extrait : une fois, on continue (l'extrait suivant
    // relance la musique) ; deux fois de suite, le téléphone ne suit plus
    const stopped = state.status === 204 || (state.status === 200 && state.data?.is_playing === false);
    silent = stopped ? silent + 1 : 0;
    if (silent >= 2) return halt('notplaying', index, index);
    // Musique coupée pendant la réponse, pour bien l'entendre : la voix du planner ne
    // baisse pas Spotify, qui la couvrait. Quelques secondes de pause : Spotify reste réveillé
    // à l'arrière-plan sur l'iPhone (c'était la voix de Safari qui le coupait pour de bon).
    const hush = await call(at('/me/player/pause'), { method: 'PUT' });
    quiet = hush.status >= 200 && hush.status < 300;
    if (!quiet) note('pause', index, { s: hush.status, msg: hush.data?.error?.message ?? null });
    const heard = playedItem(state.data);
    const answer = heard ? answerText(heard) : null;
    await put({ phase: 'answer', index, played: index + 1, answer });
    await say(`Extrait ${index + 1}`, answer ?? 'Réponse dans le planner.');
    await sleep(answerGapMs(answer));
  }

  const played = first + rounds.length;
  if (!quiet) await call(at('/me/player/pause'), { method: 'PUT' });
  await put({ phase: 'ended', index: played, played });
  await say('Fin du blind test', `${played} extrait${played > 1 ? 's' : ''}. Reviens sur le planner pour noter ton score.`);
  return 'ended';
}

// Ce que la page affiche d'après le document de la partie (null : rien qui concerne cette
// partie). now : l'heure du téléphone, pour voir si le serveur s'est tu.
export function liveView(run, gameAt, now) {
  if (!run || run.gameAt !== gameAt || !isRunId(run.runId)) return null;
  const stale = ACTIVE.includes(run.phase) && now - (Number(run.at) || 0) > STALE_MS;
  return {
    runId: run.runId,
    phase: stale ? 'paused' : run.phase,
    reason: stale ? 'lost' : (run.reason ?? null),
    message: run.message ?? null,
    detail: run.detail ?? null,
    index: Number.isInteger(run.index) ? run.index : 0,
    played: Number.isInteger(run.played) ? run.played : 0,
    lengthMs: run.lengthMs ?? null,
    at: Number(run.at) || 0,
    deviceId: run.deviceId ?? null,
  };
}
