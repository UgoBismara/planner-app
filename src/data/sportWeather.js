// Météo des séances dehors (2026-12-31, demandes d'Ugo : « que les séances en extérieur
// soient faites quand il fait beau », puis « des données plus précises par rapport aux
// horaires »). Les prévisions viennent d'Open-Meteo (gratuit, sans clé), heure par heure.
// Chaque jour garde ses créneaux d'une heure de 6 h à 22 h ; la puce du jour résume 8 h – 20 h.
// Une séance dehors regarde ses heures libres (ni taff ni événement de la Semaine) : s'il y
// pleut, l'appli donne les créneaux au sec assez longs pour elle, ou, s'il n'y en a pas, un
// jour de sa semaine qui en a, où la passer d'un geste. Rien ne bouge tout seul.
import { shiftDateKey } from './quests.js';

export const SLOT_FROM = 6;
export const SLOT_TO = 22;
export const DAY_FROM = 8;
export const DAY_TO = 20;
// Aujourd'hui et les 7 jours suivants : au-delà, la prévision est trop incertaine
export const HORIZON = 8;
// Un créneau est mouillé dès 0,2 mm dans l'heure, ou sous l'orage, la neige, des rafales à 55 km/h
export const WET_RAIN = 0.2;
export const GUST_MAX = 55;
// Taff « toute la journée », sans horaires : 9 h – 18 h
const ALL_DAY_WORK = [9 * 60, 18 * 60];

export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const HOURLY = ['temperature_2m', 'precipitation', 'precipitation_probability', 'weather_code', 'wind_gusts_10m', 'is_day'];

// Un lieu arrondi à 0,01° (environ 1 km) : assez précis pour la prévision
export const roundCoord = (x) => Math.round(Number(x) * 100) / 100;

export const forecastUrl = ({ lat, lon }) =>
  `${FORECAST_URL}?latitude=${roundCoord(lat)}&longitude=${roundCoord(lon)}&hourly=${HOURLY.join(',')}` +
  `&timezone=auto&forecast_days=${HORIZON}`;

export const geocodingUrl = (name) =>
  `${GEOCODING_URL}?name=${encodeURIComponent(name.trim())}&count=5&language=fr&format=json`;

// Les villes trouvées : { name, detail, lat, lon }
export const placesFrom = (json) =>
  (Array.isArray(json?.results) ? json.results : [])
    .filter((r) => Number.isFinite(r?.latitude) && Number.isFinite(r?.longitude) && r.name)
    .map((r) => ({
      name: r.name,
      detail: [r.admin1, r.country].filter((x) => x && x !== r.name).join(', '),
      lat: roundCoord(r.latitude),
      lon: roundCoord(r.longitude),
    }));

// Codes météo de l'OMS : orage, neige, pluie ou bruine verglaçante
export const isThunder = (c) => c >= 95;
export const isFrozen = (c) => [56, 57, 66, 67, 71, 73, 75, 77, 85, 86].includes(c);

const round1 = (x) => Math.round(x * 10) / 10;
const pad = (n) => String(n).padStart(2, '0');
const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

