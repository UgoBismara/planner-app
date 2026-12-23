// Vérifie le quiz de course avant de le livrer : banque de questions (lisible par la voix),
// calcul mental (chaque réponse recalculée à partir de l'énoncé affiché), tirage (nouveautés,
// rattrapages, familles, thèmes), piste audio (trames MP3, silences, gain, minutage), score,
// progression et niveau.
// Usage : npm run check:quiz
import {
  ENDLESS,
  ENDLESS_FIRST,
  ENDLESS_MAX,
  ENDLESS_STEP,
  FAMILY_CAP,
  LAST_SAY,
  LEVEL_MIN_ASKED,
  OUTRO_TEXT,
  RECALL_SAY,
  RESUME_SAY,
  SPOKEN_TIP_SESSIONS,
  bestSession,
  cultureSkill,
  dayKey,
  daysBetween,
  drawCulture,
  emptyQuiz,
  estimateMinutes,
  extendGame,
  finishQuiz,
  introText,
  isMarked,
  itemView,
  levelWeights,
  newGame,
  normalizeQuiz,
  planTrack,
  resultLine,
  scoreLine,
  segmentEnd,
  speechOf,
  summaryLine,
  tallyQuiz,
  toggleMark,
  withLog,
} from '../src/data/quiz.js';
import { BANK, BANK_BY_ID, THEMES, THEME_IDS } from '../src/data/quizBank/index.js';
import { CALC_LEVELS, CALC_TYPES, TIP_TIMES, drawCalc, levelLabel, showNumber } from '../src/data/quizCalc.js';
import {
  FRAME_MS,
  REFERENCE,
  TICKS,
  assemble,
  cleanClip,
  framesFor,
  gainSteps,
  parseHeader,
  positionAt,
  silence,
  timelineOf,
  withGain,
} from '../src/data/quizAudio.js';
import { SOUNDS_BASE64 } from '../src/data/quizSounds.js';
import { MAX_TEXT } from '../api/tts.js';
import { MAX_SPEECH } from '../src/data/blindVoice.js';

const errors = [];
const check = (cond, message) => {
  if (!cond) errors.push(message);
};

// Hasard reproductible
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Banque de questions ──────────────────────────────────────────
check(MAX_SPEECH === MAX_TEXT && MAX_TEXT === 200, 'voix : la limite de longueur est la même partout (200)');
{
  const ids = new Set();
  const texts = new Set();
  for (const q of BANK) {
    const where = `question ${q.id}`;
    check(!ids.has(q.id), `${where} : identifiant en double`);
    ids.add(q.id);
    check(THEME_IDS.includes(q.theme), `${where} : thème inconnu ${q.theme}`);
    check([1, 2, 3].includes(q.level), `${where} : niveau ${q.level}`);
    check(typeof q.q === 'string' && q.q.trim().endsWith('?'), `${where} : la question finit par un point d’interrogation`);
    check(typeof q.a === 'string' && q.a.trim().length > 0, `${where} : réponse vide`);
    check(!texts.has(q.q), `${where} : même énoncé qu’une autre question`);
    texts.add(q.q);
    for (const [field, text] of [['question', q.q], ['réponse dite', q.sa ?? q.a], ['anecdote', q.info]]) {
      if (text === undefined) continue;
      check(text.length <= MAX_TEXT, `${where} : ${field} trop longue pour la voix (${text.length})`);
      check(!text.includes("'"), `${where} : ${field} avec une apostrophe droite (’ attendue)`);
      check(!/[%°]/.test(text), `${where} : ${field} avec un symbole mal lu par la voix`);
      check(!/\d \d{3}\b/.test(text), `${where} : ${field} avec un nombre coupé par une espace (mal lu)`);
      check(!/\s[?!:;]/.test(text.replace(/ [?!:;]/g, '')), `${where} : ${field} avec une espace mal placée`);
    }
    check(!q.info || q.info.trim().endsWith('.') || q.info.trim().endsWith('»'), `${where} : l’anecdote finit par un point`);
  }
  for (const t of THEMES) {
    const n = BANK.filter((q) => q.theme === t.id).length;
    check(n >= 40, `thème ${t.label} : seulement ${n} questions`);
    check(t.say.length <= MAX_TEXT && t.say.endsWith('.'), `thème ${t.label} : annonce`);
  }
  check(BANK.length >= 700, `banque : ${BANK.length} questions, il en faut au moins 700`);
  for (const fam of ['capitale', 'livre', 'tableau', 'film', 'oeuvre']) {
    check(BANK.filter((q) => q.family === fam).length >= 20, `famille ${fam} : trop peu de questions`);
  }
  check(BANK_BY_ID.get('cap-australie')?.q === 'Quelle est la capitale de l’Australie ?', 'capitales : énoncé fabriqué');
  check(BANK_BY_ID.get('livre-candide')?.q === 'Qui a écrit le conte « Candide » ?', 'livres : énoncé fabriqué');
  check(BANK_BY_ID.get('oeuvre-bolero')?.q === 'Qui a composé le Boléro ?', 'musique : énoncé fabriqué');
  check(BANK_BY_ID.get('s1')?.sa === 'H, 2, O' && BANK_BY_ID.get('s1')?.a === 'H₂O', 'réponse dite différente de la réponse écrite');
}

