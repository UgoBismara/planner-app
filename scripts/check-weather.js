// Vérifie la météo des séances avant de la livrer : le résumé de la journée (8 h – 20 h) à
// partir de la réponse d'Open-Meteo, les seuils qui font un jour beau, moyen ou mauvais, et
// le jour proposé pour une séance dehors annoncée sous la pluie.
// Usage : npm run check:weather
import { shiftDateKey } from '../src/data/quests.js';
import { planWeek, weekStart } from '../src/data/sportPlan.js';
import {
  dayQuality,
  describeDay,
  forecastUrl,
  geocodingUrl,
  isOutdoor,
  placesFrom,
  skyOf,
  summarizeForecast,
  weatherMoves,
} from '../src/data/sportWeather.js';

const errors = [];
const fail = (what, why) => errors.push(`${what} : ${why}`);
const eq = (what, got, want) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(what, `attendu ${JSON.stringify(want)}, obtenu ${JSON.stringify(got)}`);
};

// Une réponse d'Open-Meteo : pour chaque jour, une fonction (heure) => valeurs de l'heure
function forecast(days) {
  const hourly = { time: [], temperature_2m: [], precipitation: [], precipitation_probability: [], weather_code: [], wind_gusts_10m: [] };
  for (const [key, at] of Object.entries(days)) {
    for (let h = 0; h < 24; h += 1) {
      const v = { temp: 8, rain: 0, prob: 5, code: 1, gust: 20, ...(at(h) ?? {}) };
      hourly.time.push(`${key}T${String(h).padStart(2, '0')}:00`);
      hourly.temperature_2m.push(v.temp);
      hourly.precipitation.push(v.rain);
      hourly.precipitation_probability.push(v.prob);
      hourly.weather_code.push(v.code);
      hourly.wind_gusts_10m.push(v.gust);
    }
  }
  return { hourly };
}
const dry = () => ({});
const day = (h, from, to, v) => (h >= from && h <= to ? v : {});

// ── Résumé de la journée ──
const sum = summarizeForecast(
  forecast({
    // Pluie de nuit (3 h) et après 20 h : ne compte pas ; 0,5 mm de 10 h à 15 h : 3 mm
    '2027-01-05': (h) => (h === 3 || h === 22 ? { rain: 10, code: 63 } : day(h, 10, 15, { rain: 0.5, code: 61, prob: 90 })),
    '2027-01-06': (h) => ({ temp: 2 + h * 0.5, gust: h === 14 ? 62.4 : 30, code: 0 }),
    '2027-01-07': (h) => (h === 16 ? { code: 95 } : {}),
    // Un seul flocon : pas de neige ; deux heures : neige
    '2027-01-08': (h) => (h === 9 ? { code: 71 } : {}),
    '2027-01-09': (h) => day(h, 9, 10, { code: 73, temp: -1 }),
  }),
);
eq('résumé pluie', [sum['2027-01-05'].rain, sum['2027-01-05'].prob], [3, 90]);
eq('résumé températures', [sum['2027-01-06'].tmin, sum['2027-01-06'].tmax, sum['2027-01-06'].gust], [6, 12, 62]);
eq('résumé orage', sum['2027-01-07'].thunder, true);
eq('résumé flocon isolé', sum['2027-01-08'].frozen, false);
eq('résumé neige', sum['2027-01-09'].frozen, true);
const partial = summarizeForecast({ hourly: { ...forecast({ '2027-01-05': dry }).hourly, time: forecast({ '2027-01-05': dry }).hourly.time.map((t, i) => (i < 15 ? t : null)) } });
eq('journée à moitié connue', Object.keys(partial), []);
const nulls = forecast({ '2027-01-05': dry });
nulls.hourly.precipitation_probability = nulls.hourly.precipitation_probability.map(() => null);
eq('probabilité absente', summarizeForecast(nulls)['2027-01-05'].prob, null);
eq('réponse vide', summarizeForecast(null), {});

// ── Ciel et qualité du jour ──
const w = (patch) => ({ tmin: 5, tmax: 10, rain: 0, prob: 10, gust: 20, thunder: false, frozen: false, sky: 1, ...patch });
eq('ciel', [w({}), w({ sky: 0 }), w({ sky: 3 }), w({ rain: 0.4 }), w({ rain: 2 }), w({ thunder: true, rain: 5 }), w({ gust: 55 })].map(skyOf), [
  'partly',
  'sun',
  'cloud',
  'drizzle',
  'rain',
  'storm',
  'wind',
]);
const level = (patch) => dayQuality(w(patch)).level;
eq('seuils', [
  level({}),
  level({ rain: 2.9 }),
  level({ rain: 3 }),
  level({ prob: 60 }),
  level({ gust: 59 }),
  level({ gust: 60 }),
  level({ thunder: true }),
  level({ frozen: true }),
  level({ tmax: 31 }),
  level({ tmax: 0 }),
], ['good', 'meh', 'bad', 'meh', 'meh', 'bad', 'bad', 'bad', 'meh', 'meh']);
eq('raison', dayQuality(w({ rain: 6.5 })).reason, 'pluie, 6,5 mm');
eq('phrase', describeDay(w({ rain: 6.5, gust: 45 })), 'Pluie, 5 à 10 °C, 6,5 mm de pluie, rafales à 45 km/h, entre 8 h et 20 h');
eq('pas de jour', dayQuality(undefined), null);

// ── Dehors ou dedans ──
eq('dehors', [
  isOutdoor({ kind: 'run' }),
  isOutdoor({ kind: 'bike' }),
  isOutdoor({ kind: 'swim', title: 'Natation A · Pouce-cuisse' }),
  isOutdoor({ kind: 'swim', title: 'Eau libre, 1 500 m' }),
  isOutdoor({ kind: 'renfo' }),
  isOutdoor({ kind: 'core' }),
], [true, true, false, true, false, false]);

