import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Feather,
  Flame,
  GripVertical,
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
  Lightbulb,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import {
  TODAY_KEY,
  AREAS,
  emptyState,
  normalizeState,
  dateKey,
  addDays,
  parseDateKey,
  weekPlannerDayKey,
  toMin,
  isWorkDay,
  autoArea,
  tasksOn,
  inboxTasks,
  overdueTasks,
  setBoss,
  moveTask,
  pruneTasks,
  parseQuickAdd,
  makeTask,
  daySummary,
  bossHistory,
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
  stepsOf,
  makeStep,
  toggleStep,
  makeRecurring,
  ensureRecurring,
  MAX_MUST,
  areaOf,
  groupOf,
  limitOf,
  hasRoom,
  fitPriority,
  sortByRank,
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
import { pushSupport, currentEndpoint, subscribePush, unsubscribePush, sendTestPush } from '../../data/pushClient';
import './TodayBoard.css';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const longDate = (key) =>
  parseDateKey(key).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p.id, label: p.short }));
const GROUP_ICONS = { must: Flame, should: Sparkles, could: Feather };
// Options de catégorie, celles sans place grisées
const priorityOptions = (hasPlace) => PRIORITY_OPTIONS.map((o) => ({ ...o, disabled: !hasPlace(o.value) }));

const greeting = (d) => (d.getHours() < 12 ? 'Bonjour' : d.getHours() < 18 ? 'Bon après-midi' : 'Bonsoir');

