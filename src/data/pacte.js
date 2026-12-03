// Onglet « Pacte » : quelques engagements de santé tenus chaque jour (zéro alcool,
// bien manger, bouger, bien dormir…), qu'on scelle le soir.
//
// Idées clés :
// - Un pilier « zéro » (alcool, grignotage…) est tenu tant qu'on ne déclare pas d'écart.
//   Le jour même, il reste « en cours » jusqu'à ce qu'on le confirme.
// - Un écart laisse une fissure dans la tapisserie. REPAIR_DAYS jours tenus ensuite la
//   changent en or (kintsugi) : on répare au lieu de tout recommencer.
// - Le sport se coche tout seul quand une séance de la Semaine est cochée ✓.
// - Les soirées à risque (apéro, anniv, resto…) sont repérées dans la Semaine.
//
// Logique pure (pas de React), vérifiée par npm run check:pacte.
import { dateKey, parseDateKey, addDays, weekdayIndex } from './today.js';
import { eventTypeId, eventLabel } from './eventTypes.js';
import { plannerWeekKey } from './eventReminders.js';

export { dateKey, parseDateKey, addDays };

export const PACTE_KEY = 'planner_pacte';
export const MAX_PILLARS = 5;
export const REPAIR_DAYS = 3;
export const COMEBACK_DAYS = 7;
export const DEFAULT_SEAL_HOUR = 21;
export const INSIGHT_MIN_DAYS = 10;
export const MEAL_SLOTS = ['Matin', 'Midi', 'Soir'];
// Un verre standard (25 cl de bière, 12,5 cl de vin) : environ 100 kcal
export const KCAL_PER_DRINK = 100;
export const ALCOHOL_HELPLINE = { label: 'Alcool Info Service', phone: '0 980 980 930', tel: '0980980930', hours: '8 h – 2 h, 7 j/7, anonyme et gratuit' };

// ── Piliers proposés ─────────────────────────────────────────────
// kind : 'avoid' (tenu sauf écart), 'check' (fait / version mini), 'meals' (repas sains
// sur 3), 'count' (compteur, ex. verres d'eau).
export const PRESETS = [
  {
    preset: 'alcohol',
    kind: 'avoid',
    label: 'Zéro alcool',
    color: '#BF5AF2',
    minimum: 'Pas une goutte, même en soirée',
    question: 'Zéro alcool aujourd’hui ?',
    slipLabel: 'J’ai bu',
  },
  {
    preset: 'food',
    kind: 'meals',
    label: 'Bien manger',
    color: '#30D158',
    minimum: 'Des légumes ou des protéines, pas de fast-food',
    target: 2,
    goal: 3,
    question: 'Quels repas étaient sains ?',
  },
  {
    preset: 'move',
    kind: 'check',
    label: 'Bouger',
    color: '#FF7043',
    minimum: '20 min de marche ou d’étirements',
    full: 'Une vraie séance de sport',
    auto: 'sport',
    question: 'Tu as bougé ?',
  },
  {
    preset: 'sleep',
    kind: 'check',
    label: 'Bien dormir',
    color: '#7D7AFF',
    minimum: 'La nuit dernière : au lit avant minuit',
    full: 'Au lit avant 23 h, sans écran',
    question: 'La nuit dernière, couché à l’heure ?',
  },
  {
    preset: 'water',
    kind: 'count',
    label: 'S’hydrater',
    color: '#64D2FF',
    unit: 'verre',
    target: 6,
    goal: 8,
    minimum: '6 verres d’eau dans la journée',
    question: 'Combien de verres d’eau ?',
  },
  {
    preset: 'screens',
    kind: 'check',
    label: 'Soirée sans écran',
    color: '#FFD60A',
    minimum: 'Pas d’écran 30 min avant de dormir',
    full: 'Pas d’écran après 22 h',
    question: 'Soirée sans écran ?',
  },
  {
    preset: 'mind',
    kind: 'check',
    label: 'Respirer',
    color: '#63E6E2',
    minimum: '3 min de respiration',
    full: '10 min de méditation',
    question: 'Un moment pour respirer ?',
  },
  {
    preset: 'sugar',
    kind: 'avoid',
    label: 'Zéro grignotage',
    color: '#FF375F',
    minimum: 'Rien entre les repas',
    question: 'Zéro grignotage aujourd’hui ?',
    slipLabel: 'J’ai grignoté',
  },
  {
    preset: 'smoke',
    kind: 'avoid',
    label: 'Zéro tabac',
    color: '#C8A27A',
    minimum: 'Pas une cigarette',
    question: 'Zéro tabac aujourd’hui ?',
    slipLabel: 'J’ai fumé',
  },
  {
    preset: 'custom',
    kind: 'check',
    label: 'Mon pilier',
    color: '#A1A1FF',
    minimum: 'La version mini',
    full: 'La version complète',
    question: 'C’est fait ?',
  },
];

export const DEFAULT_PRESETS = ['alcohol', 'food', 'move', 'sleep'];

export const presetOf = (id) => PRESETS.find((p) => p.preset === id) ?? PRESETS[PRESETS.length - 1];

