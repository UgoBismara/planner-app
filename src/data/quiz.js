// Quiz de course : des questions à l'oreille en courant, culture générale et calcul mental.
//
// Une partie est une liste de questions tirée d'avance, puis jouée comme une seule piste
// audio (quizAudio.js, quizPlayer.js) : annonce, question, temps de réflexion avec tic-tac,
// réponse. On marque ses bonnes réponses en courant (deux appuis sur l'écouteur, ou le bouton
// Trouvé) et on corrige à la fin.
//
// Ce qui rend le jeu vivant d'une partie à l'autre :
//  - culture : les questions jamais posées passent d'abord, par thème à tour de rôle ; une
//    question ratée revient en « rattrapage » deux jours plus tard au moins ; une question
//    trouvée est « acquise » et ne revient que bien plus tard ; la difficulté suit la réussite ;
//  - calcul : dix niveaux ; 80 % de réussite font monter d'un niveau, moins de 50 % descendre.
// Logique pure, vérifiée par npm run check:quiz. La voix et la lecture sont dans
// quizPlayer.js, l'écran dans components/Quiz.
import { BANK, BANK_BY_ID, THEME_IDS, themeOf } from './quizBank/index.js';
import { clampLevel, drawCalc, levelLabel, MAX_LEVEL, MIN_LEVEL, showNumber, TIP_TIMES } from './quizCalc.js';

export const QUIZ_KEY = 'planner_quiz';
export const MODES = { mix: 'Les deux', culture: 'Culture', calc: 'Calcul' };
export const ENDLESS = 0; // nombre de questions « illimité »
export const COUNTS = [10, 20, 40, ENDLESS];
// Partie illimitée : jouée par tranches, la suivante préparée pendant que la précédente passe
export const ENDLESS_FIRST = 10; // première tranche courte : la partie démarre vite
export const ENDLESS_STEP = 20;
export const ENDLESS_MAX = 300; // garde-fou (plus d'une heure et demie)
export const PACES = { quick: { label: 'Rapide', factor: 0.75 }, normal: { label: 'Normal', factor: 1 }, calm: { label: 'Tranquille', factor: 1.4 } };
export const CULTURE_THINK_S = 6; // temps de réflexion d'une question de culture, au rythme normal
const SESSIONS_MAX = 40;
const LOG_MAX = 20;
export const RECALL_SHARE = 0.2; // part de rattrapages dans les questions de culture
export const RECALL_AFTER_DAYS = 2;
const KNOWN_BACK_DAYS = 120; // une question acquise peut revenir après ce délai
export const FAMILY_CAP = 2; // questions d'une même famille (capitales…) par partie
export const LEVEL_UP_RATE = 0.8;
export const LEVEL_DOWN_RATE = 0.5;
export const LEVEL_MIN_ASKED = 5; // calculs entendus pour que le niveau bouge
export const RECORD_MIN_ASKED = 10;
const SKILL_WINDOW = 60; // réponses de culture récentes qui donnent la réussite
export const SPOKEN_TIP_SESSIONS = 3; // l'intro rappelle le double appui les premières parties

export const emptyQuiz = () => ({
  settings: { mode: 'mix', count: 20, pace: 'normal', off: [], level: 4 }, // off : thèmes écartés
  game: null, // partie en cours : { at, mode, level, pace, endless, items, marks, reached, finished, log }
  sessions: [], // parties notées, la plus récente d'abord
  progress: { seen: {}, known: {}, missed: {}, tips: {} }, // id → jour ; tips : astuce → fois dite
});

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function normalizeQuiz(raw) {
  const base = emptyQuiz();
  if (!isObj(raw)) return base;
  const s = isObj(raw.settings) ? raw.settings : {};
  const p = isObj(raw.progress) ? raw.progress : {};
  const out = {
    settings: {
      mode: MODES[s.mode] ? s.mode : base.settings.mode,
      count: COUNTS.includes(s.count) ? s.count : base.settings.count,
      pace: PACES[s.pace] ? s.pace : base.settings.pace,
      off: Array.isArray(s.off) ? s.off.filter((t) => THEME_IDS.includes(t)) : [],
      level: clampLevel(s.level),
    },
    game: null,
    sessions: Array.isArray(raw.sessions) ? raw.sessions.filter(isObj) : [],
    progress: {
      seen: isObj(p.seen) ? p.seen : {},
      known: isObj(p.known) ? p.known : {},
      missed: isObj(p.missed) ? p.missed : {},
      tips: isObj(p.tips) ? p.tips : {},
    },
  };
  const g = raw.game;
  if (isObj(g) && Array.isArray(g.items) && g.items.length) {
    out.game = {
      ...g,
      mode: MODES[g.mode] ? g.mode : 'mix',
      pace: PACES[g.pace] ? g.pace : 'normal',
      marks: isObj(g.marks) ? g.marks : {},
      reached: Math.min(g.items.length, Math.max(0, Number.isInteger(g.reached) ? g.reached : 0)),
      finished: Boolean(g.finished),
      log: Array.isArray(g.log) ? g.log : [],
    };
  }
  return out;
}