export default function TodayBoard() {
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
  const { settings, tasks, reviews, goalPicks, recurring, prepared } = state;
  const update = (fn) => setRaw((prev) => fn(normalizeState(prev)));
  const setTasks = (fn) => update((s) => ({ ...s, tasks: fn(s.tasks) }));

  // Objectifs du jour : affichés et cochés ici, avec les mêmes effets que dans la Semaine
  const [dailyGoals, setDailyGoals] = useLocalStorage('planner_daily_goals', {});
  const [quests] = useLocalStorage(QUESTS_KEY, []);
  const [, setQuestLog] = useLocalStorage(QUEST_LOG_KEY, {});
  const [, setWeekQuestLog] = useLocalStorage(WEEK_LOG_KEY, {});
  const [, setIdeas] = useLocalStorage(IDEAS_KEY, []);


  const goals = goalsOfDay(dailyGoals, now);

  // Chaque jour : ménage des vieilles tâches et pose des tâches récurrentes du jour.
  // On n'écrit que s'il y a quelque chose à changer.
  const dailyRefresh = (s) => ensureRecurring({ ...s, tasks: pruneTasks(s.tasks, todayKey) }, todayKey);
  useEffect(() => {
    const next = dailyRefresh(state);
    if (next.tasks.length !== state.tasks.length || next.recurringGen !== state.recurringGen) update(dailyRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, recurring.length]);

  // Les objectifs n'entrent dans la journée que si on les y ajoute
  const picked = goalPicks[todayKey] ?? [];
  const unpickedGoals = goals.filter((g) => !picked.includes(g.id));
  // Liste complète d'un jour : ses tâches et les objectifs qu'on y a ajoutés
  const listOn = (key) => [
    ...tasksOn(tasks, key),
    ...goalsOfDay(dailyGoals, parseDateKey(key))
      .filter((g) => (goalPicks[key] ?? []).includes(g.id))
      .map((g) => goalAsTask(g, key)),
  ];
  const dayTasks = listOn(todayKey);

  // Places : une catégorie pleine refuse les nouvelles tâches de ce jour-là
  const roomOn = (key, area, priority, exceptId = null) =>
    !key || hasRoom(listOn(key), settings, area, priority, exceptId);
  // Catégorie d'arrivée d'une tâche déplacée sur un jour : la sienne ou une moins importante
  const fitOn = (key, task) => fitPriority(listOn(key), settings, areaOf(task), priorityOf(task), task.id);
  const canMove = (task, key) => !key || task.date === key || fitOn(key, task) !== null;
  const inbox = inboxTasks(tasks);
  const overdue = overdueTasks(tasks, todayKey);
  const boss = dayTasks.find((t) => t.boss) ?? null;
  const summary = daySummary(dayTasks);
  const review = reviews[todayKey];
  const history = useMemo(() => bossHistory(tasks, reviews, todayKey), [tasks, reviews, todayKey]);
  const bossWins = history.filter((h) => h.state === 'won').length;

  // Liste affichée selon l'heure : le taff pendant les horaires de taff, le perso en
  // dehors. Un choix à la main vaut jusqu'à la prochaine bascule d'horaire.
  const autoView = autoArea(now, settings);
  const [manualView, setManualView] = useState(null);
  const view = manualView?.auto === autoView ? manualView.view : autoView;
  const otherView = view === 'taff' ? 'perso' : 'taff';
  const workDay = isWorkDay(now, settings);
  const showSwitch = workDay || dayTasks.some((t) => areaOf(t) === 'taff');
  const workHours = workDay ? `${settings.workStart}–${settings.workEnd}` : '';

  const order = (list) => {
    const sorted = sortByRank(list);
    return [
      ...sorted.filter((t) => t.boss),
      ...sorted.filter((t) => !t.boss && !t.done),
      ...sorted.filter((t) => !t.boss && t.done),
    ];
  };
  const viewTasks = order(dayTasks.filter((t) => areaOf(t) === view));
  const otherTasks = order(dayTasks.filter((t) => areaOf(t) === otherView));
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

  const goalIdOf = (id) => {
    const t = dayTasks.find((x) => x.id === id);
    return t?.isGoal ? t.goalId : null;
  };

  const setPicked = (goalId, on, key = todayKey) =>
    update((s) => {
      const list = (s.goalPicks[key] ?? []).filter((id) => id !== goalId);
      // Seuls aujourd'hui et demain comptent : les choix des jours passés partent
      const kept = Object.fromEntries(Object.entries(s.goalPicks).filter(([k]) => k >= todayKey));
      return { ...s, goalPicks: { ...kept, [key]: on ? [...list, goalId] : list } };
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
      const goalId = goalIdOf(id);
      return writeGoals((list) => list.map((g) => (g.id === goalId ? { ...g, ...patch } : g)));
    }
    setTasks((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };
  // Déplacer vers un jour : la tâche prend la première catégorie qui a de la place
  const move = (id, date) => {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    if (!date || date === task.date) return setTasks((list) => moveTask(list, id, date));
    const p = fitOn(date, task);
    if (!p) return;
    setTasks((list) => moveTask(list, id, date).map((t) => (t.id === id ? { ...t, priority: p } : t)));
  };
  const toggleBoss = (id) => setTasks((list) => setBoss(list, id));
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
      writeGoals((list) =>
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
  const onAddStep = (taskId, text) =>
    setTasks((list) =>
      list.map((t) => (t.id === taskId ? { ...t, steps: [...stepsOf(t), makeStep(text)], done: false, doneAt: null } : t)),
    );
  const onRemoveStep = (taskId, stepId) =>
    setTasks((list) => list.map((t) => (t.id === taskId ? { ...t, steps: stepsOf(t).filter((st) => st.id !== stepId) } : t)));

  // Tâche qui traîne : on la garde (compteur remis à zéro), on en fait une idée, ou on la lâche
  const keepTask = (id) => patchTask(id, { postponed: 0 });
  const taskToIdea = (id) => {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    setIdeas((prev) => [makeIdea(t.text, 'goal'), ...prev]);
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
      const rec = makeRecurring({ text: task.text, area: task.area, priority: task.priority, days });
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
      tasks: s.tasks.map((t) => (t.recurringId === id ? { ...t, recurringId: null } : t)),
    }));

  const addTask = (draft) =>
    setTasks((list) => {
      const task = makeTask(draft);
      const next = [...list, task];
      return task.boss && task.date ? setBoss(next.map((t) => (t.id === task.id ? { ...t, boss: false } : t)), task.id) : next;
    });

  // ── Préparer une journée (le matin pour aujourd'hui, le soir pour demain) ──
  const [prepareKey, setPrepareKey] = useState(null);
  const openPrepare = (key) => {
    // Les tâches récurrentes du jour préparé doivent être là pour qu'on les voie
    update((s) => ensureRecurring(s, key));
    setPrepareKey(key);
  };
  // Choisir une tâche en préparant sa journée, c'est répondre à « encore utile ? » :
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
    onPatch: patchTask,
    onRemove: removeTask,
    onUnpick: (id) => setPicked(goalIdOf(id), false),
    onToggleStep,
    onAddStep,
    onRemoveStep,
    onKeep: keepTask,
    onIdea: taskToIdea,
    onRepeat: setRepeat,
    canMove,
    roomFor: (task, p) => roomOn(task.date, areaOf(task), p, task.id),
    recurring,
    todayKey,
    tomorrowKey,
  };

  return (
    <div className="td-board">
      {/* En-tête : la date, l'avancement de la liste affichée */}
      <header className={`td-hero ${view}${viewDone ? ' full' : ''}`}>
        <div className="td-hero-text">
          <p className="td-hero-greet">{greeting(now)}</p>
          <h2 className="td-title">{longDate(todayKey)}</h2>
          <p className="td-hero-sub">
            {viewTasks.length === 0
              ? 'Rien de prévu pour l’instant'
              : viewDone
                ? view === 'taff'
                  ? 'Liste taff vide. Bien joué.'
                  : 'Liste perso vide. Le reste est à toi.'
                : `Encore ${viewOpen.length} à faire`}
          </p>
        </div>
        {viewTasks.length > 0 && <ProgressRing done={viewTasks.length - viewOpen.length} total={viewTasks.length} />}
        <button className="td-icon-btn td-hero-settings" onClick={() => setShowSettings(true)} aria-label="Réglages">
          <Settings2 size={17} />
        </button>
      </header>

      {!prepared[todayKey] && (
        <button className="td-prepare-cta" onClick={() => openPrepare(todayKey)}>
          <span className="td-prepare-icon">
            <Sun size={18} />
          </span>
          <span>
            <strong>Préparer ma journée</strong>
            <small>Choisir ce que je fais aujourd’hui, en une minute</small>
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
              onClick={() => setManualView(id === autoView ? null : { view: id, auto: autoView })}
            >
              <span className={`td-area-dot ${id}`} /> {label}
              <span className="td-view-hours">{id === 'taff' ? workHours : 'hors taff'}</span>
            </button>
          ))}
        </div>
      )}

      <QuickAdd
        key={view}
        defaultArea={view}
        todayKey={todayKey}
        tomorrowKey={tomorrowKey}
        hasBoss={!!boss}
        settings={settings}
        roomFor={(area, p, key) => roomOn(key, area, p)}
        onAdd={addTask}
      />

      {viewDone && (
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
        hasPlace={(p, exceptId) => roomOn(todayKey, view, p, exceptId)}
      />

      {!boss && viewOpen.some((t) => !t.isGoal) && (
        <BossPicker candidates={viewOpen.filter((t) => !t.isGoal)} onPick={toggleBoss} />
      )}

      {viewTasks.length === 0 && (
        <p className="td-empty">
          {view === 'taff'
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
      {unpickedGoals.length > 0 && (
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
          title={otherView === 'taff' ? `Taff (${workHours || 'pas aujourd’hui'})` : 'Perso, hors taff'}
          count={otherOpen}
        >
          <ul className="td-list">
            {otherTasks.map((t) => (
              <TaskRow key={t.id} task={t} {...rowProps} />
            ))}
          </ul>
        </Fold>
      )}
      {overdue.length > 0 && (
        <Fold icon={<Undo2 size={15} />} title="Restées d’avant" count={overdue.length} warn>
          <button className="td-link td-fold-action" onClick={bringAllOverdue}>
            Tout ramener à aujourd’hui
          </button>
          {overdue.map((t) => (
            <div key={t.id} className="td-mini-row">
              <span className={`td-area-dot ${areaOf(t)}`} />
              <span className="td-mini-text">{t.text}</span>
              <button className="td-small-btn" disabled={!canMove(t, todayKey)} onClick={() => move(t.id, todayKey)}>
                {canMove(t, todayKey) ? 'Aujourd’hui' : 'Journée pleine'}
              </button>
              <button className="td-small-btn ghost" onClick={() => move(t.id, null)} aria-label="Plus tard">
                <Inbox size={14} />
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
      </div>

      <section className="td-review-cta">
        {review ? (
          <p className="td-review-done">
            <Check size={16} /> Bilan fait · {review.done}/{review.total} tâches
            {review.boss ? (review.boss.done ? ' · boss vaincu' : ' · boss reporté') : ''}
            <button className="td-link" onClick={() => setShowReview(true)}>
              Refaire
            </button>
          </p>
        ) : null}
        {review && !prepared[tomorrowKey] && (
          <button className="td-review-btn ready" onClick={() => openPrepare(tomorrowKey)}>
            <Sun size={16} /> Préparer demain
          </button>
        )}
        {review ? null : (
          <button
            className={`td-review-btn${reviewTime || allDone ? ' ready' : ''}`}
            onClick={() => setShowReview(true)}
          >
            <MoonStar size={16} /> Bilan du soir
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
          planned={[
            ...tasksOn(tasks, prepareKey).filter((t) => !t.done),
            ...goalsOfDay(dailyGoals, parseDateKey(prepareKey))
              .filter((g) => (goalPicks[prepareKey] ?? []).includes(g.id) && !g.done)
              .map((g) => goalAsTask(g, prepareKey)),
          ]}
          overdue={prepareKey === todayKey ? overdue : []}
          goals={goalsOfDay(dailyGoals, parseDateKey(prepareKey)).filter(
            (g) => !g.done && !(goalPicks[prepareKey] ?? []).includes(g.id),
          )}
          inbox={inbox}
          defaultArea={view}
          settings={settings}
          roomFor={(area, p, exceptId) => roomOn(prepareKey, area, p, exceptId)}
          onPlan={(id, p) => planTask(id, prepareKey, p)}
          onPriority={(id, p) => patchTask(id, { priority: p })}
          onUnplan={(t) => (t.isGoal ? setPicked(t.goalId, false, prepareKey) : move(t.id, null))}
          onBoss={toggleBoss}
          onPickGoal={(g, p) => pickGoal(g, prepareKey, p)}
          onGoalPriority={(t, p) =>
            writeGoalsOn(parseDateKey(prepareKey), (list) => list.map((g) => (g.id === t.goalId ? { ...g, priority: p } : g)))
          }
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
          prepareNext={!prepared[tomorrowKey]}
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
                  if (t) setIdeas((prev) => [makeIdea(t.text, 'goal'), ...prev]);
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
            // Le bilan enchaîne sur la préparation de demain
            if (!prepared[tomorrowKey]) openPrepare(tomorrowKey);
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
// pleine refuse la tâche. Le boss reste en tête de « absolument ».
function PriorityGroups({ tasks, settings, rowProps, onReorder, hasPlace }) {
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
              {p.label}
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
              <p className="td-group-warn">Plus de {MAX_MUST} : tout est vraiment absolu ?</p>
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
function BossPicker({ candidates, onPick }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="td-choose-boss" onClick={() => setOpen(true)}>
        <Swords size={14} /> Choisir le boss du jour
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
function QuickAdd({ defaultArea, todayKey, tomorrowKey, hasBoss, settings, roomFor, onAdd, fixedKey = null }) {
  // Domaine par défaut : celui de la liste affichée
  const [text, setText] = useState('');
  const [area, setArea] = useState(defaultArea);
  const [when, setWhen] = useState('today');
  const [priority, setPriority] = useState(DEFAULT_PRIORITY);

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
      ...extra,
    });
    setText('');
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
          placeholder="Ajouter une tâche…"
          aria-label="Nouvelle tâche"
        />
        <button className="td-add-btn" type="submit" disabled={!parsed.text || blocked} aria-label="Ajouter">
          <Plus size={18} />
        </button>
      </div>
      {/* Les options n'apparaissent qu'en tapant, pour garder l'écran calme */}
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
            <button type="button" className="td-small-btn" onClick={() => add({ date: null, boss: false })}>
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
function TaskRow({
  task,
  inbox = false,
  openTask,
  setOpenTask,
  onToggle,
  onBoss,
  onMove,
  onPatch,
  onRemove,
  onUnpick,
  onToggleStep,
  onAddStep,
  onRemoveStep,
  onKeep,
  onIdea,
  onRepeat,
  canMove,
  roomFor,
  dragHandle = null,
  rowAttrs = {},
  recurring,
  todayKey,
  tomorrowKey,
}) {
  const open = openTask === task.id;
  const steps = stepsOf(task);
  const stepsDone = steps.filter((st) => st.done).length;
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
          {task.isGoal && <Pin size={12} className="td-goal-pin" aria-label="Objectif de la Semaine" />}
          {task.text}
          {rec && <Repeat size={12} className="td-rec-icon" aria-label="Revient chaque semaine" />}
          {steps.length > 0 && (
            <span className={`td-steps-count${stepsDone === steps.length ? ' full' : ''}`}>
              {stepsDone}/{steps.length}
            </span>
          )}
        </button>
        {inbox && (
          <button
            className="td-small-btn"
            disabled={!canMove(task, todayKey)}
            title={canMove(task, todayKey) ? undefined : 'Journée pleine'}
            onClick={() => onMove(task.id, todayKey)}
          >
            Auj. <ArrowRight size={13} />
          </button>
        )}
        {dragHandle}
      </div>

      {/* Étapes visibles tant que la tâche n'est pas faite : on avance même sans finir */}
      {steps.length > 0 && !task.done && !inbox && (
        <ul className="td-steps">
          {steps.map((st) => (
            <li key={st.id} className={st.done ? 'done' : ''}>
              <button className={`td-step-check${st.done ? ' on' : ''}`} onClick={() => onToggleStep(task.id, st.id)}>
                {st.done && <Check size={10} strokeWidth={3} />}
              </button>
              <span>{st.text}</span>
            </li>
          ))}
        </ul>
      )}

      {isStale(task) && !inbox && (
        <div className="td-stale">
          <span>Reportée {task.postponed} fois. Encore utile ?</span>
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
                <button className="td-small-btn" onClick={() => onUnpick(task.id)}>
                  Retirer de la journée
                </button>
              )}
            </div>
          ) : (
          <>
          <div className="td-steps-edit">
            {steps.map((st) => (
              <div key={st.id} className="td-step-edit-row">
                <span>{st.text}</span>
                <button className="td-small-btn ghost" onClick={() => onRemoveStep(task.id, st.id)} aria-label="Retirer l'étape">
                  <X size={12} />
                </button>
              </div>
            ))}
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
            <div className="td-edit-row td-repeat">
              <span className="td-muted">Revient le</span>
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
            {task.date !== todayKey && (
              <button className="td-small-btn" disabled={!canMove(task, todayKey)} onClick={() => onMove(task.id, todayKey)}>
                {canMove(task, todayKey) ? 'Aujourd’hui' : 'Aujourd’hui · plein'}
              </button>
            )}
            {task.date !== tomorrowKey && (
              <button
                className="td-small-btn"
                disabled={!canMove(task, tomorrowKey)}
                onClick={() => onMove(task.id, tomorrowKey)}
              >
                {canMove(task, tomorrowKey) ? 'Demain' : 'Demain · plein'}
              </button>
            )}
            {!inbox && (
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
// Le matin pour aujourd'hui, ou le soir (après le bilan) pour demain : on part de ce
// qui est déjà prévu, on pioche dans ce qui traîne, les objectifs et « À planifier »,
// et chaque tâche reçoit sa catégorie. Tout s'applique tout de suite.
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
  onPriority,
  onUnplan,
  onBoss,
  onPickGoal,
  onGoalPriority,
  onIdea,
  onRemove,
  onAdd,
  onClose,
  onDone,
}) {
  const mustCount = planned.filter((t) => t.boss || priorityOf(t) === 'must').length;
  const hasBoss = planned.some((t) => t.boss);
  const order = (list) => PRIORITIES.flatMap((p) => list.filter((t) => (t.boss ? 'must' : priorityOf(t)) === p.id));

  const pickRow = (t, onPick, { stale = false } = {}) => (
    <div key={t.id} className="td-prep-row">
      <span className="td-prep-text">
        {inbox.includes(t) && <span className={`td-area-dot ${areaOf(t)}`} />}
        {t.text}
        {stale && <span className="td-postponed">↻{t.postponed}</span>}
      </span>
      <div className="td-prep-actions">
        <Segmented value={null} onChange={onPick} options={priorityOptions((p) => roomFor(areaOf(t), p, t.id))} />
        {stale && (
          <>
            <button className="td-small-btn ghost" onClick={() => onIdea(t.id)} aria-label="En idée" title="En idée">
              <Lightbulb size={14} />
            </button>
            <button className="td-small-btn ghost" onClick={() => onRemove(t.id)} aria-label="Je lâche" title="Je lâche">
              <Trash2 size={14} />
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="td-overlay" onClick={onClose}>
      <div className="td-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Préparer la journée">
        <div className="td-panel-head">
          <h3>
            <Sun size={17} /> {isToday ? 'Préparer aujourd’hui' : `Préparer demain, ${longDate(dayKey)}`}
          </h3>
          <button className="td-icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <p className="td-muted">
          {planned.length} tâche{planned.length > 1 ? 's' : ''} prévue{planned.length > 1 ? 's' : ''}
          {mustCount > 0 && ` · ${mustCount} absolument`}
          {mustCount > MAX_MUST && (
            <span className="td-group-warn"> · plus de {MAX_MUST} : tout est vraiment absolu ?</span>
          )}
        </p>

        <QuickAdd
          defaultArea={defaultArea}
          todayKey={dayKey}
          tomorrowKey={dayKey}
          hasBoss={hasBoss}
          settings={settings}
          roomFor={(area, p) => roomFor(area, p)}
          onAdd={onAdd}
          fixedKey={dayKey}
        />

        {planned.length > 0 && (
          <>
            <h4 className="td-panel-sub">Prévu</h4>
            {order(planned).map((t) => (
              <div key={t.id} className={`td-prep-row planned${t.boss ? ' boss' : ''}`}>
                <span className="td-prep-text">
                  <span className={`td-area-dot ${areaOf(t)}`} />
                  {t.isGoal && <Pin size={12} className="td-goal-pin" />}
                  {t.recurringId && <Repeat size={12} className="td-rec-icon" />}
                  {t.text}
                </span>
                <div className="td-prep-actions">
                  <Segmented
                    value={t.boss ? 'must' : priorityOf(t)}
                    onChange={(p) => (t.isGoal ? onGoalPriority(t, p) : onPriority(t.id, p))}
                    options={priorityOptions((p) => roomFor(areaOf(t), p, t.id))}
                  />
                  {!t.isGoal && (
                    <button
                      className={`td-small-btn ghost td-boss-toggle${t.boss ? ' on' : ''}`}
                      onClick={() => onBoss(t.id)}
                      aria-label={t.boss ? 'Retirer le boss' : 'En faire le boss'}
                      title={t.boss ? 'Boss du jour' : 'En faire le boss'}
                    >
                      <Swords size={14} />
                    </button>
                  )}
                  <button className="td-small-btn ghost" onClick={() => onUnplan(t)} aria-label="Pas ce jour-là" title="Pas ce jour-là">
                    <X size={14} />
                  </button>
                </div>
              </div>
            ))}
            {!hasBoss && planned.some((t) => !t.isGoal) && (
              <p className="td-muted">Touche <Swords size={12} /> pour choisir le boss : la tâche qui rend la journée réussie.</p>
            )}
          </>
        )}

        {overdue.length > 0 && (
          <>
            <h4 className="td-panel-sub">Restées d’avant</h4>
            {overdue.map((t) => pickRow(t, (p) => onPlan(t.id, p), { stale: isStale(t) }))}
          </>
        )}

        {goals.length > 0 && (
          <>
            <h4 className="td-panel-sub">Objectifs de la Semaine</h4>
            {goals.map((g) => pickRow(g, (p) => onPickGoal(g, p)))}
          </>
        )}

        {inbox.length > 0 && (
          <>
            <h4 className="td-panel-sub">À planifier</h4>
            {inbox.map((t) => pickRow(t, (p) => onPlan(t.id, p), { stale: isStale(t) }))}
          </>
        )}

        <div className="td-panel-foot">
          <button className="btn-primary" onClick={onDone}>
            C’est parti
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Bilan du soir ────────────────────────────────────────────────
function ReviewPanel({
  todayKey,
  dayTasks,
  prepareNext,
  previous,
  tomorrowList,
  settings,
  history,
  wins,
  onClose,
  onApply,
}) {
  const done = dayTasks.filter((t) => t.done);
  // Les récurrentes non faites ne se reportent pas : la suivante arrivera à son jour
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

        {done.length > 0 && (
          <ul className="td-review-done-list">
            {done.map((t) => (
              <li key={t.id}>
                <Check size={13} /> {t.text}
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
            {recurringLeft > 1 ? 's reviendront' : ' reviendra'} à son prochain jour.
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
            {prepareNext ? 'Valider et préparer demain' : 'Valider le bilan'}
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
  const valid = toMin(s.workStart) < toMin(s.workEnd);

  const timeField = (k, label) => (
    <label className="td-field">
      <span>{label}</span>
      <input type="time" value={s[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
    </label>
  );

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

        <h4 className="td-panel-sub">Horaires de taff</h4>
        <p className="td-muted">Pendant ces heures, la liste taff s’affiche ; en dehors, la liste perso.</p>
        <div className="td-fields">
          {timeField('workStart', 'Début')}
          {timeField('workEnd', 'Fin')}
        </div>
        <div className="td-weekdays">
          {WEEKDAYS.map((d, i) => (
            <button
              key={i}
              className={s.workDays.includes(i) ? 'on' : ''}
              onClick={() =>
                set('workDays', s.workDays.includes(i) ? s.workDays.filter((x) => x !== i) : [...s.workDays, i].sort())
              }
              aria-pressed={s.workDays.includes(i)}
            >
              {d}
            </button>
          ))}
        </div>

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
          <p className="td-muted">Aucune. Ouvre une tâche puis « Répéter » pour qu’elle revienne certains jours.</p>
        ) : (
          recurring.map((r) => (
            <div key={r.id} className="td-mini-row">
              <span className={`td-area-dot ${r.area}`} />
              <span className="td-mini-text">{r.text}</span>
              <span className="td-muted">{r.days.map((d) => WEEKDAYS[d]).join(' ')}</span>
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
            disabled={!valid}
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