let idSeq = 0;
const uid = (prefix) => `${prefix}_${Date.now().toString(36)}${(idSeq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const makePillar = (presetId, { since, ...overrides } = {}) => ({
  ...presetOf(presetId),
  ...overrides,
  id: uid(presetId),
  since,
});

// Plans « si… alors… » proposés à la signature, selon les piliers choisis
export const DEFAULT_PLANS = [
  { preset: 'alcohol', if: 'On me propose un verre', then: 'Je prends un soft et je dis : « Je prépare un triathlon »' },
  { preset: 'alcohol', if: 'J’ai envie d’un verre en rentrant', then: 'Je me sers une eau pétillante citron et je surfe la vague 10 min' },
  { preset: 'move', if: 'J’ai la flemme de faire du sport', then: 'Je fais juste la version mini : 20 min de marche' },
  { preset: 'food', if: 'J’ai envie de grignoter le soir', then: 'Je bois un grand verre d’eau et je me brosse les dents' },
  { preset: 'sleep', if: 'Il est 23 h et je suis encore sur un écran', then: 'Je pose le téléphone hors de la chambre' },
];

export const DEFAULT_ALTERNATIVES = [
  'Un grand verre d’eau pétillante avec du citron',
  '20 pompes ou 1 min de gainage',
  'Sortir marcher 5 minutes',
  'Envoyer un message à un ami',
  'Une douche, même tiède',
  'Une partie de Balatro',
];

export const WHY_SUGGESTIONS = [
  'Mieux dormir',
  'Être à fond pour le triathlon',
  'Avoir les idées claires',
  'Être fier de moi',
  'Prendre soin de ma santé',
];

// Phrases toutes prêtes pour refuser un verre en soirée
export const REFUSALS = [
  'Non merci, je prépare un triathlon.',
  'Je fais une pause, je me sens trop bien comme ça.',
  'Pas ce soir, un soft pour moi !',
  'Je conduis.',
];

export const MOODS = [
  { value: 1, label: 'Orageux' },
  { value: 2, label: 'Pluvieux' },
  { value: 3, label: 'Nuageux' },
  { value: 4, label: 'Éclaircies' },
  { value: 5, label: 'Grand soleil' },
];

// ── État ─────────────────────────────────────────────────────────
export const DEFAULT_SETTINGS = {
  sealHour: DEFAULT_SEAL_HOUR,
  notifySeal: true,
  notifyRisk: true,
};

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);

export const normalizePacte = (raw) => {
  const b = obj(raw);
  return {
    signedOn: typeof b.signedOn === 'string' ? b.signedOn : null,
    signedAt: b.signedAt ?? null,
    signature: typeof b.signature === 'string' ? b.signature : null,
    why: typeof b.why === 'string' ? b.why : '',
    plans: arr(b.plans),
    alternatives: Array.isArray(b.alternatives) ? b.alternatives : [...DEFAULT_ALTERNATIVES],
    capsule: b.capsule && typeof b.capsule === 'object' ? b.capsule : null,
    baseline: { drinksPerWeek: 0, ...obj(b.baseline) },
    pillars: arr(b.pillars),
    // { [AAAA-MM-JJ]: { v: { [pilier]: valeur }, mood, win, closedAt, auto: { [pilier]: titre } } }
    days: obj(b.days),
    // Envies surfées : [{ id, at, date, pillarId, before, after, outcome: 'surfed' | 'slip', minutes }]
    urges: arr(b.urges),
    // Soirées à risque repérées : { [AAAA-MM-JJ]: { [événement]: { title, time, planned, held, softs } } }
    risks: obj(b.risks),
    riskWords: arr(b.riskWords),
    settings: { ...DEFAULT_SETTINGS, ...obj(b.settings) },
  };
};

// ── Piliers et journées ──────────────────────────────────────────
// Un pilier compte à partir de since, jusqu'à la veille de archivedAt
export const isActiveOn = (p, key) => Boolean(p.since) && p.since <= key && (!p.archivedAt || key < p.archivedAt);

export const activePillarsOn = (pillars, key) => pillars.filter((p) => isActiveOn(p, key));

export const currentPillars = (state, todayKey) => activePillarsOn(state.pillars, todayKey);

const targetOf = (p) => Math.max(1, Number(p.target) || (p.kind === 'meals' ? 2 : 1));
const goalOf = (p) => Math.max(targetOf(p), Number(p.goal) || targetOf(p));

// Où en est un pilier un jour donné.
// state : 'met' (tenu), 'pending' (aujourd'hui, pas encore tenu), 'missed', 'slip' (écart), 'off'.
// progress : de 0 à 1, pour les arcs et les rayures partielles.
export function pillarState(p, day, { today = false } = {}) {
  const v = day?.v?.[p.id];
  switch (p.kind) {
    case 'avoid':
      if (v === 'slip') return { state: 'slip', progress: 0 };
      if (v === 'ok') return { state: 'met', level: 'full', progress: 1, confirmed: true };
      return today ? { state: 'pending', progress: 0 } : { state: 'met', level: 'full', progress: 1, implicit: true };
    case 'meals': {
      const n = arr(v).filter(Boolean).length;
      const target = targetOf(p);
      if (n >= target) return { state: 'met', level: n >= goalOf(p) ? 'full' : 'min', progress: 1, count: n };
      return { state: today ? 'pending' : 'missed', progress: n / target, count: n };
    }
    case 'count': {
      const n = Math.max(0, Number(v) || 0);
      const target = targetOf(p);
      if (n >= target) return { state: 'met', level: n >= goalOf(p) ? 'full' : 'min', progress: 1, count: n };
      return { state: today ? 'pending' : 'missed', progress: n / target, count: n };
    }
    default:
      if (v === 'full' || v === 'min') return { state: 'met', level: v, progress: 1 };
      return { state: today ? 'pending' : 'missed', progress: 0 };
  }
}

export function daySummary(state, key, todayKey) {
  const isToday = key === todayKey;
  const day = state.days[key];
  const states = activePillarsOn(state.pillars, key).map((p) => ({ pillar: p, ...pillarState(p, day, { today: isToday }) }));
  const met = states.filter((s) => s.state === 'met').length;
  return {
    key,
    states,
    met,
    total: states.length,
    perfect: states.length > 0 && met === states.length,
    slips: states.filter((s) => s.state === 'slip').map((s) => s.pillar.id),
    closed: Boolean(day?.closedAt),
    mood: day?.mood ?? null,
  };
}

// Jours suivis : de la signature à aujourd'hui
export function trackedKeys(state, todayKey) {
  const out = [];
  if (!state.signedOn) return out;
  for (let k = state.signedOn; k <= todayKey; k = addDays(k, 1)) out.push(k);
  return out;
}

const lastKeyOf = (p, todayKey) => (p.archivedAt && p.archivedAt <= todayKey ? addDays(p.archivedAt, -1) : todayKey);

// Série en cours, meilleure série et total de jours tenus d'un pilier. Aujourd'hui compte
// s'il est tenu ; un pilier « zéro » encore en cours compte aussi (c'est le jour N).
export function pillarRuns(state, p, todayKey) {
  let current = 0;
  let best = 0;
  let total = 0;
  const end = lastKeyOf(p, todayKey);
  for (let k = p.since; k && k <= end; k = addDays(k, 1)) {
    const st = pillarState(p, state.days[k], { today: k === todayKey });
    if (st.state === 'met') {
      current += 1;
      total += 1;
    } else if (st.state === 'pending') {
      if (p.kind === 'avoid') current += 1;
    } else {
      current = 0;
    }
    best = Math.max(best, current);
  }
  return { current, best, total };
}

// Le pilier a-t-il été raté la veille ? (pour « ne rate pas deux fois »)
export const missedYesterday = (state, p, todayKey) => {
  const y = addDays(todayKey, -1);
  if (!isActiveOn(p, y)) return false;
  const st = pillarState(p, state.days[y]);
  return st.state === 'missed' || st.state === 'slip';
};

// Jours d'affilée sans le pilier « zéro » (le grand compteur)
export const cleanDays = (state, p, todayKey) => pillarRuns(state, p, todayKey).current;

// ── Kintsugi : fissures et réparations ───────────────────────────
// Chaque écart laisse une fissure ; REPAIR_DAYS jours tenus d'affilée la changent en or.
// Toutes les fissures encore ouvertes sont réparées par la même série. Aujourd'hui ne
// compte que s'il est confirmé.
export function pillarCracks(state, p, todayKey) {
  const out = [];
  let open = [];
  let run = 0;
  let sinceSlip = null; // jours tenus depuis le dernier écart, pour la remontada
  let comebacks = 0;
  const end = lastKeyOf(p, todayKey);
  for (let k = p.since; k && k <= end; k = addDays(k, 1)) {
    const st = pillarState(p, state.days[k], { today: k === todayKey });
    if (st.state === 'pending') break;
    if (st.state === 'slip') {
      const crack = { key: k, pillarId: p.id, repaired: false, repairedOn: null, progress: 0 };
      out.push(crack);
      open.push(crack);
      run = 0;
      sinceSlip = 0;
      continue;
    }
    if (st.state === 'met') {
      run += 1;
      open.forEach((c) => {
        c.progress = Math.min(run, REPAIR_DAYS);
      });
      if (run >= REPAIR_DAYS && open.length) {
        open.forEach((c) => {
          c.repaired = true;
          c.repairedOn = k;
        });
        open = [];
      }
      if (sinceSlip !== null) {
        sinceSlip += 1;
        if (sinceSlip === COMEBACK_DAYS) comebacks += 1;
      }
    } else {
      run = 0;
      open.forEach((c) => {
        c.progress = 0;
      });
    }
  }
  return { cracks: out, comebacks };
}

export function allCracks(state, todayKey) {
  return state.pillars
    .filter((p) => p.kind === 'avoid')
    .flatMap((p) => pillarCracks(state, p, todayKey).cracks);
}

// { [jour]: { repaired, progress } } : un jour avec plusieurs écarts n'est réparé que
// quand tous le sont
export function crackIndex(state, todayKey) {
  const map = {};
  allCracks(state, todayKey).forEach((c) => {
    const prev = map[c.key];
    map[c.key] = prev
      ? { repaired: prev.repaired && c.repaired, progress: Math.min(prev.progress, c.progress), repairedOn: c.repairedOn }
      : { repaired: c.repaired, progress: c.progress, repairedOn: c.repairedOn };
  });
  return map;
}

// ── Journées parfaites ───────────────────────────────────────────
export function perfectRuns(state, todayKey) {
  let current = 0;
  let best = 0;
  let total = 0;
  const months = {};
  trackedKeys(state, todayKey).forEach((k) => {
    const sum = daySummary(state, k, todayKey);
    if (sum.total === 0) return;
    if (sum.perfect) {
      current += 1;
      total += 1;
      months[k.slice(0, 7)] = (months[k.slice(0, 7)] ?? 0) + 1;
    } else if (k !== todayKey) {
      current = 0;
    }
    best = Math.max(best, current);
  });
  return { current, best, total, months };
}

// Soirs scellés d'affilée (le rituel), aujourd'hui compris s'il est fait
export function ritualRuns(state, todayKey) {
  let current = 0;
  let best = 0;
  trackedKeys(state, todayKey).forEach((k) => {
    if (state.days[k]?.closedAt) current += 1;
    else if (k !== todayKey) current = 0;
    best = Math.max(best, current);
  });
  return { current, best };
}

// Plus longue période sans rater deux jours de suite le même pilier
export function neverTwiceBest(state, todayKey) {
  let run = 0;
  let best = 0;
  trackedKeys(state, todayKey).forEach((k) => {
    if (k === todayKey) return;
    const y = addDays(k, -1);
    const double = activePillarsOn(state.pillars, k).some((p) => {
      if (!isActiveOn(p, y)) return false;
      const a = pillarState(p, state.days[k]).state;
      const b = pillarState(p, state.days[y]).state;
      return a !== 'met' && b !== 'met';
    });
    run = double ? 0 : run + 1;
    best = Math.max(best, run);
  });
  return best;
}

// Jours d'affilée avec tous les repas sains (pilier repas)
export function mealsFullBest(state, todayKey) {
  let best = 0;
  state.pillars
    .filter((p) => p.kind === 'meals')
    .forEach((p) => {
      let run = 0;
      for (let k = p.since; k && k <= lastKeyOf(p, todayKey); k = addDays(k, 1)) {
        const st = pillarState(p, state.days[k], { today: k === todayKey });
        if (st.state === 'met' && st.level === 'full') run += 1;
        else if (k !== todayKey) run = 0;
        best = Math.max(best, run);
      }
    });
  return best;
}

// ── Tapisserie ───────────────────────────────────────────────────
export const monthKeyOf = (key) => key.slice(0, 7);

export function monthsBetween(fromKey, toKey) {
  const out = [];
  let [y, m] = monthKeyOf(fromKey).split('-').map(Number);
  const [ty, tm] = monthKeyOf(toKey).split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export const monthTitle = (monthKey) => {
  const [y, m] = monthKey.split('-').map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
};

// Cases d'un mois, semaines du lundi au dimanche (null = hors du mois)
export function monthGrid(state, monthKey, todayKey, cracks = crackIndex(state, todayKey)) {
  const [y, m] = monthKey.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const daysIn = new Date(y, m, 0).getDate();
  const cells = Array.from({ length: weekdayIndex(first) }, () => null);
  for (let d = 1; d <= daysIn; d += 1) {
    const key = dateKey(new Date(y, m - 1, d));
    if (key > todayKey) cells.push({ key, day: d, future: true });
    else if (!state.signedOn || key < state.signedOn) cells.push({ key, day: d, before: true });
    else {
      const sum = daySummary(state, key, todayKey);
      cells.push({
        key,
        day: d,
        today: key === todayKey,
        stripes: sum.states.map((s) => ({ id: s.pillar.id, color: s.pillar.color, state: s.state, progress: s.progress })),
        perfect: sum.perfect,
        closed: sum.closed,
        crack: cracks[key] ?? null,
      });
    }
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function monthStats(state, monthKey, todayKey, cracks = crackIndex(state, todayKey)) {
  const cells = monthGrid(state, monthKey, todayKey, cracks).filter((c) => c && c.stripes);
  return {
    tracked: cells.length,
    perfect: cells.filter((c) => c.perfect).length,
    repaired: cells.filter((c) => c.crack?.repaired).length,
  };
}

// Tracé d'une fissure dans une case de 40 × 40, toujours le même pour un jour donné
export function crackPath(key) {
  let h = hash(key);
  const rand = () => {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    return h / 0x7fffffff;
  };
  const pts = [[8 + rand() * 24, -2]];
  for (let i = 1; i <= 4; i += 1) pts.push([6 + rand() * 28, i * 10 + (rand() - 0.5) * 4]);
  pts.push([8 + rand() * 24, 42]);
  const main = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [bx, by] = pts[2];
  const branch = `M${bx.toFixed(1)} ${by.toFixed(1)} L${(bx + (rand() > 0.5 ? 9 : -9)).toFixed(1)} ${(by + 7).toFixed(1)}`;
  return `${main} ${branch}`;
}

// ── Envies ───────────────────────────────────────────────────────
export const makeUrge = ({ pillarId, before, after, outcome, minutes, now = new Date() }) => ({
  id: uid('urge'),
  at: now.toISOString(),
  date: dateKey(now),
  pillarId,
  before,
  after,
  outcome,
  minutes,
});

export const surfedCount = (urges) => urges.filter((u) => u.outcome === 'surfed').length;

// ── Corps qui se répare (pilier alcool) ──────────────────────────
// Repères prudents ; l'étude citée : Mehta et al., BMJ Open 2018 (UCL).
export const BODY_MILESTONES = [
  { days: 1, title: '24 heures', text: 'L’alcool de la veille est éliminé : ton foie n’a plus rien à filtrer.' },
  { days: 3, title: '3 jours', text: 'Le plus dur physiquement est souvent passé. Mieux hydraté, la tête plus claire au réveil.' },
  { days: 7, title: '1 semaine', text: 'Ton sommeil se répare : sans alcool, le sommeil profond et le sommeil paradoxal reprennent leur place.' },
  { days: 14, title: '2 semaines', text: 'Ton foie se déleste : un foie gras lié à l’alcool peut régresser en quelques semaines. L’estomac est moins irrité.' },
  { days: 30, title: '1 mois', text: 'Chez des buveurs réguliers, un mois sans alcool a fait baisser en moyenne la tension, la résistance à l’insuline et le poids (UCL, 2018).' },
  { days: 90, title: '3 mois', text: 'Trois mois de nuits réparatrices : ton endurance et ta récupération en profitent à chaque séance.' },
  { days: 180, title: '6 mois', text: 'Ne pas boire est devenu ton réglage par défaut : les envies sont plus rares et moins fortes.' },
  { days: 365, title: '1 an', text: 'Une année entière. Tu as prouvé que tu pouvais tenir parole, soirée après soirée.' },
];

export function bodyProgress(days) {
  const reached = BODY_MILESTONES.filter((m) => days >= m.days);
  const next = BODY_MILESTONES.find((m) => days < m.days) ?? null;
  const prevDays = reached.length ? reached[reached.length - 1].days : 0;
  return {
    reached,
    next,
    inDays: next ? next.days - days : 0,
    pct: next ? Math.max(0, Math.min(1, (days - prevDays) / (next.days - prevDays))) : 1,
  };
}

// Jours tenus sur un pilier « zéro » (hors aujourd'hui s'il n'est pas confirmé)
export const heldDays = (state, p, todayKey) => pillarRuns(state, p, todayKey).total;

export const drinksAvoided = (state, p, todayKey) =>
  Math.round((heldDays(state, p, todayKey) * (Number(state.baseline.drinksPerWeek) || 0)) / 7);

// ── Semaine : sport et soirées à risque ─────────────────────────
const normalize = (text) =>
  (text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const hasWord = (text, word) => {
  const w = normalize(word).trim();
  if (!w) return false;
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(text);
};

export const RISK_WORDS = [
  'apero', 'aperitif', 'afterwork', 'after work', 'bar', 'pub', 'biere', 'bieres', 'pinte', 'vin', 'verre',
  'verres', 'cocktail', 'soiree', 'fete', 'teuf', 'anniv', 'anniversaire', 'mariage', 'cremaillere',
  'barbecue', 'bbq', 'resto', 'restaurant', 'diner', 'brasserie', 'pot', 'festival', 'boite',
  'degustation', 'raclette', 'fondue', 'reveillon', 'noel', 'nouvel an', 'pot de depart',
];

// Événements d'un jour (Semaine + récurrents), avec leur type et leur coche ✓.
// isoDay : la clé de jour de la Semaine (minuit local écrit en ISO).
export function dayActivities(date, isoDay, { weekData, recurring = [], exceptions = [], overrides = {}, recurringDone = [] } = {}) {
  const dayIndex = weekdayIndex(date);
  const weekKey = plannerWeekKey(date);
  const week = Array.isArray(weekData) ? weekData : [];
  const out = [];
  (week[dayIndex] ?? []).forEach((a) => {
    if (!a || String(a.id).startsWith('default_')) return;
    out.push({ id: String(a.id), title: a.title ?? '', time: a.time || '', category: a.category, allDay: Boolean(a.allDay), done: Boolean(a.done) });
  });
  arr(recurring)
    .filter((r) => Array.isArray(r.days) && r.days.includes(dayIndex))
    .filter((r) => !r.startDate || isoDay >= r.startDate)
    .filter((r) => !r.endDate || isoDay <= r.endDate)
    .filter((r) => !arr(exceptions).includes(`${r.id}|${weekKey}|${dayIndex}`))
    .forEach((r) => {
      const occ = `${r.id}|${weekKey}|${dayIndex}`;
      const a = { ...r, ...(obj(overrides)[occ] ?? {}) };
      out.push({ id: String(r.id), title: a.title ?? '', time: a.time || '', category: a.category, allDay: Boolean(a.allDay), done: arr(recurringDone).includes(occ) });
    });
  return out.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}

export const activityLabel = (a) => eventLabel(a) || 'Événement';

export const isSport = (a) => eventTypeId(a) === 'sport';

export const isRisky = (a, extraWords = []) => {
  if (isSport(a)) return extraWords.some((w) => hasWord(normalize(a.title), w));
  if (eventTypeId(a) === 'social') return true;
  const text = normalize(a.title);
  return [...RISK_WORDS, ...extraWords].some((w) => hasWord(text, w));
};

export const riskActivities = (acts, extraWords = []) => acts.filter((a) => isRisky(a, extraWords));

// Première séance de sport cochée ✓ ce jour-là (son titre), sinon null
export const doneSport = (acts) => {
  const a = acts.find((x) => isSport(x) && x.done);
  return a ? activityLabel(a) : null;
};

export const plannedSport = (acts) => acts.filter((x) => isSport(x) && !x.done);

// Pose le sport fait dans la journée sur le pilier « Bouger », une seule fois par jour
// (si on le décoche ensuite à la main, il ne revient pas)
export function applyAutoSport(state, key, sportTitle) {
  if (!sportTitle) return state;
  const pillars = activePillarsOn(state.pillars, key).filter((p) => p.auto === 'sport');
  const day = state.days[key] ?? {};
  const todo = pillars.filter((p) => !day.auto?.[p.id]);
  if (!todo.length) return state;
  const v = { ...(day.v ?? {}) };
  const auto = { ...(day.auto ?? {}) };
  todo.forEach((p) => {
    if (v[p.id] !== 'full' && v[p.id] !== 'min') v[p.id] = 'full';
    auto[p.id] = sportTitle;
  });
  return { ...state, days: { ...state.days, [key]: { ...day, v, auto } } };
}

// Enregistre les soirées à risque du jour (pour compter celles qu'on a tenues)
export function recordRisks(state, key, acts) {
  const known = obj(state.risks[key]);
  const fresh = acts.filter((a) => !known[a.id]);
  if (!fresh.length) return state;
  const next = { ...known };
  fresh.forEach((a) => {
    next[a.id] = { title: activityLabel(a), time: a.time || '', planned: false, held: false, softs: 0 };
  });
  // On ne garde que les 120 derniers jours
  const limit = addDays(key, -120);
  const kept = Object.fromEntries(Object.entries(state.risks).filter(([k]) => k >= limit));
  return { ...state, risks: { ...kept, [key]: next } };
}

export const avoidPillars = (state, key) => activePillarsOn(state.pillars, key).filter((p) => p.kind === 'avoid');

export const alcoholPillar = (state, key) =>
  activePillarsOn(state.pillars, key).find((p) => p.preset === 'alcohol') ?? null;

// Une soirée est tenue si on l'a dit, ou si la journée est passée sans écart d'alcool
export function riskOutcomes(state, todayKey) {
  let held = 0;
  let planned = 0;
  Object.entries(state.risks).forEach(([k, events]) => {
    const p = alcoholPillar(state, k) ?? avoidPillars(state, k)[0];
    Object.values(obj(events)).forEach((e) => {
      if (e.dismissed) return;
      if (e.planned) planned += 1;
      const passed = k < todayKey && p && pillarState(p, state.days[k]).state === 'met';
      if (e.held || passed) held += 1;
    });
  });
  return { held, planned };
}

// ── Données ──────────────────────────────────────────────────────
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (x) => `${Math.round(x * 100)} %`;
const WEEKDAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const fmt1 = (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

// Phrases tirées des jours passés. Chaque comparaison demande assez de jours de chaque
// côté et un écart net, sinon elle se tait.
export function insights(state, todayKey) {
  const keys = trackedKeys(state, todayKey).filter((k) => k < todayKey);
  if (keys.length < INSIGHT_MIN_DAYS) return { ready: false, days: keys.length, need: INSIGHT_MIN_DAYS };
  const sums = keys.map((k) => daySummary(state, k, todayKey)).filter((s) => s.total > 0);
  const items = [];

  // Pilier-clé : celui qui entraîne les autres
  let bestKey = null;
  state.pillars.forEach((p) => {
    const rel = sums
      .map((s) => {
        const mine = s.states.find((x) => x.pillar.id === p.id);
        const others = s.states.filter((x) => x.pillar.id !== p.id);
        if (!mine || !others.length) return null;
        return { met: mine.state === 'met', rate: others.filter((x) => x.state === 'met').length / others.length };
      })
      .filter(Boolean);
    const withP = rel.filter((r) => r.met).map((r) => r.rate);
    const without = rel.filter((r) => !r.met).map((r) => r.rate);
    if (withP.length < 3 || without.length < 3) return;
    const lift = mean(withP) - mean(without);
    if (lift >= 0.15 && (!bestKey || lift > bestKey.lift)) bestKey = { p, lift, a: mean(withP), b: mean(without) };
  });
  if (bestKey) {
    items.push({
      kind: 'keystone',
      color: bestKey.p.color,
      text: `Ton pilier-clé : ${bestKey.p.label}. Quand il est tenu, tu tiens tes autres piliers ${pct(bestKey.a)} du temps, contre ${pct(bestKey.b)} sinon.`,
    });
  }

  // Jour de la semaine le plus fragile
  const byDay = Array.from({ length: 7 }, () => []);
  sums.forEach((s) => byDay[weekdayIndex(parseDateKey(s.key))].push(s.perfect ? 1 : 0));
  const overall = mean(sums.map((s) => (s.perfect ? 1 : 0)));
  const rated = byDay.map((xs, i) => ({ i, n: xs.length, r: mean(xs) })).filter((d) => d.n >= 2);
  if (rated.length >= 3) {
    const worst = rated.reduce((a, b) => (b.r < a.r ? b : a));
    const best = rated.reduce((a, b) => (b.r > a.r ? b : a));
    if (overall - worst.r >= 0.15) {
      items.push({
        kind: 'weekday',
        text: `Le ${WEEKDAY_NAMES[worst.i]} est ton jour le plus fragile : ${pct(worst.r)} de journées parfaites, contre ${pct(best.r)} le ${WEEKDAY_NAMES[best.i]}.`,
      });
    }
  }

  // Repas le plus fragile
  state.pillars
    .filter((p) => p.kind === 'meals')
    .forEach((p) => {
      const days = keys.filter((k) => isActiveOn(p, k));
      if (days.length < 7) return;
      const rates = MEAL_SLOTS.map((label, i) => ({ label, r: mean(days.map((k) => (arr(state.days[k]?.v?.[p.id])[i] ? 1 : 0))) }));
      const worst = rates.reduce((a, b) => (b.r < a.r ? b : a));
      const best = rates.reduce((a, b) => (b.r > a.r ? b : a));
      if (best.r - worst.r >= 0.2) {
        items.push({
          kind: 'meal',
          color: p.color,
          text: `Ton repas le plus fragile : le ${worst.label.toLowerCase()} (sain ${pct(worst.r)} du temps, contre ${pct(best.r)} le ${best.label.toLowerCase()}).`,
        });
      }
    });

  // Météo intérieure
  const moodPerfect = sums.filter((s) => s.perfect && s.mood).map((s) => s.mood);
  const moodOther = sums.filter((s) => !s.perfect && s.mood).map((s) => s.mood);
  if (moodPerfect.length >= 3 && moodOther.length >= 3 && mean(moodPerfect) - mean(moodOther) >= 0.4) {
    items.push({
      kind: 'mood',
      text: `Ta météo intérieure est meilleure les jours parfaits : ${fmt1(mean(moodPerfect))} sur 5, contre ${fmt1(mean(moodOther))} les autres jours.`,
    });
  }

  // Vagues
  const waves = state.urges.filter((u) => u.outcome === 'surfed' && u.before && u.after);
  if (waves.length >= 2) {
    items.push({
      kind: 'waves',
      text: `Pendant une vague, tes envies passent en moyenne de ${fmt1(mean(waves.map((u) => u.before)))} à ${fmt1(mean(waves.map((u) => u.after)))} sur 10. Elles finissent toujours par redescendre.`,
    });
  }

  return { ready: true, days: keys.length, items };
}

// ── Trophées ─────────────────────────────────────────────────────
export function computeStats(state, todayKey) {
  const avoid = state.pillars.filter((p) => p.kind === 'avoid');
  const perfect = perfectRuns(state, todayKey);
  const crackRuns = avoid.map((p) => pillarCracks(state, p, todayKey));
  const risks = riskOutcomes(state, todayKey);
  return {
    signed: Boolean(state.signedOn),
    hasAvoid: avoid.length > 0,
    hasMeals: state.pillars.some((p) => p.kind === 'meals'),
    avoidBest: Math.max(0, ...avoid.map((p) => pillarRuns(state, p, todayKey).best)),
    perfectTotal: perfect.total,
    perfectBest: perfect.best,
    bestMonth: Math.max(0, ...Object.values(perfect.months)),
    surfed: surfedCount(state.urges),
    partiesHeld: risks.held,
    plansReady: risks.planned,
    repaired: crackRuns.flatMap((r) => r.cracks).filter((c) => c.repaired).length,
    comebacks: crackRuns.reduce((n, r) => n + r.comebacks, 0),
    mealsFullBest: mealsFullBest(state, todayKey),
    ritualBest: ritualRuns(state, todayKey).best,
    neverTwiceBest: neverTwiceBest(state, todayKey),
    capsuleOpened: Boolean(state.capsule?.openedAt),
  };
}

export const PACTE_ACHIEVEMENTS = [
  { id: 'signed', title: 'Parole donnée', description: 'Signer ton pacte.', check: (s) => s.signed },
  { id: 'first_seal', title: 'Premier sceau', description: 'Vivre une première journée parfaite.', check: (s) => s.perfectTotal >= 1 },
  { id: 'clean_3', needs: 'avoid', title: 'Trois jours', description: 'Tenir 3 jours d’affilée sans écart.', check: (s) => s.avoidBest >= 3 },
  { id: 'clean_7', needs: 'avoid', title: 'Semaine nette', description: 'Tenir 7 jours d’affilée sans écart.', check: (s) => s.avoidBest >= 7 },
  { id: 'clean_14', needs: 'avoid', title: 'Quinzaine', description: 'Tenir 14 jours d’affilée sans écart.', check: (s) => s.avoidBest >= 14 },
  { id: 'clean_30', needs: 'avoid', title: 'Mois limpide', description: 'Tenir 30 jours d’affilée sans écart.', check: (s) => s.avoidBest >= 30 },
  { id: 'clean_60', needs: 'avoid', title: 'Deux lunes', description: 'Tenir 60 jours d’affilée sans écart.', check: (s) => s.avoidBest >= 60 },
  { id: 'clean_100', needs: 'avoid', title: 'Centurion', description: 'Tenir 100 jours d’affilée sans écart.', check: (s) => s.avoidBest >= 100 },
  { id: 'clean_365', needs: 'avoid', title: 'Une année', description: 'Tenir 365 jours d’affilée sans écart.', check: (s) => s.avoidBest >= 365 },
  { id: 'perfect_week', title: 'Semaine d’or', description: '7 journées parfaites d’affilée.', check: (s) => s.perfectBest >= 7 },
  { id: 'perfect_10', title: 'Dix sceaux', description: 'Cumuler 10 journées parfaites.', check: (s) => s.perfectTotal >= 10 },
  { id: 'perfect_30', title: 'Trente sceaux', description: 'Cumuler 30 journées parfaites.', check: (s) => s.perfectTotal >= 30 },
  { id: 'perfect_100', title: 'Cent sceaux', description: 'Cumuler 100 journées parfaites.', check: (s) => s.perfectTotal >= 100 },
  { id: 'month_20', title: 'Mois tissé d’or', description: '20 journées parfaites dans un même mois.', check: (s) => s.bestMonth >= 20 },
  { id: 'wave_1', needs: 'avoid', title: 'Premier surf', description: 'Surfer une envie jusqu’à ce qu’elle retombe.', check: (s) => s.surfed >= 1 },
  { id: 'wave_10', needs: 'avoid', title: 'Maître des vagues', description: 'Surfer 10 envies.', check: (s) => s.surfed >= 10 },
  { id: 'party_1', needs: 'avoid', title: 'Soirée tenue', description: 'Traverser une soirée à risque sans écart.', check: (s) => s.partiesHeld >= 1 },
  { id: 'party_5', needs: 'avoid', title: 'Roi de la soirée', description: 'Tenir 5 soirées à risque.', check: (s) => s.partiesHeld >= 5 },
  { id: 'plan_5', needs: 'avoid', title: 'Toujours prêt', description: 'Préparer ton plan avant 5 soirées.', check: (s) => s.plansReady >= 5 },
  { id: 'kintsugi', needs: 'avoid', title: 'Kintsugi', description: `Changer une fissure en or : ${REPAIR_DAYS} jours tenus après un écart.`, check: (s) => s.repaired >= 1 },
  { id: 'comeback', needs: 'avoid', title: 'Remontada', description: `Enchaîner ${COMEBACK_DAYS} jours tenus après un écart.`, check: (s) => s.comebacks >= 1 },
  { id: 'meals_7', needs: 'meals', title: 'Assiette d’or', description: '7 jours d’affilée avec tous tes repas sains.', check: (s) => s.mealsFullBest >= 7 },
  { id: 'ritual_7', title: 'Rituel du soir', description: 'Sceller ta journée 7 soirs d’affilée.', check: (s) => s.ritualBest >= 7 },
  { id: 'never_twice_30', title: 'Jamais deux fois', description: '30 jours sans rater deux fois de suite le même pilier.', check: (s) => s.neverTwiceBest >= 30 },
  { id: 'capsule', title: 'Message reçu', description: 'Ouvrir ta lettre au futur toi.', check: (s) => s.capsuleOpened },
];

export const visibleAchievements = (stats) =>
  PACTE_ACHIEVEMENTS.filter((a) => !a.needs || (a.needs === 'avoid' ? stats.hasAvoid : stats.hasMeals));

export const unlockedIds = (stats) => visibleAchievements(stats).filter((a) => a.check(stats)).map((a) => a.id);

// ── Phrases ──────────────────────────────────────────────────────
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const LINES = {
  perfect: [
    'Parole tenue. Le toi de demain te remercie.',
    'Rien de spectaculaire, tout de solide. C’est comme ça qu’on change.',
    'Un fil d’or de plus dans ta tapisserie.',
    'Chaque pilier tenu est un vote pour la personne que tu deviens.',
    'Journée scellée. Tu sais tenir un engagement envers toi-même.',
    'Tu n’as pas eu besoin de motivation : tu as eu de la constance.',
    'Ça ne se voit pas encore dans le miroir. Ça se voit déjà ici.',
  ],
  partial: [
    'Pas parfaite, mais tenue. Le minimum compte.',
    'Une journée moyenne tenue vaut mieux qu’une journée parfaite rêvée.',
    'Demain, une seule règle : ne pas rater deux fois.',
    'Tu as gardé le fil. C’est le plus important.',
    'Le progrès, ce n’est pas la perfection : c’est revenir chaque soir.',
  ],
  slip: [
    'Un écart n’efface pas le chemin fait. Trois jours tenus, et la fissure deviendra de l’or.',
    'Ce soir, pas de procès. Demain, on répare.',
    'Une fissure n’est pas une fin. C’est là que l’or va passer.',
    'Tu as eu le courage de l’écrire. C’est déjà reprendre la main.',
  ],
};

export const pickLine = (kind, seed) => {
  const list = LINES[kind] ?? LINES.partial;
  return list[hash(`${kind}:${seed}`) % list.length];
};

export const sealKind = (sum) => (sum.slips.length ? 'slip' : sum.perfect ? 'perfect' : 'partial');

// ── Notifications (api/notify.js) ────────────────────────────────
const lcFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const hourLabel = (t) =>
  (t ?? '').replace(/^(\d{1,2}):(\d{2})$/, (_, h, m) => (m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`));