// ── Dates (jour local, « 2026-12-23 ») ───────────────────────────
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);

// ── Tirage ───────────────────────────────────────────────────────
export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Réussite récente en culture (null si trop peu de réponses)
export function cultureSkill(sessions) {
  let asked = 0;
  let found = 0;
  for (const s of sessions) {
    asked += s.cultureAsked ?? 0;
    found += s.cultureFound ?? 0;
    if (asked >= SKILL_WINDOW) break;
  }
  return asked >= 20 ? found / asked : null;
}

// Part des questions faciles, moyennes et difficiles selon la réussite
export function levelWeights(skill) {
  if (skill === null) return [0.35, 0.45, 0.2];
  if (skill < 0.45) return [0.5, 0.4, 0.1];
  if (skill < 0.7) return [0.3, 0.5, 0.2];
  return [0.15, 0.45, 0.4];
}

function weightedLevel(weights, rand) {
  let x = rand();
  for (let k = 0; k < weights.length; k++) {
    x -= weights[k];
    if (x < 0) return k + 1;
  }
  return weights.length;
}

// Rang d'une question pour le tirage (plus petit = prioritaire, null = écartée) :
// 0 jamais posée ; 1 acquise il y a longtemps ; 2 acquise depuis un mois ; 3 acquise récemment ;
// 4 ratée, pas encore l'heure du rattrapage
function freshness(q, progress, today) {
  const known = progress.known[q.id];
  const missed = progress.missed[q.id];
  if (!progress.seen[q.id] && !known && !missed) return 0;
  if (known) {
    const age = daysBetween(known, today);
    return age >= KNOWN_BACK_DAYS ? 1 : age >= 30 ? 2 : 3;
  }
  return 4;
}

// count questions de culture : rattrapages dus d'abord (20 %), puis les plus fraîches, un thème
// après l'autre, la difficulté tirée selon la réussite, deux questions au plus par famille.
// exclude : identifiants déjà dans la partie (partie illimitée, tranche suivante)
export function drawCulture({ count, progress, today, off = [], skill = null, rand = Math.random, bank = BANK, exclude = null }) {
  if (count <= 0) return [];
  let themes = THEME_IDS.filter((t) => !off.includes(t));
  if (!themes.length) themes = [...THEME_IDS];
  const pool = bank.filter((q) => themes.includes(q.theme) && !exclude?.has(q.id));
  const used = new Set();
  const families = new Map();
  const take = (q) => {
    used.add(q.id);
    if (q.family) families.set(q.family, (families.get(q.family) ?? 0) + 1);
  };
  const familyOk = (q) => !q.family || (families.get(q.family) ?? 0) < FAMILY_CAP;

  // Rattrapages : les plus anciens d'abord
  const recallMax = Math.round(count * RECALL_SHARE);
  const recalls = pool
    .filter((q) => progress.missed[q.id] && daysBetween(progress.missed[q.id], today) >= RECALL_AFTER_DAYS)
    .sort((a, b) => (progress.missed[a.id] < progress.missed[b.id] ? -1 : progress.missed[a.id] > progress.missed[b.id] ? 1 : 0))
    .filter(familyOk)
    .slice(0, recallMax);
  recalls.forEach(take);

  // Questions fraîches, par thème
  const weights = levelWeights(skill);
  const byTheme = new Map(themes.map((t) => [t, []]));
  for (const q of shuffle(pool, rand)) {
    if (used.has(q.id)) continue;
    const rank = freshness(q, progress, today);
    byTheme.get(q.theme).push({ q, rank });
  }
  const order = shuffle(themes, rand);
  const fresh = [];
  let idle = 0;
  for (let k = 0; fresh.length < count - recalls.length && idle < order.length; k++) {
    const list = byTheme.get(order[k % order.length]).filter((c) => !used.has(c.q.id) && familyOk(c.q));
    if (!list.length) {
      idle++;
      continue;
    }
    idle = 0;
    const best = Math.min(...list.map((c) => c.rank));
    const tier = list.filter((c) => c.rank === best);
    const wanted = weightedLevel(weights, rand);
    // Le niveau tiré, sinon le plus proche
    const pickFrom = [0, 1, -1, 2, -2].map((d) => tier.filter((c) => c.q.level === wanted + d)).find((l) => l.length) ?? tier;
    const choice = pickFrom[0].q;
    take(choice);
    fresh.push(choice);
  }

  // Les rattrapages répartis dans la partie
  const out = fresh.map((q) => ({ kind: 'culture', id: q.id }));
  const n = recalls.length;
  recalls.forEach((q, k) => {
    const at = Math.min(out.length, Math.round(((k + 1) * (out.length + n)) / (n + 1)) - 1);
    out.splice(Math.max(0, at), 0, { kind: 'culture', id: q.id, recall: true });
  });
  return out.slice(0, count);
}

