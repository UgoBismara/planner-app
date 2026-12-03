// Notifications du téléphone pour l'onglet Aujourd'hui : quoi envoyer, et quand.
// Logique pure, partagée par la fonction api/notify.js et npm run check:today.
import { normalizeState, tasksOn } from './today.js';

// Abonnements des appareils (un par téléphone ou navigateur) et envois déjà faits
export const PUSH_KEY = 'planner_push';
export const PUSH_LOG_KEY = 'planner_push_log';

export const DEFAULT_MORNING_HOUR = 7;
export const DEFAULT_REVIEW_HOUR = 19;

// Date et heure à Paris, quel que soit le fuseau du serveur (Vercel tourne en UTC)
export function parisNow(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return { key: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

// Notifications à envoyer maintenant. Le matin, seulement si la journée n'a pas été
// préparée (la veille au soir par exemple) ; le soir, seulement si le bilan n'est pas
// fait. Jamais deux fois la même le même jour.
export function dueNotifications(rawState, { key, hour }, log = {}) {
  const s = normalizeState(rawState);
  const sent = log[key] ?? [];
  const out = [];
  const morningHour = Number(s.settings.morningHour ?? DEFAULT_MORNING_HOUR);
  const reviewHour = Number(s.settings.reviewHour ?? DEFAULT_REVIEW_HOUR);

  if (s.settings.notifyMorning !== false && hour === morningHour && !s.prepared[key] && !sent.includes('morning')) {
    out.push({
      kind: 'morning',
      title: 'Prépare ta journée',
      body: 'Choisis ce que tu fais aujourd’hui, en une minute.',
    });
  }

  if (s.settings.notifyEvening !== false && hour === reviewHour && !s.reviews[key] && !sent.includes('evening')) {
    const day = tasksOn(s.tasks, key);
    const done = day.filter((t) => t.done).length;
    out.push({
      kind: 'evening',
      title: 'Bilan du soir',
      body: day.length
        ? `${done}/${day.length} tâches faites. Fais le bilan et prépare demain.`
        : 'Fais le point et prépare demain.',
    });
  }
  return out;
}

// Journal des envois, réduit aux derniers jours
export const recordSent = (log, key, kinds) => {
  const kept = Object.fromEntries(Object.entries(log ?? {}).sort().slice(-6));
  return { ...kept, [key]: [...(kept[key] ?? []), ...kinds] };
};
