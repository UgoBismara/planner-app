// Onglet « Aujourd'hui » : la todo du jour, taff et perso, rangée par importance.
// Le but : une liste vide chaque soir. Pas de notion de durée.
// Logique pure (pas de React) pour pouvoir la vérifier avec npm run check:today.

import { eventTypeId } from './eventTypes.js';

export const TODAY_KEY = 'planner_today';

export const AREAS = [
  { id: 'taff', label: 'Taff' },
  { id: 'perso', label: 'Perso' },
];

// Catégories d'importance, dans l'ordre d'affichage. Pas de ton d'ordre (« il faut »,
// « absolument ») : Ugo préfère choisir ce qui compte pour lui.
export const PRIORITIES = [
  { id: 'must', label: 'Ça compte aujourd’hui', tomorrow: 'Ça compte demain', short: 'Ça compte' },
  { id: 'should', label: 'Ce serait bien', short: 'Bien' },
  { id: 'could', label: 'Cool mais décalable', short: 'Décalable' },
];
// Nom d'une catégorie sur la page du jour affiché (aujourd'hui ou demain)
export const priorityLabel = (p, isTomorrow = false) => (isTomorrow && p.tomorrow) || p.label;
export const DEFAULT_PRIORITY = 'should';
export const priorityOf = (t) => (PRIORITIES.some((p) => p.id === t.priority) ? t.priority : DEFAULT_PRIORITY);

// Tâches faites gardées en détail ; au-delà, seul le bilan du jour reste
export const KEEP_DONE_DAYS = 60;

// Les horaires de taff choisissent la liste affichée : taff pendant, perso en dehors
export const DEFAULT_SETTINGS = {
  // Heures des rappels (bouton mis en avant, et notifications du téléphone)
  morningHour: 7,
  reviewHour: 19,
  notifyMorning: true,
  notifyEvening: true,
  // Notification avant chaque événement de la Semaine
  eventReminders: true,
  eventLead: 15,
  // Places de « Ce serait bien » et « Cool mais décalable » par liste et par jour
  limitShould: 3,
  limitCould: 2,
};

export const emptyState = () => ({
  settings: { ...DEFAULT_SETTINGS },
  tasks: [],
  reviews: {},
  goalPicks: {},
  recurring: [],
  recurringGen: {},
  prepared: {},
  goalBoss: {},
});

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export const normalizeState = (raw) => {
  const base = raw && typeof raw === 'object' ? raw : {};
  return {
    settings: { ...DEFAULT_SETTINGS, ...(base.settings ?? {}) },
    tasks: Array.isArray(base.tasks) ? base.tasks : [],
    reviews: base.reviews && typeof base.reviews === 'object' ? base.reviews : {},
    // Objectifs de la Semaine ajoutés à la journée : { [AAAA-MM-JJ]: [id d'objectif] }
    goalPicks: obj(base.goalPicks),
    // Modèles de tâches qui reviennent certains jours de la semaine
    recurring: Array.isArray(base.recurring) ? base.recurring : [],
    // Modèles déjà posés pour un jour : { [AAAA-MM-JJ]: [id de modèle] }. Une tâche
    // récurrente supprimée ne revient donc pas le même jour.
    recurringGen: obj(base.recurringGen),
    // Journées préparées (le soir pour le lendemain, ou le matin) : { [AAAA-MM-JJ]: true }
    prepared: obj(base.prepared),
    // Objectif de la Semaine choisi comme boss d'un jour : { [AAAA-MM-JJ]: id d'objectif }
    goalBoss: obj(base.goalBoss),
  };
};

// ── Dates ────────────────────────────────────────────────────────
// Date locale « AAAA-MM-JJ », la clé des tâches et des bilans
export const dateKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const parseDateKey = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (key, n) => {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
};

export const weekdayIndex = (d) => (d.getDay() + 6) % 7;

// Clé d'un jour dans le planning de la Semaine (planner_daily_goals) : minuit local
// converti en ISO, donc décalée par le fuseau. Même calcul que WeekPlanner.
export const weekPlannerDayKey = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.toISOString().split('T')[0];
};