// count questions qui suivent les items déjà tirés (aucun au départ). En mélange, culture et
// calcul alternent selon la place dans la partie : culture aux places paires.
function drawItems(data, { mode, level, count, items = [], rand, now }) {
  const start = items.length;
  const isCalc = (k) => mode === 'calc' || (mode === 'mix' && k % 2 === 1);
  let calcCount = 0;
  for (let k = start; k < start + count; k++) if (isCalc(k)) calcCount++;
  const ids = new Set(items.filter((it) => it.kind === 'culture').map((it) => it.id));
  const culture = drawCulture({
    count: count - calcCount,
    progress: data.progress,
    today: dayKey(now),
    off: data.settings.off,
    skill: cultureSkill(data.sessions),
    rand,
    exclude: ids,
  });
  // Ni un calcul déjà posé, ni une astuce déjà dite dans la partie
  const asked = new Set(items.filter((it) => it.kind === 'calc').map((it) => it.q));
  const tips = { ...data.progress.tips };
  items.forEach((it) => {
    if (it.tipKey) tips[it.tipKey] = TIP_TIMES;
  });
  const calc = drawCalc(level, calcCount + asked.size, rand, tips)
    .filter((c) => !asked.has(c.q))
    .slice(0, calcCount);
  const out = [];
  let c = 0;
  let u = 0;
  for (let k = start; k < start + count; k++) {
    const next = isCalc(k) ? calc[c++] : culture[u++];
    if (!next) break; // plus rien à tirer : la partie s'arrête là
    out.push(next);
  }
  return out;
}

// Une partie toute prête : culture, calcul, ou les deux en alternance. Illimitée : sa première
// tranche, la suite vient avec extendGame.
export function newGame(data, { rand = Math.random, now = new Date() } = {}) {
  const { mode, count, pace, level } = data.settings;
  const endless = count === ENDLESS;
  return {
    at: now.toISOString(),
    mode,
    level,
    pace,
    endless,
    spokenTip: data.sessions.length < SPOKEN_TIP_SESSIONS,
    items: drawItems(data, { mode, level, count: endless ? ENDLESS_FIRST : count, rand, now }),
    marks: {},
    reached: 0,
    finished: false,
    log: [],
  };
}

// Partie illimitée : tire count questions de plus (sans doublon dans la partie, ENDLESS_MAX
// au plus en tout)
export function extendGame(data, game, count, { rand = Math.random, now = new Date() } = {}) {
  const n = Math.min(count, ENDLESS_MAX - game.items.length);
  if (!game.endless || n <= 0) return game;
  const more = drawItems(data, { mode: game.mode, level: game.level, count: n, items: game.items, rand, now });
  return more.length ? { ...game, items: [...game.items, ...more] } : game;
}

// La tranche de questions à jouer à partir de from : toute la fin d'une partie normale ; en
// illimitée, ENDLESS_FIRST questions pour la tranche qui lance la lecture, ENDLESS_STEP pour
// celles qui s'enchaînent
export function segmentEnd(game, from, { first = true } = {}) {
  if (!game.endless) return game.items.length;
  return Math.min(ENDLESS_MAX, from + (first ? ENDLESS_FIRST : ENDLESS_STEP));
}

// ── Ce que dit la voix ───────────────────────────────────────────
const CALC_SAY = 'Calcul mental.';

// Une question prête à afficher et à dire, ou null si elle n'existe plus dans la banque
export function itemView(item, pace = 'normal') {
  const factor = PACES[pace]?.factor ?? 1;
  if (item?.kind === 'calc') {
    return {
      kind: 'calc',
      label: 'Calcul mental',
      themeSay: CALC_SAY,
      q: item.q,
      a: showNumber(item.a),
      sayQ: item.say,
      sayA: item.sayA ?? String(item.a),
      extra: item.tip ?? null,
      thinkMs: Math.round(item.think * factor * 1000),
      recall: false,
    };
  }
  const q = BANK_BY_ID.get(item?.id);
  if (!q) return null;
  const theme = themeOf(q.theme);
  return {
    kind: 'culture',
    label: theme.label,
    themeSay: theme.say,
    q: q.q,
    a: q.a,
    sayQ: q.q,
    sayA: q.sa ?? q.a,
    extra: q.info ?? null,
    thinkMs: Math.round(CULTURE_THINK_S * factor * 1000),
    recall: Boolean(item.recall),
    level: q.level,
  };
}