// ── Calcul mental ────────────────────────────────────────────────
// Recalcule la réponse à partir de l'énoncé affiché, indépendamment du générateur
const SUP = { '⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9 };
const FRAC = { '¾': [3, 4], '⅔': [2, 3], '⅗': [3, 5], '⅖': [2, 5], '⅘': [4, 5], '⅝': [5, 8], '⅜': [3, 8], '7/10': [7, 10], '⅚': [5, 6] };
const num = (s) => Number(String(s).replace(/\u202f/g, ''));
function evaluate(q) {
  const N = '([\\d\\u202f]+)';
  let m;
  if ((m = q.match(new RegExp(`^${N} ([+−×÷]) ${N}$`)))) {
    const [a, op, b] = [num(m[1]), m[2], num(m[3])];
    return op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : a / b;
  }
  if ((m = q.match(new RegExp(`^${N} × ${N} ([+−]) ${N}$`)))) return num(m[1]) * num(m[2]) + (m[3] === '+' ? 1 : -1) * num(m[4]);
  if ((m = q.match(new RegExp(`^${N}²$`)))) return num(m[1]) ** 2;
  if ((m = q.match(new RegExp(`^${N}³$`)))) return num(m[1]) ** 3;
  if ((m = q.match(/^2([⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/))) return 2 ** Number([...m[1]].map((c) => SUP[c]).join(''));
  if ((m = q.match(new RegExp(`^${N} % de ${N}$`)))) return (num(m[1]) * num(m[2])) / 100;
  if ((m = q.match(new RegExp(`^${N} ([+−]) ${N} %$`)))) return num(m[1]) * (1 + ((m[2] === '+' ? 1 : -1) * num(m[3])) / 100);
  if ((m = q.match(new RegExp(`^(\\S+) de ${N}$`))) && FRAC[m[1]]) return (num(m[2]) * FRAC[m[1]][0]) / FRAC[m[1]][1];
  if ((m = q.match(new RegExp(`^Double de ${N}$`)))) return 2 * num(m[1]);
  if ((m = q.match(new RegExp(`^Moitié de ${N}$`)))) return num(m[1]) / 2;
  if ((m = q.match(new RegExp(`^${N} \\+ \\? = 100$`)))) return 100 - num(m[1]);
  return NaN;
}
{
  const rand = seeded(7);
  for (const [type, make] of Object.entries(CALC_TYPES)) {
    for (let k = 0; k < 200; k++) {
      const c = make(rand);
      const where = `calcul ${type} « ${c.q} »`;
      check(Number.isInteger(c.a) && c.a >= 0, `${where} : réponse ${c.a} non entière ou négative`);
      check(Math.abs(evaluate(c.q) - c.a) < 1e-9, `${where} : réponse ${c.a}, l’énoncé donne ${evaluate(c.q)}`);
      check(typeof c.say === 'string' && c.say.length > 0 && c.say.length <= MAX_TEXT, `${where} : énoncé dit`);
      check(!/[×÷−%²³]/.test(c.say), `${where} : symbole dans l’énoncé dit « ${c.say} »`);
      check(c.think > 0 && c.think <= 20, `${where} : temps de réflexion ${c.think}`);
      if (c.tip) {
        check(c.tip.length <= MAX_TEXT, `${where} : astuce trop longue (${c.tip.length})`);
        check(typeof c.tipKey === 'string', `${where} : astuce sans clé`);
        check(!c.tip.includes("'"), `${where} : astuce avec une apostrophe droite`);
      }
      if (['mul11a', 'mul11b', 'sq5', 'near100'].includes(type)) check(c.tip.endsWith(`${c.a}.`), `${where} : l’astuce mène à la réponse`);
      if (type === 'square' || type === 'sq50' || type === 'sq99') {
        const [x, y, z] = c.tip.match(/(\d+) fois (\d+), plus (\d+) au carré/).slice(1).map(Number);
        check(x * y + z * z === c.a, `${where} : astuce du carré fausse`);
      }
    }
  }
  check(CALC_LEVELS.length === 10, 'calcul : dix niveaux');
  for (const [k, lv] of CALC_LEVELS.entries()) {
    for (const type of Object.keys(lv.types)) check(CALC_TYPES[type], `niveau ${k + 1} : type inconnu ${type}`);
  }
  // Une partie : calculs tous différents, chaque astuce une fois, rien au-delà de 3 fois dite
  const avgThink = [];
  for (let level = 1; level <= 10; level++) {
    const items = drawCalc(level, 20, seeded(level), {});
    check(items.length === 20, `niveau ${level} : 20 calculs tirés`);
    check(new Set(items.map((c) => c.q)).size === items.length, `niveau ${level} : calcul en double`);
    const tipKeys = items.filter((c) => c.tip).map((c) => c.tipKey);
    check(new Set(tipKeys).size === tipKeys.length, `niveau ${level} : une astuce dite deux fois dans la partie`);
    check(items.every((c) => c.kind === 'calc' && c.sayA === String(c.a)), `niveau ${level} : forme des calculs`);
    avgThink.push(items.reduce((s, c) => s + c.think, 0) / items.length);
    const heard = Object.fromEntries(tipKeys.map((t) => [t, TIP_TIMES]));
    const again = drawCalc(level, 20, seeded(level), heard);
    check(again.every((c) => !c.tip || !heard[c.tipKey]), `niveau ${level} : astuce redite après ${TIP_TIMES} fois`);
  }
  check(avgThink[9] > avgThink[0] * 2, 'calcul : les niveaux hauts laissent plus de temps');
  check(levelLabel(99) === CALC_LEVELS[9].label && levelLabel(0) === CALC_LEVELS[0].label, 'calcul : niveau borné');
  check(showNumber(12544) === '12\u202f544', 'calcul : nombre affiché à la française');
}

// ── Tirage des questions de culture ──────────────────────────────
const TODAY = '2026-12-23';
const noProgress = () => emptyQuiz().progress;
{
  check(daysBetween('2026-12-21', TODAY) === 2 && dayKey(new Date(2026, 0, 5)) === '2026-01-05', 'dates');
  const items = drawCulture({ count: 20, progress: noProgress(), today: TODAY, rand: seeded(1) });
  check(items.length === 20, 'culture : 20 questions tirées');
  check(new Set(items.map((i) => i.id)).size === 20, 'culture : question en double');
  const qs = items.map((i) => BANK_BY_ID.get(i.id));
  const fam = {};
  qs.forEach((q) => q.family && (fam[q.family] = (fam[q.family] ?? 0) + 1));
  check(Object.values(fam).every((n) => n <= FAMILY_CAP), 'culture : trop de questions d’une même famille');
  check(qs.every((q, k) => k === 0 || q.theme !== qs[k - 1].theme), 'culture : deux questions du même thème à la suite');
  check(new Set(qs.map((q) => q.theme)).size === THEMES.length, 'culture : tous les thèmes passent en 20 questions');

  // Thèmes écartés
  const only = drawCulture({ count: 12, progress: noProgress(), today: TODAY, off: THEME_IDS.filter((t) => t !== 'myth' && t !== 'sport'), rand: seeded(2) });
  check(only.every((i) => ['myth', 'sport'].includes(BANK_BY_ID.get(i.id).theme)), 'culture : thème écarté tiré');
  const none = drawCulture({ count: 5, progress: noProgress(), today: TODAY, off: [...THEME_IDS], rand: seeded(2) });
  check(none.length === 5, 'culture : tous les thèmes écartés, on joue avec tous');

  // Rattrapages : dus après 2 jours, 20 % au plus, répartis, marqués
  const progress = noProgress();
  const missedIds = BANK.slice(0, 12).map((q) => q.id);
  missedIds.forEach((id, k) => {
    progress.missed[id] = k < 8 ? '2026-12-10' : '2026-12-22';
    progress.seen[id] = progress.missed[id];
  });
  const withRecall = drawCulture({ count: 20, progress, today: TODAY, rand: seeded(3) });
  const recalls = withRecall.filter((i) => i.recall);
  check(recalls.length === 4, `culture : 4 rattrapages attendus sur 20, ${recalls.length} tirés`);
  check(recalls.every((i) => progress.missed[i.id] === '2026-12-10'), 'culture : rattrapage tiré avant 2 jours');
  check(withRecall.slice(0, 2).every((i) => !i.recall), 'culture : rattrapages répartis, pas tous au début');
  check(withRecall.filter((i) => !i.recall).every((i) => !progress.missed[i.id]), 'culture : question ratée tirée hors rattrapage');

  // Les questions jamais posées passent avant les acquises
  const knownAll = noProgress();
  BANK.filter((q) => q.theme === 'myth').forEach((q, k) => {
    if (k >= 3) {
      knownAll.known[q.id] = '2026-12-01';
      knownAll.seen[q.id] = '2026-12-01';
    }
  });
  const mythOnly = drawCulture({ count: 6, progress: knownAll, today: TODAY, off: THEME_IDS.filter((t) => t !== 'myth'), rand: seeded(4) });
  const fresh = mythOnly.filter((i) => !knownAll.known[i.id]);
  check(fresh.length === 3 && mythOnly.slice(0, 3).every((i) => !knownAll.known[i.id]), 'culture : les questions nouvelles d’abord');
  check(mythOnly.length === 6, 'culture : une fois les nouvelles épuisées, les acquises reviennent');

  // La difficulté suit la réussite
  const hardShare = (skill) => {
    let hard = 0;
    for (let s = 0; s < 30; s++) {
      drawCulture({ count: 20, progress: noProgress(), today: TODAY, skill, rand: seeded(100 + s) }).forEach((i) => {
        if (BANK_BY_ID.get(i.id).level === 3) hard++;
      });
    }
    return hard;
  };
  check(hardShare(0.9) > hardShare(0.3) * 1.8, 'culture : plus de questions difficiles quand on réussit');
  check(levelWeights(null).reduce((a, b) => a + b, 0) === 1, 'culture : poids des niveaux');
  check(cultureSkill([{ cultureAsked: 10, cultureFound: 9 }]) === null, 'culture : réussite inconnue sous 20 réponses');
  check(cultureSkill([{ cultureAsked: 30, cultureFound: 15 }]) === 0.5, 'culture : réussite récente');
}

// ── Partie, voix et piste ────────────────────────────────────────
{
  const data = normalizeQuiz({ settings: { mode: 'mix', count: 10, level: 5, pace: 'normal' } });
  const game = newGame(data, { rand: seeded(5), now: new Date('2026-12-23T08:00:00Z') });
  check(game.items.length === 10, 'partie : 10 questions');
  check(game.items.every((it, k) => it.kind === (k % 2 === 0 ? 'culture' : 'calc')), 'partie : culture et calcul en alternance');
  check(game.spokenTip === true && game.level === 5 && game.reached === 0, 'partie : réglages repris');
  const calcGame = newGame(normalizeQuiz({ settings: { mode: 'calc', count: 20, level: 2 } }), { rand: seeded(6) });
  check(calcGame.items.length === 20 && calcGame.items.every((i) => i.kind === 'calc'), 'partie : tout en calcul');
  const cultGame = newGame(normalizeQuiz({ settings: { mode: 'culture', count: 40 } }), { rand: seeded(6) });
  check(cultGame.items.length === 40 && cultGame.items.every((i) => i.kind === 'culture'), 'partie : tout en culture');
  const veteran = normalizeQuiz({ sessions: Array.from({ length: SPOKEN_TIP_SESSIONS }, (_, k) => ({ id: `s${k}`, at: 'x' })) });
  check(newGame(veteran, { rand: seeded(1) }).spokenTip === false, 'partie : le rappel du double appui s’arrête');
  check(introText(game).includes('appuie deux fois') && introText(game).length <= MAX_TEXT, 'voix : introduction');
  check(introText(calcGame).includes('niveau 2'), 'voix : niveau annoncé en calcul');

  const steps = planTrack(game);
  const say = speechOf(steps);
  check(say.every((t) => t.length <= MAX_TEXT), 'voix : phrase trop longue dans la piste');
  check(new Set(say).size === say.length, 'voix : phrases sans doublon');
  check(steps[0].sound === 'start' && steps.at(-1).sound === 'end' && say.includes(OUTRO_TEXT), 'piste : début et fin');
  check(say.includes(LAST_SAY) && !say.includes('Question 10.'), 'piste : la dernière question est annoncée');
  for (let i = 0; i < game.items.length; i++) {
    const order = steps.filter((s) => s.i === i && s.mark).map((s) => s.mark).join(',');
    check(order === 'q,text,think,a', `piste : repères de la question ${i + 1} (${order})`);
  }
  const resumed = planTrack(game, 4);
  check(resumed[2].say === RESUME_SAY && resumed.find((s) => s.mark === 'q').i === 4 && !resumed.some((s) => s.mark && s.i < 4), 'piste : reprise');
  check(resumed.some((s) => s.say === 'Question 5.'), 'piste : reprise, numéro de la question dit');
  const recallGame = { ...game, items: [{ kind: 'culture', id: 'g1', recall: true }] };
  check(planTrack(recallGame).some((s) => s.say === RECALL_SAY), 'piste : rattrapage annoncé');
  const gone = { ...game, items: [{ kind: 'culture', id: 'n’existe-plus' }, game.items[1]] };
  check(itemView(gone.items[0]) === null && planTrack(gone).filter((s) => s.mark === 'q').length === 1, 'piste : question retirée de la banque ignorée');
  const v = itemView(game.items[1], 'calm');
  check(v.thinkMs === Math.round(game.items[1].think * 1.4 * 1000), 'piste : temps de réflexion tranquille');
  check(itemView({ kind: 'culture', id: 's1' }).sayA === 'H, 2, O', 'piste : réponse dite');

  // ── Trames MP3 ──
  const sounds = new Map(Object.entries(SOUNDS_BASE64).map(([k, b64]) => [k, cleanClip(Buffer.from(b64, 'base64'))]));
  for (const [name, s] of sounds) {
    const h = parseHeader(s.data, 0);
    check(h && h.version === REFERENCE.version && h.sampleRate === REFERENCE.sampleRate && h.mono, `son ${name} : format de la voix`);
    check(s.data.length === s.frames * h.length, `son ${name} : trames entières`);
  }
  const sil = silence(framesFor(1000));
  check(framesFor(1000) === 42 && sil.length === 42 * 192, 'silence : 42 trames de 192 octets pour une seconde');
  check(cleanClip(sil).frames === 42, 'silence : trames reconnues');
  check(Math.abs(FRAME_MS - 24) < 1e-9, 'trame de 24 ms');

  // Un MP3 avec étiquette ID3, trame Xing et octets parasites : seules les trames de son restent
  const tick = sounds.get('tick');
  const id3 = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5]);
  const xing = Buffer.from(silence(1));
  xing.write('Xing', 4 + 9, 'latin1');
  const junk = Buffer.from([0, 1, 2]);
  const dirty = cleanClip(Buffer.concat([id3, xing, Buffer.from(tick.data), junk, Buffer.from(silence(2))]));
  check(dirty.frames === tick.frames + 2, `MP3 : étiquettes retirées (${dirty.frames} trames)`);
  let refused = false;
  try {
    const stereo = Buffer.from(silence(1));
    stereo[3] = 0x04; // stéréo
    cleanClip(stereo);
  } catch {
    refused = true;
  }
  check(refused, 'MP3 : un autre format est refusé (impossible à coller)');

  // Gain : seul le gain global des trames qui ont du son change, borné à 255
  const reveal = sounds.get('reveal');
  const louder = withGain(reveal.data, 4);
  check(louder.length === reveal.data.length, 'gain : même taille');
  const gainAt = (b, frame) => {
    const i = frame * 192;
    const bits = (i + 4) * 8 + 30;
    let v = 0;
    for (let k = 0; k < 8; k++) v = (v << 1) | ((b[(bits + k) >> 3] >> (7 - ((bits + k) & 7))) & 1);
    return v;
  };
  const p23 = (b, frame) => {
    const bits = (frame * 192 + 4) * 8 + 9;
    let v = 0;
    for (let k = 0; k < 12; k++) v = (v << 1) | ((b[(bits + k) >> 3] >> (7 - ((bits + k) & 7))) & 1);
    return v;
  };
  let changed = 0;
  let sameSilent = true;
  for (let f = 0; f < reveal.frames; f++) {
    if (p23(reveal.data, f) > 0) {
      if (gainAt(louder, f) === Math.min(255, gainAt(reveal.data, f) + 4)) changed++;
    } else if (gainAt(louder, f) !== gainAt(reveal.data, f)) sameSilent = false;
  }
  const withSound = Array.from({ length: reveal.frames }, (_, f) => p23(reveal.data, f) > 0).filter(Boolean).length;
  check(changed === withSound && withSound > 10, `gain : trames remontées (${changed}/${withSound})`);
  check(sameSilent, 'gain : trames muettes inchangées');
  const diff = louder.filter((b, k) => b !== reveal.data[k]).length;
  check(diff > 0 && diff <= withSound * 3, 'gain : seuls quelques octets par trame changent');
  check(withGain(reveal.data, 0).every((b, k) => b === reveal.data[k]), 'gain nul : copie identique');
  const maxed = withGain(reveal.data, 300);
  check(
    Array.from({ length: reveal.frames }, (_, f) => f).every((f) => p23(reveal.data, f) === 0 || gainAt(maxed, f) === 255),
    'gain : borné à 255',
  );
  check(cleanClip(maxed).frames === reveal.frames, 'gain : les trames restent lisibles');
    check(gainSteps(0.5) === 3 && gainSteps(1) === 0 && gainSteps(0.01) === 8 && gainSteps(null) === 0, 'gain : pas calculés depuis la crête');

  // Assemblage : durée exacte, repères, tic-tac
  const clips = new Map(say.map((t, k) => [t, { data: silence(10 + (k % 7)), frames: 10 + (k % 7) }]));
  const built = assemble(steps, clips, sounds);
  const totalBytes = built.chunks.reduce((s, c) => s + c.length, 0);
  check(Math.abs(built.seconds - (totalBytes / 192) * 0.024) < 1e-6, 'assemblage : durée = trames × 24 ms');
  const parsed = cleanClip(Buffer.concat(built.chunks.map((c) => Buffer.from(c))));
  check(parsed.frames === totalBytes / 192, 'assemblage : toutes les trames se suivent');
  const tl = timelineOf(built.marks, built.seconds);
  check(tl.items.length === game.items.length, 'minutage : une entrée par question');
  check(tl.items.every((it) => it.start < it.text && it.text < it.think && it.think < it.answer && it.answer < it.end), 'minutage : ordre des repères');
  const thinkS = tl.items[1].answer - tl.items[1].think;
  const expected = framesFor(v.thinkMs / 1.4 - TICKS * 1000) * 0.024 + TICKS * (tick.frames * 0.024 + framesFor(1000 - tick.frames * FRAME_MS) * 0.024);
  check(Math.abs(thinkS - expected) < 1e-6, `minutage : temps de réflexion (${thinkS.toFixed(3)} s)`);
  check(tl.endAt < built.seconds, 'minutage : la fin précède la phrase de clôture');

  const t2 = tl.items[2];
  const p = positionAt(tl, (t2.think + t2.answer) / 2);
  check(p.current.i === 2 && p.phase === 'think' && p.answered.i === 1, 'position : réflexion de la question 3, réponse 2 donnée');
  check(positionAt(tl, t2.answer + 0.01).answered.i === 2 && positionAt(tl, t2.answer + 0.01).phase === 'answer', 'position : réponse en cours');
  check(positionAt(tl, 0).current === null && positionAt(tl, 0).answered === null, 'position : introduction');
  check(positionAt(tl, tl.endAt + 1).ended && positionAt(tl, tl.endAt + 1).current === null, 'position : fin');
  check(positionAt(tl, t2.text + 0.01).phase === 'question', 'position : énoncé');
}

// ── Score, progression, niveau ───────────────────────────────────
{
  const data = normalizeQuiz({ settings: { mode: 'mix', count: 20, level: 5 } });
  let game = newGame(data, { rand: seeded(9), now: new Date('2026-12-23T08:00:00Z') });
  game = { ...game, reached: 10 };
  [0, 1, 3, 5, 7, 9, 11].forEach((i) => {
    game = toggleMark(game, i, true);
  });
  check(isMarked(game, 3) && !isMarked(game, 2), 'score : marques');
  check(!isMarked(toggleMark(game, 3), 3), 'score : démarquer');
  const tally = tallyQuiz(game);
  check(tally.asked === 10 && tally.found === 6, `score : 6 sur 10 (la question 12, jamais entendue, ne compte pas) ${JSON.stringify(tally)}`);
  check(tally.calcAsked === 5 && tally.calcFound === 5 && tally.cultureFound === 1, 'score : par côté');
  check(scoreLine(tally) === '6 bonnes réponses sur 10' && scoreLine({ found: 1, asked: 3 }) === '1 bonne réponse sur 3', 'score : phrase');

  const before = { ...data, game, progress: { ...data.progress, known: { [game.items[2].id]: '2026-11-01' }, missed: { [game.items[0].id]: '2026-12-01' } } };
  const { data: after, result } = finishQuiz(before, { now: new Date('2026-12-23T09:00:00Z') });
  check(after.game === null && after.sessions.length === 1 && after.sessions[0].asked === 10, 'fin : partie enregistrée');
  const c0 = game.items[0].id;
  const c2 = game.items[2].id;
  check(after.progress.known[c0] === '2026-12-23' && !after.progress.missed[c0], 'fin : rattrapage réussi, question acquise');
  check(after.progress.missed[c2] === '2026-12-23' && !after.progress.known[c2], 'fin : question acquise ratée, à rattraper');
  check(game.items.slice(10).every((it) => it.kind !== 'culture' || !after.progress.seen[it.id]), 'fin : question jamais entendue pas comptée vue');
  check(result.learned === 1, `fin : une nouvelle question acquise (${result.learned})`);
  check(after.settings.level === 6 && result.levelChange === 1, 'niveau : 5 sur 5 en calcul fait monter');
  const tipsHeard = game.items.slice(0, 10).filter((it) => it.tipKey).length;
  check(Object.values(after.progress.tips).reduce((a, b) => a + b, 0) === tipsHeard, 'fin : astuces comptées');
  check(after.sessions[0].items.length === 10 && 'q' in after.sessions[0].items[1] && 'id' in after.sessions[0].items[0], 'fin : détail gardé');
  check(resultLine(result).includes('niveau 6 débloqué'), 'fin : message de niveau');

  // Descente, et pas de mouvement sous 5 calculs
  const low = { ...data, settings: { ...data.settings, level: 5 }, game: { ...game, marks: {}, reached: 8 } };
  check(finishQuiz(low).data.settings.level === 5, `niveau : moins de ${LEVEL_MIN_ASKED} calculs, il ne bouge pas`);
  const lowMore = { ...low, game: { ...low.game, reached: 10 } };
  check(finishQuiz(lowMore).data.settings.level === 4, 'niveau : moins de 50 % fait descendre');
  const floor = { ...lowMore, settings: { ...lowMore.settings, level: 1 } };
  check(finishQuiz(floor).data.settings.level === 1, 'niveau : jamais sous 1');

  // Record : battre sa meilleure partie du même mode (10 questions au moins)
  const old = [{ id: 'a', at: 'a', mode: 'mix', asked: 10, found: 4 }];
  const rec = finishQuiz({ ...data, sessions: old, game: { ...game, reached: 10 } });
  check(rec.result.record === true, 'record : battu');
  check(finishQuiz({ ...data, game: { ...game, reached: 10 } }).result.record === false, 'record : pas à la première partie');
  check(bestSession(old, 'culture') === null, 'record : par mode');

  const many = { ...data, sessions: Array.from({ length: 40 }, (_, k) => ({ id: `s${k}`, at: `s${k}`, mode: 'mix', asked: 1, found: 0 })), game };
  check(finishQuiz(many).data.sessions.length === 40, 'historique : 40 parties au plus');
  check(withLog({ log: Array.from({ length: 20 }, (_, k) => k) }, 'x').log.length === 20, 'journal : borné');
  check(summaryLine(after).startsWith('Niveau 6 en calcul'), 'résumé : mode mixte');
  check(summaryLine(emptyQuiz()) === null, 'résumé : rien avant la première partie');
}

// ── Partie illimitée : par tranches, sans doublon ─────────────────
{
  const data = normalizeQuiz({ settings: { mode: 'mix', count: ENDLESS, level: 3 } });
  check(data.settings.count === ENDLESS && estimateMinutes(data.settings) === null, 'illimité : réglage gardé, pas de durée');
  let g = newGame(data, { rand: seeded(21) });
  check(g.endless && g.items.length === ENDLESS_FIRST, 'illimité : première tranche courte');
  check(introText(g).includes('sans fin') && introText(g).length <= MAX_TEXT, 'illimité : annoncé');
  check(segmentEnd(g, 0) === ENDLESS_FIRST && segmentEnd(g, 10, { first: false }) === 10 + ENDLESS_STEP, 'illimité : tranches');
  check(segmentEnd(g, ENDLESS_MAX - 5, { first: false }) === ENDLESS_MAX, 'illimité : tranches bornées');
  for (let k = 0; k < 6; k++) g = extendGame(data, g, ENDLESS_STEP, { rand: seeded(30 + k) });
  check(g.items.length === ENDLESS_FIRST + 6 * ENDLESS_STEP, `illimité : tranches ajoutées (${g.items.length})`);
  check(g.items.every((it, k) => it.kind === (k % 2 ? 'calc' : 'culture')), 'illimité : alternance gardée d’une tranche à l’autre');
  const cultureIds = g.items.filter((it) => it.kind === 'culture').map((it) => it.id);
  const calcQs = g.items.filter((it) => it.kind === 'calc').map((it) => it.q);
  const tipKeys = g.items.filter((it) => it.tipKey).map((it) => it.tipKey);
  check(new Set(cultureIds).size === cultureIds.length, 'illimité : aucune question de culture deux fois');
  check(new Set(calcQs).size === calcQs.length, 'illimité : aucun calcul deux fois');
  check(new Set(tipKeys).size === tipKeys.length, 'illimité : chaque astuce dite une fois');
  let big = g;
  for (let k = 0; k < 30; k++) big = extendGame(data, big, ENDLESS_STEP, { rand: seeded(60 + k) });
  check(big.items.length === ENDLESS_MAX && extendGame(data, big, ENDLESS_STEP) === big, `illimité : garde-fou à ${ENDLESS_MAX}`);
  check(extendGame(data, { ...g, endless: false }, 20) .items.length === g.items.length, 'partie normale : rien à ajouter');

  // Pistes des tranches
  const first = planTrack(g, 0, { to: segmentEnd(g, 0) });
  const marksOf = (steps) => steps.filter((x) => x.mark === 'q').map((x) => x.i);
  check(first[0].sound === 'start' && first.some((x) => x.say === introText(g)), 'tranche 1 : son et annonce de départ');
  check(marksOf(first).join() === '0,1,2,3,4,5,6,7,8,9' && !first.some((x) => x.mark === 'end'), 'tranche 1 : 10 questions, pas de fin annoncée');
  const middle = planTrack(g, 10, { to: 30, opening: 'none' });
  check(!middle.some((x) => 'sound' in x && x.sound !== 'reveal' && x.sound !== 'tick'), 'tranche suivante : ni son de départ ni de fin');
  check(!middle.some((x) => x.say === RESUME_SAY || x.say === OUTRO_TEXT || x.say === LAST_SAY), 'tranche suivante : enchaînée sans annonce');
  check(marksOf(middle).length === 20 && marksOf(middle)[0] === 10 && middle[0].gap > 0, 'tranche suivante : questions 11 à 30');
  check(middle.some((x) => x.say === 'Question 11.'), 'tranche suivante : numéros de la partie');
  const resumed = planTrack(g, 14, { to: segmentEnd(g, 14) });
  check(resumed.some((x) => x.say === RESUME_SAY) && marksOf(resumed).length === 10, 'illimité : reprise par une tranche courte');
  const last = planTrack(big, ENDLESS_MAX - 20, { to: ENDLESS_MAX, opening: 'none' });
  check(last.some((x) => x.mark === 'end') && last.some((x) => x.say === OUTRO_TEXT), 'illimité : fin annoncée au garde-fou');

  // Banque épuisée : la partie s'arrête sans doublon
  const myth = normalizeQuiz({ settings: { mode: 'culture', count: ENDLESS, off: THEME_IDS.filter((t) => t !== 'myth') } });
  let m = newGame(myth, { rand: seeded(5) });
  for (let k = 0; k < 10; k++) m = extendGame(myth, m, ENDLESS_STEP, { rand: seeded(70 + k) });
  const mythCount = BANK.filter((q) => q.theme === 'myth').length;
  check(m.items.length === mythCount && new Set(m.items.map((it) => it.id)).size === mythCount, `illimité : thème épuisé sans doublon (${m.items.length}/${mythCount})`);

  // Fin : seules les questions entendues comptent ; partie notée « sans fin »
  const played = { ...g, reached: 23, marks: { 0: true, 22: true, 40: true } };
  const { data: saved } = finishQuiz({ ...data, game: played });
  check(saved.sessions[0].endless === true && saved.sessions[0].asked === 23 && saved.sessions[0].found === 2, 'illimité : partie notée');
}

// ── Données relues ───────────────────────────────────────────────
{
  const n = normalizeQuiz({ settings: { mode: 'x', count: 7, pace: 'turbo', off: ['geo', 'inconnu'], level: 42 }, game: { items: [1, 2], reached: 9 }, sessions: [null, { id: 'a' }] });
  check(n.settings.mode === 'mix' && n.settings.count === 20 && n.settings.pace === 'normal', 'relecture : réglages invalides remplacés');
  check(n.settings.off.length === 1 && n.settings.level === 10, 'relecture : thèmes et niveau bornés');
  check(n.game.reached === 2 && n.sessions.length === 1, 'relecture : partie et historique');
  check(normalizeQuiz(null).game === null && normalizeQuiz({ game: { items: [] } }).game === null, 'relecture : rien d’illisible');
  const m1 = estimateMinutes({ mode: 'culture', count: 20, pace: 'normal', level: 4 });
  const m2 = estimateMinutes({ mode: 'culture', count: 40, pace: 'calm', level: 4 });
  check(m1 >= 5 && m1 <= 9 && m2 >= m1 * 2, `durée estimée (${m1} min, ${m2} min)`);
}

if (errors.length) {
  console.error(`✗ Quiz : ${errors.length} problème(s)`);
  for (const e of errors.slice(0, process.env.ALL ? Infinity : 60)) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`✓ Quiz : ${BANK.length} questions de culture, calcul mental sur 10 niveaux, tirage, piste audio, score et progression OK`);