// ── Horaires de taff ─────────────────────────────────────────────
export const toMin = (time) => {
  if (!time || typeof time !== 'string') return null;
  const [h, m] = time.split(':').map(Number);
  if (Number.isNaN(h)) return null;
  return h * 60 + (Number.isNaN(m) ? 0 : m);
};

// Le taff suit la Semaine : un jour de taff est un jour qui a au moins un événement de
// type Travail (choisi, ou deviné d'après le titre : « Travail sur site », « TT »…).
// Ses horaires vont du début du premier à la fin du dernier ; un événement Travail
// « toute la journée » rend toute la journée taff. null : pas de taff ce jour-là.
export const workWindow = (activities = []) => {
  const work = activities.filter((a) => eventTypeId(a) === 'work');
  if (!work.length) return null;
  const timed = work.filter((a) => !a.allDay && toMin(a.time) !== null);
  if (work.some((a) => a.allDay) || !timed.length) return { allDay: true, start: null, end: null };
  const start = Math.min(...timed.map((a) => toMin(a.time)));
  const end = Math.max(...timed.map((a) => toMin(a.endTime) ?? toMin(a.time) + 60));
  return { allDay: false, start, end };
};

const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const workHoursLabel = (win) => (!win ? '' : win.allDay ? 'toute la journée' : `${hhmm(win.start)}–${hhmm(win.end)}`);

// Liste à afficher à cet instant : 'taff' pendant le taff du jour, 'perso' sinon
export const autoArea = (date, win) => {
  if (!win) return 'perso';
  if (win.allDay) return 'taff';
  const now = date.getHours() * 60 + date.getMinutes();
  return now >= win.start && now < win.end ? 'taff' : 'perso';
};

// ── Tâches ───────────────────────────────────────────────────────
export const tasksOn = (tasks, key) => tasks.filter((t) => t.date === key);
export const inboxTasks = (tasks) => tasks.filter((t) => !t.date && !t.done);
// Tâches d'un jour passé pas faites, de la plus ancienne à la plus récente. Une
// récurrente y passe aussi, une fois par jour manqué (choix d'Ugo du 28/12), tant que
// son modèle existe (`recurring`) : un modèle supprimé, ou une étape du renfo quittée,
// ne laisse rien derrière lui.
// Un jour sans taff (workDay false), les tâches taff restées d'avant n'apparaissent pas :
// elles attendent le prochain jour de taff
export const overdueTasks = (tasks, todayKey, { workDay = true, recurring = [] } = {}) =>
  tasks
    .filter(
      (t) =>
        t.date &&
        t.date < todayKey &&
        !t.done &&
        (!t.recurringId || recurring.some((r) => r.id === t.recurringId)) &&
        (workDay || areaOf(t) !== 'taff'),
    )
    .sort((a, b) => a.date.localeCompare(b.date));

// ── Places par catégorie ─────────────────────────────────────────
// Une journée garde des listes courtes : « Ce serait bien » et « Cool mais décalable »
// ont un nombre de places (par liste taff ou perso, tâches non faites). « Ça compte »
// n'est pas plafonné, mais au-delà de MAX_MUST l'écran demande ce qui compte le plus.
export const MAX_MUST = 3;
export const areaOf = (t) => (t.area === 'taff' ? 'taff' : 'perso');
export const groupOf = (t) => (t.boss ? 'must' : priorityOf(t));

export const limitOf = (settings, priority) => {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  if (priority === 'should') return Math.max(1, Number(s.limitShould) || DEFAULT_SETTINGS.limitShould);
  if (priority === 'could') return Math.max(1, Number(s.limitCould) || DEFAULT_SETTINGS.limitCould);
  return null;
};

// Places prises dans une catégorie, sans compter la tâche qu'on déplace
export const usedSlots = (list, area, priority, exceptId = null) =>
  list.filter((t) => !t.done && t.id !== exceptId && areaOf(t) === area && groupOf(t) === priority).length;

