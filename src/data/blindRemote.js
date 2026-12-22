// Côté planner d'une partie menée par le serveur (api/blindtest.js) : la lancer, suivre
// son avancement dans Firestore (planner/blindtest_live), demander l'arrêt.
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { LIVE_DOC } from './blindConductor';
import { excerptPlan } from './blindtest';
import { currentEndpoint } from './pushClient';
import { freshAccessToken } from './spotify';

const liveRef = () => doc(db, 'planner', LIVE_DOC);

export function newRunId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Lance les extraits from, from + 1, … de game sur deviceId. Renvoie l'abonnement aux
// notifications de cet appareil (null : pas de réponse en notification écran verrouillé).
export async function startRemote({ game, from, deviceId, runId, rand = Math.random }) {
  const rounds = game.tracks.slice(from).map((t) => ({ uri: t.uri, ...excerptPlan(t, rand) }));
  const [token, push] = await Promise.all([freshAccessToken(), currentEndpoint()]);
  const res = await fetch('/api/blindtest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'start',
      token,
      deviceId,
      runId,
      gameAt: game.at,
      first: from,
      total: game.tracks.length,
      rounds,
      push,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw Object.assign(new Error(text), {
      userMessage: `Le serveur du planner n’a pas lancé la partie (${res.status}${text ? ` : ${text}` : ''}).`,
    });
  }
  return push;
}

// onRun(run) à chaque changement (run : null si aucune partie)
export function watchLive(onRun) {
  return onSnapshot(
    liveRef(),
    (snap) => {
      let run = null;
      try {
        run = JSON.parse(snap.data()?.run ?? 'null');
      } catch {
        run = null;
      }
      onRun(run);
    },
    () => {},
  );
}

// Le serveur s'arrête au prochain point de contrôle (fin de l'extrait ou de la réponse)
export const requestStop = (runId) => setDoc(liveRef(), { stop: runId }, { merge: true }).catch(() => {});

// Ce que la voix a fait pour une réponse (journal, à comparer avec celui du serveur)
export const reportVoice = (info) =>
  setDoc(liveRef(), { voice: JSON.stringify({ ...info, t: Date.now() }) }, { merge: true }).catch(() => {});

// Historique des pauses vues par la page (les 20 dernières), pour comprendre ce qui arrête la
// partie : le journal du serveur repart de zéro à chaque relance
const INCIDENTS_MAX = 20;
let incidents = [];
export function reportIncident(info) {
  incidents = [...incidents, { ...info, t: Date.now() }].slice(-INCIDENTS_MAX);
  return setDoc(liveRef(), { incidents: JSON.stringify(incidents) }, { merge: true }).catch(() => {});
}