const MODE_SAY = { mix: ', culture générale et calcul mental', culture: ', culture générale', calc: ', calcul mental' };

export function introText(game) {
  const n = game.items.length;
  const what = game.mode === 'calc' ? `${MODE_SAY.calc}, niveau ${game.level}` : MODE_SAY[game.mode];
  const tip = game.spokenTip ? ' Quand tu as trouvé, appuie deux fois sur ton écouteur.' : '';
  if (game.endless) return `Quiz de course sans fin${what}. Tu t’arrêtes quand tu veux. C’est parti !${tip}`;
  return `Quiz de course : ${n} question${n > 1 ? 's' : ''}${what}. C’est parti !${tip}`;
}
export const OUTRO_TEXT = 'Fin du quiz ! Tes réponses t’attendent dans le planner.';
export const LAST_SAY = 'Dernière question.';
export const RECALL_SAY = 'Rattrapage.';
export const questionSay = (i) => `Question ${i + 1}.`;
// Sans numéro : « Question 4. » suit aussitôt
export const RESUME_SAY = 'On reprend là où tu t’étais arrêté.';

// La partie décrite pour quizAudio.assemble : les questions from à to - 1. opening : 'intro'
// (début de partie), 'resume' (reprise) ou 'none' (tranche qui s'enchaîne, partie illimitée).
// La fin n'est annoncée que sur la dernière tranche.
export function planTrack(game, from = 0, { to = game.items.length, opening = from === 0 ? 'intro' : 'resume' } = {}) {
  const steps =
    opening === 'none'
      ? [{ gap: 300 }]
      : [{ sound: 'start' }, { gap: 250 }, { say: opening === 'intro' ? introText(game) : RESUME_SAY }, { gap: 900 }];
  const end = Math.min(to, game.items.length);
  const last = game.items.length - 1;
  for (let i = from; i < end; i++) {
    const v = itemView(game.items[i], game.pace);
    if (!v) continue;
    const lastOne = !game.endless && i === last;
    steps.push({ mark: 'q', i }, { say: lastOne ? LAST_SAY : questionSay(i) }, { gap: 200 });
    if (v.recall) steps.push({ say: RECALL_SAY }, { gap: 150 });
    steps.push({ say: v.themeSay }, { gap: 450 });
    steps.push({ mark: 'text', i }, { say: v.sayQ });
    steps.push({ mark: 'think', i }, { think: v.thinkMs });
    steps.push({ mark: 'a', i }, { sound: 'reveal' }, { gap: 150 }, { say: v.sayA });
    if (v.extra) steps.push({ gap: 500 }, { say: v.extra });
    steps.push({ gap: 2200 });
  }
  if (!game.endless || end >= ENDLESS_MAX) steps.push({ mark: 'end' }, { say: OUTRO_TEXT }, { gap: 400 }, { sound: 'end' });
  return steps;
}

// Phrases à faire dire par la voix (sans doublon)
export const speechOf = (steps) => [...new Set(steps.filter((s) => 'say' in s).map((s) => s.say))];

// Durée approximative d'une partie, en minutes (pour le choix avant de partir)
// Durée d'une partie en minutes (null en illimitée)
export function estimateMinutes({ mode, count, pace, level }) {
  if (count === ENDLESS) return null;
  const factor = PACES[pace]?.factor ?? 1;
  const culture = 13 + CULTURE_THINK_S * factor;
  const calc = 9 + (4 + clampLevel(level)) * factor;
  const per = mode === 'culture' ? culture : mode === 'calc' ? calc : (culture + calc) / 2;
  return Math.max(1, Math.round((count * per + 10) / 60));
}

// ── Score ────────────────────────────────────────────────────────
export const isMarked = (game, i) => Boolean(game.marks[String(i)]);

export function toggleMark(game, i, on = !isMarked(game, i)) {
  const marks = { ...game.marks };
  if (on) marks[String(i)] = true;
  else delete marks[String(i)];
  return { ...game, marks };
}

