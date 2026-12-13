// Rappels « dans 15 min » pour les événements de la Semaine, envoyés par
// api/notify.js. Logique pure, vérifiée par npm run check:today.

import { occurrenceKey } from './recurringSeries.js';

const toMin = (time) => {
  if (!time || typeof time !== 'string') return null;
  const [h, m] = time.split(':').map(Number);
  if (Number.isNaN(h)) return null;
  return h * 60 + (Number.isNaN(m) ? 0 : m);
};

const weekdayIndex = (d) => (d.getDay() + 6) % 7;

function isoWeekNumber(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

// Clé de stockage de la semaine du planning (planner_week_AAAA_SS), même calcul que WeekPlanner
export const plannerWeekKey = (date) => {
  const monday = new Date(date);
  monday.setDate(date.getDate() - weekdayIndex(date));
  monday.setHours(0, 0, 0, 0);
  return `planner_week_${monday.getFullYear()}_${String(isoWeekNumber(monday)).padStart(2, '0')}`;
};

// Date, heure et décalage horaire à Paris, quel que soit le fuseau du serveur.
// isoDay reproduit la clé de jour de la Semaine : minuit à Paris écrit en ISO (UTC),
// donc la veille en date ISO. C'est ce que compare le planning aux dates de début et
// de fin des événements récurrents.
export function parisClock(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'shortOffset',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const y = Number(parts.year);
  const m = Number(parts.month);
  const d = Number(parts.day);
  const offset = Number((parts.timeZoneName.match(/[+-]\d+/) ?? ['0'])[0]);
  const midnightUtc = Date.UTC(y, m - 1, d) - offset * 3600 * 1000;
  return {
    key: `${parts.year}-${parts.month}-${parts.day}`,
    // Date « locale » au midi du jour parisien : getDay() & co. donnent le jour de Paris
    // tant que le serveur est entre UTC-11 et UTC+11 (Vercel tourne en UTC)
    date: new Date(y, m - 1, d, 12),
    isoDay: new Date(midnightUtc).toISOString().split('T')[0],
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

// Événements à heure fixe d'un jour : ceux de la semaine (et la suite de ceux de
// plusieurs jours) et les récurrents, exceptions et modifications ponctuelles
// comprises. Les événements « toute la journée » et ceux d'avant 2 h sont ignorés.
export function eventsOn(date, isoDay, { weekData, recurring = [], exceptions = [], overrides = {} }) {
  const dayIndex = weekdayIndex(date);
  const weekKey = plannerWeekKey(date);
  const week = Array.isArray(weekData) ? weekData : [];
  const out = [];

  const push = (a, start, end) => {
    if (start === null) return;
    out.push({ id: String(a.id), title: a.title ?? '', time: a.time, endTime: a.endTime ?? null, start, end });
  };

  (week[dayIndex] ?? []).forEach((a) => {
    if (!a || a.allDay || String(a.id).startsWith('default_')) return;
    const start = toMin(a.time);
    if (start === null || start < 120) return;
    push(a, start, toMin(a.endTime));
  });

  recurring
    .filter((r) => Array.isArray(r.days) && r.days.includes(dayIndex))
    .filter((r) => !r.startDate || isoDay >= r.startDate)
    .filter((r) => !r.endDate || isoDay <= r.endDate)
    .filter((r) => !exceptions.includes(occurrenceKey(r, weekKey, dayIndex)))
    .forEach((r) => {
      const a = { ...r, ...(overrides[occurrenceKey(r, weekKey, dayIndex)] ?? {}) };
      if (a.allDay) return;
      const start = toMin(a.time);
      if (start === null || start < 120) return;
      push(a, start, toMin(a.endTime));
    });

  return out.sort((a, b) => a.start - b.start);
}

// Tous les événements d'un jour (Semaine + récurrents, « toute la journée » compris),
// avec leur type et leur coche ✓. Sert au Pacte (sport) et à Aujourd'hui (taff).
// isoDay : la clé de jour de la Semaine (minuit local écrit en ISO).
export function dayActivities(date, isoDay, { weekData, recurring = [], exceptions = [], overrides = {}, recurringDone = [] } = {}) {
  const list = (v) => (Array.isArray(v) ? v : []);
  const dict = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const dayIndex = weekdayIndex(date);
  const weekKey = plannerWeekKey(date);
  const out = [];
  const entry = (id, a, done) => ({
    id: String(id),
    title: a.title ?? '',
    time: a.time || '',
    endTime: a.endTime || '',
    category: a.category,
    allDay: Boolean(a.allDay),
    done,
  });
  (list(weekData)[dayIndex] ?? []).forEach((a) => {
    if (!a || String(a.id).startsWith('default_')) return;
    out.push(entry(a.id, a, Boolean(a.done)));
  });
  list(recurring)
    .filter((r) => Array.isArray(r.days) && r.days.includes(dayIndex))
    .filter((r) => !r.startDate || isoDay >= r.startDate)
    .filter((r) => !r.endDate || isoDay <= r.endDate)
    .filter((r) => !list(exceptions).includes(occurrenceKey(r, weekKey, dayIndex)))
    .forEach((r) => {
      const occ = occurrenceKey(r, weekKey, dayIndex);
      out.push(entry(r.id, { ...r, ...(dict(overrides)[occ] ?? {}) }, list(recurringDone).includes(occ)));
    });
  return out.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}

// Titre affiché sans emoji, comme dans la Semaine
const EMOJI = /\p{Extended_Pictographic}️?/gu;
const label = (title) => title.replace(EMOJI, '').replace(/\s{2,}/g, ' ').trim() || 'Événement';

// Événements qui commencent dans les `lead` prochaines minutes et dont le rappel n'est
// pas encore parti. Avec un appel toutes les 5 min, le rappel part entre `lead` et
// `lead - 5` minutes avant.
export function dueEventReminders(events, nowMin, lead, sent = []) {
  return events
    .filter((e) => e.start - nowMin > 0 && e.start - nowMin <= lead)
    .filter((e) => !sent.includes(`event:${e.id}`))
    .map((e) => {
      const inMin = e.start - nowMin;
      return {
        kind: `event:${e.id}`,
        title: `Dans ${inMin} min : ${label(e.title)}`,
        body: e.endTime ? `${e.time} – ${e.endTime}` : `À ${e.time}`,
      };
    });
}
