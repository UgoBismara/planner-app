// Quiz de course : assemblage de la partie en une seule piste MP3.
//
// Toute la partie (questions, temps de réflexion, tic-tac, réponses) est un seul fichier son,
// joué par un seul lecteur. Sur l'iPhone, une piste qui joue continue écran verrouillé, alors
// qu'une page qui enchaîne des sons s'endort : c'est ce qui permet de courir téléphone
// verrouillé.
//
// Les MP3 se mettent bout à bout trame par trame, sans rien décoder, s'ils ont le même format.
// La voix de Google Traduction (api/tts.js) est en MPEG-2 couche III, 24 kHz, mono, 64 kb/s,
// toutes trames identiques : les sons (quizSounds.js) et les silences sont fabriqués dans ce
// format. Une trame dure 576 échantillons, soit 24 ms : la position de chaque question dans
// la piste se calcule exactement en comptant les trames.
//
// La voix est aussi remontée sans rien réencoder, comme le fait mp3gain : chaque trame porte un
// « gain global » (pas de 1,5 dB), qu'il suffit d'augmenter.
// Logique pure (aucun accès au navigateur), vérifiée par npm run check:quiz.

const BITRATES = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], // MPEG-1 couche III
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], // MPEG-2 et 2.5 couche III
};
const RATES = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 2.5: [11025, 12000, 8000] };

// Format de la voix, auquel tout le reste se plie
export const REFERENCE = { version: 2, sampleRate: 24000, mono: true };
const SILENT_HEADER = [0xff, 0xf3, 0x84, 0xc4]; // MPEG-2, couche III, sans CRC, 64 kb/s, 24 kHz, mono

// En-tête de trame à l'octet i, ou null si ce n'en est pas un (seule la couche III est acceptée)
export function parseHeader(b, i) {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const v = (b[i + 1] >> 3) & 3;
  const layer = (b[i + 1] >> 1) & 3;
  if (v === 1 || layer !== 1) return null; // version réservée, ou pas la couche III
  const version = v === 3 ? 1 : v === 2 ? 2 : 2.5;
  const brIndex = (b[i + 2] >> 4) & 15;
  const srIndex = (b[i + 2] >> 2) & 3;
  if (brIndex === 0 || brIndex === 15 || srIndex === 3) return null;
  const bitrate = BITRATES[version === 1 ? 1 : 2][brIndex] * 1000;
  const sampleRate = RATES[version][srIndex];
  const padding = (b[i + 2] >> 1) & 1;
  const samples = version === 1 ? 1152 : 576;
  const length = Math.floor(((samples / 8) * bitrate) / sampleRate) + padding;
  return {
    version,
    sampleRate,
    bitrate,
    samples,
    length,
    mono: ((b[i + 3] >> 6) & 3) === 3,
    protected: (b[i + 1] & 1) === 0, // CRC de 2 octets après l'en-tête
  };
}

const sideInfoLength = (h) => (h.version === 1 ? (h.mono ? 17 : 32) : h.mono ? 9 : 17);
const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));

// Trame d'en-tête « Xing », « Info » ou « VBRI » : elle annonce la durée du fichier seul et
// fausserait celle de la piste entière ; elle ne contient pas de son
function isTagFrame(b, i, h) {
  const at = i + 4 + (h.protected ? 2 : 0) + sideInfoLength(h);
  const tag = ascii(b, at, 4);
  return tag === 'Xing' || tag === 'Info' || ascii(b, i + 36, 4) === 'VBRI';
}

function id3Length(b) {
  if (b.length < 10 || ascii(b, 0, 3) !== 'ID3') return 0;
  const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
  return 10 + size + (b[5] & 0x10 ? 10 : 0);
}

export const sameFormat = (h, f = REFERENCE) => h.version === f.version && h.sampleRate === f.sampleRate && h.mono === f.mono;

// Ne garde que les trames de son d'un MP3, au format de la voix. Renvoie { data, frames } :
// les trames mises bout à bout et leur nombre. Échoue si le fichier n'est pas dans ce format
// (impossible alors de le coller aux autres).
export function cleanClip(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const kept = [];
  let i = id3Length(b);
  let total = 0;
  while (i + 4 <= b.length) {
    const h = parseHeader(b, i);
    if (!h || i + h.length > b.length) {
      // Octets parasites : on cherche la trame suivante
      const next = b.indexOf(0xff, i + 1);
      if (next < 0) break;
      i = next;
      continue;
    }
    if (!sameFormat(h)) throw new Error(`format MP3 inattendu (${h.sampleRate} Hz, ${h.mono ? 'mono' : 'stéréo'})`);
    if (!(kept.length === 0 && isTagFrame(b, i, h))) {
      kept.push([i, h.length]);
      total += h.length;
    }
    i += h.length;
  }
  if (!kept.length) throw new Error('aucune trame MP3');
  const data = new Uint8Array(total);
  let at = 0;
  for (const [start, len] of kept) {
    data.set(b.subarray(start, start + len), at);
    at += len;
  }
  return { data, frames: kept.length };
}

export const FRAME_MS = (576 / REFERENCE.sampleRate) * 1000; // 24 ms
export const framesFor = (ms) => Math.max(0, Math.round(ms / FRAME_MS));

// Trames de silence : en-tête seul, tout le reste à zéro (aucun coefficient, donc aucun son).
// C'est ainsi que commence chaque fichier de la voix.
const silenceCache = new Map();
export function silence(frames) {
  if (!silenceCache.has(frames)) {
    const len = parseHeader(SILENT_HEADER, 0).length;
    const out = new Uint8Array(len * frames);
    for (let f = 0; f < frames; f++) out.set(SILENT_HEADER, f * len);
    silenceCache.set(frames, out);
  }
  return silenceCache.get(frames);
}