export const hasRoom = (list, settings, area, priority, exceptId = null) => {
  const max = limitOf(settings, priority);
  return max === null || usedSlots(list, area, priority, exceptId) < max;
};

// Catégorie où une tâche peut entrer : la sienne, sinon une moins importante qui a de
// la place ; null si tout est plein
export const fitPriority = (list, settings, area, wanted, exceptId = null) => {
  const ids = PRIORITIES.map((p) => p.id);
  const from = Math.max(0, ids.indexOf(wanted));
  return ids.slice(from).find((p) => hasRoom(list, settings, area, p, exceptId)) ?? null;
};

// Ordre choisi à la main dans une catégorie (rank), les tâches sans rang à la suite
export const sortByRank = (list) =>
  list
    .map((t, i) => [t, i])
    .sort(([a, i], [b, j]) => {
      const ra = Number.isFinite(a.rank) ? a.rank : Infinity;
      const rb = Number.isFinite(b.rank) ? b.rank : Infinity;
      return ra === rb ? i - j : ra - rb;
    })
    .map(([t]) => t);

// Reportée plusieurs fois : si elle n'est jamais faite, c'est qu'elle n'est peut-être
// pas si importante. On remet sa présence en question plutôt que de la traîner.
export const STALE_AFTER = 2;
export const isStale = (t) => !t.done && !t.isGoal && !t.recurringId && (t.postponed ?? 0) >= STALE_AFTER;
export const staleQuestion = (t) =>
  `Reportée ${t.postponed} fois. ${t.why ? 'Ça compte toujours pour toi ?' : 'Qu’est-ce que ça t’apporterait ?'}`;

// ── Le « pour… » d'une tâche ─────────────────────────────────────
// Ce qu'elle apporte, en quelques mots (« pour avoir la tête libre »). Toujours
// facultatif et jamais réclamé. Rangé sans le « pour » du début.
export const cleanWhy = (text) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^pour(?=[\s….:]|$)[\s….:]*/i, '');

export const whyLabel = (why) => (/^(parce|car|afin|histoire)(?=\s)/i.test(why) ? why : `pour ${why}`);

// Écrit (ou efface, texte vide) le « pour… ». Pour une récurrente, il passe aussi au
// modèle et aux occurrences pas encore faites : on l'écrit une fois, il revient.
export const setTaskWhy = (state, id, text) => {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return state;
  const why = cleanWhy(text) || null;
  const rid = task.recurringId;
  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === id || (rid && t.recurringId === rid && !t.done) ? { ...t, why } : t)),
    recurring: rid ? state.recurring.map((r) => (r.id === rid ? { ...r, why } : r)) : state.recurring,
  };
};

// Une tâche qui devient une idée garde son « pour… » dans son texte
export const ideaText = (t) => (t.why ? `${t.text}, ${whyLabel(t.why)}` : t.text);

// Une seule tâche boss par jour
export const setBoss = (tasks, id) => {
  const target = tasks.find((t) => t.id === id);
  if (!target) return tasks;
  const turnOn = !target.boss;
  return tasks.map((t) => {
    if (t.id === id) return { ...t, boss: turnOn };
    if (turnOn && t.date && t.date === target.date && t.boss) return { ...t, boss: false };
    return t;
  });
};

// Déplacer une tâche vers une date (ou la liste « à planifier » avec null). Le titre
// de boss ne suit pas : il se choisit pour une journée. Une récurrente garde son jour
// prévu (fromDate) : « du mer. 23 déc. » la distingue de celle du jour.
export const moveTask = (tasks, id, date) =>
  tasks.map((t) =>
    t.id === id
      ? {
          ...t,
          ...(t.recurringId && t.date && date !== t.date && !t.fromDate ? { fromDate: t.date } : {}),
          date,
          boss: false,
          postponed: (t.postponed ?? 0) + (t.date && date !== t.date ? 1 : 0),
          // Arrivée sur un autre jour : elle se range en fin de catégorie
          rank: date === t.date ? t.rank : null,
        }
      : t,
  );