// La réponse d'Open-Meteo, jour par jour. Le créneau de 14 h (14 h – 15 h) prend la
// température et le jour ou la nuit de 14:00 (valeurs instantanées), la pluie, sa
// probabilité, le code météo et la rafale de 15:00 (valeurs de l'heure écoulée).
// { [jour]: { tmin, tmax, rain, prob, gust, thunder, frozen, sky, slots: [{ h, temp, rain,
// prob, code, gust, night }] } } ; le résumé couvre 8 h – 20 h, rain en mm.
export function summarizeForecast(json) {
  const hr = json?.hourly;
  if (!hr || !Array.isArray(hr.time)) return {};
  const index = new Map();
  hr.time.forEach((t, i) => typeof t === 'string' && index.set(t.slice(0, 13), i));
  const num = (name, i) => {
    const v = hr[name]?.[i];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const out = {};
  for (const key of new Set([...index.keys()].map((k) => k.slice(0, 10)))) {
    const slots = [];
    for (let h = SLOT_FROM; h < SLOT_TO; h += 1) {
      const now = index.get(`${key}T${pad(h)}`);
      const next = index.get(`${key}T${pad(h + 1)}`);
      if (now === undefined || next === undefined) continue;
      const temp = num('temperature_2m', now);
      const rain = num('precipitation', next);
      const code = num('weather_code', next);
      if (temp === null || rain === null || code === null) continue;
      slots.push({
        h,
        temp: round1(temp),
        rain: round1(rain),
        prob: num('precipitation_probability', next),
        code,
        gust: Math.round(num('wind_gusts_10m', next) ?? 0),
        night: num('is_day', now) === 0,
      });
    }
    const day = slots.filter((s) => s.h >= DAY_FROM && s.h < DAY_TO);
    // Une journée à moitié connue ne dit rien d'utile
    if (day.length < 8) continue;
    const probs = day.map((s) => s.prob).filter((p) => p !== null);
    out[key] = {
      tmin: Math.round(Math.min(...day.map((s) => s.temp))),
      tmax: Math.round(Math.max(...day.map((s) => s.temp))),
      rain: round1(day.reduce((n, s) => n + s.rain, 0)),
      prob: probs.length ? Math.max(...probs) : null,
      gust: Math.max(...day.map((s) => s.gust)),
      thunder: day.some((s) => isThunder(s.code)),
      // Un flocon isolé ne fait pas une journée de neige
      frozen: day.filter((s) => isFrozen(s.code)).length >= 2,
      sky: median(day.map((s) => s.code)),
      slots,
    };
  }
  return out;
}

// Le temps qu'il fait, pour l'icône et la phrase : un jour (résumé) ou un créneau
export function skyOf(w) {
  if (w.thunder) return 'storm';
  if (w.frozen) return 'snow';
  if (w.rain >= 1) return 'rain';
  if (w.rain >= 0.2) return 'drizzle';
  if (w.gust >= 50) return 'wind';
  if (w.sky === 45 || w.sky === 48) return 'fog';
  if (w.sky >= 3) return 'cloud';
  if (w.sky >= 1) return 'partly';
  return 'sun';
}

export function skyOfSlot(s) {
  if (isThunder(s.code)) return 'storm';
  if (isFrozen(s.code)) return 'snow';
  if (s.rain >= 1) return 'rain';
  if (s.rain >= WET_RAIN) return 'drizzle';
  if (s.gust >= GUST_MAX) return 'wind';
  if (s.code === 45 || s.code === 48) return 'fog';
  if (s.code >= 3) return 'cloud';
  if (s.code >= 1) return s.night ? 'partly-night' : 'partly';
  return s.night ? 'moon' : 'sun';
}

export const SKY_LABELS = {
  storm: 'Orage',
  snow: 'Neige ou verglas',
  rain: 'Pluie',
  drizzle: 'Quelques gouttes',
  wind: 'Vent fort',
  fog: 'Brouillard',
  cloud: 'Nuageux',
  partly: 'Éclaircies',
  'partly-night': 'Quelques nuages',
  sun: 'Soleil',
  moon: 'Ciel dégagé',
};

export const mm = (x) => `${String(x).replace('.', ',')} mm`;

// La phrase complète d'un jour, pour l'aide à la lecture
export function describeDay(w) {
  const parts = [SKY_LABELS[skyOf(w)], w.tmin === w.tmax ? `${w.tmax} °C` : `${w.tmin} à ${w.tmax} °C`];
  if (w.rain >= 0.2) parts.push(`${mm(w.rain)} de pluie`);
  if (w.gust >= 40) parts.push(`rafales à ${w.gust} km/h`);
  return `${parts.join(', ')}, entre ${DAY_FROM} h et ${DAY_TO} h`;
}

// ── Heures libres ────────────────────────────────────────────────────────────────
const toMin = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// Les plages prises d'un jour, en minutes [début, fin) : chaque événement à l'heure de la
// Semaine (une heure s'il n'a pas de fin), et le taff « toute la journée » (isWork dit ce
// qui est du taff)
export function busyIntervals(activities = [], isWork = (a) => a.category === 'work') {
  const out = [];
  for (const a of activities) {
    if (!a) continue;
    if (a.allDay) {
      if (isWork(a)) out.push(ALL_DAY_WORK);
      continue;
    }
    const start = toMin(a.time);
    if (start === null) continue;
    const end = toMin(a.endTime);
    out.push([start, end !== null && end > start ? end : end !== null ? 24 * 60 : start + 60]);
  }
  return out;
}

// Les créneaux libres : rien de prévu dans l'heure, et pas encore commencés (nowMin, en
// minutes depuis minuit, pour aujourd'hui)
export const isFreeSlot = (s, busy = [], nowMin = null) =>
  !busy.some(([a, b]) => a < (s.h + 1) * 60 && b > s.h * 60) && (nowMin === null || s.h * 60 >= nowMin);
export const freeSlots = (slots, busy, nowMin) => slots.filter((s) => isFreeSlot(s, busy, nowMin));

export const slotOk = (s) => s.rain < WET_RAIN && !isThunder(s.code) && !isFrozen(s.code) && s.gust < GUST_MAX;

// Les suites de créneaux consécutifs : [{ from, to, slots }], to exclu
function runs(slots) {
  const out = [];
  for (const s of slots) {
    const last = out.at(-1);
    if (last && last.to === s.h) {
      last.to = s.h + 1;
      last.slots.push(s);
    } else out.push({ from: s.h, to: s.h + 1, slots: [s] });
  }
  return out;
}

// Les créneaux au sec d'au moins need heures, parmi des créneaux libres
export const dryWindows = (free, need) =>
  runs(free.filter(slotOk))
    .filter((r) => r.to - r.from >= need)
    .map(({ from, to }) => ({ from, to }));

// « a », « a et b », « a, b et c »
const listFr = (items) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} et ${items.at(-1)}`);
const range = (from, to) => (to - from === 1 ? `vers ${from} h` : `de ${from} h à ${to} h`);

// « pluie de 14 h à 18 h », « pluie de 9 h à 11 h et de 14 h à 16 h, orage vers 17 h »
const WET_ORDER = ['orage', 'neige', 'pluie', 'vent fort'];
const wetKind = (s) =>
  isThunder(s.code) ? 'orage' : isFrozen(s.code) ? 'neige' : s.rain >= WET_RAIN ? 'pluie' : 'vent fort';
export function wetText(wet) {
  const parts = runs(wet).map((r) => ({
    kind: WET_ORDER.find((k) => r.slots.some((s) => wetKind(s) === k)),
    text: range(r.from, r.to),
  }));
  if (!parts.length) return '';
  if (parts.length > 3) {
    const kind = WET_ORDER.find((k) => parts.some((p) => p.kind === k));
    return `${kind} par moments, de ${wet[0].h} h à ${wet.at(-1).h + 1} h`;
  }
  const kinds = [...new Set(parts.map((p) => p.kind))];
  return kinds.map((k) => `${k} ${listFr(parts.filter((p) => p.kind === k).map((p) => p.text))}`).join(', ');
}

export const windowsText = (windows) =>
  `au sec ${listFr(windows.map((w) => `de ${w.from} h à ${w.to} h`))}`;

// ── Séances ──────────────────────────────────────────────────────────────────────
// Dehors : course, vélo, enchaînement, course officielle, ultimate, eau libre ; la natation
// en bassin, le renfo et le gainage se font dedans. L'ultimate et les courses ont leur jour.
export const isOutdoor = (item) =>
  ['run', 'bike', 'race', 'ult'].includes(item.kind) || (item.kind === 'swim' && /^Eau libre/.test(item.title ?? ''));
const isMovable = (item) => item.checkable && !item.done && isOutdoor(item) && item.kind !== 'race' && item.kind !== 'ult';

// La durée d'une séance, en minutes, lue dans son détail : la durée totale après « · », sinon
// la somme des parties (« vélo 1 h 15 en Z2, puis 15 min de course »), sinon les km d'une
// étape à vélo à 22 km/h, sinon une heure
const DURATION = /(\d+)\s*h(?:\s*(\d{2}))?(?![a-zà-ÿ])|(\d+)(?:\s*à\s*(\d+))?\s*min/;
const minutesIn = (text) => {
  const m = DURATION.exec(text);
  if (!m) return 0;
  return m[1] ? Number(m[1]) * 60 + Number(m[2] ?? 0) : Number(m[4] ?? m[3]);
};
export function sessionMinutes(item) {
  const d = item.detail ?? '';
  if (d.includes('·')) {
    const total = minutesIn(d.slice(d.lastIndexOf('·')));
    if (total) return total;
  }
  const sum = d.split(/\bpuis\b/).reduce((n, part) => n + minutesIn(part), 0);
  if (sum) return sum;
  const km = /(\d+)(?:\s*à\s*(\d+))?\s*km/.exec(d);
  if (item.kind === 'bike' && km) return Math.round((Number(km[2] ?? km[1]) / 22) * 60);
  return 60;
}
export const needHours = (item) => Math.max(1, Math.ceil(sessionMinutes(item) / 60));

// Pour une semaine (les jours de useSportWeek : { key, items, busy }) et les prévisions : ce
// qu'il faut savoir de chaque séance dehors non faite, un jour à venir où il pleut sur ses
// heures libres. { [id]: { kind: 'slot', from, reason, windows } } quand le jour garde un
// créneau au sec assez long ; { kind: 'move', from, to, reason, windows } sinon, vers le jour
// le plus proche de sa semaine (plutôt après) qui en a un et n'a pas d'autre séance dehors,
// ni ultimate ni course. Chaque jour ne reçoit qu'une séance. nowMin : l'heure d'aujourd'hui.
export function weatherHints(days, weather, { todayKey, nowMin = null }) {
  const last = shiftDateKey(todayKey, HORIZON - 1);
  const freeOf = (d) => {
    const w = d.key >= todayKey && d.key <= last ? weather?.[d.key] : null;
    return Array.isArray(w?.slots) ? freeSlots(w.slots, d.busy ?? [], d.key === todayKey ? nowMin : null) : null;
  };
  const outdoor = new Map(days.map((d) => [d.key, d.items.filter((it) => it.checkable && isOutdoor(it)).length]));
  const gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b));
  const out = {};
  for (const d of days) {
    const free = freeOf(d);
    if (!free) continue;
    const wet = free.filter((s) => !slotOk(s));
    // Une heure mouillée isolée ne change rien, sauf l'orage
    if (wet.length < 2 && !wet.some((s) => isThunder(s.code))) continue;
    const reason = wetText(wet);
    for (const item of d.items.filter(isMovable)) {
      const need = needHours(item);
      const here = dryWindows(free, need);
      if (here.length) {
        out[item.id] = { kind: 'slot', from: d.key, reason, windows: here.slice(0, 2) };
        continue;
      }
      const [target] = days
        .filter((t) => t.key !== d.key && outdoor.get(t.key) === 0)
        .map((t) => ({ key: t.key, windows: dryWindows(freeOf(t) ?? [], need) }))
        .filter((t) => t.windows.length)
        .sort((a, b) => gap(a.key, d.key) - gap(b.key, d.key) || (a.key > b.key ? -1 : 1));
      if (!target) continue;
      out[item.id] = { kind: 'move', from: d.key, to: target.key, reason, windows: target.windows.slice(0, 2) };
      outdoor.set(target.key, 1);
    }
  }
  return out;
}