// ── Gain sans réencodage ─────────────────────────────────────────
// En MPEG-2 mono, les informations annexes font 9 octets : main_data_begin (8 bits),
// private_bits (1), puis pour l'unique granule : part2_3_length (12), big_values (9),
// global_gain (8)… Le gain global est donc aux bits 30 à 37 après l'en-tête.
function readBits(b, bit, n) {
  let v = 0;
  for (let k = 0; k < n; k++) v = (v << 1) | ((b[(bit + k) >> 3] >> (7 - ((bit + k) & 7))) & 1);
  return v;
}
function writeBits(b, bit, n, value) {
  for (let k = 0; k < n; k++) {
    const pos = bit + k;
    const mask = 1 << (7 - (pos & 7));
    if ((value >> (n - 1 - k)) & 1) b[pos >> 3] |= mask;
    else b[pos >> 3] &= ~mask;
  }
}

export const GAIN_STEP_DB = 1.5;

// Copie de data (trames au format de la voix) remontée de steps pas de 1,5 dB
export function withGain(data, steps) {
  const out = new Uint8Array(data);
  if (!steps) return out;
  let i = 0;
  while (i + 4 <= out.length) {
    const h = parseHeader(out, i);
    if (!h) break;
    if (!h.protected && h.version !== 1 && h.mono) {
      const side = (i + 4) * 8;
      if (readBits(out, side + 9, 12) > 0) {
        const gain = readBits(out, side + 30, 8);
        writeBits(out, side + 30, 8, Math.min(255, gain + steps));
      }
    }
    i += h.length;
  }
  return out;
}

// Pas de gain possible pour une crête donnée (amplitude décodée, 1 = pleine échelle), en
// gardant targetDb de marge ; borné à maxSteps
export function gainSteps(peak, { targetDb = -1, maxSteps = 8 } = {}) {
  if (!(peak > 0)) return 0;
  const room = targetDb - 20 * Math.log10(peak);
  return Math.max(0, Math.min(maxSteps, Math.floor(room / GAIN_STEP_DB)));
}

// ── Assemblage ───────────────────────────────────────────────────
// steps : la partie décrite par planTrack (quiz.js) :
//   { say: texte }     la voix ; clips.get(texte) donne { data, frames }
//   { sound: nom }     un son ; sounds.get(nom) donne { data, frames }
//   { gap: ms }        un silence
//   { think: ms }      le temps de réflexion : silence, puis un tic par seconde sur les
//                      3 dernières secondes
//   { mark, i }        un repère sans durée (début de question, réponse, fin)
// Renvoie { chunks, marks, seconds } : les morceaux du fichier, l'heure de chaque repère (en
// secondes depuis le début) et la durée totale.
export const TICKS = 3;

export function assemble(steps, clips, sounds) {
  const chunks = [];
  const marks = [];
  let frames = 0;
  const push = (piece) => {
    chunks.push(piece.data);
    frames += piece.frames;
  };
  const gap = (ms) => {
    const n = framesFor(ms);
    if (n) push({ data: silence(n), frames: n });
  };
  for (const step of steps) {
    if ('say' in step) {
      const clip = clips.get(step.say);
      if (!clip) throw new Error(`voix manquante : ${step.say}`);
      push(clip);
    } else if ('sound' in step) {
      const s = sounds.get(step.sound);
      if (!s) throw new Error(`son manquant : ${step.sound}`);
      push(s);
    } else if ('gap' in step) {
      gap(step.gap);
    } else if ('think' in step) {
      const tick = sounds.get('tick');
      const ticks = tick ? Math.min(TICKS, Math.floor(step.think / 1000)) : 0;
      gap(step.think - ticks * 1000);
      for (let k = 0; k < ticks; k++) {
        push(tick);
        gap(1000 - tick.frames * FRAME_MS);
      }
    } else if ('mark' in step) {
      marks.push({ mark: step.mark, i: step.i ?? null, at: (frames * FRAME_MS) / 1000 });
    }
  }
  return { chunks, marks, seconds: (frames * FRAME_MS) / 1000 };
}

// Repères d'une piste → minutage de chaque question : [{ i, start, text, think, answer, end }]
// (start : annonce « Question 4 », text : énoncé, think : temps de réflexion, answer : son
// de la réponse, end : question suivante ou fin)
const MARK_FIELDS = { q: 'start', text: 'text', think: 'think', a: 'answer' };

export function timelineOf(marks, seconds) {
  const items = new Map();
  let endAt = seconds;
  for (const m of marks) {
    if (m.mark === 'end') {
      endAt = m.at;
      continue;
    }
    if (m.i === null || !MARK_FIELDS[m.mark]) continue;
    const item = items.get(m.i) ?? { i: m.i, start: null, text: null, think: null, answer: null, end: null };
    item[MARK_FIELDS[m.mark]] = m.at;
    items.set(m.i, item);
  }
  const list = [...items.values()].sort((a, b) => a.start - b.start);
  list.forEach((item, k) => {
    item.end = k + 1 < list.length ? list[k + 1].start : endAt;
  });
  return { items: list, endAt, seconds };
}

// Où en est la piste à l'instant t : la question en cours (ou null avant la première), sa
// phase ('question', 'think', 'answer'), et la dernière question dont la réponse a commencé
// (celle qu'un « trouvé » marque)
export function positionAt(timeline, t) {
  let current = null;
  let answered = null;
  for (const item of timeline.items) {
    if (item.start <= t) current = item;
    if (item.answer !== null && item.answer <= t) answered = item;
  }
  if (t >= timeline.endAt) current = null;
  let phase = null;
  if (current) phase = t >= current.answer ? 'answer' : t >= current.think ? 'think' : 'question';
  return { current, phase, answered, ended: t >= timeline.endAt };
}