// ── Le jour proposé, sur la vraie semaine 2 (4 – 10 janvier 2027) ──
// Lun : ultimate · Mar : natation, gainage, footing · Mer : 30/30 · Jeu : ultimate (repos du
// programme) · Ven : renfo, natation · Sam : vélo · Dim : sortie longue
const monday = weekStart(1);
const weekOf = (store = { done: {} }, ult = ['2027-01-04', '2027-01-07']) =>
  planWeek(monday, store).map(({ key, sessions }) => ({
    key,
    items: [
      ...sessions.filter((s) => !(ult.includes(key) && s.kind === 'rest')).map((s) => ({ ...s, done: Boolean(store.done[s.id]) })),
      ...(ult.includes(key) ? [{ id: `ult:${key}`, kind: 'ult', title: 'Entraînement', checkable: true, done: false }] : []),
    ],
  }));
const rainy = w({ rain: 6, sky: 61 });
const sunny = w({ sky: 0 });
const meh = w({ rain: 1.5, sky: 61 });
const storm = w({ thunder: true, sky: 95 });
const keys = Array.from({ length: 7 }, (_, j) => shiftDateKey(monday, j));
const forecastOf = (list) => Object.fromEntries(keys.map((k, j) => [k, list[j]]));
// Mar pluie, Mer beau, Jeu beau (ultimate), Ven beau, Sam moyen, Dim orage
let wx = forecastOf([sunny, rainy, sunny, sunny, sunny, meh, storm]);
let moves = weatherMoves(weekOf(), wx, '2027-01-04');
eq('footing du mardi sous la pluie', moves['2027-01-05:run'], { from: '2027-01-05', to: '2027-01-08', reason: 'pluie, 6 mm', better: 'good' });
eq('natation et gainage restent', [moves['2027-01-05:swim'], moves['2027-01-05:core']], [undefined, undefined]);
eq('sortie longue sans jour libre', moves['2027-01-10:run'], undefined);
eq('un seul déplacement', Object.keys(moves), ['2027-01-05:run']);
// Le vendredi pris par le footing, la sortie longue du dimanche n'a plus de jour libre (le
// samedi a le vélo) ; footing déjà fait, elle part au vendredi
moves = weatherMoves(weekOf({ done: { '2027-01-05:run': true } }), wx, '2027-01-04');
eq('séance faite : rien', moves['2027-01-05:run'], undefined);
eq('sortie longue au vendredi', moves['2027-01-10:run']?.to, '2027-01-08');
// Le jour d'avant est passé : rien pour lui ; aujourd'hui compte
eq('jour passé', weatherMoves(weekOf(), wx, '2027-01-06')['2027-01-05:run'], undefined);
wx = forecastOf([sunny, sunny, storm, sunny, sunny, sunny, sunny]);
eq('aujourd’hui sous l’orage', weatherMoves(weekOf(), wx, '2027-01-06')['2027-01-06:run']?.to, '2027-01-08');
// Le beau d'abord, même plus loin ; sinon un jour meilleur
wx = forecastOf([sunny, rainy, sunny, meh, sunny, rainy, sunny]);
eq('jeudi libre (sans ultimate) mais moyen : vendredi beau', weatherMoves(weekOf(undefined, ['2027-01-04']), wx, '2027-01-04')['2027-01-05:run']?.to, '2027-01-08');
wx = forecastOf([sunny, rainy, sunny, meh, rainy, rainy, sunny]);
eq('seulement un jour moyen', weatherMoves(weekOf(undefined, ['2027-01-04']), wx, '2027-01-04')['2027-01-05:run'], {
  from: '2027-01-05',
  to: '2027-01-07',
  reason: 'pluie, 6 mm',
  better: 'meh',
});
// À égale distance, plutôt après
const synth = [
  { key: '2027-01-05', items: [] },
  { key: '2027-01-06', items: [{ id: 'x', kind: 'run', title: 'Footing', checkable: true, done: false }] },
  { key: '2027-01-07', items: [] },
];
eq('plutôt après', weatherMoves(synth, { '2027-01-05': sunny, '2027-01-06': rainy, '2027-01-07': sunny }, '2027-01-05').x?.to, '2027-01-07');
// Au-delà de 8 jours, la prévision ne déplace rien
wx = forecastOf([sunny, sunny, sunny, sunny, sunny, sunny, rainy]);
eq('trop loin', weatherMoves(weekOf(), wx, '2027-01-02')['2027-01-10:run'], undefined);
eq('sans prévision', weatherMoves(weekOf(), {}, '2027-01-04'), {});

// ── Adresses d'Open-Meteo ──
const url = forecastUrl({ lat: 45.764043, lon: 4.835659 });
if (!url.includes('latitude=45.76&longitude=4.84') || !url.includes('forecast_days=8') || !url.includes('timezone=auto'))
  fail('adresse de prévision', url);
if (!geocodingUrl(' Saint-Étienne ').includes('name=Saint-%C3%89tienne&count=5&language=fr')) fail('adresse de recherche', geocodingUrl(' Saint-Étienne '));
eq('villes', placesFrom({ results: [{ name: 'Lyon', admin1: 'Auvergne-Rhône-Alpes', country: 'France', latitude: 45.74846, longitude: 4.84671 }, { name: 'X' }] }), [
  { name: 'Lyon', detail: 'Auvergne-Rhône-Alpes, France', lat: 45.75, lon: 4.85 },
]);
eq('aucune ville', placesFrom({}), []);

if (errors.length) {
  console.error(`✗ ${errors.length} problème(s) :\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log('✓ Météo : résumé de la journée, seuils, séances dehors et jour proposé vérifiés');
