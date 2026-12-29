// Les activités Strava cochent les séances de l'onglet Sport.
//
// Une activité est lue une seule fois : planner_sport.strava garde, pour chaque activité vue,
// la séance qu'elle a cochée ('' si aucune). Décocher une séance cochée par Strava tient donc :
// la même activité ne la recoche pas.
//
// La séance cochée est celle du jour de l'activité, du même sport (la course de l'enchaînement
// compte pour l'enchaînement ; un jour de course, tout ce qui se fait ce jour-là compte pour la
// course). Si le jour n'en a pas, la séance du même sport la plus proche, à deux jours au plus
// dans la semaine, vient à ce jour-là, comme si elle avait été déplacée à la main : la séance
// d'un jour manqué, faite le lendemain. Si la séance du jour est déjà cochée (à la main, ou par
// une autre activité), l'activité s'y rattache sans rien changer.
//
// L'ultimate se coche dans la Semaine : Strava n'y touche pas.

import { SPORT_END, SPORT_START, planWeek, weekIndexOf, weekStart, withMove, withPlanDone } from './sportPlan.js';
import { parseDateKey } from './quests.js';

// Sport Strava (sport_type) → sport de la coche
const SPORTS = {
  Run: 'run',
  TrailRun: 'run',
  VirtualRun: 'run',
  Ride: 'ride',
  GravelRide: 'ride',
  MountainBikeRide: 'ride',
  VirtualRide: 'ride',
  Swim: 'swim',
  WeightTraining: 'strength',
};
export const MIN_MOVING = 10 * 60; // en dessous, une montre lancée par erreur
export const NEAR_DAYS = 2;
const BRICK = /^Encha[iî]nement/;

export const stravaSport = (type) => SPORTS[type] ?? null;

const fits = (s, sport) => {
  if (!s.checkable) return false;
  if (sport === 'run') return s.kind === 'run' || s.kind === 'race' || (s.kind === 'bike' && BRICK.test(s.title));
  if (sport === 'ride') return s.kind === 'bike';
  if (sport === 'swim') return s.kind === 'swim';
  if (sport === 'strength') return s.kind === 'renfo' || s.kind === 'core';
  return false;
};

const gap = (from, to) => Math.round((parseDateKey(from) - parseDateKey(to)) / 86400000);
// La course d'abord, puis la séance principale avant le bonus
const rank = (s) => (s.kind === 'race' ? 0 : 1) + (s.bonus ? 2 : 0);

// → { store, checked: [{ id, kind, key, activity }] } ; store est le même objet si rien ne change
export function withStravaActivities(store, activities) {
  let next = store ?? {};
  const seen = { ...(next.strava ?? {}) };
  const checked = [];
  let changed = false;
  const list = (Array.isArray(activities) ? activities : [])
    .filter((a) => a && a.id != null)
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));

  for (const a of list) {
    const id = String(a.id);
    if (id in seen) continue;
    const sport = stravaSport(a.sport);
    const day = String(a.start ?? '').slice(0, 10);
    if (!sport || a.commute || !(a.moving >= MIN_MOVING)) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < SPORT_START || day > SPORT_END) continue;

    const done = (s) => Boolean(next.done?.[s.id]);
    const all = planWeek(weekStart(weekIndexOf(day)), next).flatMap((d) => d.sessions);
    const today = all
      .filter((s) => s.day === day && s.checkable && (s.kind === 'race' || fits(s, sport)))
      .sort((x, y) => rank(x) - rank(y));
    let target = today.find((s) => !done(s)) ?? null;
    let move = false;
    if (!target && today.length > 0) {
      seen[id] = today[0].id; // déjà cochée : l'activité s'y rattache
      changed = true;
      continue;
    }
    if (!target) {
      // Un jour sans séance de ce sport : la plus proche, la veille avant le lendemain
      target =
        all
          .filter((s) => s.kind !== 'race' && fits(s, sport) && !done(s) && Math.abs(gap(s.day, day)) <= NEAR_DAYS)
          .sort(
            (x, y) =>
              Math.abs(gap(x.day, day)) - Math.abs(gap(y.day, day)) ||
              gap(x.day, day) - gap(y.day, day) ||
              rank(x) - rank(y),
          )[0] ?? null;
      move = Boolean(target);
    }
    changed = true;
    if (!target) {
      seen[id] = '';
      continue;
    }
    if (move) next = withMove(next, target.id, target.key, day);
    next = withPlanDone(next, target.id, true);
    seen[id] = target.id;
    checked.push({ id: target.id, kind: target.kind, key: target.key, activity: id });
  }

  return changed ? { store: { ...next, strava: seen }, checked } : { store, checked };
}

// Les séances cochées par Strava (ou confirmées par une activité)
export const stravaSessionIds = (store) => new Set(Object.values(store?.strava ?? {}).filter(Boolean));