// Ranger une tâche faite à un autre jour (faite hier, cochée aujourd'hui). Ce n'est pas
// un report, et elle ne prend pas de place : aucun jour ne la refuse. Un boss vaincu
// garde son titre si le jour d'arrivée n'en a pas, sauf si le bilan du jour de départ
// l'a déjà compté : la victoire compterait deux fois.
export const moveDoneTask = (state, id, date) => {
  const task = state.tasks.find((t) => t.id === id);
  if (!task?.done || !date || date === task.date) return state;
  const taken =
    state.tasks.some((t) => t.date === date && t.boss) ||
    (state.goalBoss[date] ?? null) !== null ||
    Boolean(state.reviews[date]?.boss);
  const boss = Boolean(task.boss) && !taken && !state.reviews[task.date]?.boss;
  return { ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, date, boss, rank: null } : t)) };
};

// Les tâches faites et les récurrentes, faites ou non, restent KEEP_DONE_DAYS jours pour
// l'historique des jours passés. Une autre tâche non faite garde sa date tant qu'on ne
// l'a pas traitée (« Restées d'avant »).
export const pruneTasks = (tasks, todayKey) => {
  const limit = addDays(todayKey, -KEEP_DONE_DAYS);
  return tasks.filter((t) => (!t.done && !t.recurringId) || !t.date || t.date >= limit);
};

// Récurrente d'un jour passé restée non faite : elle compte « pas faite » dans
// l'historique de ce jour, et attend dans « Restées d'avant » tant que son modèle existe.
export const isMissedRecurring = (t, todayKey) =>
  Boolean(t.recurringId) && !t.done && Boolean(t.date) && t.date < todayKey;

// Détache les tâches des modèles récurrents `ids` qu'on supprime. Les récurrentes
// manquées gardent leur lien : sans lui, elles deviendraient des tâches en retard.
export const unlinkRecurring = (tasks, ids, todayKey) =>
  tasks.map((t) => (ids.includes(t.recurringId) && !isMissedRecurring(t, todayKey) ? { ...t, recurringId: null } : t));

// ── Étapes d'une tâche ───────────────────────────────────────────
// Une tâche se découpe en étapes, une étape en sous-étapes, et ainsi de suite sans
// limite. Une étape qui a des sous-étapes est faite quand elles le sont toutes.
export const stepsOf = (t) => (Array.isArray(t?.steps) ? t.steps : []);
export const makeStep = (text) => ({ id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text, done: false });

const setAllDone = (st, done) => ({ ...st, done, steps: stepsOf(st).map((c) => setAllDone(c, done)) });

// Recalcule l'état des étapes parentes à partir de leurs sous-étapes
const settle = (steps) =>
  steps.map((st) => {
    const kids = stepsOf(st);
    if (!kids.length) return st.steps ? { ...st, steps: undefined } : st;
    const settled = settle(kids);
    return { ...st, steps: settled, done: settled.every((c) => c.done) };
  });

const mapStep = (steps, id, fn) =>
  steps.flatMap((st) => {
    if (st.id === id) return fn(st);
    const kids = stepsOf(st);
    return kids.length ? [{ ...st, steps: mapStep(kids, id, fn) }] : [st];
  });

// Étapes du bas de l'arbre : ce sont elles qu'on compte
export const leafSteps = (steps) => steps.flatMap((st) => (stepsOf(st).length ? leafSteps(stepsOf(st)) : [st]));
export const stepProgress = (task) => {
  const leaves = leafSteps(stepsOf(task));
  return { done: leaves.filter((st) => st.done).length, total: leaves.length };
};

const withSteps = (task, steps) => {
  const settled = settle(steps);
  const allDone = settled.length > 0 && settled.every((st) => st.done);
  return {
    ...task,
    steps: settled,
    done: allDone,
    doneAt: allDone ? task.doneAt ?? new Date().toISOString() : null,
  };
};

// Cocher une étape (et toutes ses sous-étapes) ; la dernière cochée termine la tâche,
// en décocher une la rouvre
export const toggleStep = (task, stepId) =>
  withSteps(task, mapStep(stepsOf(task), stepId, (st) => [setAllDone(st, !st.done)]));

