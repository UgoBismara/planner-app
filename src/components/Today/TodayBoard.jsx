import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Feather,
  Flame,
  GripVertical,
  History,
  Inbox,
  PartyPopper,
  Sparkles,
  MoonStar,
  Pin,
  Plus,
  Settings2,
  Sun,
  Swords,
  Repeat,
  Rocket,
  Lightbulb,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useLocalStorage, writeStoredValue } from '../../hooks/useLocalStorage';
import {
  TODAY_KEY,
  AREAS,
  emptyState,
  normalizeState,
  dateKey,
  addDays,
  parseDateKey,
  weekPlannerDayKey,
  workWindow,
  workHoursLabel,
  autoArea,
  tasksOn,
  inboxTasks,
  overdueTasks,
  setBoss,
  moveTask,
  moveDoneTask,
  pruneTasks,
  parseQuickAdd,
  makeTask,
  daySummary,
  bossHistory,
  pastDays,
  dayHistory,
  PRIORITIES,
  DEFAULT_PRIORITY,
  priorityOf,
  weekdayIndex,
  GOAL_PREFIX,
  goalsOfDay,
  goalAsTask,
  completeLinks,
  linkChanges,
  isStale,
  staleQuestion,
  priorityLabel,
  cleanWhy,
  whyLabel,
  setTaskWhy,
  ideaText,
  stepsOf,
  addStep,
  removeStep,
  renameStep,
  moveStep,
  stepsTemplate,
  stepProgress,
  toggleStep,
  makeRecurring,
  ensureRecurring,
  backfillRecurring,
  unlinkRecurring,
  togglePastTask,
  MAX_MUST,
  areaOf,
  groupOf,
  limitOf,
  hasRoom,
  fitPriority,
  sortByRank,
  WORK_WEEK,
  repeatLabel,
  repeatDays,
} from '../../data/today';
import {
  QUESTS_KEY,
  QUEST_LOG_KEY,
  WEEK_LOG_KEY,
  typeOf as questTypeOf,
  isDailyQuest,
  emptyWeek,
  weekKeyOf,
  dateKey as questDateKey,
} from '../../data/quests';
import { IDEAS_KEY, makeIdea } from '../../data/ideas';
import { plannerWeekKey, dayActivities } from '../../data/eventReminders';
import SportToday from '../Sport/SportToday';
import { useSportDoneOn } from '../Sport/useSport';
import { SPORT_KEY, emptySport, sportDoneDays } from '../../data/sportPlan';
import { pushSupport, currentEndpoint, subscribePush, unsubscribePush, sendTestPush } from '../../data/pushClient';
import { isRenfoRecurring } from '../../data/renfoPlan';
import './TodayBoard.css';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const longDate = (key) =>
  parseDateKey(key).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
// « mer. 23 déc. » : le jour prévu d'une récurrente manquée
const shortDate = (key) =>
  parseDateKey(key).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p.id, label: p.short }));
const GROUP_ICONS = { must: Flame, should: Sparkles, could: Feather };
// Options de catégorie, celles sans place grisées
const priorityOptions = (hasPlace) => PRIORITY_OPTIONS.map((o) => ({ ...o, disabled: !hasPlace(o.value) }));

const greeting = (d) => (d.getHours() < 12 ? 'Bonjour' : d.getHours() < 18 ? 'Bon après-midi' : 'Bonsoir');

