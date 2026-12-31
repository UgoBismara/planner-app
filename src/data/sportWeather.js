// Météo des séances dehors (2026-12-31, demande d'Ugo : « que les séances en extérieur
// soient faites quand il fait beau »). Les prévisions viennent d'Open-Meteo (gratuit, sans
// clé), heure par heure, résumées sur la journée de 8 h à 20 h. Une séance dehors annoncée
// sous l'orage, la neige, la pluie ou un vent fort reçoit un jour plus beau de sa semaine où
// la passer. Rien ne bouge tout seul : elle se déplace d'un geste, comme avec « Répartir la
// semaine », et « Comme prévu » la ramène.
import { shiftDateKey } from './quests.js';

export const DAY_FROM = 8;
export const DAY_TO = 20;
// Aujourd'hui et les 7 jours suivants : au-delà, la prévision est trop incertaine pour
// déplacer une séance
export const HORIZON = 8;

export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const HOURLY = ['temperature_2m', 'precipitation', 'precipitation_probability', 'weather_code', 'wind_gusts_10m'];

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
const isThunder = (c) => c >= 95;
const isFrozen = (c) => [56, 57, 66, 67, 71, 73, 75, 77, 85, 86].includes(c);

const nums = (list) => list.filter((v) => typeof v === 'number' && Number.isFinite(v));
const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

// La réponse d'Open-Meteo, jour par jour : { [jour]: { tmin, tmax, rain, prob, gust,
// thunder, frozen, sky } } ; rain en mm sur la journée, gust la rafale la plus forte
export function summarizeForecast(json) {
  const h = json?.hourly;
  if (!h || !Array.isArray(h.time)) return {};
  const hours = {};
  h.time.forEach((t, i) => {
    if (typeof t !== 'string') return;
    const hour = Number(t.slice(11, 13));
    if (hour >= DAY_FROM && hour <= DAY_TO) (hours[t.slice(0, 10)] ??= []).push(i);
  });
  const out = {};
  for (const [key, idx] of Object.entries(hours)) {
    const col = (name) => nums(idx.map((i) => h[name]?.[i]));
    const temps = col('temperature_2m');
    const codes = col('weather_code');
    // Une journée à moitié connue ne dit rien d'utile
    if (temps.length < 8 || codes.length < 8) continue;
    const rain = col('precipitation').reduce((a, b) => a + b, 0);
    const probs = col('precipitation_probability');
    const gusts = col('wind_gusts_10m');
    out[key] = {
      tmin: Math.round(Math.min(...temps)),
      tmax: Math.round(Math.max(...temps)),
      rain: Math.round(rain * 10) / 10,
      prob: probs.length ? Math.max(...probs) : null,
      gust: gusts.length ? Math.round(Math.max(...gusts)) : 0,
      thunder: codes.some(isThunder),
      // Un flocon isolé ne fait pas une journée de neige
      frozen: codes.filter(isFrozen).length >= 2,
      sky: median(codes),
    };
  }
  return out;
}

// Le temps qu'il fait, pour l'icône et la phrase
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

export const SKY_LABELS = {
  storm: 'Orage',
  snow: 'Neige ou verglas',
  rain: 'Pluie',
  drizzle: 'Quelques gouttes',
  wind: 'Vent fort',
  fog: 'Brouillard',
  cloud: 'Nuageux',
  partly: 'Éclaircies',
  sun: 'Soleil',
};

const mm = (x) => `${String(x).replace('.', ',')} mm`;

// Le jour pour une séance dehors : good, meh (faisable) ou bad (à éviter), et pourquoi
export function dayQuality(w) {
  if (!w) return null;
  if (w.thunder) return { level: 'bad', reason: 'orage' };
  if (w.frozen) return { level: 'bad', reason: 'neige ou verglas' };
  if (w.rain >= 3) return { level: 'bad', reason: `pluie, ${mm(w.rain)}` };
  if (w.gust >= 60) return { level: 'bad', reason: `rafales à ${w.gust} km/h` };
  if (w.rain >= 0.8 || (w.prob ?? 0) >= 60) return { level: 'meh', reason: 'averses possibles' };
  if (w.gust >= 45) return { level: 'meh', reason: 'du vent' };
  if (w.tmax >= 30) return { level: 'meh', reason: 'chaud' };
  if (w.tmax <= 0) return { level: 'meh', reason: 'froid' };
  return { level: 'good', reason: null };
}

const RANK = { bad: 0, meh: 1, good: 2 };

// La phrase complète d'un jour, pour l'aide à la lecture
export function describeDay(w) {
  const parts = [SKY_LABELS[skyOf(w)], w.tmin === w.tmax ? `${w.tmax} °C` : `${w.tmin} à ${w.tmax} °C`];
  if (w.rain >= 0.2) parts.push(`${mm(w.rain)} de pluie`);
  if (w.gust >= 40) parts.push(`rafales à ${w.gust} km/h`);
  return `${parts.join(', ')}, entre ${DAY_FROM} h et ${DAY_TO} h`;
}

// Dehors : course, vélo, enchaînement, course officielle, eau libre ; la natation en bassin,
// le renfo et le gainage se font dedans. L'ultimate et les courses ont leur jour.
export const isOutdoor = (item) =>
  ['run', 'bike', 'race', 'ult'].includes(item.kind) || (item.kind === 'swim' && /^Eau libre/.test(item.title ?? ''));
const isMovable = (item) => item.checkable && !item.done && isOutdoor(item) && item.kind !== 'race' && item.kind !== 'ult';

// Pour une semaine (les jours de useSportWeek : { key, items }) et les prévisions : les
// séances dehors à déplacer, { [id]: { from, to, reason, better } }. Une séance non faite, un
// jour à venir annoncé mauvais, part vers le jour libre le plus beau de sa semaine (sans autre
// séance dehors, ni ultimate ni course), le plus proche, plutôt après. Chaque jour ne reçoit
// qu'une séance.
export function weatherMoves(days, weather, todayKey) {
  const last = shiftDateKey(todayKey, HORIZON - 1);
  const quality = (key) => (key >= todayKey && key <= last ? dayQuality(weather?.[key]) : null);
  const outdoor = new Map(days.map((d) => [d.key, d.items.filter((it) => it.checkable && isOutdoor(it)).length]));
  const gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b));
  const out = {};
  for (const d of days) {
    const here = quality(d.key);
    if (here?.level !== 'bad') continue;
    for (const item of d.items.filter(isMovable)) {
      const [to] = days
        .map((t) => t.key)
        .filter((k) => k !== d.key && outdoor.get(k) === 0 && RANK[quality(k)?.level] > RANK.bad)
        .sort(
          (a, b) =>
            RANK[quality(b).level] - RANK[quality(a).level] || gap(a, d.key) - gap(b, d.key) || (a > b ? -1 : 1),
        );
      if (!to) continue;
      out[item.id] = { from: d.key, to, reason: here.reason, better: quality(to).level };
      outdoor.set(to, 1);
    }
  }
  return out;
}