// Ajouter une étape à la tâche (parentId vide) ou une sous-étape sous une étape
export const addStep = (task, text, parentId = null) =>
  withSteps(
    task,
    parentId
      ? mapStep(stepsOf(task), parentId, (st) => [{ ...st, steps: [...stepsOf(st), makeStep(text)] }])
      : [...stepsOf(task), makeStep(text)],
  );

export const removeStep = (task, stepId) => {
  const steps = mapStep(stepsOf(task), stepId, () => []);
  // Plus d'étapes : la tâche garde son état, sinon elle suit ses étapes
  return steps.length ? withSteps(task, steps) : { ...task, steps: [] };
};

// Renommer une étape (texte vide : on ne change rien)
export const renameStep = (task, stepId, text) =>
  text.trim() ? { ...task, steps: mapStep(stepsOf(task), stepId, (st) => [{ ...st, text: text.trim() }]) } : task;

// Déplacer une étape parmi ses sœurs (même parent), à la place `toIndex`
const moveIn = (steps, stepId, toIndex) => {
  const from = steps.findIndex((st) => st.id === stepId);
  if (from >= 0) {
    const next = steps.filter((st) => st.id !== stepId);
    next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, steps[from]);
    return next;
  }
  return steps.map((st) => (stepsOf(st).length ? { ...st, steps: moveIn(stepsOf(st), stepId, toIndex) } : st));
};
export const moveStep = (task, stepId, toIndex) => ({ ...task, steps: moveIn(stepsOf(task), stepId, toIndex) });

// Modèle des étapes d'une tâche récurrente : même découpage, rien de coché
export const stepsTemplate = (steps = []) =>
  steps.map((st) => ({
    id: st.id,
    text: st.text,
    done: false,
    ...(stepsOf(st).length ? { steps: stepsTemplate(stepsOf(st)) } : {}),
  }));

// ── Tâches récurrentes ───────────────────────────────────────────
export const makeRecurring = ({ text, area, priority, days, steps = [], why = null }) => ({
  id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  text,
  area: area === 'taff' ? 'taff' : 'perso',
  priority: priority ?? DEFAULT_PRIORITY,
  days: [...days].sort(),
  steps: stepsTemplate(steps),
  ...(cleanWhy(why) ? { why: cleanWhy(why) } : {}),
});

// Raccourcis de récurrence : chaque jour, en semaine (lundi à vendredi), ou une fois
// par semaine le jour de la tâche
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const WORK_WEEK = [0, 1, 2, 3, 4];
const DAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const sameDays = (a, b) => a.length === b.length && b.every((d) => a.includes(d));

export const repeatLabel = (days = []) => {
  if (sameDays(days, ALL_DAYS)) return 'Tous les jours';
  if (sameDays(days, WORK_WEEK)) return 'En semaine';
  if (days.length === 1) return `Chaque ${DAY_NAMES[days[0]]}`;
  return [...days].sort().map((d) => DAY_NAMES[d].slice(0, 3)).join(', ');
};

// Jours de répétition d'un raccourci, pour une tâche posée le jour `key`
export const repeatDays = (kind, key) =>
  kind === 'daily' ? ALL_DAYS : kind === 'weekdays' ? WORK_WEEK : kind === 'weekly' ? [weekdayIndex(parseDateKey(key))] : [];

