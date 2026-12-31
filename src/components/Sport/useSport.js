import { useLocalStorage } from '../../hooks/useLocalStorage';
import { QUESTS_KEY, WEEK_LOG_KEY, parseDateKey, shiftDateKey } from '../../data/quests';
import { weekPlannerDayKey } from '../../data/today';
import { dayActivities, plannerWeekKey } from '../../data/eventReminders';
import { eventTypeId } from '../../data/eventTypes';
import { busyIntervals } from '../../data/sportWeather';
import {
  QUEST_OF_KIND,
  SPORT_KEY,
  emptySport,
  isPlanDone,
  planWeek,
  ultimateOn,
  weekIndexOf,
  weekStart,
  withMove,
  withPlanDone,
  withQuestCounts,
  withRecurringDone,
  withWeekEventDone,
  withoutMoves,
} from '../../data/sportPlan';
import { stravaSessionIds } from '../../data/stravaMatch';

// Les séances d'une semaine (lundi = monday), programme et ultimate du calendrier, avec
// leur coche. Les coches de l'ultimate sont celles de la Semaine : cocher ici, c'est cocher
// là-bas, et la quête hebdo du sport compte la séance dans les deux cas.
export function useSportWeek(monday) {
  const mondayDate = parseDateKey(monday);
  const [store, setStore] = useLocalStorage(SPORT_KEY, emptySport());
  const [weekData, setWeekData] = useLocalStorage(plannerWeekKey(mondayDate), []);
  const [recurring] = useLocalStorage('planner_recurring', []);
  const [exceptions] = useLocalStorage('planner_recurring_exceptions', []);
  const [overrides] = useLocalStorage('planner_recurring_overrides', {});
  const [recurringDone, setRecurringDone] = useLocalStorage('planner_recurring_done', []);
  const [quests] = useLocalStorage(QUESTS_KEY, []);
  const [, setWeekLog] = useLocalStorage(WEEK_LOG_KEY, {});

  const calendar = { weekData, recurring, exceptions, overrides, recurringDone };
  const fromStrava = stravaSessionIds(store);
  const days = planWeek(monday, store).map(({ key, plan, sessions: planned }) => {
    const date = parseDateKey(key);
    const ultimate = ultimateOn(date, weekPlannerDayKey(date), calendar).map((u) => ({
      ...u,
      key,
      day: key,
      advice: plan?.ult ?? null,
    }));
    // Un jour de repos du programme où le calendrier a de l'ultimate : on ne garde que l'ultimate
    const sessions = planned
      .filter((s) => !(ultimate.length > 0 && s.kind === 'rest'))
      .map((s) => {
        const done = s.checkable && isPlanDone(store, s.id);
        return { ...s, done, strava: done && fromStrava.has(s.id) };
      });
    // Les heures prises (taff, événements de la Semaine), pour les créneaux de la météo
    const busy = busyIntervals(
      dayActivities(date, weekPlannerDayKey(date), calendar),
      (a) => eventTypeId(a) === 'work',
    );
    // L'ultimate en dernier : c'est le soir
    return { key, date, plan, items: [...sessions, ...ultimate], busy };
  });
  const weekKeys = days.map((d) => d.key);

  const toggle = (item) => {
    const done = !item.done;
    if (item.kind === 'ult') {
      const { source } = item;
      if (source.type === 'recurring') setRecurringDone((prev) => withRecurringDone(prev, source.key, done));
      else setWeekData((prev) => withWeekEventDone(prev, source.day, source.eventId, done));
      // Un tournoi de deux jours compte pour son premier jour, comme dans la Semaine
      const countKey = source.type === 'week' ? shiftDateKey(monday, source.day) : item.key;
      setWeekLog((prev) => withQuestCounts(prev, quests, item.questIds, countKey, done));
      return;
    }
    setStore((prev) => withPlanDone(prev, item.id, done));
    const questId = QUEST_OF_KIND[item.kind];
    if (questId) setWeekLog((prev) => withQuestCounts(prev, quests, [questId], item.key, done));
  };

  // Une séance du programme change de jour dans sa semaine ; l'ultimate se déplace dans la Semaine
  const move = (item, toKey) => setStore((prev) => withMove(prev, item.id, item.key, toKey));
  const resetMoves = (ids) => setStore((prev) => withoutMoves(prev, ids));

  return { days, weekKeys, toggle, move, resetMoves };
}

// Les séances cochées d'un jour (programme et ultimate), pour le bilan du soir
export function useSportDoneOn(dayKey) {
  const { days } = useSportWeek(weekStart(weekIndexOf(dayKey)));
  return (days.find((d) => d.key === dayKey)?.items ?? []).filter((it) => it.checkable && it.done);
}
