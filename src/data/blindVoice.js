// La voix qui donne les réponses et l'écran gardé allumé.
// La partie elle-même est menée par le serveur (blindConductor.js, api/blindtest.js).
//
// La voix est un fichier son fabriqué par le serveur (api/tts.js) et joué comme un son
// ordinaire, mêlé à la musique : sur l'iPhone, la synthèse vocale du navigateur coupait
// Spotify, qui ne repartait plus de l'arrière-plan.

// ── Voix ─────────────────────────────────────────────────────────
export const VOICE_OFF_KEY = 'blindtest_voice_off'; // '1' : réponses sans voix sur cet appareil

// La voix dit-elle les réponses sur cet appareil ? (réglage du blind test)
export function voiceEnabled() {
  try {
    return window.localStorage.getItem(VOICE_OFF_KEY) !== '1';
  } catch {
    return true;
  }
}

export function setVoiceEnabled(on) {
  try {
    if (on) window.localStorage.removeItem(VOICE_OFF_KEY);
    else window.localStorage.setItem(VOICE_OFF_KEY, '1');
  } catch {
    // stockage refusé : la voix reste active
  }
}

// Le son du planner se mêle à celui des autres applis au lieu de leur prendre la main
// (Audio Session API de Safari ; ignoré ailleurs). Il suit alors le bouton silencieux.
export function mixWithOtherAudio() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'ambient') navigator.audioSession.type = 'ambient';
  } catch {
    // type refusé : on garde celui du navigateur
  }
}

export const MAX_SPEECH = 200; // même limite que api/tts.js
export const speechUrl = (text) => `/api/tts?t=${encodeURIComponent(String(text).trim().slice(0, MAX_SPEECH))}`;

// Un seul lecteur pour toute la partie : sur l'iPhone, un lecteur qui a joué une fois après
// un toucher peut rejouer ensuite sans toucher (les réponses arrivent sans geste)
let player = null;
const getPlayer = () => {
  if (!player) player = new Audio();
  return player;
};

// À appeler dans le toucher qui lance ou reprend la partie : débloque le lecteur
export function primeVoice() {
  mixWithOtherAudio();
  const p = getPlayer();
  if (!p.paused) return;
  p.src = silenceUrl();
  p.play().catch(() => {});
}

// Fichiers déjà reçus (texte → adresse locale) : la réponse se charge pendant l'extrait
const loaded = new Map();
const KEEP = 12;

export function preloadSpeech(text) {
  const key = String(text).trim();
  if (!loaded.has(key)) {
    const job = fetch(speechUrl(key), { signal: AbortSignal.timeout?.(10000) })
      .then((r) => {
        if (!r.ok) throw new Error(`voix : refus ${r.status}`);
        return r.blob();
      })
      .then((blob) => URL.createObjectURL(blob));
    job.catch(() => loaded.delete(key));
    loaded.set(key, job);
    while (loaded.size > KEEP) {
      const [oldest, old] = loaded.entries().next().value;
      loaded.delete(oldest);
      old.then((url) => URL.revokeObjectURL(url)).catch(() => {});
    }
  }
  return loaded.get(key);
}

let interrupt = null; // termine la phrase en cours quand une autre la remplace

// Dit text ; se résout avec true si la phrase a été jouée jusqu'au bout, false sinon.
// onStart() : la voix a commencé à parler.
export async function say(text, { onStart } = {}) {
  mixWithOtherAudio();
  let url;
  try {
    url = await preloadSpeech(text);
  } catch {
    return false;
  }
  const p = getPlayer();
  interrupt?.();
  return new Promise((resolve) => {
    let started = false;
    let timer = null;
    const onPlaying = () => {
      if (started) return;
      started = true;
      onStart?.();
    };
    const finish = (ok) => {
      if (interrupt !== stop) return;
      interrupt = null;
      clearTimeout(timer);
      p.removeEventListener('playing', onPlaying);
      p.removeEventListener('ended', onEnded);
      p.removeEventListener('error', onError);
      resolve(ok);
    };
    const onEnded = () => finish(true);
    const onError = () => finish(false);
    const stop = () => finish(false);
    interrupt = stop;
    p.addEventListener('playing', onPlaying);
    p.addEventListener('ended', onEnded);
    p.addEventListener('error', onError);
    timer = setTimeout(() => finish(started), 15000); // fin jamais signalée
    p.src = url;
    p.play().catch(() => finish(false));
  });
}

// Coupe la voix (pause, fin de partie)
export function stopVoice() {
  interrupt?.();
  if (player && !player.paused) player.pause();
}

// ── Silence (déblocage du lecteur) ───────────────────────────────
let silenceSrc = null;

function silenceUrl() {
  if (silenceSrc) return silenceSrc;
  const rate = 8000;
  const n = Math.round(rate * 0.1);
  const view = new DataView(new ArrayBuffer(44 + n * 2)); // échantillons à zéro
  const text = (at, str) => [...str].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + n * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, n * 2, true);
  silenceSrc = URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
  return silenceSrc;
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
