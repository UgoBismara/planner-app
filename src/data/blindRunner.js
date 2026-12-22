// Déroulé d'une partie de blind test. Pour chaque titre : un extrait joué dans Spotify sur
// le téléphone (commandé par l'API), une pause, puis la voix du téléphone (synthèse vocale
// du navigateur) annonce le titre et l'artiste, et on enchaîne.
//
// C'est la page qui donne le tempo : elle doit rester affichée. Elle garde l'écran allumé
// (Wake Lock) et l'onglet se met en pause si on la quitte (voir BlindTestBoard).
import { answerText, excerptPlan } from './blindtest';
import { pausePlayback, playTrack } from './spotify';

const ANSWER_GAP_MS = 1200; // silence après l'annonce, avant l'extrait suivant

// ── Voix ─────────────────────────────────────────────────────────
let voice = null;

function pickVoice() {
  const synth = window.speechSynthesis;
  if (!synth) return null;
  const fr = synth.getVoices().filter((v) => /^fr([-_]|$)/i.test(v.lang));
  const france = fr.filter((v) => /^fr[-_]fr/i.test(v.lang));
  voice = france.find((v) => v.localService) ?? france[0] ?? fr[0] ?? null;
  return voice;
}

if (typeof window !== 'undefined' && window.speechSynthesis?.addEventListener) {
  window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
}

// Dit text, puis se résout (aussi quand la partie s'arrête en route). Sur l'iPhone, la
// première phrase doit partir d'un toucher : appeler speak() directement dans le clic.
export function speak(text, signal) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth || signal?.aborted) {
      resolve();
      return;
    }
    let done = false;
    let timer = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    const v = voice ?? pickVoice();
    if (v) u.voice = v;
    u.onend = finish;
    u.onerror = finish;
    // Safari oublie parfois de signaler la fin d'une phrase
    timer = setTimeout(finish, 2500 + text.length * 110);
    signal?.addEventListener(
      'abort',
      () => {
        synth.cancel();
        finish();
      },
      { once: true },
    );
    synth.speak(u);
  });
}

// Attend que la voix ait fini (la phrase « C'est parti ! » du départ), au plus maxMs
export async function speechIdle(maxMs = 4000) {
  const until = Date.now() + maxMs;
  while (window.speechSynthesis?.speaking && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

// ── Écran allumé ─────────────────────────────────────────────────
let lock = null;

export async function keepScreenOn() {
  if (lock || !navigator.wakeLock || document.visibilityState !== 'visible') return Boolean(lock);
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => {
      lock = null;
    });
  } catch {
    lock = null;
  }
  return Boolean(lock);
}

export function releaseScreen() {
  lock?.release().catch(() => {});
  lock = null;
}

// ── Partie ───────────────────────────────────────────────────────
const abortError = () => new DOMException('Partie arrêtée', 'AbortError');

const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(abortError());
      },
      { once: true },
    );
  });

// Joue tracks à partir de start sur l'appareil deviceId.
// onChange({ phase: 'listen' | 'answer', index, lengthMs, startedAt }) à chaque étape ;
// onPlayed(index) quand un extrait a été entendu jusqu'au bout (il compte dans le score) ;
// onEnd() après le dernier titre ; onError(e) si Spotify ne suit plus (la partie s'arrête).
export function createRunner({ tracks, start, deviceId, onChange, onPlayed, onEnd, onError, rand = Math.random, say = speak }) {
  const ctrl = new AbortController();
  const { signal } = ctrl;

  async function loop() {
    try {
      for (let index = start; index < tracks.length; index++) {
        const track = tracks[index];
        const { positionMs, lengthMs } = excerptPlan(track, rand);
        onChange({ phase: 'listen', index, lengthMs, startedAt: null });
        await playTrack(deviceId, track.uri, positionMs);
        if (signal.aborted) {
          pausePlayback(deviceId).catch(() => {}); // arrêtée pendant que Spotify démarrait
          return;
        }
        onChange({ phase: 'listen', index, lengthMs, startedAt: Date.now() });
        await wait(lengthMs, signal);
        await pausePlayback(deviceId).catch(() => {});
        if (signal.aborted) return;
        onChange({ phase: 'answer', index });
        onPlayed(index);
        await say(answerText(track), signal);
        await wait(ANSWER_GAP_MS, signal);
      }
      onEnd();
    } catch (e) {
      if (e?.name === 'AbortError' || signal.aborted) return;
      pausePlayback(deviceId).catch(() => {});
      onError(e);
    }
  }

  return {
    start: loop,
    // keepalive : la page se ferme peut-être (écran éteint), la pause doit partir quand même
    stop({ keepalive = false } = {}) {
      if (signal.aborted) return;
      ctrl.abort();
      window.speechSynthesis?.cancel();
      pausePlayback(deviceId, { keepalive }).catch(() => {});
    },
  };
}
