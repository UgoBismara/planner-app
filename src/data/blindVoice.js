// La voix qui donne les réponses (synthèse vocale du navigateur) et l'écran gardé allumé.
// La partie elle-même est menée par le serveur (blindConductor.js, api/blindtest.js).

// ── Voix ─────────────────────────────────────────────────────────
export const VOICE_KEY = 'blindtest_voice'; // voix choisie sur cet appareil (pas synchronisée)
export const VOICE_OFF_KEY = 'blindtest_voice_off'; // '1' : réponses sans voix sur cet appareil
let voice = null; // voix retenue, recalculée quand la liste ou le choix change

// Voix « gadget » d'Apple (Bulles, Grand-mère…) et voix Eloquence, peu naturelles
const NOVELTY =
  /\b(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Grandma|Grandpa|Eddy|Flo|Reed|Rocko|Sandy|Shelley|Bonnes nouvelles|Mauvaises nouvelles|Grand-mère|Grand-père|Bulles|Cloches|Orgue|Murmure)\b/i;

export const isFrench = (v) => /^fr([-_]|$)/i.test(v?.lang ?? '');

// Plus la note est haute, plus la voix est naturelle : voix « premium » et « améliorées »
// d'Apple (à télécharger dans les réglages de l'iPhone), voix « Natural » de Microsoft
// Edge, voix Google de Chrome ; en France d'abord
export function voiceScore(v) {
  if (!isFrench(v)) return -100;
  const name = v.name ?? '';
  let s = /^fr[-_]fr/i.test(v.lang) ? 4 : 2;
  if (/premium/i.test(name)) s += 7;
  else if (/natural|neural|naturel/i.test(name)) s += 7;
  else if (/enhanced|am[ée]lior[ée]e?/i.test(name)) s += 5;
  else if (/google/i.test(name)) s += 3;
  if (NOVELTY.test(name)) s -= 20;
  if (v.localService) s += 1; // marche sans réseau, sans délai
  return s;
}

export const frenchVoices = (voices) =>
  voices.filter(isFrench).sort((a, b) => voiceScore(b) - voiceScore(a) || a.name.localeCompare(b.name));

export const readVoicePref = () => {
  try {
    return window.localStorage.getItem(VOICE_KEY) || null;
  } catch {
    return null;
  }
};

export function saveVoicePref(uri) {
  try {
    if (uri) window.localStorage.setItem(VOICE_KEY, uri);
    else window.localStorage.removeItem(VOICE_KEY);
  } catch {
    // stockage refusé : la meilleure voix reste choisie toute seule
  }
  if (uri) failed.delete(uri); // choisie à la main : on lui redonne sa chance
  voice = null;
}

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

// Le son du planner se mêle à celui des autres applis au lieu de leur prendre la main :
// sans ça, sur l'iPhone, la voix peut couper Spotify, qui ne repart plus de l'arrière-plan
// (Audio Session API de Safari ; ignoré ailleurs)
export function mixWithOtherAudio() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'ambient') navigator.audioSession.type = 'ambient';
  } catch {
    // type refusé : on garde celui du navigateur
  }
}

export function listVoices() {
  return window.speechSynthesis ? frenchVoices(window.speechSynthesis.getVoices()) : [];
}

// Voix qui n'ont rien dit sur cet appareil (listées mais pas installées, par exemple) :
// on n'y revient plus jusqu'au prochain chargement
const failed = new Set();

function pickVoice() {
  const list = listVoices().filter((v) => !failed.has(v.voiceURI));
  const pref = readVoicePref();
  voice = (pref && list.find((v) => v.voiceURI === pref)) || list[0] || null;
  return voice;
}

if (typeof window !== 'undefined' && window.speechSynthesis?.addEventListener) {
  window.speechSynthesis.addEventListener('voiceschanged', () => {
    voice = null;
  });
}

const START_MS = 3000; // une voix muette au-delà : on passe à la voix française du système

// Dit text, puis se résout avec true si la voix a démarré, false sinon. Sur l'iPhone, la
// première phrase doit partir d'un toucher : appeler speak() directement dans le clic.
// onStart() : la voix a commencé à parler.
export function speak(text, { onStart } = {}) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') {
      resolve(false);
      return;
    }
    mixWithOtherAudio();
    if (synth.speaking || synth.pending) synth.cancel(); // une réponse en retard ne chevauche pas la suivante

    // v null : pas de voix imposée, le système prend sa voix française
    const attempt = (v, last) => {
      let done = false;
      let started = false;
      const timers = [];
      const finish = (ok) => {
        if (done) return;
        done = true;
        timers.forEach(clearTimeout);
        resolve(ok);
      };
      const retry = () => {
        if (done) return;
        done = true;
        timers.forEach(clearTimeout);
        failed.add(v.voiceURI);
        voice = null;
        synth.cancel();
        attempt(null, true);
      };
      const u = new SpeechSynthesisUtterance(text);
      u.lang = v?.lang ?? 'fr-FR';
      if (v) u.voice = v;
      u.rate = 1;
      u.onstart = () => {
        started = true;
        onStart?.();
      };
      u.onend = () => finish(true);
      u.onerror = () => (started || last ? finish(started) : retry());
      if (!last) timers.push(setTimeout(() => !started && retry(), START_MS));
      // Safari oublie parfois de signaler la fin d'une phrase
      timers.push(setTimeout(() => finish(started), START_MS + 2500 + text.length * 110));
      synth.speak(u);
    };

    const v = voice ?? pickVoice();
    attempt(v, !v);
  });
}

// Attend que la voix ait fini (la phrase « C'est parti ! » du départ), au plus maxMs
export async function speechIdle(maxMs = 4000) {
  const until = Date.now() + maxMs;
  while (window.speechSynthesis?.speaking && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

// ── Test du son ──────────────────────────────────────────────────
// Un bip joué comme un son ordinaire (élément audio), pour distinguer « le planner ne
// sort aucun son » de « seule la voix ne passe pas »
let beepSrc = null;

function beepUrl() {
  if (beepSrc) return beepSrc;
  const rate = 22050;
  const n = Math.round(rate * 0.35);
  const view = new DataView(new ArrayBuffer(44 + n * 2));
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
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, i / 400, (n - i) / 400);
    view.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 880 * i) / rate) * 0.5 * fade * 32767), true);
  }
  beepSrc = URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
  return beepSrc;
}

// true si le navigateur a accepté de jouer le bip (à appeler dans un toucher)
export async function playBeep() {
  mixWithOtherAudio();
  try {
    await new Audio(beepUrl()).play();
    return true;
  } catch {
    return false;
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