// onOpenTab : ouvre un autre onglet de l'appli (le programme de l'onglet Sport)
export default function TodayBoard({ onOpenTab }) {
  // Horloge : la liste bascule à l'heure du taff, et le jour change à minuit
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const todayKey = dateKey(now);
  const tomorrowKey = addDays(todayKey, 1);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const [raw, setRaw] = useLocalStorage(TODAY_KEY, emptyState());
  const state = normalizeState(raw);
  const { settings, tasks, reviews, goalPicks, recurring, prepared, goalBoss } = state;
  const update = (fn) => setRaw((prev) => fn(normalizeState(prev)));
  const setTasks = (fn) => update((s) => ({ ...s, tasks: fn(s.tasks) }));

  // Objectifs du jour : affichés et cochés ici, avec les mêmes effets que dans la Semaine
  const [dailyGoals, setDailyGoals] = useLocalStorage('planner_daily_goals', {});
  const [quests] = useLocalStorage(QUESTS_KEY, []);
  const [, setQuestLog] = useLocalStorage(QUEST_LOG_KEY, {});
  const [, setWeekQuestLog] = useLocalStorage(WEEK_LOG_KEY, {});
  const [, setIdeas] = useLocalStorage(IDEAS_KEY, []);


  const goals = goalsOfDay(dailyGoals, now);

  // Le taff vient de la Semaine (lecture seule) : jours et horaires d'après ses
  // événements de type Travail, pour aujourd'hui et demain
  const todayDate = parseDateKey(todayKey);
  const tomorrowDate = parseDateKey(tomorrowKey);
  const [weekToday] = useLocalStorage(plannerWeekKey(todayDate), []);
  const [weekTomorrow] = useLocalStorage(plannerWeekKey(tomorrowDate), []);
  const [calRecurring] = useLocalStorage('planner_recurring', []);
  const [calExceptions] = useLocalStorage('planner_recurring_exceptions', []);
  const [calOverrides] = useLocalStorage('planner_recurring_overrides', {});
  const calendar = { recurring: calRecurring, exceptions: calExceptions, overrides: calOverrides };
  const workToday = workWindow(dayActivities(todayDate, weekPlannerDayKey(todayDate), { ...calendar, weekData: weekToday }));
  const workTomorrow = workWindow(
    dayActivities(tomorrowDate, weekPlannerDayKey(tomorrowDate), { ...calendar, weekData: weekTomorrow }),
  );
  const workOn = (key) => (key === todayKey ? workToday : key === tomorrowKey ? workTomorrow : null);

  // Jour de taff d'un jour passé, pour rattraper ses récurrentes : la semaine en cours
  // est connue, les précédentes seulement par les événements récurrents de type Travail.
  const pastWorkDay = (key) => {
    const d = parseDateKey(key);
    const weekData = plannerWeekKey(d) === plannerWeekKey(todayDate) ? weekToday : [];
    return Boolean(workWindow(dayActivities(d, weekPlannerDayKey(d), { ...calendar, weekData })));
  };

  // Chaque jour : ménage des vieilles tâches et pose des tâches récurrentes du jour
  // (celles du taff seulement si la Semaine a du taff ce jour-là), et de celles des jours
  // où l'appli ne s'est pas ouverte (elles vont dans « Restées d'avant »).
  // On n'écrit que s'il y a quelque chose à changer.
  // Le calcul part de la version du serveur, pas de la copie locale : un onglet resté
  // ouvert plusieurs jours (ou l'appli en localhost) écrasait sinon toute la liste avec
  // sa vieille copie au passage du jour. Hors ligne, on réessaie à la minute suivante.
  const dailyRefresh = (s) =>
    ensureRecurring(
      backfillRecurring({ ...s, tasks: pruneTasks(s.tasks, todayKey) }, todayKey, pastWorkDay),
      todayKey,
      { workDay: Boolean(workToday) },
    );
  const needsRefresh = (s) => {
    const next = dailyRefresh(s);
    return next.tasks.length !== s.tasks.length || next.recurringGen !== s.recurringGen ? next : null;
  };
  useEffect(() => {
    if (!needsRefresh(state)) return;
    writeStoredValue(TODAY_KEY, (base) => needsRefresh(normalizeState(base)), { fromServer: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, recurring.length, Boolean(workToday), nowMin]);

  // Les objectifs n'entrent dans la journée que si on les y ajoute
  const picked = goalPicks[todayKey] ?? [];
  const unpickedGoals = goals.filter((g) => !picked.includes(g.id));
  // Objectifs ajoutés à un jour, vus comme des tâches (l'un d'eux peut être le boss)
  const goalTasksOn = (key) =>
    goalsOfDay(dailyGoals, parseDateKey(key))
      .filter((g) => (goalPicks[key] ?? []).includes(g.id))
      .map((g) => ({ ...goalAsTask(g, key), boss: String(goalBoss[key] ?? '') === String(g.id) }));
  // Liste complète d'un jour : ses tâches et les objectifs qu'on y a ajoutés
  const listOn = (key) => [...tasksOn(tasks, key), ...goalTasksOn(key)];
  const dayTasks = listOn(todayKey);

  // Places : une catégorie pleine refuse les nouvelles tâches de ce jour-là
  const roomOn = (key, area, priority, exceptId = null) =>
    !key || hasRoom(listOn(key), settings, area, priority, exceptId);
  // Catégorie d'arrivée d'une tâche déplacée sur un jour : la sienne ou une moins importante
  const fitOn = (key, task) => fitPriority(listOn(key), settings, areaOf(task), priorityOf(task), task.id);
  const canMove = (task, key) => !key || task.date === key || fitOn(key, task) !== null;
  const inbox = inboxTasks(tasks);
  const overdue = overdueTasks(tasks, todayKey, { workDay: Boolean(workToday), recurring });
  const summary = daySummary(dayTasks);
  const review = reviews[todayKey];

  // Journée terminée (bilan fait) : la page passe sur demain, pour y noter la suite.
  // On peut revenir sur aujourd'hui à la main ; ce choix ne vaut que pour la journée.
  const [dayChoice, setDayChoice] = useState(null);
  const focusMode = dayChoice?.key === todayKey ? dayChoice.mode : review ? 'tomorrow' : 'today';
  const isTomorrow = focusMode === 'tomorrow';
  const focusKey = isTomorrow ? tomorrowKey : todayKey;
  const focusDate = parseDateKey(focusKey);
  const focusTasks = isTomorrow ? listOn(tomorrowKey) : dayTasks;
  const boss = focusTasks.find((t) => t.boss) ?? null;
  const showDay = (mode) => {
    setDayChoice({ key: todayKey, mode });
    setOpenTask(null);
    window.scrollTo({ top: 0 });
  };
  const history = useMemo(() => bossHistory(tasks, reviews, todayKey), [tasks, reviews, todayKey]);
  const bossWins = history.filter((h) => h.state === 'won').length;

  // Liste affichée selon l'heure : le taff pendant les horaires de taff, le perso en
  // dehors. Un choix à la main vaut jusqu'à la prochaine bascule d'horaire.
  // Pour demain : le taff d'abord si c'est un jour de taff
  // Jour sans taff dans la Semaine : pas de bascule, que le perso (une tâche taff posée
  // ce jour-là reste visible, repliée en bas)
  const focusWork = workOn(focusKey);
  const workDay = Boolean(focusWork);
  const autoView = isTomorrow ? (workDay ? 'taff' : 'perso') : autoArea(now, focusWork);
  const [manualView, setManualView] = useState(null);
  const view = !workDay ? 'perso' : manualView?.auto === `${focusKey}:${autoView}` ? manualView.view : autoView;
  const otherView = view === 'taff' ? 'perso' : 'taff';
  const showSwitch = workDay;
  const workHours = workHoursLabel(focusWork);

  const order = (list) => {
    const sorted = sortByRank(list);
    return [
      ...sorted.filter((t) => t.boss),
      ...sorted.filter((t) => !t.boss && !t.done),
      ...sorted.filter((t) => !t.boss && t.done),
    ];
  };
  const viewTasks = order(focusTasks.filter((t) => areaOf(t) === view));
  const otherTasks = order(focusTasks.filter((t) => areaOf(t) === otherView));
  const otherOpen = otherTasks.filter((t) => !t.done).length;
  const viewOpen = viewTasks.filter((t) => !t.done);
  const viewDone = viewTasks.length > 0 && viewOpen.length === 0;

  // ── Objectifs de la Semaine ──
  const writeGoalsOn = (date, fn) =>
    setDailyGoals((prev) => ({ ...prev, [weekPlannerDayKey(date)]: fn(goalsOfDay(prev, date)) }));
  const writeGoals = (fn) => writeGoalsOn(now, fn);

  // Une cible reliée (quête ou objectif de la semaine) devient complète ou cesse de
  // l'être : même effet que dans la Semaine
  const applyLink = (id, done) => {
    const quest = quests.find((q) => q.id === id);
    if (quest) {
      if (questTypeOf(quest) === 'weekly') {
        const wk = weekKeyOf(now);
        setWeekQuestLog((prev) => {
          const week = { ...emptyWeek(), ...prev[wk] };
          const count = Math.max(0, (week.counts[id] ?? 0) + (done ? 1 : -1));
          return {
            ...prev,
            [wk]: {
              ...week,
              counts: { ...week.counts, [id]: count },
              targets: { ...week.targets, [id]: week.targets[id] ?? quest.perWeek },
            },
          };
        });
      } else if (isDailyQuest(quest)) {
        const key = questDateKey(now);
        setQuestLog((prev) => {
          const day = prev[key] ?? { energy: null, done: {} };
          const doneMap = { ...day.done };
          if (done) doneMap[id] = doneMap[id] ?? 'normal';
          else delete doneMap[id];
          return { ...prev, [key]: { ...day, done: doneMap } };
        });
      }
      return;
    }
    // Objectif précis de la semaine : on ne le décoche pas s'il reste complet un autre jour
    if (!done) {
      for (let i = 0; i < 7; i++) {
        const d = new Date(now);
        d.setDate(now.getDate() - weekdayIndex(now) + i);
        if (dateKey(d) !== todayKey && completeLinks(goalsOfDay(dailyGoals, d)).has(id)) return;
      }
    }
    const wk = weekKeyOf(now);
    setWeekQuestLog((prev) => {
      const week = { ...emptyWeek(), ...prev[wk] };
      return { ...prev, [wk]: { ...week, goals: week.goals.map((g) => (g.id === id ? { ...g, done } : g)) } };
    });
  };

  const toggleGoal = (goalId) => {
    const goal = goals.find((g) => g.id === goalId);
    if (!goal) return;
    const done = !goal.done;
    const after = goals.map((g) => (g.id === goalId ? { ...g, done } : g));
    writeGoals((list) => list.map((g) => (g.id === goalId ? { ...g, done } : g)));
    // Objectif issu d'une idée : le valider valide l'idée (sens unique, comme la Semaine)
    if (done && goal.ideaId) setIdeas((prev) => prev.map((i) => (i.id === goal.ideaId ? { ...i, done: true } : i)));
    linkChanges(goals, after).forEach(({ id, done: d }) => applyLink(id, d));
  };

  const goalTaskOf = (id) => [...dayTasks, ...listOn(tomorrowKey)].find((x) => x.id === id && x.isGoal) ?? null;
  const goalIdOf = (id) => goalTaskOf(id)?.goalId ?? null;

  const setPicked = (goalId, on, key = todayKey) =>
    update((s) => {
      const list = (s.goalPicks[key] ?? []).filter((id) => id !== goalId);
      // Seuls aujourd'hui et demain comptent : les choix des jours passés partent
      const kept = Object.fromEntries(Object.entries(s.goalPicks).filter(([k]) => k >= todayKey));
      // Un objectif retiré de la journée cesse d'en être le boss
      const goalBossNext =
        !on && String(s.goalBoss[key] ?? '') === String(goalId) ? { ...s.goalBoss, [key]: null } : s.goalBoss;
      return { ...s, goalPicks: { ...kept, [key]: on ? [...list, goalId] : list }, goalBoss: goalBossNext };
    });

  // ── Actions ──
  const toggleDone = (id) => {
    if (String(id).startsWith(GOAL_PREFIX)) return toggleGoal(goalIdOf(id));
    setTasks((list) =>
      list.map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: t.done ? null : new Date().toISOString() } : t)),
    );
  };
  const removeTask = (id) => setTasks((list) => list.filter((t) => t.id !== id));
  const patchTask = (id, patch) => {
    if (String(id).startsWith(GOAL_PREFIX)) {
      const goal = goalTaskOf(id);
      if (!goal) return;
      return writeGoalsOn(parseDateKey(goal.date), (list) => list.map((g) => (g.id === goal.goalId ? { ...g, ...patch } : g)));
    }
    setTasks((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };
  // « Pour… » : ce que la tâche apporte (une récurrente le garde pour ses prochaines fois)
  const setWhy = (id, text) =>
    String(id).startsWith(GOAL_PREFIX)
      ? patchTask(id, { why: cleanWhy(text) || null })
      : update((s) => setTaskWhy(s, id, text));
  // Déplacer vers un jour : la tâche prend la première catégorie qui a de la place
  const move = (id, date) => {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    if (!date || date === task.date) return setTasks((list) => moveTask(list, id, date));
    const p = fitOn(date, task);
    if (!p) return;
    setTasks((list) => moveTask(list, id, date).map((t) => (t.id === id ? { ...t, priority: p } : t)));
  };
  const moveDone = (id, date) => update((s) => moveDoneTask(s, id, date));
  const togglePast = (task) => update((s) => togglePastTask(s, task));
  // Un seul boss par jour, tâche ou objectif de la Semaine
  const toggleBoss = (id) => {
    if (String(id).startsWith(GOAL_PREFIX)) {
      const goal = goalTaskOf(id);
      if (!goal) return;
      const d = goal.date;
      return update((s) => {
        const on = String(s.goalBoss[d] ?? '') !== String(goal.goalId);
        const kept = Object.fromEntries(Object.entries(s.goalBoss).filter(([k]) => k >= todayKey));
        return {
          ...s,
          goalBoss: { ...kept, [d]: on ? goal.goalId : null },
          tasks: on ? s.tasks.map((t) => (t.date === d && t.boss ? { ...t, boss: false } : t)) : s.tasks,
        };
      });
    }
    const task = tasks.find((t) => t.id === id);
    update((s) => ({
      ...s,
      tasks: setBoss(s.tasks, id),
      // Une tâche devient boss : l'objectif boss du même jour ne l'est plus
      goalBoss: task && !task.boss && task.date ? { ...s.goalBoss, [task.date]: null } : s.goalBoss,
    }));
  };
  // Une tâche restée d'avant, faite entre-temps : elle est cochée et rangée dans
  // les faites d'aujourd'hui, d'où on peut la décocher. Une récurrente reste à son jour
  // prévu : c'est celle de ce jour-là qui est faite, pas celle d'aujourd'hui.
  const completeOverdue = (id) =>
    setTasks((list) =>
      list.map((t) =>
        t.id !== id
          ? t
          : t.recurringId
            ? { ...t, done: true, doneAt: new Date().toISOString() }
            : { ...t, date: todayKey, done: true, doneAt: new Date().toISOString(), boss: false, rank: null },
      ),
    );
  // Ramène ce qui a de la place ; le reste attend dans « Restées d'avant »
  const bringAllOverdue = () => {
    const goalsToday = dayTasks.filter((t) => t.isGoal);
    setTasks((list) =>
      overdue.reduce((acc, t) => {
        const day = [...acc.filter((x) => x.date === todayKey), ...goalsToday];
        const p = fitPriority(day, settings, areaOf(t), priorityOf(t), t.id);
        return p ? moveTask(acc, t.id, todayKey).map((x) => (x.id === t.id ? { ...x, priority: p } : x)) : acc;
      }, list),
    );
  };

  // Ordre choisi en glissant : rang de chaque tâche de la catégorie d'arrivée, et
  // nouvelle catégorie pour la tâche glissée
  const reorder = (id, group, ids) => {
    const rankOf = (x) => ids.indexOf(x);
    setTasks((list) =>
      list.map((t) =>
        rankOf(t.id) < 0 ? t : { ...t, rank: rankOf(t.id), ...(t.id === id ? { priority: group } : {}) },
      ),
    );
    if (ids.some((x) => String(x).startsWith(GOAL_PREFIX))) {
      writeGoalsOn(focusDate, (list) =>
        list.map((g) => {
          const key = `${GOAL_PREFIX}${g.id}`;
          return rankOf(key) < 0 ? g : { ...g, rank: rankOf(key), ...(key === id ? { priority: group } : {}) };
        }),
      );
    }
  };

  // Étapes
  const onToggleStep = (taskId, stepId) =>
    setTasks((list) => list.map((t) => (t.id === taskId ? toggleStep(t, stepId) : t)));
  // Changer le découpage d'une tâche récurrente change aussi celui de ses prochaines fois
  const editSteps = (taskId, fn) =>
    update((s) => {
      const task = s.tasks.find((t) => t.id === taskId);
      if (!task) return s;
      const next = fn(task);
      return {
        ...s,
        tasks: s.tasks.map((t) => (t.id === taskId ? next : t)),
        recurring: task.recurringId
          ? s.recurring.map((r) => (r.id === task.recurringId ? { ...r, steps: stepsTemplate(next.steps) } : r))
          : s.recurring,
      };
    });
  const onAddStep = (taskId, text, parentId = null) => editSteps(taskId, (t) => addStep(t, text, parentId));
  const onRemoveStep = (taskId, stepId) => editSteps(taskId, (t) => removeStep(t, stepId));
  const onRenameStep = (taskId, stepId, text) => editSteps(taskId, (t) => renameStep(t, stepId, text));
  const onMoveStep = (taskId, stepId, toIndex) => editSteps(taskId, (t) => moveStep(t, stepId, toIndex));

  // Tâche qui traîne : on la garde (compteur remis à zéro), on en fait une idée, ou on la lâche
  const keepTask = (id) => patchTask(id, { postponed: 0 });
  const taskToIdea = (id) => {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    setIdeas((prev) => [makeIdea(ideaText(t), 'goal'), ...prev]);
    removeTask(id);
  };

  // Répéter une tâche certains jours : elle devient le modèle d'une tâche récurrente
  const setRepeat = (task, days) =>
    update((s) => {
      if (task.recurringId) {
        if (!days.length) {
          return {
            ...s,
            recurring: s.recurring.filter((r) => r.id !== task.recurringId),
            tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, recurringId: null } : t)),
          };
        }
        return {
          ...s,
          recurring: s.recurring.map((r) => (r.id === task.recurringId ? { ...r, days: [...days].sort() } : r)),
        };
      }
      if (!days.length) return s;
      const rec = makeRecurring({
        text: task.text,
        area: task.area,
        priority: task.priority,
        days,
        steps: task.steps,
        why: task.why,
      });
      const gen = task.date ? { [task.date]: [...(s.recurringGen[task.date] ?? []), rec.id] } : {};
      return {
        ...s,
        recurring: [...s.recurring, rec],
        recurringGen: { ...s.recurringGen, ...gen },
        tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, recurringId: rec.id } : t)),
      };
    });
  const deleteRecurring = (id) =>
    update((s) => ({
      ...s,
      recurring: s.recurring.filter((r) => r.id !== id),
      tasks: unlinkRecurring(s.tasks, [id], todayKey),
    }));

  // repeat : 'daily', 'weekdays' ou 'weekly' pour une tâche qui revient
  const addTask = ({ repeat = null, ...draft }) =>
    update((s) => {
      const date = repeat && !draft.date ? todayKey : draft.date;
      const task = makeTask({ ...draft, date });
      let next = [...s.tasks, task];
      if (task.boss && task.date) next = setBoss(next.map((t) => (t.id === task.id ? { ...t, boss: false } : t)), task.id);
      const days = repeat ? repeatDays(repeat, date) : [];
      if (!days.length) return { ...s, tasks: next };
      const rec = makeRecurring({ text: task.text, area: task.area, priority: task.priority, days, why: task.why });
      return {
        ...s,
        recurring: [...s.recurring, rec],
        // La tâche du jour compte comme première occurrence
        recurringGen: { ...s.recurringGen, [date]: [...(s.recurringGen[date] ?? []), rec.id] },
        tasks: next.map((t) => (t.id === task.id ? { ...t, recurringId: rec.id } : t)),
      };
    });

  // ── Préparer une journée (le matin pour aujourd'hui, le soir pour demain) ──
  const [prepareKey, setPrepareKey] = useState(null);
  const openPrepare = (key) => {
    // Les tâches récurrentes du jour préparé doivent être là pour qu'on les voie
    update((s) => ensureRecurring(s, key, { workDay: key === todayKey || key === tomorrowKey ? Boolean(workOn(key)) : true }));
    setPrepareKey(key);
  };
  // Choisir une tâche en préparant sa journée, c'est dire qu'elle compte encore :
  // son compteur de reports repart de zéro
  const planTask = (id, key, priority) =>
    setTasks((list) => moveTask(list, id, key).map((t) => (t.id === id ? { ...t, priority, postponed: 0 } : t)));
  const pickGoal = (goal, key, priority) => {
    writeGoalsOn(parseDateKey(key), (list) => list.map((g) => (g.id === goal.id ? { ...g, priority } : g)));
    setPicked(goal.id, true, key);
  };
  const finishPrepare = (key) => {
    update((s) => ({ ...s, prepared: { ...Object.fromEntries(Object.entries(s.prepared).filter(([k]) => k >= todayKey)), [key]: true } }));
    setPrepareKey(null);
  };

  // ── Panneaux ──
  const [openTask, setOpenTask] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showReview, setShowReview] = useState(false);

  const reviewTime = nowMin >= (Number(settings.reviewHour) || 19) * 60;
  const allDone = dayTasks.length > 0 && summary.done === summary.total;

  const rowProps = {
    openTask,
    setOpenTask,
    onToggle: toggleDone,
    onBoss: toggleBoss,
    onMove: move,
    onMoveDone: moveDone,
    onPatch: patchTask,
    onWhy: setWhy,
    onRemove: removeTask,
    onUnpick: (task) => setPicked(task.goalId, false, task.date ?? todayKey),
    onToggleStep,
    onAddStep,
    onRemoveStep,
    onRenameStep,
    onMoveStep,
    onKeep: keepTask,
    onIdea: taskToIdea,
    onRepeat: setRepeat,
    canMove,
    roomFor: (task, p) => roomOn(task.date, areaOf(task), p, task.id),
    // Bouton des tâches « À planifier » : vers le jour affiché
    planKey: focusKey,
    planLabel: isTomorrow ? 'Demain' : 'Auj.',
    recurring,
    todayKey,
    tomorrowKey,
    onOpenTab,
  };

  return (
    <div className="td-board">
      {/* En-tête : la date, l'avancement de la liste affichée */}
      <header className={`td-hero ${view}${viewDone && !isTomorrow ? ' full' : ''}${isTomorrow ? ' tomorrow' : ''}`}>
        <div className="td-hero-text">
          <p className="td-hero-greet">
            {isTomorrow ? (
              <>
                <MoonStar size={12} /> {review ? 'Journée terminée · on prépare demain' : 'On prépare demain'}
              </>
            ) : (
              greeting(now)
            )}
          </p>
          <h2 className="td-title">{isTomorrow ? `Demain, ${longDate(tomorrowKey)}` : longDate(todayKey)}</h2>
          <p className="td-hero-sub">
            {isTomorrow
              ? focusTasks.length === 0
                ? 'Note ce qui t’attend, la tête sera plus légère.'
                : `${focusTasks.length} tâche${focusTasks.length > 1 ? 's' : ''} prévue${focusTasks.length > 1 ? 's' : ''}`
              : viewTasks.length === 0
                ? 'Rien de prévu pour l’instant'
                : viewDone
                  ? view === 'taff'
                    ? 'Liste taff vide. Bien joué.'
                    : 'Liste perso vide. Le reste est à toi.'
                  : `Encore ${viewOpen.length} à faire`}
          </p>
          <button className="td-day-link" onClick={() => showDay(isTomorrow ? 'today' : 'tomorrow')}>
            {isTomorrow ? (
              <>
                <Undo2 size={13} /> Revoir aujourd’hui
              </>
            ) : (
              <>
                Voir demain <ArrowRight size={13} />
              </>
            )}
          </button>
        </div>
        {!isTomorrow && viewTasks.length > 0 && (
          <ProgressRing done={viewTasks.length - viewOpen.length} total={viewTasks.length} />
        )}
        <button className="td-icon-btn td-hero-settings" onClick={() => setShowSettings(true)} aria-label="Réglages">
          <Settings2 size={17} />
        </button>
      </header>

      {!prepared[focusKey] && (
        <button className="td-prepare-cta" onClick={() => openPrepare(focusKey)}>
          <span className="td-prepare-icon">
            <Sun size={18} />
          </span>
          <span>
            <strong>{isTomorrow ? 'Préparer demain pas à pas' : 'Préparer ma journée'}</strong>
            <small>
              {isTomorrow
                ? 'Trier, remplir chaque catégorie, choisir le boss'
                : 'Choisir ce que je fais aujourd’hui, en une minute'}
            </small>
          </span>
          <ArrowRight size={16} />
        </button>
      )}

      {showSwitch && (
        <div className={`td-view-switch ${view}`} role="tablist" aria-label="Liste affichée">
          {AREAS.map(({ id, label }) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              className={view === id ? 'on' : ''}
              onClick={() => setManualView(id === autoView ? null : { view: id, auto: `${focusKey}:${autoView}` })}
            >
              <span className={`td-area-dot ${id}`} /> {label}
              <span className="td-view-hours">{id === 'taff' ? workHours : 'hors taff'}</span>
            </button>
          ))}
        </div>
      )}

      <QuickAdd
        key={`${focusKey}-${view}`}
        defaultArea={view}
        todayKey={todayKey}
        tomorrowKey={tomorrowKey}
        hasBoss={!!boss}
        settings={settings}
        roomFor={(area, p, key) => roomOn(key, area, p)}
        onAdd={addTask}
        fixedKey={isTomorrow ? tomorrowKey : null}
        placeholder={isTomorrow ? 'Ajouter pour demain…' : 'Ajouter une tâche…'}
      />

      {viewDone && !isTomorrow && (
        <div className="td-cheer">
          <span className="td-cheer-icon">
            <PartyPopper size={22} />
          </span>
          <span>
            <strong>{view === 'taff' ? 'Liste taff vide' : 'Liste perso vide'}</strong>
            <small>
              {viewTasks.length} tâche{viewTasks.length > 1 ? 's' : ''} faite{viewTasks.length > 1 ? 's' : ''}
              {boss?.done ? ', boss compris' : ''}. Profite.
            </small>
          </span>
        </div>
      )}

      {/* Rangée par importance, chaque catégorie avec ses places ; on réordonne en glissant */}
      <PriorityGroups
        tasks={viewOpen}
        settings={settings}
        rowProps={rowProps}
        onReorder={reorder}
        hasPlace={(p, exceptId) => roomOn(focusKey, view, p, exceptId)}
        isTomorrow={isTomorrow}
      />

      {!boss && viewOpen.length > 0 && (
        <BossPicker
          candidates={viewOpen}
          onPick={toggleBoss}
          label={isTomorrow ? 'Choisir le boss de demain' : 'Choisir le boss du jour'}
        />
      )}

      {/* Les séances de sport du jour (onglet Sport), à cocher sans changer d'onglet : dans la
          liste perso seulement, pas pendant le taff */}
      {view === 'perso' && <SportToday dayKey={focusKey} isTomorrow={isTomorrow} onOpenTab={onOpenTab} />}

      {viewTasks.length === 0 && (
        <p className="td-empty">
          {isTomorrow
            ? `Rien de prévu ${view === 'taff' ? 'au taff' : 'en perso'} pour demain. Note ce qui te vient, sans tout remplir.`
            : view === 'taff'
              ? 'Rien de prévu au taff. Ajoute seulement ce qui compte aujourd’hui.'
              : 'Rien de prévu en perso. Ajoute seulement ce qui compte aujourd’hui.'}
        </p>
      )}

      {viewTasks.some((t) => t.done) && (
        <Fold icon={<Check size={15} />} title="Fait" count={viewTasks.length - viewOpen.length} className="td-done-fold">
          <ul className="td-list">
            {viewTasks
              .filter((t) => t.done)
              .map((t) => (
                <TaskRow key={t.id} task={t} {...rowProps} />
              ))}
          </ul>
        </Fold>
      )}

      <div className="td-folds">
      {!isTomorrow && unpickedGoals.length > 0 && (
        <Fold
          icon={<Pin size={15} />}
          title="Objectifs de la Semaine"
          count={unpickedGoals.filter((g) => !g.done).length}
        >
          {unpickedGoals.map((g) => (
            <div key={g.id} className={`td-mini-row${g.done ? ' done' : ''}`}>
              <span className="td-mini-text">{g.text}</span>
              {g.done ? (
                <span className="td-muted">fait</span>
              ) : (
                <button className="td-small-btn" onClick={() => setPicked(g.id, true)}>
                  <Plus size={13} /> Ajouter à la journée
                </button>
              )}
            </div>
          ))}
        </Fold>
      )}
      {otherTasks.length > 0 && (
        <Fold
          icon={<span className={`td-area-dot ${otherView}`} />}
          title={
            otherView === 'taff'
              ? `Taff (${workHours || (isTomorrow ? 'pas demain' : 'pas aujourd’hui')})`
              : 'Perso, hors taff'
          }
          count={otherOpen}
        >
          <ul className="td-list">
            {otherTasks.map((t) => (
              <TaskRow key={t.id} task={t} {...rowProps} />
            ))}
          </ul>
        </Fold>
      )}
      {!isTomorrow && overdue.length > 0 && (
        <Fold icon={<Undo2 size={15} />} title="Restées d’avant" count={overdue.length} warn>
          <button className="td-link td-fold-action" onClick={bringAllOverdue}>
            Tout ramener à aujourd’hui
          </button>
          {overdue.map((t) => (
            <div key={t.id} className="td-mini-row">
              <button className="td-check" onClick={() => completeOverdue(t.id)} aria-label="Marquer faite" />
              <span className={`td-area-dot ${areaOf(t)}`} />
              <span className="td-mini-text">
                {t.text}
                {t.recurringId && <span className="td-from">{shortDate(t.date)}</span>}
              </span>
              <button className="td-small-btn" disabled={!canMove(t, todayKey)} onClick={() => move(t.id, todayKey)}>
                {canMove(t, todayKey) ? 'Aujourd’hui' : 'Journée pleine'}
              </button>
              <button className="td-small-btn ghost" onClick={() => move(t.id, null)} aria-label="Plus tard" title="Plus tard">
                <Inbox size={14} />
              </button>
              <button
                className="td-small-btn ghost danger"
                onClick={() => removeTask(t.id)}
                aria-label={`Supprimer « ${t.text} »`}
                title="Supprimer"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </Fold>
      )}

      {inbox.length > 0 && (
        <Fold icon={<Inbox size={15} />} title="À planifier" count={inbox.length}>
          <ul className="td-list">
            {inbox.map((t) => (
              <TaskRow key={t.id} task={t} inbox {...rowProps} />
            ))}
          </ul>
        </Fold>
      )}
      {!isTomorrow && <PastDays tasks={tasks} reviews={reviews} todayKey={todayKey} onMoveDone={moveDone} onToggle={togglePast} />}
      </div>

      <section className="td-review-cta">
        {review ? (
          <p className="td-review-done">
            <Check size={16} /> Journée terminée · {review.done}/{review.total} tâches
            {review.boss ? (review.boss.done ? ' · boss vaincu' : ' · boss reporté') : ''}
            <button className="td-link" onClick={() => setShowReview(true)}>
              Refaire le bilan
            </button>
          </p>
        ) : (
          <button
            className={`td-review-btn${reviewTime || allDone ? ' ready' : ''}`}
            onClick={() => setShowReview(true)}
          >
            <MoonStar size={16} /> Terminer ma journée
          </button>
        )}
        {review && !isTomorrow && (
          <button className="td-review-btn ready" onClick={() => showDay('tomorrow')}>
            Passer à demain <ArrowRight size={16} />
          </button>
        )}
      </section>

      {showSettings && (
        <SettingsPanel
          settings={settings}
          recurring={recurring}
          onDeleteRecurring={deleteRecurring}
          onClose={() => setShowSettings(false)}
          onSave={(s) => update((st) => ({ ...st, settings: s }))}
        />
      )}

      {prepareKey && (
        <PreparePanel
          dayKey={prepareKey}
          isToday={prepareKey === todayKey}
          planned={listOn(prepareKey).filter((t) => !t.done)}
          overdue={prepareKey === todayKey ? overdue : []}
          goals={goalsOfDay(dailyGoals, parseDateKey(prepareKey)).filter(
            (g) => !g.done && !(goalPicks[prepareKey] ?? []).includes(g.id),
          )}
          inbox={inbox}
          defaultArea={view}
          settings={settings}
          roomFor={(area, p, exceptId) => roomOn(prepareKey, area, p, exceptId)}
          onPlan={(id, p) => planTask(id, prepareKey, p)}
          onUnplan={(t) => (t.isGoal ? setPicked(t.goalId, false, prepareKey) : move(t.id, null))}
          onBoss={toggleBoss}
          onPickGoal={(g, p) => pickGoal(g, prepareKey, p)}
          onIdea={taskToIdea}
          onRemove={removeTask}
          onAdd={addTask}
          onClose={() => setPrepareKey(null)}
          onDone={() => finishPrepare(prepareKey)}
        />
      )}

      {showReview && (
        <ReviewPanel
          todayKey={todayKey}
          dayTasks={dayTasks}
          previous={review}
          tomorrowList={listOn(tomorrowKey)}
          settings={settings}
          history={history}
          wins={bossWins}
          onClose={() => setShowReview(false)}
          onApply={({ decisions, note }) => {
            update((s) => {
              const sum = daySummary(dayTasks);
              let list = s.tasks;
              Object.entries(decisions).forEach(([id, choice]) => {
                if (choice === 'tomorrow') {
                  // Demain garde ses places : la tâche descend de catégorie si la sienne est pleine
                  const t = list.find((x) => x.id === id);
                  const day = [
                    ...list.filter((x) => x.date === tomorrowKey && x.id !== id),
                    ...listOn(tomorrowKey).filter((x) => x.isGoal),
                  ];
                  const p = t ? (fitPriority(day, settings, areaOf(t), priorityOf(t), id) ?? priorityOf(t)) : null;
                  list = moveTask(list, id, tomorrowKey).map((x) => (x.id === id && p ? { ...x, priority: p } : x));
                }
                else if (choice === 'later') list = moveTask(list, id, null);
                else if (choice === 'drop') list = list.filter((t) => t.id !== id);
                else if (choice === 'idea') {
                  const t = list.find((x) => x.id === id);
                  if (t) setIdeas((prev) => [makeIdea(ideaText(t), 'goal'), ...prev]);
                  list = list.filter((x) => x.id !== id);
                }
              });
              return {
                ...s,
                tasks: list,
                reviews: {
                  ...s.reviews,
                  [todayKey]: { ...sum, note: note.trim(), at: new Date().toISOString() },
                },
              };
            });
            setShowReview(false);
            // Journée terminée : la page passe sur demain, prête à recevoir la suite
            setDayChoice(null);
            setOpenTask(null);
            window.scrollTo({ top: 0 });
          }}
        />
      )}
    </div>
  );
}


// ── Anneau d'avancement ──────────────────────────────────────────
function ProgressRing({ done, total }) {
  const r = 25;
  const c = 2 * Math.PI * r;
  const pct = total ? done / total : 0;
  return (
    <div className={`td-ring${total && done === total ? ' full' : ''}`} role="img" aria-label={`${done} sur ${total} faites`}>
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle className="td-ring-track" cx="30" cy="30" r={r} />
        <circle
          className="td-ring-fill"
          cx="30"
          cy="30"
          r={r}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
        />
      </svg>
      <span className="td-ring-label">
        {done === total && total ? <Check size={20} strokeWidth={3} /> : (
          <>
            {done}
            <small>/{total}</small>
          </>
        )}
      </span>
    </div>
  );
}

// ── Catégories et tri en glissant ────────────────────────────────
// Chaque catégorie montre ses places (points pleins = prises). On attrape une tâche par
// sa poignée pour la remonter, la descendre ou la changer de catégorie ; une catégorie
// pleine refuse la tâche. Le boss reste en tête de « Ça compte ».
function PriorityGroups({ tasks, settings, rowProps, onReorder, hasPlace, isTomorrow }) {
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  const rootRef = useRef(null);
  dragRef.current = drag;

  const base = Object.fromEntries(
    PRIORITIES.map((p) => [p.id, tasks.filter((t) => groupOf(t) === p.id)]),
  );

  // Pendant le glisser, la tâche est retirée de sa place et posée à l'endroit visé
  const groups = { ...base };
  let dragged = null;
  if (drag) {
    dragged = tasks.find((t) => t.id === drag.id) ?? null;
    PRIORITIES.forEach((p) => {
      groups[p.id] = base[p.id].filter((t) => t.id !== drag.id);
    });
    if (dragged) {
      const list = groups[drag.group];
      const bossCount = list.filter((t) => t.boss).length;
      const at = Math.min(bossCount + drag.index, list.length);
      groups[drag.group] = [...list.slice(0, at), { ...dragged, placeholder: true }, ...list.slice(at)];
    }
  }

  useEffect(() => {
    if (!drag) return undefined;
    const onMove = (e) => {
      const d = dragRef.current;
      if (!d || !rootRef.current) return;
      e.preventDefault();
      const y = e.clientY;
      // Défilement quand on approche du bord de l'écran
      if (y < 70) window.scrollBy(0, -12);
      else if (y > window.innerHeight - 120) window.scrollBy(0, 12);

      const sections = [...rootRef.current.querySelectorAll('[data-group]')];
      if (!sections.length) return;
      let target = sections.find((el) => {
        const r = el.getBoundingClientRect();
        return y >= r.top && y <= r.bottom;
      });
      if (!target) {
        target = y < sections[0].getBoundingClientRect().top ? sections[0] : sections[sections.length - 1];
      }
      let group = target.dataset.group;
      let blocked = null;
      if (group !== d.from && !hasPlace(group, d.id)) {
        blocked = group;
        group = d.group;
      }
      const host = rootRef.current.querySelector(`[data-group="${group}"]`);
      const rows = host ? [...host.querySelectorAll('[data-row]:not(.td-placeholder)')] : [];
      const index = rows.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2 < y;
      }).length;
      setDrag((prev) => (prev ? { ...prev, top: y - prev.offset, group, index: blocked ? prev.index : index, blocked } : prev));
    };
    const onUp = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      const others = base[d.group].filter((t) => t.id !== d.id && !t.boss).map((t) => t.id);
      const ids = [...others.slice(0, d.index), d.id, ...others.slice(d.index)];
      const moved = d.group !== d.from || base[d.from].filter((t) => !t.boss).findIndex((t) => t.id === d.id) !== d.index;
      if (moved) onReorder(d.id, d.group, ids);
    };
    const onCancel = () => setDrag(null);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.id]);

  const startDrag = (e, task) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const row = e.currentTarget.closest('.td-task');
    if (!row) return;
    const r = row.getBoundingClientRect();
    const group = groupOf(task);
    rowProps.setOpenTask(null);
    setDrag({
      id: task.id,
      text: task.text,
      from: group,
      group,
      index: base[group].filter((t) => !t.boss).findIndex((t) => t.id === task.id),
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
      offset: e.clientY - r.top,
      blocked: null,
    });
  };

  if (!tasks.length) return null;
  return (
    <div className={`td-groups${drag ? ' dragging' : ''}`} ref={rootRef}>
      {PRIORITIES.map((p) => {
        const list = groups[p.id];
        if (!list.length && !drag) return null;
        const Icon = GROUP_ICONS[p.id];
        const max = limitOf(settings, p.id) ?? MAX_MUST;
        // Tâches non faites de la liste affichée, la tâche glissée comprise là où elle est posée
        const used = list.length;
        const isFull = drag && drag.blocked === p.id;
        return (
          <section key={p.id} className={`td-group ${p.id}${isFull ? ' refuse' : ''}`} data-group={p.id}>
            <h3 className="td-group-title">
              <span className="td-group-icon">
                <Icon size={13} />
              </span>
              {priorityLabel(p, isTomorrow)}
              <span
                className="td-slots"
                role="img"
                aria-label={`${used} place${used > 1 ? 's' : ''} prise${used > 1 ? 's' : ''} sur ${max}`}
              >
                {Array.from({ length: Math.max(max, used) }, (_, i) => (
                  <i key={i} className={i >= max ? 'over' : i < used ? 'on' : ''} />
                ))}
              </span>
            </h3>
            {p.id === 'must' && used > MAX_MUST && (
              <p className="td-group-warn">Plus de {MAX_MUST} : lesquelles comptent le plus ?</p>
            )}
            {isFull && <p className="td-group-warn">Catégorie pleine</p>}
            <ul className="td-list">
              {list.map((t) =>
                t.placeholder ? (
                  <li key={t.id} className="td-task td-placeholder" style={{ height: drag.height }} data-row />
                ) : (
                  <TaskRow
                    key={t.id}
                    task={t}
                    {...rowProps}
                    dragHandle={
                      !t.boss ? (
                        <button
                          className="td-grip"
                          aria-label="Glisser pour changer l’ordre"
                          onPointerDown={(e) => startDrag(e, t)}
                        >
                          <GripVertical size={16} />
                        </button>
                      ) : null
                    }
                    rowAttrs={t.boss ? {} : { 'data-row': true }}
                  />
                ),
              )}
              {!list.length && drag && <li className="td-drop-empty">Glisse ici</li>}
            </ul>
          </section>
        );
      })}
      {drag && (
        <div
          className={`td-ghost ${drag.group}`}
          style={{ top: drag.top, left: drag.left, width: drag.width, height: drag.height }}
          aria-hidden="true"
        >
          <span className="td-check" />
          <span className="td-ghost-text">{drag.text}</span>
          <GripVertical size={16} />
        </div>
      )}
    </div>
  );
}