export function tallyQuiz(game) {
  const out = { asked: 0, found: 0, cultureAsked: 0, cultureFound: 0, calcAsked: 0, calcFound: 0 };
  game.items.slice(0, game.reached).forEach((item, i) => {
    const ok = isMarked(game, i);
    const side = item.kind === 'calc' ? 'calc' : 'culture';
    out.asked++;
    out[`${side}Asked`]++;
    if (ok) {
      out.found++;
      out[`${side}Found`]++;
    }
  });
  return out;
}

export const percent = (s) => (s.asked ? Math.round((100 * s.found) / s.asked) : 0);
// Accorde chaque mot : « 2 bonnes réponses », « 3 nouvelles questions »
const plural = (n, words) => `${n} ${n > 1 ? words.replace(/(\S+)/g, '$1s') : words}`;
export const scoreLine = ({ found, asked }) => `${plural(found, 'bonne réponse')} sur ${asked}`;

export function bestSession(sessions, mode) {
  return sessions
    .filter((s) => s.mode === mode && s.asked >= RECORD_MIN_ASKED)
    .reduce((best, s) => (!best || percent(s) > percent(best) ? s : best), null);
}

export const withLog = (game, entry) => ({ ...game, log: [...(game.log ?? []), entry].slice(-LOG_MAX) });

// Enregistre la partie : progression des questions, astuces dites, niveau de calcul, historique.
// Renvoie { data, result } ; result décrit ce qui a changé, pour le message de fin.
export function finishQuiz(data, { now = new Date() } = {}) {
  const game = data.game;
  if (!game) return { data, result: null };
  const today = dayKey(now);
  const tally = tallyQuiz(game);
  const seen = { ...data.progress.seen };
  const known = { ...data.progress.known };
  const missed = { ...data.progress.missed };
  const tips = { ...data.progress.tips };
  let learned = 0;
  const items = [];
  game.items.slice(0, game.reached).forEach((item, i) => {
    const ok = isMarked(game, i);
    if (item.kind === 'calc') {
      if (item.tipKey) tips[item.tipKey] = (tips[item.tipKey] ?? 0) + 1;
      items.push({ q: item.q, a: item.a, ok });
      return;
    }
    seen[item.id] = today;
    if (ok) {
      if (!known[item.id]) learned++;
      known[item.id] = today;
      delete missed[item.id];
    } else {
      missed[item.id] = today;
      delete known[item.id];
    }
    items.push({ id: item.id, ok });
  });

  let level = data.settings.level;
  let levelChange = 0;
  if (tally.calcAsked >= LEVEL_MIN_ASKED) {
    const rate = tally.calcFound / tally.calcAsked;
    if (rate >= LEVEL_UP_RATE && level < MAX_LEVEL) levelChange = 1;
    else if (rate < LEVEL_DOWN_RATE && level > MIN_LEVEL) levelChange = -1;
    level += levelChange;
  }

  const at = now.toISOString();
  const session = { id: at, at, mode: game.mode, level: game.level, ...(game.endless ? { endless: true } : {}), ...tally, items };
  const previousBest = bestSession(data.sessions, game.mode);
  const record = Boolean(previousBest) && tally.asked >= RECORD_MIN_ASKED && percent(tally) > percent(previousBest);
  return {
    data: {
      ...data,
      settings: { ...data.settings, level },
      game: null,
      sessions: [session, ...data.sessions].slice(0, SESSIONS_MAX),
      progress: { seen, known, missed, tips },
    },
    result: { session, record, levelChange, level, learned },
  };
}

// ── Phrases de l'écran ───────────────────────────────────────────
export const knownCount = (progress) => Object.keys(progress.known).filter((id) => BANK_BY_ID.has(id)).length;

// Une seule phrase pour situer où on en est
export function summaryLine(data) {
  if (!data.sessions.length) return null;
  const { mode, level } = data.settings;
  const known = knownCount(data.progress);
  if (mode === 'calc') return `Calcul mental : niveau ${level}, ${levelLabel(level).toLowerCase()}.`;
  if (mode === 'culture') return `${plural(known, 'question')} de culture acquise${known > 1 ? 's' : ''} sur ${BANK.length}.`;
  return `Niveau ${level} en calcul, ${plural(known, 'question')} de culture acquise${known > 1 ? 's' : ''}.`;
}

export function resultLine(result) {
  const parts = [`${scoreLine(result.session)}.`];
  if (result.record) parts.push('Ta meilleure partie !');
  if (result.levelChange > 0) parts.push(`Calcul mental : niveau ${result.level} débloqué.`);
  if (result.levelChange < 0) parts.push(`Calcul mental : retour au niveau ${result.level}, pour souffler.`);
  if (result.learned > 0) parts.push(`${plural(result.learned, 'nouvelle question')} acquise${result.learned > 1 ? 's' : ''}.`);
  return parts.join(' ');
}
