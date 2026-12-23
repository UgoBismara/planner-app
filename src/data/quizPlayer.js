// Quiz de course : fabrication de la piste et lecture.
//
// La voix est demandée phrase par phrase au serveur du planner (api/tts.js, voix de Google
// Traduction, gardée en cache par Vercel), remontée à son plus fort sans saturer, puis
// assemblée avec les sons et les silences en un seul MP3 (quizAudio.js).
//
// La piste est jouée par un seul lecteur, en mode « lecture » (Audio Session API de Safari) :
// elle continue écran verrouillé et ignore le bouton silencieux de l'iPhone. Spotify
// s'arrête pendant le quiz. Les boutons des écouteurs et de l'écran verrouillé passent par
// la Media Session : « suivant » (deux appuis) marque la bonne réponse, « précédent »
// (trois appuis) fait réécouter la question.
import { assemble, cleanClip, gainSteps, positionAt, silence, timelineOf, withGain } from './quizAudio.js';
import { SOUNDS_BASE64 } from './quizSounds.js';
import { planTrack, speechOf } from './quiz.js';
import { speechUrl } from './blindVoice.js';

const CONCURRENCY = 5;
const RETRY_MS = [700, 2000];
const FETCH_TIMEOUT_MS = 12000;
const CACHE_MAX = 400;

const userError = (message) => Object.assign(new Error(message), { userMessage: message });

// ── Sons ─────────────────────────────────────────────────────────
let sounds = null;
function soundClips() {
  if (!sounds) {
    sounds = new Map(
      Object.entries(SOUNDS_BASE64).map(([name, b64]) => [name, cleanClip(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))]),
    );
  }
  return sounds;
}