// Pose les tâches récurrentes du jour qui ne l'ont pas encore été. Renvoie l'état
// tel quel s'il n'y a rien à faire.
// workDay === false : jour sans taff dans la Semaine, les récurrentes taff ne sont pas
// posées (et pas marquées : si du taff apparaît ce jour-là, elles arrivent).
// onlyOlder : seulement les modèles créés avant ce jour (rattrapage des jours passés)
export function ensureRecurring(state, key, { workDay = true, onlyOlder = false } = {}) {
  const wd = weekdayIndex(parseDateKey(key));
  const done = state.recurringGen[key] ?? [];
  // Jour sans taff : les récurrentes taff déjà posées et pas faites s'en vont (elles
  // reviendront si du taff apparaît dans la Semaine ce jour-là)
  if (!workDay) {
    // Celle ramenée d'un autre jour (fromDate) reste : on l'a choisie pour ce jour-là
    const stray = state.tasks.filter(
      (t) => t.recurringId && t.date === key && !t.done && !t.fromDate && areaOf(t) === 'taff',
    );
    if (stray.length) {
      const ids = stray.map((t) => t.recurringId);
      return ensureRecurring(
        {
          ...state,
          tasks: state.tasks.filter((t) => !stray.includes(t)),
          recurringGen: { ...state.recurringGen, [key]: done.filter((id) => !ids.includes(id)) },
        },
        key,
        { workDay },
      );
    }
  }
  const due = state.recurring.filter(
    (r) =>
      r.days.includes(wd) &&
      !done.includes(r.id) &&
      (workDay || r.area !== 'taff') &&
      (!onlyOlder || (createdKey(r) !== null && createdKey(r) < key)),
  );
  if (!due.length) return state;
  const created = due.map((r) => ({
    ...makeTask({ text: r.text, area: r.area, date: key, priority: r.priority, why: r.why }),
    id: `task_${r.id}_${key}`,
    recurringId: r.id,
    // Elle revient avec ses étapes, toutes à refaire
    ...(stepsOf(r).length ? { steps: stepsTemplate(stepsOf(r)) } : {}),
  }));
  // On ne garde la trace que des jours récents
  const gen = Object.fromEntries(
    Object.entries(state.recurringGen).filter(([k]) => k >= addDays(key, -7)),
  );
  return {
    ...state,
    tasks: [...state.tasks, ...created],
    recurringGen: { ...gen, [key]: [...done, ...due.map((r) => r.id)] },
  };
}

// Jours où l'appli ne s'est pas ouverte : leurs récurrentes n'ont pas été posées, et ne
// passeraient donc pas dans « Restées d'avant ». On les pose à la réouverture, non faites,
// pour les jours qui suivent le dernier jour posé (recurringGen), sur BACKFILL_DAYS jours
// au plus. Seuls les modèles déjà créés ce jour-là comptent ; une récurrente taff, les
// jours de taff seulement (isWorkDay, d'après la Semaine).
export const BACKFILL_DAYS = 7;
export function backfillRecurring(state, todayKey, isWorkDay = () => true) {
  const posted = Object.keys(state.recurringGen).filter((k) => k < todayKey).sort();
  const last = posted[posted.length - 1];
  if (!last) return state;
  let s = state;
  const from = [addDays(last, 1), addDays(todayKey, -BACKFILL_DAYS)].sort()[1];
  for (let key = from; key < todayKey; key = addDays(key, 1)) {
    s = ensureRecurring(s, key, { workDay: isWorkDay(key), onlyOlder: true });
  }
  return s;
}

// ── Saisie rapide ────────────────────────────────────────────────
// « Relancer le client #taff ! demain » : domaine (#taff, #perso…), « ! » pour en
// faire le boss, « demain » ou « plus tard » en fin de ligne.
const TAFF_TAGS = ['taff', 'taf', 'travail', 'boulot', 'work', 'job'];
const PERSO_TAGS = ['perso', 'maison', 'vie', 'home', 'privé', 'prive'];

export function parseQuickAdd(input) {
  let text = ` ${input} `;
  const result = { area: null, boss: false, when: null };

  text = text.replace(/\s#([\p{L}]+)(?=\s)/giu, (match, tag) => {
    const t = tag.toLowerCase();
    if (TAFF_TAGS.includes(t)) result.area = 'taff';
    else if (PERSO_TAGS.includes(t)) result.area = 'perso';
    else return match;
    return ' ';
  });

  text = text.replace(/\s!(?=\s)/, () => {
    result.boss = true;
    return ' ';
  });

  text = text.replace(/\s@?demain(?=\s)\s*$/i, () => {
    result.when = 'tomorrow';
    return ' ';
  });
  text = text.replace(/\s@?plus tard(?=\s)\s*$/i, () => {
    result.when = 'later';
    return ' ';
  });

  result.text = text.replace(/\s{2,}/g, ' ').trim();
  return result;
}