// ── Choisir le boss du jour ──────────────────────────────────────
function BossPicker({ candidates, onPick, label }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="td-choose-boss" onClick={() => setOpen(true)}>
        <Swords size={14} /> {label}
      </button>
    );
  return (
    <div className="td-boss-pick">
      <p className="td-muted">La tâche qui, une fois faite, rend la journée réussie :</p>
      {candidates.map((t) => (
        <button key={t.id} className="td-pick-btn" onClick={() => onPick(t.id)}>
          <span className={`td-area-dot ${areaOf(t)}`} /> {t.text}
        </button>
      ))}
    </div>
  );
}

// ── Jours précédents ─────────────────────────────────────────────
// Replié par défaut : un jour à la fois, du plus récent au plus ancien. Le rond coche
// ou décoche la tâche ; toucher une tâche faite permet de la ranger à un autre jour.
function PastDays({ tasks, reviews, todayKey, onMoveDone, onToggle }) {
  const [sport] = useLocalStorage(SPORT_KEY, emptySport());
  // Un jour où seul le sport a été coché compte aussi
  const days = useMemo(
    () =>
      [...new Set([...pastDays(tasks, reviews, todayKey), ...sportDoneDays(sport).filter((d) => d < todayKey)])]
        .sort()
        .reverse(),
    [tasks, reviews, todayKey, sport],
  );
  // On retient le jour, pas sa position : déplacer une tâche peut ajouter ou vider un jour
  const [dayKey, setDayKey] = useState(null);
  const [openId, setOpenId] = useState(null);
  if (!days.length) return null;
  const found = dayKey ? days.findIndex((d) => d <= dayKey) : 0;
  const i = found < 0 ? days.length - 1 : found;
  const showDay = (index) => {
    setDayKey(days[index]);
    setOpenId(null);
  };
  const day = dayHistory(tasks, reviews, days[i]);
  const note = day.review?.note;
  return (
    <Fold icon={<History size={15} />} title="Jours précédents" count={days.length} className="td-past">
      <div className="td-past-nav">
        <button
          className="td-icon-btn"
          disabled={i >= days.length - 1}
          onClick={() => showDay(i + 1)}
          aria-label="Jour d’avant"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="td-past-date">{longDate(day.key)}</span>
        <button className="td-icon-btn" disabled={i === 0} onClick={() => showDay(i - 1)} aria-label="Jour d’après">
          <ChevronRight size={16} />
        </button>
      </div>
      {day.tasks.length > 0 ? (
        <>
          <p className="td-muted">
            {day.done}/{day.tasks.length} faite{day.done > 1 ? 's' : ''}
          </p>
          {day.tasks.map((t) => (
            <div key={t.id} className="td-past-item">
              <div className={`td-mini-row td-past-row${t.done ? ' done' : ''}`}>
                <button
                  className="td-past-mark"
                  aria-pressed={t.done}
                  aria-label={t.done ? `Décocher « ${t.text} »` : `Cocher « ${t.text} »`}
                  onClick={() => {
                    if (t.done && openId === t.id) setOpenId(null);
                    onToggle(t);
                  }}
                >
                  {t.done && <Check size={11} strokeWidth={3} />}
                </button>
                <span className={`td-area-dot ${areaOf(t)}`} />
                {t.done ? (
                  <button
                    className="td-mini-text td-past-text"
                    aria-expanded={openId === t.id}
                    onClick={() => setOpenId(openId === t.id ? null : t.id)}
                  >
                    {t.text}
                  </button>
                ) : (
                  <span className="td-mini-text">{t.text}</span>
                )}
                {t.recurringId && <Repeat size={12} className="td-rec-icon" aria-label="récurrente" />}
                {t.boss && <Swords size={13} className="td-past-boss" aria-label="boss" />}
              </div>
              {openId === t.id && t.done && (
                <div className="td-edit-row td-past-move">
                  <DoneDayButtons
                    task={t}
                    todayKey={todayKey}
                    onMove={(date) => {
                      // On reste sur le jour affiché
                      showDay(i);
                      onMoveDone(t.id, date);
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </>
      ) : (
        day.review && (
          <p className="td-muted">
            Seul le bilan reste : {day.review.done}/{day.review.total} tâches faites.
          </p>
        )
      )}
      <PastSport dayKey={day.key} />
      {note && <p className="td-past-note">« {note} »</p>}
    </Fold>
  );
}

// Le sport coché ce jour-là (onglet Sport, Strava compris), après les tâches, hors compte.
// Il se décoche dans l'onglet Sport.
function PastSport({ dayKey }) {
  const sessions = useSportDoneOn(dayKey);
  return sessions.map((s) => (
    <div key={s.id} className="td-mini-row td-past-row done">
      <span className="td-past-mark td-past-sport" aria-hidden="true">
        <Dumbbell size={10} strokeWidth={2.5} />
      </span>
      <span className="td-mini-text">{s.title}</span>
    </div>
  ));
}

// ── Changer le jour d'une tâche faite ────────────────────────────
// Les jours proches en un geste, les autres dans une liste
const DONE_MOVE_DAYS = 30;
function DoneDayButtons({ task, todayKey, onMove }) {
  const near = [
    { key: addDays(todayKey, -1), label: 'Hier' },
    { key: todayKey, label: 'Aujourd’hui' },
    // Demain seulement depuis aujourd'hui : une tâche d'un jour passé n'a rien à y faire
    ...(task.date === todayKey ? [{ key: addDays(todayKey, 1), label: 'Demain' }] : []),
  ].filter((d) => d.key !== task.date);
  const others = Array.from({ length: DONE_MOVE_DAYS - 1 }, (_, i) => addDays(todayKey, -(i + 2))).filter(
    (key) => key !== task.date,
  );
  return (
    <>
      {near.map((d) => (
        <button key={d.key} className="td-small-btn" onClick={() => onMove(d.key)}>
          {d.label}
        </button>
      ))}
      <select
        className="td-small-btn td-day-select"
        value=""
        onChange={(e) => e.target.value && onMove(e.target.value)}
        aria-label="Déplacer à un autre jour"
      >
        <option value="" disabled>
          Autre jour…
        </option>
        {others.map((key) => (
          <option key={key} value={key}>
            {longDate(key)}
          </option>
        ))}
      </select>
    </>
  );
}

// ── Section repliée ──────────────────────────────────────────────
function Fold({ icon, title, count, warn = false, className = '', children }) {
  return (
    <details className={`td-fold${warn ? ' warn' : ''} ${className}`}>
      <summary>
        {icon} {title} <span className="td-fold-count">{count}</span>
      </summary>
      <div className="td-fold-body">{children}</div>
    </details>
  );
}

// ── Saisie rapide ────────────────────────────────────────────────
function QuickAdd({
  defaultArea,
  todayKey,
  tomorrowKey,
  hasBoss,
  settings,
  roomFor,
  onAdd,
  fixedKey = null,
  placeholder = 'Ajouter une tâche…',
}) {
  // Domaine par défaut : celui de la liste affichée
  const [text, setText] = useState('');
  const [area, setArea] = useState(defaultArea);
  const [when, setWhen] = useState('today');
  const [priority, setPriority] = useState(DEFAULT_PRIORITY);
  const [repeat, setRepeat] = useState('once');
  const [why, setWhy] = useState('');

  const parsed = parseQuickAdd(text);
  const target = fixedKey ? 'fixed' : parsed.when ?? when;
  const date = target === 'fixed' ? fixedKey : target === 'today' ? todayKey : target === 'tomorrow' ? tomorrowKey : null;
  const chosenArea = parsed.area ?? area;
  const chosen = parsed.boss ? 'must' : priority;
  const hasPlace = (p) => !date || roomFor(chosenArea, p, date);
  // Catégorie pleine : on propose « Plus tard » ou une catégorie moins importante
  const blocked = !hasPlace(chosen);
  const ids = PRIORITIES.map((p) => p.id);
  const lower = blocked ? PRIORITIES.slice(ids.indexOf(chosen) + 1).find((p) => hasPlace(p.id)) : null;

  const add = (extra = {}) => {
    if (!parsed.text) return;
    onAdd({
      text: parsed.text,
      area: chosenArea,
      date,
      boss: parsed.boss && !!date,
      priority,
      repeat: repeat === 'once' ? null : repeat,
      why,
      ...extra,
    });
    setText('');
    setWhy('');
    setRepeat('once');
  };
  const submit = (e) => {
    e.preventDefault();
    if (!blocked) add();
  };

  return (
    <form className="td-add" onSubmit={submit}>
      <div className="td-add-row">
        <input
          className="td-add-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label="Nouvelle tâche"
        />
        <button className="td-add-btn" type="submit" disabled={!parsed.text || blocked} aria-label="Ajouter">
          <Plus size={18} />
        </button>
      </div>
      {/* Les options n'apparaissent qu'en tapant, pour garder l'écran calme */}
      {text.trim() && (
        <input
          className="td-why-input"
          value={why}
          onChange={(e) => setWhy(e.target.value)}
          placeholder="Pour… (facultatif)"
          aria-label="Ce que ça m’apporte (facultatif)"
          autoCapitalize="none"
        />
      )}
      {text.trim() && (
      <div className="td-add-options">
        <Segmented
          value={parsed.area ?? area}
          onChange={setArea}
          options={AREAS.map((a) => ({ value: a.id, label: a.label }))}
        />
        <Segmented value={chosen} onChange={setPriority} options={priorityOptions(hasPlace)} />
        {!fixedKey && (
        <Segmented
          value={parsed.when ?? when}
          onChange={setWhen}
          options={[
            { value: 'today', label: 'Auj.' },
            { value: 'tomorrow', label: 'Demain' },
            { value: 'later', label: 'Plus tard' },
          ]}
        />
        )}
        <Segmented
          value={repeat}
          onChange={setRepeat}
          options={[
            { value: 'once', label: 'Une fois' },
            { value: 'daily', label: 'Chaque jour' },
            { value: 'weekly', label: 'Chaque semaine' },
          ]}
        />
        {!hasBoss && !parsed.boss && !blocked && <span className="td-add-tip">« ! » pour en faire le boss</span>}
      </div>
      )}
      {text.trim() && blocked && (
        <div className="td-full-note">
          <span>
            « {PRIORITIES.find((p) => p.id === chosen).label} » est plein ({limitOf(settings, chosen)} places) : la
            liste reste courte.
          </span>
          <div className="td-full-actions">
            {lower && (
              <button type="button" className="td-small-btn" onClick={() => add({ priority: lower.id, boss: false })}>
                En « {lower.short} »
              </button>
            )}
            <button type="button" className="td-small-btn" onClick={() => add({ date: null, boss: false, repeat: null })}>
              <Inbox size={13} /> Plus tard
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="td-seg" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`${value === o.value ? 'on' : ''}${o.disabled ? ' full' : ''}`}
          disabled={o.disabled && value !== o.value}
          title={o.disabled ? 'Plus de place dans cette catégorie' : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── Ligne de tâche ───────────────────────────────────────────────
// Étapes d'une tâche dans la liste. Les sous-étapes d'une étape faite se replient.
function StepList({ steps, onToggle, depth = 0 }) {
  return (
    <ul className={`td-steps${depth ? ' sub' : ''}`}>
      {steps.map((st) => {
        const kids = stepsOf(st);
        const p = kids.length ? stepProgress(st) : null;
        return (
          <li key={st.id} className={st.done ? 'done' : ''}>
            <div className="td-step-line">
              <button
                className={`td-step-check${st.done ? ' on' : ''}`}
                onClick={() => onToggle(st.id)}
                aria-label={st.done ? `Décocher ${st.text}` : `Cocher ${st.text}`}
              >
                {st.done && <Check size={10} strokeWidth={3} />}
              </button>
              <span>{st.text}</span>
              {p && <span className="td-step-count">{p.done}/{p.total}</span>}
            </div>
            {kids.length > 0 && !st.done && <StepList steps={kids} onToggle={onToggle} depth={depth + 1} />}
          </li>
        );
      })}
    </ul>
  );
}

// Édition des étapes : texte modifiable sur place, ⋮⋮ pour changer l'ordre parmi ses
// voisines, + pour découper en sous-étapes (sans limite), ✕ pour retirer
function StepEditor({ steps, onAdd, onRemove, onRename, onMove, depth = 0 }) {
  const [adding, setAdding] = useState(null);
  const [text, setText] = useState('');
  const [drag, setDrag] = useState(null); // { id, order: [ids] } pendant un glisser
  const boxRef = useRef(null);
  const dragRef = useRef(null);
  dragRef.current = drag;

  useEffect(() => {
    if (!drag) return undefined;
    const onMoveEv = (e) => {
      const d = dragRef.current;
      const rows = [...(boxRef.current?.children ?? [])].filter((el) => el.dataset.stepId);
      const others = rows.filter((el) => el.dataset.stepId !== d.id);
      let index = others.findIndex((el) => {
        const r = el.getBoundingClientRect();
        return e.clientY < r.top + r.height / 2;
      });
      if (index < 0) index = others.length;
      const order = others.map((el) => el.dataset.stepId);
      order.splice(index, 0, d.id);
      if (order.join() !== d.order.join()) setDrag({ ...d, order });
    };
    const onUp = () => {
      const d = dragRef.current;
      const to = d.order.indexOf(d.id);
      if (to !== steps.findIndex((st) => st.id === d.id)) onMove(d.id, to);
      setDrag(null);
    };
    window.addEventListener('pointermove', onMoveEv);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMoveEv);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    // Écouteurs posés une fois par glisser
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.id]);

  const shown = drag ? drag.order.map((id) => steps.find((st) => st.id === id)).filter(Boolean) : steps;
  return (
    <div className="td-step-siblings" ref={boxRef}>
      {shown.map((st) => (
        <div
          key={st.id}
          data-step-id={st.id}
          className={`td-step-edit${depth ? ' sub' : ''}${drag?.id === st.id ? ' dragging' : ''}`}
        >
          <div className="td-step-edit-row">
            {steps.length > 1 && (
              <button
                className="td-step-grip"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setDrag({ id: st.id, order: steps.map((x) => x.id) });
                }}
                aria-label={`Déplacer ${st.text}`}
                title="Glisser pour changer l'ordre"
              >
                <GripVertical size={14} />
              </button>
            )}
            <input
              key={st.text}
              className="td-step-name"
              defaultValue={st.text}
              onBlur={(e) => e.target.value.trim() !== st.text && onRename(st.id, e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              aria-label={`Renommer ${st.text}`}
            />
            <button
              className="td-small-btn ghost"
              onClick={() => {
                setAdding(adding === st.id ? null : st.id);
                setText('');
              }}
              aria-label={`Ajouter une sous-étape à ${st.text}`}
              title="Ajouter une sous-étape"
            >
              <Plus size={12} />
            </button>
            <button className="td-small-btn ghost" onClick={() => onRemove(st.id)} aria-label={`Retirer ${st.text}`}>
              <X size={12} />
            </button>
          </div>
          {stepsOf(st).length > 0 && (
            <StepEditor
              steps={stepsOf(st)}
              onAdd={onAdd}
              onRemove={onRemove}
              onRename={onRename}
              onMove={onMove}
              depth={depth + 1}
            />
          )}
          {adding === st.id && (
            <form
              className="td-step-add sub"
              onSubmit={(e) => {
                e.preventDefault();
                if (!text.trim()) return;
                onAdd(text.trim(), st.id);
                setText('');
              }}
            >
              <input
                className="td-edit-input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onBlur={() => !text.trim() && setAdding(null)}
                placeholder="Sous-étape…"
                aria-label={`Nouvelle sous-étape de ${st.text}`}
                autoFocus
              />
            </form>
          )}
        </div>
      ))}
    </div>
  );
}

function TaskRow({
  task,
  inbox = false,
  openTask,
  setOpenTask,
  onToggle,
  onBoss,
  onMove,
  onMoveDone,
  onPatch,
  onWhy,
  onRemove,
  onUnpick,
  onToggleStep,
  onAddStep,
  onRemoveStep,
  onRenameStep,
  onMoveStep,
  onKeep,
  onIdea,
  onRepeat,
  canMove,
  roomFor,
  dragHandle = null,
  rowAttrs = {},
  planKey,
  planLabel = 'Auj.',
  recurring,
  todayKey,
  tomorrowKey,
  onOpenTab,
}) {
  const open = openTask === task.id;
  const steps = stepsOf(task);
  const progress = stepProgress(task);
  const rec = task.recurringId ? recurring.find((r) => r.id === task.recurringId) : null;
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [stepText, setStepText] = useState('');
  return (
    <li
      className={`td-task${task.done ? ' done' : ''}${task.boss ? ' boss' : ''}${open ? ' open' : ''}`}
      {...rowAttrs}
    >
      {task.boss && !inbox && (
        <span className="td-boss-label">
          <Swords size={12} /> Boss du jour{task.done ? ' · vaincu' : ' · à faire en premier'}
        </span>
      )}
      <div className="td-task-main">
        {!inbox && (
          <button
            className={`td-check${task.done ? ' on' : ''}`}
            onClick={() => onToggle(task.id)}
            aria-label={task.done ? 'Marquer à faire' : 'Marquer faite'}
          >
            {task.done && <Check size={14} strokeWidth={3} />}
          </button>
        )}
        {inbox && <span className={`td-area-dot ${areaOf(task)}`} title={areaOf(task) === 'taff' ? 'Taff' : 'Perso'} />}
        <button className="td-task-text" onClick={() => setOpenTask(open ? null : task.id)}>
          <span className="td-task-line">
            {task.isGoal && <Pin size={12} className="td-goal-pin" aria-label="Objectif de la Semaine" />}
            {task.text}
            {rec && <Repeat size={12} className="td-rec-icon" aria-label="Revient chaque semaine" />}
            {steps.length > 0 && (
              <span className={`td-steps-count${progress.done === progress.total ? ' full' : ''}`}>
                {progress.done}/{progress.total}
              </span>
            )}
            {task.fromDate && task.fromDate !== task.date && (
              <span className="td-from">du {shortDate(task.fromDate)}</span>
            )}
          </span>
          {task.why && <span className="td-why">{whyLabel(task.why)}</span>}
        </button>
        {inbox && !task.isGoal && (() => {
          // Sans date : vers le jour affiché ; déjà sur demain : vers aujourd'hui
          const target = !task.date ? planKey ?? todayKey : todayKey;
          return (
            <button
              className="td-small-btn"
              disabled={!canMove(task, target)}
              title={canMove(task, target) ? undefined : 'Journée pleine'}
              onClick={() => onMove(task.id, target)}
            >
              {target === todayKey ? 'Auj.' : planLabel} <ArrowRight size={13} />
            </button>
          );
        })()}
        {/* Un geste pour en faire le boss (s'il y en a déjà un, il lui laisse la place) */}
        {!inbox && !task.done && !task.boss && (
          <button
            className="td-boss-btn"
            onClick={() => onBoss(task.id)}
            aria-label="En faire le boss du jour"
            title="En faire le boss du jour"
          >
            <Swords size={15} />
          </button>
        )}
        {dragHandle}
      </div>

      {/* Étapes visibles tant que la tâche n'est pas faite : on avance même sans finir */}
      {steps.length > 0 && !task.done && !inbox && (
        <StepList steps={steps} onToggle={(stepId) => onToggleStep(task.id, stepId)} />
      )}

      {/* Ancienne séance du programme Renfo : les exercices sont dans l'onglet Sport */}
      {rec && isRenfoRecurring(rec) && !task.done && !inbox && onOpenTab && (
        <button type="button" className="td-link td-renfo-link" onClick={() => onOpenTab('sport')}>
          <Dumbbell size={13} aria-hidden="true" /> Voir les exercices
        </button>
      )}

      {isStale(task) && !inbox && (
        <div className="td-stale">
          <span>{staleQuestion(task)}</span>
          <div className="td-stale-actions">
            <button className="td-small-btn" onClick={() => onKeep(task.id)}>
              Je la garde
            </button>
            <button className="td-small-btn" onClick={() => onIdea(task.id)}>
              <Lightbulb size={13} /> En idée
            </button>
            <button className="td-small-btn" onClick={() => onRemove(task.id)}>
              Je lâche
            </button>
          </div>
        </div>
      )}

      {open && (
        <div className="td-task-edit">
          <input
            className="td-edit-input"
            defaultValue={task.text}
            onBlur={(e) => e.target.value.trim() && onPatch(task.id, { text: e.target.value.trim() })}
            aria-label="Texte de la tâche"
          />
          <input
            key={task.why ?? ''}
            className="td-why-input"
            defaultValue={task.why ? whyLabel(task.why) : ''}
            onBlur={(e) => cleanWhy(e.target.value) !== (task.why ?? '') && onWhy(task.id, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            placeholder="Pour… (facultatif)"
            aria-label="Ce que ça m’apporte (facultatif)"
            autoCapitalize="none"
          />
          <div className="td-edit-row">
            <Segmented
              value={task.boss ? 'must' : priorityOf(task)}
              onChange={(v) => onPatch(task.id, { priority: v, rank: null })}
              options={priorityOptions((p) => roomFor(task, p))}
            />
            <Segmented
              value={areaOf(task)}
              onChange={(v) => onPatch(task.id, { area: v })}
              options={AREAS.map((a) => ({ value: a.id, label: a.label }))}
            />
          </div>
          {task.isGoal ? (
            <div className="td-edit-row">
              <span className="td-muted td-goal-note">
                Objectif de la Semaine{task.linked ? ', relié à une quête' : ''}
              </span>
              {!task.done && (
                <button className="td-small-btn" onClick={() => onBoss(task.id)}>
                  <Swords size={13} /> {task.boss ? 'Plus boss' : 'Boss du jour'}
                </button>
              )}
              {!task.done && (
                <button className="td-small-btn" onClick={() => onUnpick(task)}>
                  Retirer de la journée
                </button>
              )}
            </div>
          ) : (
          <>
          <div className="td-steps-edit">
            <StepEditor
              steps={steps}
              onAdd={(text, parentId) => onAddStep(task.id, text, parentId)}
              onRemove={(stepId) => onRemoveStep(task.id, stepId)}
              onRename={(stepId, text) => onRenameStep(task.id, stepId, text)}
              onMove={(stepId, toIndex) => onMoveStep(task.id, stepId, toIndex)}
            />
            <form
              className="td-step-add"
              onSubmit={(e) => {
                e.preventDefault();
                if (!stepText.trim()) return;
                onAddStep(task.id, stepText.trim());
                setStepText('');
              }}
            >
              <input
                className="td-edit-input"
                value={stepText}
                onChange={(e) => setStepText(e.target.value)}
                placeholder={steps.length ? 'Étape suivante…' : 'Découper en étapes…'}
                aria-label="Nouvelle étape"
              />
            </form>
          </div>
          {(repeatOpen || rec) && (
            <div className="td-repeat-box">
            <div className="td-edit-row">
              <span className="td-muted td-repeat-label">
                <Repeat size={12} /> {rec ? repeatLabel(rec.days) : 'Revient…'}
              </span>
              <Segmented
                value={
                  !rec
                    ? null
                    : rec.days.length === 7
                      ? 'daily'
                      : rec.days.length === 5 && WORK_WEEK.every((d) => rec.days.includes(d))
                        ? 'weekdays'
                        : rec.days.length === 1
                          ? 'weekly'
                          : null
                }
                onChange={(kind) => onRepeat(task, repeatDays(kind, task.date ?? todayKey))}
                options={[
                  { value: 'daily', label: 'Chaque jour' },
                  { value: 'weekdays', label: 'En semaine' },
                  { value: 'weekly', label: 'Chaque semaine' },
                ]}
              />
            </div>
            <div className="td-edit-row td-repeat">
              <span className="td-muted">ou les</span>
              <div className="td-weekdays small">
                {WEEKDAYS.map((d, i) => {
                  const on = rec?.days.includes(i) ?? false;
                  return (
                    <button
                      key={i}
                      className={on ? 'on' : ''}
                      aria-pressed={on}
                      onClick={() => {
                        const days = rec?.days ?? [];
                        onRepeat(task, on ? days.filter((x) => x !== i) : [...days, i]);
                      }}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
              {rec && (
                <button className="td-link" onClick={() => onRepeat(task, [])}>
                  Ne plus répéter
                </button>
              )}
            </div>
            </div>
          )}
          <div className="td-edit-row">
            {!rec && !repeatOpen && (
              <button className="td-small-btn" onClick={() => setRepeatOpen(true)}>
                <Repeat size={13} /> Répéter
              </button>
            )}
            {!inbox && !task.done && (
              <button className="td-small-btn" onClick={() => onBoss(task.id)}>
                <Swords size={13} /> {task.boss ? 'Plus boss' : 'Boss du jour'}
              </button>
            )}
            {task.done && (
              <DoneDayButtons task={task} todayKey={todayKey} onMove={(date) => onMoveDone(task.id, date)} />
            )}
            {!task.done && task.date !== todayKey && (
              <button className="td-small-btn" disabled={!canMove(task, todayKey)} onClick={() => onMove(task.id, todayKey)}>
                {canMove(task, todayKey) ? 'Aujourd’hui' : 'Aujourd’hui · plein'}
              </button>
            )}
            {!task.done && task.date !== tomorrowKey && (
              <button
                className="td-small-btn"
                disabled={!canMove(task, tomorrowKey)}
                onClick={() => onMove(task.id, tomorrowKey)}
              >
                {canMove(task, tomorrowKey) ? 'Demain' : 'Demain · plein'}
              </button>
            )}
            {!task.done && task.date && (
              <button className="td-small-btn" onClick={() => onMove(task.id, null)}>
                <Inbox size={13} /> Plus tard
              </button>
            )}
            <button className="td-small-btn danger" onClick={() => onRemove(task.id)} aria-label="Supprimer">
              <Trash2 size={13} />
            </button>
          </div>
          </>
          )}
        </div>
      )}
    </li>
  );
}

// ── Préparer une journée ─────────────────────────────────────────
// Le matin pour aujourd'hui, ou le soir (après le bilan) pour demain. Une question par
// écran : trier ce qui reste d'hier, remplir chaque catégorie dans la limite de ses
// places, choisir le boss, puis voir la journée d'un coup d'œil. Tout s'applique tout
// de suite : fermer en cours de route ne perd rien.
const PREP_QUESTIONS = {
  must: 'Ce qui compte vraiment pour toi dans cette journée.',
  should: 'Ce que tu aimerais faire si la journée le permet.',
  could: 'Le bonus : sans regret si ça saute.',
};

function PreparePanel({
  dayKey,
  isToday,
  planned,
  overdue,
  goals,
  inbox,
  defaultArea,
  settings,
  roomFor,
  onPlan,
  onUnplan,
  onBoss,
  onPickGoal,
  onIdea,
  onRemove,
  onAdd,
  onClose,
  onDone,
}) {
  // Les étapes sont fixées à l'ouverture : le tri n'existe que s'il y a de quoi trier
  const [triIds] = useState(() => overdue.map((t) => t.id));
  const [steps] = useState(() => [...(triIds.length ? ['tri'] : []), 'must', 'should', 'could', 'boss', 'go']);
  const [step, setStep] = useState(0);
  const current = steps[step];
  const next = () => setStep((s) => Math.min(s + 1, steps.length - 1));
  const back = () => setStep((s) => Math.max(s - 1, 0));
  const dayLabel = isToday ? 'aujourd’hui' : 'demain';

  return (
    <div className="td-overlay" onClick={onClose}>
      <div className="td-panel pf" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Préparer la journée">
        <div className="pf-head">
          <div className="pf-progress" aria-label={`Étape ${step + 1} sur ${steps.length}`}>
            {steps.map((s, i) => (
              <i key={s} className={i < step ? 'done' : i === step ? 'on' : ''} />
            ))}
          </div>
          <button className="td-icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>
        <p className="pf-kicker">
          <Sun size={13} /> {isToday ? 'Préparer aujourd’hui' : `Préparer demain, ${longDate(dayKey)}`}
        </p>

        <div className="pf-body" key={current}>
          {current === 'tri' && (
            <TriStep
              ids={triIds}
              overdue={overdue}
              dayLabel={dayLabel}
              roomFor={roomFor}
              onPlan={onPlan}
              onLater={onUnplan}
              onIdea={onIdea}
              onRemove={onRemove}
              onFinished={next}
            />
          )}
          {['must', 'should', 'could'].includes(current) && (
            <SlotStep
              priority={current}
              isTomorrow={!isToday}
              planned={planned}
              goals={goals}
              inbox={inbox}
              defaultArea={defaultArea}
              settings={settings}
              roomFor={roomFor}
              onPlan={onPlan}
              onUnplan={onUnplan}
              onPickGoal={onPickGoal}
              onAdd={(draft) => onAdd({ ...draft, date: dayKey })}
            />
          )}
          {current === 'boss' && <BossStep planned={planned} onBoss={onBoss} dayLabel={dayLabel} />}
          {current === 'go' && <RecapStep planned={planned} dayLabel={dayLabel} isTomorrow={!isToday} />}
        </div>

        <div className="pf-foot">
          {step > 0 ? (
            <button className="btn-secondary" onClick={back}>
              Retour
            </button>
          ) : (
            <span />
          )}
          {current === 'go' ? (
            <button className="btn-primary pf-go" onClick={onDone}>
              <Rocket size={16} /> C’est parti
            </button>
          ) : (
            <button className="btn-primary" onClick={next}>
              {current === 'tri' ? 'Passer le tri' : 'Suivant'} <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Étape 1 : ce qui reste d'avant, une carte à la fois
function TriStep({ ids, overdue, dayLabel, roomFor, onPlan, onLater, onIdea, onRemove, onFinished }) {
  // Les cartes déjà traitées ont quitté « overdue »
  const left = ids.map((id) => overdue.find((t) => t.id === id)).filter(Boolean);
  const t = left[0];
  useEffect(() => {
    if (!t) onFinished();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.id]);
  if (!t) return null;
  const fit = PRIORITIES.map((p) => p.id)
    .slice(Math.max(0, PRIORITIES.findIndex((p) => p.id === priorityOf(t))))
    .find((p) => roomFor(areaOf(t), p, t.id));
  return (
    <>
      <h3 className="pf-title">Restées d’avant</h3>
      <p className="pf-sub">
        {ids.length - left.length + 1} sur {ids.length} · on décide vite, sans culpabiliser.
      </p>
      <div className="pf-card" key={t.id}>
        <span className={`pf-card-area ${areaOf(t)}`}>{areaOf(t) === 'taff' ? 'Taff' : 'Perso'}</span>
        <p className="pf-card-text">{t.text}</p>
        {t.recurringId && <p className="td-muted">Prévue {shortDate(t.date)}</p>}
        {t.why && <p className="td-why">{whyLabel(t.why)}</p>}
        {isStale(t) && <p className="pf-card-stale">{staleQuestion(t)}</p>}
        <div className="pf-card-actions">
          <button className="pf-choice main" disabled={!fit} onClick={() => onPlan(t.id, fit)}>
            <ArrowRight size={15} /> {fit ? `Je la fais ${dayLabel}` : 'Journée pleine'}
          </button>
          <button className="pf-choice" onClick={() => onLater(t)}>
            <Inbox size={15} /> Plus tard
          </button>
          <button className="pf-choice" onClick={() => onIdea(t.id)}>
            <Lightbulb size={15} /> En idée
          </button>
          <button className="pf-choice" onClick={() => onRemove(t.id)}>
            <Trash2 size={15} /> Je lâche
          </button>
        </div>
      </div>
    </>
  );
}

// Étapes 2 à 4 : remplir une catégorie dans la limite de ses places
function SlotStep({
  priority,
  isTomorrow,
  planned,
  goals,
  inbox,
  defaultArea,
  settings,
  roomFor,
  onPlan,
  onUnplan,
  onPickGoal,
  onAdd,
}) {
  const label = priorityLabel(PRIORITIES.find((x) => x.id === priority), isTomorrow);
  const Icon = GROUP_ICONS[priority];
  const max = limitOf(settings, priority);
  const placed = planned.filter((t) => groupOf(t) === priority);
  const [text, setText] = useState('');
  const [area, setArea] = useState(defaultArea);
  const [showAll, setShowAll] = useState(false);
  const canAdd = roomFor(area, priority);

  const count = (a) => placed.filter((t) => areaOf(t) === a).length;
  const pool = [...goals.map((g) => ({ ...g, isGoal: true })), ...inbox];
  const shown = showAll ? pool : pool.slice(0, 8);

  const submit = (e) => {
    e.preventDefault();
    const parsed = parseQuickAdd(text);
    if (!parsed.text || !roomFor(parsed.area ?? area, priority)) return;
    onAdd({ text: parsed.text, area: parsed.area ?? area, priority });
    setText('');
  };

  return (
    <div className={`pf-slot-step ${priority}`}>
      <h3 className="pf-title">
        <span className="td-group-icon">
          <Icon size={15} />
        </span>
        {label}
      </h3>
      <p className="pf-sub">{PREP_QUESTIONS[priority]}</p>

      <div className="pf-counters">
        {AREAS.map((a) => {
          const n = count(a.id);
          const limit = max ?? MAX_MUST;
          return (
            <span key={a.id} className={`pf-counter${n >= limit ? ' full' : ''}${!max && n > MAX_MUST ? ' over' : ''}`}>
              <span className={`td-area-dot ${a.id}`} /> {a.label}
              <span className="td-slots">
                {Array.from({ length: Math.max(limit, n) }, (_, i) => (
                  <i key={i} className={i >= limit ? 'over' : i < n ? 'on' : ''} />
                ))}
              </span>
            </span>
          );
        })}
      </div>
      {!max && AREAS.some((a) => count(a.id) > MAX_MUST) && (
        <p className="td-group-warn">Plus de {MAX_MUST} : lesquelles comptent le plus ?</p>
      )}

      <ul className="pf-placed">
        {placed.map((t) => (
          <li key={t.id} className={t.boss ? 'boss' : ''}>
            <span className={`td-area-dot ${areaOf(t)}`} />
            <span className="pf-placed-text">
              {t.boss && <Swords size={12} className="pf-boss-icon" />}
              {t.isGoal && <Pin size={12} className="td-goal-pin" />}
              {t.recurringId && <Repeat size={12} className="td-rec-icon" />}
              {t.text}
            </span>
            <button className="td-small-btn ghost" onClick={() => onUnplan(t)} aria-label="Retirer de la journée">
              <X size={14} />
            </button>
          </li>
        ))}
        {placed.length === 0 && <li className="pf-placed-empty">Rien pour l’instant</li>}
      </ul>

      <form className="pf-add" onSubmit={submit}>
        <input
          className="td-add-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={canAdd ? 'Ajouter ici…' : 'Plus de place côté ' + (area === 'taff' ? 'taff' : 'perso')}
          disabled={!canAdd}
          aria-label={`Ajouter dans ${label}`}
        />
        <Segmented value={area} onChange={setArea} options={AREAS.map((a) => ({ value: a.id, label: a.label }))} />
      </form>

      {pool.length > 0 && (
        <div className="pf-pool">
          <p className="pf-pool-title">Piocher dans tes objectifs et « À planifier »</p>
          <div className="pf-chips">
            {shown.map((t) => {
              const ok = roomFor(areaOf(t), priority, t.id);
              return (
                <button
                  key={t.id}
                  className="pf-chip"
                  disabled={!ok}
                  title={ok ? undefined : 'Plus de place'}
                  onClick={() => (t.isGoal ? onPickGoal(t, priority) : onPlan(t.id, priority))}
                >
                  {t.isGoal ? <Pin size={11} className="td-goal-pin" /> : <span className={`td-area-dot ${areaOf(t)}`} />}
                  {t.text}
                  {isStale(t) && <span className="td-postponed">↻{t.postponed}</span>}
                  <Plus size={12} className="pf-chip-plus" />
                </button>
              );
            })}
            {pool.length > shown.length && (
              <button className="pf-chip more" onClick={() => setShowAll(true)}>
                + {pool.length - shown.length} autres
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Étape 5 : le boss, la tâche qui rend la journée réussie
function BossStep({ planned, onBoss, dayLabel }) {
  const candidates = PRIORITIES.flatMap((p) => planned.filter((t) => groupOf(t) === p.id));
  return (
    <>
      <h3 className="pf-title">
        <span className="td-group-icon pf-boss-chip">
          <Swords size={15} />
        </span>
        Le boss
      </h3>
      <p className="pf-sub">Si tu ne fais qu’une chose {dayLabel}, laquelle rendrait la journée réussie ?</p>
      {candidates.length === 0 ? (
        <p className="pf-placed-empty">Ajoute d’abord une tâche, le boss se choisit parmi elles.</p>
      ) : (
        <div className="pf-boss-list">
          {candidates.map((t) => (
            <button key={t.id} className={`pf-boss${t.boss ? ' on' : ''}`} onClick={() => onBoss(t.id)}>
              <span className={`td-area-dot ${areaOf(t)}`} />
              <span>{t.text}</span>
              {t.boss && <Swords size={15} />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

// Étape 6 : la journée d'un coup d'œil
function RecapStep({ planned, dayLabel, isTomorrow }) {
  const boss = planned.find((t) => t.boss);
  const total = planned.length;
  const must = planned.filter((t) => groupOf(t) === 'must').length;
  return (
    <>
      <h3 className="pf-title">Ta journée</h3>
      <p className="pf-sub">
        {total === 0
          ? `Rien de prévu ${dayLabel}. Une journée libre, c’est permis aussi.`
          : `${total} tâche${total > 1 ? 's' : ''}${
              must ? `, dont ${must} qui compte${must > 1 ? 'nt' : ''} vraiment` : ''
            }. ${
              total <= 8 ? 'Une journée faisable.' : 'C’est beaucoup : tout ne se fera peut-être pas, et c’est normal.'
            }`}
      </p>
      {boss && (
        <div className="pf-recap-boss">
          <Swords size={14} /> <span>{boss.text}</span>
        </div>
      )}
      {PRIORITIES.map((p) => {
        const list = planned.filter((t) => groupOf(t) === p.id && !t.boss);
        if (!list.length) return null;
        return (
          <div key={p.id} className={`pf-recap-group ${p.id}`}>
            <h4>{priorityLabel(p, isTomorrow)}</h4>
            {list.map((t) => (
              <p key={t.id}>
                <span className={`td-area-dot ${areaOf(t)}`} /> {t.text}
              </p>
            ))}
          </div>
        );
      })}
    </>
  );
}

// ── Bilan du soir ────────────────────────────────────────────────
function ReviewPanel({
  todayKey,
  dayTasks,
  previous,
  tomorrowList,
  settings,
  history,
  wins,
  onClose,
  onApply,
}) {
  const done = dayTasks.filter((t) => t.done);
  const sportDone = useSportDoneOn(todayKey);
  // Les récurrentes non faites ne se décident pas ici : elles passent d'elles-mêmes
  // dans « Restées d'avant »
  const left = dayTasks.filter((t) => !t.done && !t.isGoal && !t.recurringId);
  const recurringLeft = dayTasks.filter((t) => !t.done && t.recurringId).length;
  const goalsLeft = dayTasks.filter((t) => !t.done && t.isGoal);
  const boss = dayTasks.find((t) => t.boss);
  // Le décalable non fait part dans « À planifier » : demain repart léger
  // Ce qui ne trouve plus de place demain part aussi dans « À planifier » par défaut
  const [decisions, setDecisions] = useState(() => {
    const sim = [...tomorrowList];
    return Object.fromEntries(
      left.map((t) => {
        if (priorityOf(t) === 'could' && !t.boss) return [t.id, 'later'];
        const p = fitPriority(sim, settings, areaOf(t), priorityOf(t), t.id);
        if (!p) return [t.id, 'later'];
        sim.push({ ...t, priority: p, boss: false });
        return [t.id, 'tomorrow'];
      }),
    );
  });
  const [note, setNote] = useState(previous?.note ?? '');

  const total = dayTasks.length;
  const pct = total ? Math.round((done.length / total) * 100) : 0;
  const mustLeft = dayTasks.filter((t) => !t.done && (t.boss || priorityOf(t) === 'must')).length;
  const verdict = !total
    ? 'Journée sans liste.'
    : done.length === total
      ? 'Liste vide : journée parfaite.'
      : mustLeft === 0
        ? 'Tout l’essentiel est fait : journée réussie.'
        : boss?.done
      ? 'Boss vaincu : journée réussie, quoi qu’il reste.'
      : pct >= 80
        ? 'Belle journée, même sans le boss.'
        : pct >= 40
          ? 'Une partie faite. Demain, on vise plus petit.'
          : 'Journée difficile. Ça arrive : on allège demain.';

  return (
    <div className="td-overlay" onClick={onClose}>
      <div className="td-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Bilan du soir">
        <div className="td-panel-head">
          <h3>
            <MoonStar size={17} /> Bilan du {longDate(todayKey)}
          </h3>
          <button className="td-icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <div className="td-score">
          <span className="td-score-pct">{pct} %</span>
          <span>
            {done.length}/{total} tâches faites
            <br />
            <strong>{verdict}</strong>
          </span>
        </div>

        <div className="td-history">
          <span className="td-muted">
            <Swords size={12} /> {wins + (boss?.done ? 1 : 0)} boss vaincus sur 15 jours
          </span>
          <span className="td-boss-history">
            {[...history, { key: todayKey, state: boss ? (boss.done ? 'won' : 'lost') : 'none' }].map((h) => (
              <i key={h.key} className={`td-dot ${h.state}`} />
            ))}
          </span>
        </div>

        {/* Le sport coché du jour (onglet Sport, Strava compris) suit les tâches faites ; il ne
            compte pas dans le score, qui reste celui de la liste */}
        {done.length + sportDone.length > 0 && (
          <ul className="td-review-done-list">
            {done.map((t) => (
              <li key={t.id}>
                <Check size={13} /> {t.text}
              </li>
            ))}
            {sportDone.map((s) => (
              <li key={s.id}>
                <Dumbbell size={13} /> {s.title}
              </li>
            ))}
          </ul>
        )}

        {left.length > 0 && (
          <>
            <h4 className="td-panel-sub">Ce qui reste</h4>
            {left.map((t) => (
              <div key={t.id} className="td-decision">
                <span className="td-decision-text">
                  <span className={`td-area-dot ${areaOf(t)}`} /> {t.text}
                  {isStale(t) && <span className="td-postponed">déjà reportée {t.postponed} fois</span>}
                </span>
                <Segmented
                  value={decisions[t.id]}
                  onChange={(v) => setDecisions((d) => ({ ...d, [t.id]: v }))}
                  options={[
                    { value: 'tomorrow', label: 'Demain' },
                    { value: 'later', label: 'Plus tard' },
                    { value: 'idea', label: 'En idée' },
                    { value: 'drop', label: 'Abandon' },
                  ]}
                />
              </div>
            ))}
          </>
        )}

        {goalsLeft.length > 0 && (
          <p className="td-muted">
            <Pin size={12} /> {goalsLeft.length} objectif{goalsLeft.length > 1 ? 's' : ''} de la Semaine non coché
            {goalsLeft.length > 1 ? 's' : ''} : ils restent dans la Semaine.
          </p>
        )}

        {recurringLeft > 0 && (
          <p className="td-muted">
            <Repeat size={12} /> {recurringLeft} tâche{recurringLeft > 1 ? 's' : ''} récurrente
            {recurringLeft > 1 ? 's' : ''} non faite{recurringLeft > 1 ? 's' : ''} : elle
            {recurringLeft > 1 ? 's t’attendront' : ' t’attendra'} dans « Restées d’avant ».
          </p>
        )}


        <textarea
          className="td-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ce qui a marché, ce qui a coincé (facultatif)"
          rows={2}
        />

        <div className="td-panel-foot">
          <button className="btn-secondary" onClick={onClose}>
            Plus tard
          </button>
          <button className="btn-primary" onClick={() => onApply({ decisions, note })}>
            <MoonStar size={15} /> Terminer ma journée
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Notifications de cet appareil ────────────────────────────────
function PushSettings() {
  const [support] = useState(() => pushSupport());
  const [endpoint, setEndpoint] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    currentEndpoint().then(setEndpoint);
  }, []);

  const run = async (fn, ok) => {
    setBusy(true);
    setMessage('');
    try {
      await fn();
      setMessage(ok);
    } catch (err) {
      setMessage(
        err.message === 'permission'
          ? 'Autorisation refusée. Elle se change dans Réglages > Notifications > Planner.'
          : 'Ça n’a pas marché. Réessaie avec une connexion.',
      );
    }
    setBusy(false);
  };

  let content;
  if (support === 'ios-install') {
    content = (
      <p className="td-muted">
        Sur iPhone, ajoute d’abord Planner à l’écran d’accueil : dans Safari, bouton Partager puis « Sur l’écran
        d’accueil ». Ouvre ensuite l’appli depuis son icône et reviens ici.
      </p>
    );
  } else if (support === 'unsupported') {
    content = <p className="td-muted">Ce navigateur ne sait pas recevoir de notifications.</p>;
  } else if (support === 'denied' && !endpoint) {
    content = <p className="td-muted">Notifications refusées. Elles se réactivent dans les réglages du téléphone.</p>;
  } else if (endpoint) {
    content = (
      <div className="td-edit-row">
        <span className="td-muted td-goal-note">Activées sur cet appareil.</span>
        <button className="td-small-btn" disabled={busy} onClick={() => run(() => sendTestPush(endpoint), 'Essai envoyé.')}>
          Envoyer un essai
        </button>
        <button
          className="td-small-btn"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await unsubscribePush();
              setEndpoint(null);
            }, 'Notifications coupées sur cet appareil.')
          }
        >
          Couper
        </button>
      </div>
    );
  } else {
    content = (
      <button
        className="td-small-btn"
        disabled={busy}
        onClick={() =>
          run(async () => {
            setEndpoint(await subscribePush());
          }, 'C’est activé. Touche « Envoyer un essai » pour vérifier.')
        }
      >
        Recevoir ces rappels sur ce téléphone
      </button>
    );
  }
  return (
    <div className="td-push">
      {content}
      {message && <p className="td-muted">{message}</p>}
    </div>
  );
}

// ── Réglages ─────────────────────────────────────────────────────
function SettingsPanel({ settings, recurring, onDeleteRecurring, onClose, onSave }) {
  const [s, setS] = useState(settings);
  const set = (k, v) => setS((prev) => ({ ...prev, [k]: v }));
  return (
    <div className="td-overlay" onClick={onClose}>
      <div className="td-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Réglages">
        <div className="td-panel-head">
          <h3>
            <Settings2 size={17} /> Réglages
          </h3>
          <button className="td-icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <h4 className="td-panel-sub">Taff</h4>
        <p className="td-muted">
          La liste taff n’apparaît que les jours où la Semaine a un événement de type Travail
          (« Travail sur site », « TT »…), de son début à sa fin. Les autres jours, c’est perso.
        </p>

        <h4 className="td-panel-sub">Places par catégorie</h4>
        <p className="td-muted">Par liste et par jour, pour que la liste reste courte.</p>
        {[
          ['limitShould', 'Ce serait bien'],
          ['limitCould', 'Cool mais décalable'],
        ].map(([k, label]) => (
          <label key={k} className="td-field inline">
            <span>{label}</span>
            <select value={s[k]} onChange={(e) => set(k, Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} place{n > 1 ? 's' : ''}
                </option>
              ))}
            </select>
          </label>
        ))}

        <h4 className="td-panel-sub">Tâches récurrentes</h4>
        {recurring.length === 0 ? (
          <p className="td-muted">Aucune. En ajoutant une tâche, choisis « Chaque jour » ou « Chaque semaine » ; ou ouvre une tâche puis « Répéter ».</p>
        ) : (
          recurring.map((r) => (
            <div key={r.id} className="td-mini-row">
              <span className={`td-area-dot ${r.area}`} />
              <span className="td-mini-text">{r.text}</span>
              <span className="td-muted">{repeatLabel(r.days)}</span>
              <button className="td-small-btn ghost" onClick={() => onDeleteRecurring(r.id)} aria-label="Ne plus répéter">
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}

        <h4 className="td-panel-sub">Rappels</h4>
        <label className="td-field inline">
          <span>
            <input
              type="checkbox"
              checked={s.notifyMorning !== false}
              onChange={(e) => set('notifyMorning', e.target.checked)}
            />{' '}
            Préparer ma journée vers
          </span>
          <select value={s.morningHour} onChange={(e) => set('morningHour', Number(e.target.value))}>
            {[5, 6, 7, 8, 9, 10, 11].map((h) => (
              <option key={h} value={h}>
                {h} h
              </option>
            ))}
          </select>
        </label>
        <label className="td-field inline">
          <span>
            <input
              type="checkbox"
              checked={s.notifyEvening !== false}
              onChange={(e) => set('notifyEvening', e.target.checked)}
            />{' '}
            Bilan du soir vers
          </span>
          <select value={s.reviewHour} onChange={(e) => set('reviewHour', Number(e.target.value))}>
            {[17, 18, 19, 20, 21, 22, 23].map((h) => (
              <option key={h} value={h}>
                {h} h
              </option>
            ))}
          </select>
        </label>
        <label className="td-field inline">
          <span>
            <input
              type="checkbox"
              checked={s.eventReminders !== false}
              onChange={(e) => set('eventReminders', e.target.checked)}
            />{' '}
            Avant chaque événement du planner
          </span>
          <select value={s.eventLead} onChange={(e) => set('eventLead', Number(e.target.value))}>
            {[5, 10, 15, 30, 60].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
        <PushSettings />

        <div className="td-panel-foot">
          <button className="btn-secondary" onClick={onClose}>
            Annuler
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              onSave(s);
              onClose();
            }}
          >
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}