// ── Voix ─────────────────────────────────────────────────────────
// Crête d'un MP3 une fois décodé (1 = pleine échelle), ou null si le navigateur ne sait pas
let decoder = null;
async function peakOf(data) {
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Offline) return null;
  try {
    decoder ??= new Offline(1, 1, 44100);
    const buffer = await new Promise((resolve, reject) => {
      // Copie : le décodage s'approprie les octets. Ancien Safari : rappels seulement.
      decoder.decodeAudioData(data.slice().buffer, resolve, reject)?.catch?.(() => {});
    });
    let peak = 0;
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
    }
    return peak;
  } catch {
    return null;
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Une phrase, avec deux nouvelles tentatives. Pas liée à une préparation : abandonnée, celle-ci
// va au bout et reste en mémoire pour la suivante.
async function fetchClip(text) {
  let lastError = null;
  for (let attempt = 0; attempt <= RETRY_MS.length; attempt++) {
    if (attempt) await wait(RETRY_MS[attempt - 1]);
    try {
      const res = await fetch(speechUrl(text), { signal: AbortSignal.timeout?.(FETCH_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`voix : refus ${res.status}`);
      if (!/^audio\//.test(res.headers.get('content-type') ?? '')) throw new Error('voix : pas un son');
      const clip = cleanClip(new Uint8Array(await res.arrayBuffer()));
      const peak = await peakOf(clip.data);
      return { data: withGain(clip.data, gainSteps(peak)), frames: clip.frames };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

// Phrases déjà prêtes (texte → promesse) : une partie reprise ou suivante ne les redemande pas
const clips = new Map();
function getClip(text) {
  if (!clips.has(text)) {
    const job = fetchClip(text);
    job.catch(() => clips.delete(text));
    clips.set(text, job);
    while (clips.size > CACHE_MAX) clips.delete(clips.keys().next().value);
  }
  return clips.get(text);
}

async function eachLimited(list, limit, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (next < list.length) {
      const item = list[next++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

const aborted = (signal) => signal.reason ?? new DOMException('Annulé', 'AbortError');

// La piste des questions from à to - 1 (par défaut jusqu'à la fin ; opening : voir planTrack).
// onProgress(prêtes, total). signal abandonne la préparation (les phrases en route finissent
// d'arriver, pour la suivante). Renvoie { url, timeline, seconds, bytes, gameAt, from, to }.
export async function buildTrack(game, from = 0, { to = game.items.length, opening, onProgress, signal } = {}) {
  const steps = planTrack(game, from, { to, opening });
  const texts = speechOf(steps);
  const ready = new Map();
  const failed = [];
  let done = 0;
  onProgress?.(0, texts.length);
  await eachLimited(texts, CONCURRENCY, async (text) => {
    if (signal?.aborted) throw aborted(signal);
    try {
      ready.set(text, await getClip(text));
    } catch {
      failed.push(text);
    }
    if (!signal?.aborted) onProgress?.(++done, texts.length);
  });
  if (signal?.aborted) throw aborted(signal);
  if (failed.length) {
    throw userError(
      `La voix n’a pas pu être préparée (${failed.length} phrase${failed.length > 1 ? 's' : ''} sur ${texts.length}). ` +
        'Vérifie la connexion, puis réessaie : ce qui est déjà prêt est gardé.',
    );
  }
  const { chunks, marks, seconds } = assemble(steps, ready, soundClips());
  const blob = new Blob(chunks, { type: 'audio/mpeg' });
  return {
    url: URL.createObjectURL(blob),
    timeline: timelineOf(marks, seconds),
    seconds,
    bytes: blob.size,
    gameAt: game.at,
    from,
    to: Math.min(to, game.items.length),
  };
}

// ── Lecteur ──────────────────────────────────────────────────────
const ARTWORK = [
  { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
  { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
];
const MEDIA_ACTIONS = ['play', 'pause', 'nexttrack', 'previoustrack', 'seekbackward', 'seekforward', 'stop'];
const REPLAY_LEAD_S = 0.3;

// Mode « lecture » de Safari : continue écran verrouillé, ignore le bouton silencieux
function playbackSession() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch {
    // type refusé : on garde celui du navigateur
  }
}

class QuizPlayer {
  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.track = null;
    this.beeper = null;
    this.primeUrl = null;
  }

  // À appeler dans le toucher qui lance ou reprend : l'iPhone ne joue un son qu'après un
  // geste, puis le même lecteur peut rejouer sans geste
  prime() {
    playbackSession();
    if (this.audio.paused && !this.track) {
      this.primeUrl ??= URL.createObjectURL(new Blob([silence(10)], { type: 'audio/mpeg' }));
      this.audio.src = this.primeUrl;
      this.audio.play().catch(() => {});
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx && !this.beeper) this.beeper = new Ctx();
      this.beeper?.resume?.().catch(() => {});
    } catch {
      this.beeper = null;
    }
  }

  load(track) {
    this.unload();
    this.track = track;
    this.audio.src = track.url;
    this.audio.load();
  }

  unload() {
    if (this.track) {
      this.audio.pause();
      URL.revokeObjectURL(this.track.url);
      this.track = null;
      this.audio.removeAttribute('src');
      this.audio.load();
    }
  }

  play() {
    playbackSession();
    return this.audio.play();
  }

  pause() {
    this.audio.pause();
  }

  get time() {
    return this.audio.currentTime;
  }

  position() {
    return this.track ? positionAt(this.track.timeline, this.audio.currentTime) : null;
  }

  // Réécouter la question en cours (depuis son énoncé)
  replay() {
    const pos = this.position();
    if (!pos?.current) return;
    this.audio.currentTime = Math.max(0, (pos.current.text ?? pos.current.start) - REPLAY_LEAD_S);
    if (this.audio.paused) this.audio.play().catch(() => {});
  }

  // Petit signal sonore quand une réponse est marquée (au mieux : l'iPhone peut le taire
  // écran verrouillé)
  beep(on = true) {
    const ctx = this.beeper;
    if (!ctx || ctx.state !== 'running') return;
    try {
      const t0 = ctx.currentTime + 0.01;
      const notes = on ? [880, 1318.5] : [440];
      notes.forEach((freq, k) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        const start = t0 + k * 0.09;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.25, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.18);
      });
    } catch {
      // pas de signal : la réponse est marquée quand même
    }
  }

  // Boutons des écouteurs et de l'écran verrouillé
  bindControls({ onPlay, onPause, onMark, onReplay }) {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const handlers = {
      play: onPlay,
      pause: onPause,
      nexttrack: onMark,
      previoustrack: onReplay,
      seekbackward: null,
      seekforward: null,
      stop: onPause,
    };
    for (const action of MEDIA_ACTIONS) {
      try {
        ms.setActionHandler(action, handlers[action] ?? null);
      } catch {
        // action inconnue de ce navigateur
      }
    }
  }

  unbindControls() {
    const ms = navigator.mediaSession;
    if (!ms) return;
    for (const action of MEDIA_ACTIONS) {
      try {
        ms.setActionHandler(action, null);
      } catch {
        // rien à faire
      }
    }
  }

  // Ce qu'affichent l'écran verrouillé et le centre de contrôle
  describe({ title, artist }) {
    const ms = navigator.mediaSession;
    if (!ms || typeof window.MediaMetadata !== 'function') return;
    try {
      ms.metadata = new window.MediaMetadata({ title, artist, album: 'Planner', artwork: ARTWORK });
    } catch {
      // rien à afficher
    }
  }

  release() {
    this.unbindControls();
    try {
      if (navigator.mediaSession) navigator.mediaSession.metadata = null;
    } catch {
      // rien à faire
    }
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'auto';
    } catch {
      // rien à faire
    }
  }
}

let player = null;
export function getQuizPlayer() {
  if (!player) player = new QuizPlayer();
  return player;
}