export const makeTask = ({ text, area, date, boss = false, priority = DEFAULT_PRIORITY, why = null }) => ({
  id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  text,
  area: area === 'taff' ? 'taff' : 'perso',
  date: date ?? null,
  boss,
  priority: boss ? 'must' : priority,
  done: false,
  doneAt: null,
  postponed: 0,
  createdAt: new Date().toISOString(),
  ...(cleanWhy(why) ? { why: cleanWhy(why) } : {}),
});

// ── Bilan ────────────────────────────────────────────────────────
export function daySummary(dayTasks) {
  const boss = dayTasks.find((t) => t.boss) ?? null;
  return {
    total: dayTasks.length,
    done: dayTasks.filter((t) => t.done).length,
    boss: boss ? { text: boss.text, done: boss.done } : null,
  };
}

// Boss des derniers jours, pour la frise : 'won', 'lost' ou 'none'
export function bossHistory(tasks, reviews, todayKey, days = 14) {
  const out = [];
  for (let i = days; i >= 1; i--) {
    const key = addDays(todayKey, -i);
    const boss = tasks.find((t) => t.date === key && t.boss) ?? null;
    const review = reviews[key];
    let state = 'none';
    if (boss) state = boss.done ? 'won' : 'lost';
    else if (review?.boss) state = review.boss.done ? 'won' : 'lost';
    out.push({ key, state });
  }
  return out;
}

// ── Jours précédents ─────────────────────────────────────────────
// Les tâches faites restent KEEP_DONE_DAYS jours dans la liste, les non faites gardent
// leur date (« Restées d'avant ») : de quoi revoir chaque journée passée. Une tâche
// reportée apparaît au jour où elle a été reportée, pas à celui d'origine.
export const pastDays = (tasks, reviews, todayKey) =>
  [...new Set([...tasks.map((t) => t.date), ...Object.keys(reviews ?? {})])]
    .filter((d) => typeof d === 'string' && d < todayKey)
    .sort()
    .reverse();

// Récurrentes manquées : jusqu'au 19 décembre 2026, une récurrente non faite était
// effacée le lendemain, et elle n'est posée que les jours où l'appli s'ouvre. Pour
// l'historique, on la reconstitue d'après son modèle : un jour prévu, après celui de sa
// création, sans tâche de ce modèle ce jour-là, elle compte « pas faite ». Les jours
// dont recurringGen garde la trace (7 derniers), seul ce qui a été posé compte. Une
// récurrente taff ne compte que les jours de taff (isWorkDay, d'après la Semaine).
const createdKey = (r) => {
  const ts = Number(/^rec_(\d{12,})_/.exec(String(r?.id ?? ''))?.[1]);
  return ts > 0 ? dateKey(new Date(ts)) : null;
};

export function missedRecurring(state, todayKey, isWorkDay = () => true) {
  // Une récurrente ramenée à un autre jour compte aussi pour son jour prévu (fromDate)
  const taken = new Set(
    state.tasks
      .filter((t) => t.recurringId && t.date)
      .flatMap((t) => [`${t.recurringId}|${t.date}`, ...(t.fromDate ? [`${t.recurringId}|${t.fromDate}`] : [])]),
  );
  const out = [];
  for (let i = KEEP_DONE_DAYS; i >= 1; i--) {
    const key = addDays(todayKey, -i);
    const wd = weekdayIndex(parseDateKey(key));
    const gen = state.recurringGen[key];
    state.recurring.forEach((r) => {
      const created = createdKey(r);
      // Le jour de sa création, la tâche d'origine (ou la séance de l'étape d'avant) tient lieu d'occurrence
      if (taken.has(`${r.id}|${key}`) || (created !== null && key <= created)) return;
      const due = gen
        ? gen.includes(r.id)
        : created !== null && r.days.includes(wd) && (r.area !== 'taff' || isWorkDay(key));
      if (!due) return;
      out.push({
        id: `missed_${r.id}_${key}`,
        text: r.text,
        area: r.area,
        priority: r.priority,
        date: key,
        done: false,
        boss: false,
        postponed: 0,
        recurringId: r.id,
        missed: true,
      });
    });
  }
  return out;
}