export function duePacteNotifications(rawPacte, { key, hour }, sent = [], { risky = [], morningHour = 7 } = {}) {
  const s = normalizePacte(rawPacte);
  if (!s.signedOn || key < s.signedOn) return [];
  const out = [];
  const set = s.settings;
  const avoid = avoidPillars(s, key);

  if (set.notifyRisk !== false && avoid.length && risky.length && hour === Number(morningHour) && !sent.includes('pacte-risk')) {
    const first = risky[0];
    const plan = s.plans.find((p) => p.preset === 'alcohol') ?? s.plans[0];
    out.push({
      kind: 'pacte-risk',
      title: `Aujourd’hui : ${activityLabel(first)}${first.time ? ` à ${hourLabel(first.time)}` : ''}`,
      body: plan?.if && plan?.then ? `Ton plan : si ${lcFirst(plan.if)}, alors ${lcFirst(plan.then)}.` : 'Prépare ton plan avant d’y aller.',
      url: '/?tab=pacte',
    });
  }

  if (set.notifySeal !== false && hour === Number(set.sealHour ?? DEFAULT_SEAL_HOUR) && !s.days[key]?.closedAt && !sent.includes('pacte-seal')) {
    const sum = daySummary(s, key, key);
    if (sum.total) {
      const left = sum.states.filter((x) => x.state !== 'met' && x.pillar.kind !== 'avoid').map((x) => x.pillar.label);
      const metOrPending = sum.states.filter((x) => x.state === 'met' || (x.pillar.kind === 'avoid' && x.state === 'pending')).length;
      out.push({
        kind: 'pacte-seal',
        title: 'Scelle ta journée',
        body: left.length
          ? `${metOrPending}/${sum.total} piliers tenus. Reste : ${left.join(', ')}.`
          : 'Tout est tenu. Un geste pour sceller la journée.',
        url: '/?tab=pacte',
      });
    }
  }
  return out;
}
