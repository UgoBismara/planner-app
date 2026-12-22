// La voix qui donne les réponses (synthèse vocale du navigateur) et l'écran gardé allumé.
// La partie elle-même est menée par le serveur (blindConductor.js, api/blindtest.js).

// ── Voix ─────────────────────────────────────────────────────────
export const VOICE_KEY = 'blindtest_voice'; // voix choisie sur cet appareil (pas synchronisée)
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
  voice = null;
}

export function listVoices() {
  return window.speechSynthesis ? frenchVoices(window.speechSynthesis.getVoices()) : [];
}

function pickVoice() {
  const list = listVoices();
  const pref = readVoicePref();
  voice = (pref && list.find((v) => v.voiceURI === pref)) || list[0] || null;
  return voice;
}

if (typeof window !== 'undefined' && window.speechSynthesis?.addEventListener) {
  window.speechSynthesis.addEventListener('voiceschanged', () => {
    voice = null;
  });
}

// Dit text, puis se résout. Sur l'iPhone, la première phrase doit partir d'un toucher :
// appeler speak() directement dans le clic.
export function speak(text) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth) {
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
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    }
    u.rate = 1;
    u.onend = finish;
    u.onerror = finish;
    // Safari oublie parfois de signaler la fin d'une phrase
    timer = setTimeout(finish, 2500 + text.length * 110);
    if (synth.speaking || synth.pending) synth.cancel(); // une réponse en retard ne chevauche pas la suivante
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