// Cocher ou décocher une tâche d'un jour passé, depuis « Jours précédents ». Une
// récurrente reconstituée (missed) devient une vraie tâche, faite ce jour-là ; décochée
// ensuite, elle reste comme récurrente pas faite.
export function togglePastTask(state, task) {
  const now = new Date().toISOString();
  if (task.missed) {
    if (state.tasks.some((t) => t.recurringId === task.recurringId && t.date === task.date)) return state;
    const rec = state.recurring.find((r) => r.id === task.recurringId);
    const made = makeTask({ text: task.text, area: task.area, date: task.date, priority: task.priority, why: rec?.why });
    return { ...state, tasks: [...state.tasks, { ...made, recurringId: task.recurringId, done: true, doneAt: now }] };
  }
  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === task.id ? { ...t, done: !t.done, doneAt: t.done ? null : now } : t)),
  };
}

const GROUP_ORDER = ['must', 'should', 'could'];
export function dayHistory(tasks, reviews, key) {
  const list = tasks
    .filter((t) => t.date === key)
    .sort(
      (a, b) =>
        Number(Boolean(b.boss)) - Number(Boolean(a.boss)) ||
        GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b)) ||
        areaOf(a).localeCompare(areaOf(b)),
    );
  return { key, tasks: list, done: list.filter((t) => t.done).length, review: reviews?.[key] ?? null };
}

// ── Objectifs du jour de la Semaine ──────────────────────────────
// Ils vivent dans planner_daily_goals (une liste par jour, clé weekPlannerDayKey) et
// s'ajoutent à la todo à la main. Le domaine et la catégorie sont rangés sur
// l'objectif lui-même ; la Semaine les conserve en le modifiant.
export const GOAL_PREFIX = 'goal:';

export const goalsOfDay = (dailyGoals, date) => {
  const g = dailyGoals?.[weekPlannerDayKey(date)];
  if (!g) return [];
  if (Array.isArray(g)) return g;
  return g.text ? [{ id: 'legacy', text: g.text, done: g.done ?? false }] : [];
};

export const goalAsTask = (goal, date) => ({
  id: `${GOAL_PREFIX}${goal.id}`,
  goalId: goal.id,
  isGoal: true,
  text: goal.text,
  area: goal.area === 'taff' ? 'taff' : 'perso',
  priority: priorityOf(goal),
  rank: Number.isFinite(goal.rank) ? goal.rank : null,
  date,
  done: !!goal.done,
  boss: false,
  postponed: 0,
  linked: (goal.questIds?.length ?? 0) + (goal.weekGoalIds?.length ?? 0) > 0,
  ...(goal.why ? { why: goal.why } : {}),
});

const goalLinks = (g) => [...(g.questIds ?? []), ...(g.weekGoalIds ?? [])];

// Cibles (quête ou objectif de la semaine) dont tous les objectifs reliés ce jour-là
// sont cochés. Même règle que la Semaine.
export const completeLinks = (goals) => {
  const complete = new Set();
  new Set(goals.flatMap(goalLinks)).forEach((id) => {
    if (goals.filter((g) => goalLinks(g).includes(id)).every((g) => g.done)) complete.add(id);
  });
  return complete;
};

// Cibles qui deviennent complètes (true) ou cessent de l'être (false)
export const linkChanges = (before, after) => {
  const a = completeLinks(before);
  const b = completeLinks(after);
  return [
    ...[...b].filter((id) => !a.has(id)).map((id) => ({ id, done: true })),
    ...[...a].filter((id) => !b.has(id)).map((id) => ({ id, done: false })),
  ];
};
