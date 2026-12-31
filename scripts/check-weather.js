// Vérifie la météo des séances avant de la livrer : les créneaux d'une heure lus dans la
// réponse d'Open-Meteo (pluie de l'heure écoulée), le résumé du jour, les heures prises par le
// taff et les événements, la durée de chaque séance, et ce qui est proposé : les créneaux au
// sec du jour, ou un autre jour de la semaine.
// Usage : npm run check:weather
import { planDay, planWeek, weekDays, weekStart, WEEK_COUNT } from '../src/data/sportPlan.js';
import {
  busyIntervals,
  describeDay,
  dryWindows,
  forecastUrl,
  freeSlots,
  geocodingUrl,
  isFreeSlot,
  isOutdoor,
  needHours,
  placesFrom,
  sessionMinutes,
  skyOf,
  skyOfSlot,
  summarizeForecast,
  weatherHints,
  wetText,
  windowsText,
} from '../src/data/sportWeather.js';

const errors = [];
const fail = (what, why) => errors.push(`${what} : ${why}`);
const eq = (what, got, want) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(what, `attendu ${JSON.stringify(want)}, obtenu ${JSON.stringify(got)}`);
};

// Une réponse d'Open-Meteo écrite créneau par créneau : at(h) décrit le créneau h – h+1. Comme
// chez Open-Meteo, sa pluie, son code et sa rafale partent sur l'heure h+1 (heure écoulée), sa
// température et le jour ou la nuit sur l'heure h.
function forecast(days) {
  const hourly = { time: [], temperature_2m: [], precipitation: [], precipitation_probability: [], weather_code: [], wind_gusts_10m: [], is_day: [] };
  for (const [key, at] of Object.entries(days)) {
    const slot = (h) => ({ temp: 8, rain: 0, prob: 5, code: 1, gust: 20, night: h < 8 || h >= 17, ...(at(h) ?? {}) });
    for (let h = 0; h < 24; h += 1) {
      const now = slot(h);
      const before = slot(h - 1);
      hourly.time.push(`${key}T${String(h).padStart(2, '0')}:00`);
      hourly.temperature_2m.push(now.temp);
      hourly.is_day.push(now.night ? 0 : 1);
      hourly.precipitation.push(before.rain);
      hourly.precipitation_probability.push(before.prob);
      hourly.weather_code.push(before.code);
      hourly.wind_gusts_10m.push(before.gust);
    }
  }
  return { hourly };
}
const within = (h, from, to, v) => (h >= from && h < to ? v : {});
const RAIN = { rain: 0.8, code: 61, prob: 90 };

// ── Créneaux et résumé ──
// Lu à la source : la pluie de 15:00 est celle du créneau de 14 h
const raw = forecast({ '2027-01-05': () => ({}) });
raw.hourly.precipitation[15] = 2.5;
raw.hourly.weather_code[15] = 63;
let w = summarizeForecast(raw)['2027-01-05'];
eq('pluie de 15:00 au créneau de 14 h', [w.slots.find((s) => s.h === 14).rain, w.slots.find((s) => s.h === 15).rain], [2.5, 0]);
eq('créneaux de 6 h à 22 h', [w.slots[0].h, w.slots.at(-1).h, w.slots.length], [6, 21, 16]);
const sum = summarizeForecast(
  forecast({
    // Pluie à 7 h et à 20 h : hors du résumé (8 h – 20 h) ; 0,5 mm de 10 h à 16 h : 3 mm
    '2027-01-05': (h) => (h === 7 || h === 20 ? { rain: 5, code: 63 } : within(h, 10, 16, { rain: 0.5, code: 61, prob: 90 })),
    '2027-01-06': (h) => ({ temp: 2 + h * 0.5, gust: h === 14 ? 62.4 : 30, code: 0 }),
    '2027-01-07': (h) => (h === 16 ? { code: 95 } : {}),
    // Un seul flocon : pas de neige ; deux heures : neige
    '2027-01-08': (h) => (h === 9 ? { code: 71 } : {}),
    '2027-01-09': (h) => within(h, 9, 11, { code: 73, temp: -1 }),
  }),
);
eq('résumé pluie', [sum['2027-01-05'].rain, sum['2027-01-05'].prob], [3, 90]);
eq('pluie hors résumé gardée au créneau', [sum['2027-01-05'].slots.find((s) => s.h === 7).rain, sum['2027-01-05'].slots.find((s) => s.h === 20).rain], [5, 5]);
eq('résumé températures et rafale', [sum['2027-01-06'].tmin, sum['2027-01-06'].tmax, sum['2027-01-06'].gust], [6, 12, 62]);
eq('résumé orage', sum['2027-01-07'].thunder, true);
eq('flocon isolé', sum['2027-01-08'].frozen, false);
eq('neige', sum['2027-01-09'].frozen, true);
eq('nuit', [sum['2027-01-06'].slots.find((s) => s.h === 7).night, sum['2027-01-06'].slots.find((s) => s.h === 12).night], [true, false]);
const partial = forecast({ '2027-01-05': () => ({}) });
partial.hourly.time = partial.hourly.time.map((t, i) => (i < 15 ? t : null));
eq('journée à moitié connue', Object.keys(summarizeForecast(partial)), []);
eq('réponse vide', summarizeForecast(null), {});

// ── Ciel ──
const day = (patch) => ({ tmin: 5, tmax: 10, rain: 0, prob: 10, gust: 20, thunder: false, frozen: false, sky: 1, ...patch });
eq('ciel du jour', [day({}), day({ sky: 0 }), day({ sky: 3 }), day({ rain: 0.4 }), day({ rain: 2 }), day({ thunder: true }), day({ gust: 55 })].map(skyOf), [
  'partly', 'sun', 'cloud', 'drizzle', 'rain', 'storm', 'wind',
]);
const slot = (patch) => ({ h: 12, temp: 8, rain: 0, prob: 5, code: 0, gust: 20, night: false, ...patch });
eq('ciel du créneau', [slot({}), slot({ night: true }), slot({ code: 2, night: true }), slot({ rain: 0.3 }), slot({ code: 95 }), slot({ gust: 60 })].map(skyOfSlot), [
  'sun', 'moon', 'partly-night', 'drizzle', 'storm', 'wind',
]);
eq('phrase', describeDay(day({ rain: 6.5, gust: 45 })), 'Pluie, 5 à 10 °C, 6,5 mm de pluie, rafales à 45 km/h, entre 8 h et 20 h');

// ── Heures prises ──
const isWork = (a) => a.category === 'work';
const tt = [
  { time: '09:00', endTime: '12:30', category: 'work' },
  { time: '14:00', endTime: '17:30', category: 'work' },
];
eq('taff à l’heure', busyIntervals(tt, isWork), [[540, 750], [840, 1050]]);
eq('événement sans fin, taff toute la journée, autre journée entière, après minuit', busyIntervals(
  [{ time: '20:00' }, { allDay: true, category: 'work' }, { allDay: true, title: 'Anniversaire' }, { time: '23:00', endTime: '01:00' }, null],
  isWork,
), [[1200, 1260], [540, 1080], [1380, 1440]]);
const busy = busyIntervals(tt, isWork);
eq('créneaux libres d’un jour de taff', freeSlots(Array.from({ length: 16 }, (_, i) => slot({ h: 6 + i })), busy, null).map((s) => s.h), [6, 7, 8, 13, 18, 19, 20, 21]);
eq('heure commencée', [isFreeSlot(slot({ h: 14 }), [], 14 * 60 + 5), isFreeSlot(slot({ h: 15 }), [], 14 * 60 + 5)], [false, true]);

// ── Durée des séances ──
const minutes = (detail, kind = 'run') => sessionMinutes({ kind, detail });
eq('durées', [
  minutes('40 min EF'),
  minutes('1 h 05 EF'),
  minutes('15 min EF, gammes, puis 2 séries de 8 × 30/30 (3 min de trot entre les séries), 10 min EF · 50 min'),
  minutes('vélo 1 h 15 en Z2, puis 15 min de course en EF juste après', 'bike'),
  minutes('1re sortie en lac si un lac surveillé ouvre (15 à 20 min), puis 45 min EF', 'swim'),
  minutes('2 h en Z2, dont 3 × 8 min en tempo (5 min tranquille entre)', 'bike'),
  minutes('40 min EF, dont 3 × 3 min à 4′15-4′20'),
  minutes('150 km en Z2', 'bike'),
  minutes('répétition du vélo trip, jour 2 : 70 à 80 km chargé, tranquille', 'bike'),
  minutes(''),
], [40, 65, 50, 90, 65, 120, 40, 409, 218, 60]);
eq('heures demandées', [needHours({ kind: 'run', detail: '40 min EF' }), needHours({ kind: 'run', detail: '1 h 05 EF' }), needHours({ kind: 'bike', detail: '150 km en Z2' })], [1, 2, 7]);
// Toute séance dehors du programme a une durée lue dans son détail
const fallback = [];
for (let i = 0; i < WEEK_COUNT; i += 1)
  for (const k of weekDays(i))
    for (const s of planDay(k).sessions)
      if (s.checkable && isOutdoor(s) && s.kind !== 'race' && sessionMinutes(s) === 60 && !/1 h(?! \d)|60 min/.test(s.detail)) fallback.push(s.id);
eq('séances sans durée lisible', fallback, []);

// ── Phrases ──
const wet = (hours, patch = { rain: 0.5 }) => hours.map((h) => slot({ h, ...patch }));
eq('pluie d’un bloc', wetText(wet([14, 15, 16, 17])), 'pluie de 14 h à 18 h');
eq('deux averses et un orage', wetText([...wet([9, 10]), ...wet([14, 15]), ...wet([17], { code: 95 })]), 'pluie de 9 h à 11 h et de 14 h à 16 h, orage vers 17 h');
eq('par moments', wetText(wet([6, 8, 10, 12, 14])), 'pluie par moments, de 6 h à 15 h');
eq('vent', wetText(wet([18, 19], { gust: 70 })), 'vent fort de 18 h à 20 h');
eq('créneaux au sec', windowsText([{ from: 8, to: 12 }, { from: 13, to: 14 }]), 'au sec de 8 h à 12 h et de 13 h à 14 h');
eq('créneau trop court', dryWindows([slot({ h: 13 }), slot({ h: 18 }), slot({ h: 19 })], 2), [{ from: 18, to: 20 }]);

// ── Ce qui est proposé, sur la vraie semaine 2 (4 – 10 janvier 2027) ──
// Lun : ultimate · Mar : natation, gainage, footing 40 min · Mer : 30/30 50 min · Jeu :
// ultimate · Ven : renfo, natation · Sam : vélo 1 h 15 · Dim : sortie longue 1 h 10. Taff de
// 9 h à 12 h 30 et de 14 h à 17 h 30 du lundi au vendredi ; l'ultimate à 20 h lundi et jeudi.
const monday = weekStart(1);
const ULT = ['2027-01-04', '2027-01-07'];
const weekOf = (store = { done: {} }) =>
  planWeek(monday, store).map(({ key, sessions }, j) => ({
    key,
    items: [
      ...sessions.filter((s) => !(ULT.includes(key) && s.kind === 'rest')).map((s) => ({ ...s, done: Boolean(store.done[s.id]) })),
      ...(ULT.includes(key) ? [{ id: `ult:${key}`, kind: 'ult', title: 'Entraînement', checkable: true, done: false }] : []),
    ],
    busy: busyIntervals([...(j < 5 ? tt : []), ...(ULT.includes(key) ? [{ time: '20:00', endTime: '22:00' }] : [])], isWork),
  }));
const dry = () => ({});
const keys = Array.from({ length: 7 }, (_, j) => weekDays(1)[j]);
const weatherOf = (list) => summarizeForecast(forecast(Object.fromEntries(keys.map((k, j) => [k, list[j] ?? dry]))));
const at = { todayKey: '2027-01-04', nowMin: 8 * 60 };

// Mardi : pluie le matin et le soir, sec à midi → le créneau de 13 h
let hints = weatherHints(weekOf(), weatherOf([dry, (h) => (h < 9 || h >= 18 ? RAIN : {})]), at);
eq('mardi, sec à midi', hints['2027-01-05:run'], {
  kind: 'slot',
  from: '2027-01-05',
  reason: 'pluie de 6 h à 9 h et de 18 h à 22 h',
  windows: [{ from: 13, to: 14 }],
});
eq('natation et gainage : rien', [hints['2027-01-05:swim'], hints['2027-01-05:core']], [undefined, undefined]);
eq('un seul conseil', Object.keys(hints), ['2027-01-05:run']);

// Mardi : pluie toute la journée → vendredi, seul jour sans séance dehors
hints = weatherHints(weekOf(), weatherOf([dry, () => RAIN]), at);
eq('mardi sous la pluie', hints['2027-01-05:run'], {
  kind: 'move',
  from: '2027-01-05',
  to: '2027-01-08',
  reason: 'pluie de 6 h à 9 h, vers 13 h et de 18 h à 22 h',
  windows: [{ from: 6, to: 9 }, { from: 13, to: 14 }],
});

// Dimanche : un seul créneau au sec (10 h), trop court pour 1 h 10 → vendredi, le samedi a le vélo
hints = weatherHints(weekOf(), weatherOf([dry, dry, dry, dry, dry, dry, (h) => (h === 10 ? {} : RAIN)]), at);
eq('dimanche trop court', [hints['2027-01-10:run']?.kind, hints['2027-01-10:run']?.to, hints['2027-01-10:run']?.windows], ['move', '2027-01-08', [{ from: 6, to: 9 }, { from: 18, to: 22 }]]);

// Deux séances pour le seul jour libre : la première le prend
hints = weatherHints(weekOf(), weatherOf([dry, () => RAIN, dry, dry, dry, dry, () => RAIN]), at);
eq('un jour pour une séance', [hints['2027-01-05:run']?.to, hints['2027-01-10:run']], ['2027-01-08', undefined]);

// Aujourd'hui, mardi 13 h 10 : le créneau de 13 h est commencé, le soir est sous la pluie
hints = weatherHints(weekOf(), weatherOf([dry, (h) => (h >= 18 ? RAIN : {})]), { todayKey: '2027-01-05', nowMin: 13 * 60 + 10 });
eq('plus de créneau aujourd’hui', [hints['2027-01-05:run']?.kind, hints['2027-01-05:run']?.to], ['move', '2027-01-08']);
eq('la veille passée ne compte plus', weatherHints(weekOf(), weatherOf([() => RAIN, () => RAIN]), { todayKey: '2027-01-06', nowMin: 0 })['2027-01-05:run'], undefined);

// Une heure mouillée isolée : rien ; un orage d'une heure : le conseil
eq('averse isolée', weatherHints(weekOf(), weatherOf([dry, (h) => (h === 19 ? RAIN : {})]), at), {});
eq('orage isolé', weatherHints(weekOf(), weatherOf([dry, (h) => (h === 19 ? { code: 95 } : {})]), at)['2027-01-05:run']?.reason, 'orage vers 19 h');

// Séance faite, trop loin, sans prévision : rien
eq('séance faite', weatherHints(weekOf({ done: { '2027-01-05:run': true } }), weatherOf([dry, () => RAIN]), at), {});
eq('au-delà de 8 jours', weatherHints(weekOf(), weatherOf([dry, dry, dry, dry, dry, dry, () => RAIN]), { todayKey: '2027-01-02', nowMin: 0 })['2027-01-10:run'], undefined);
eq('sans prévision', weatherHints(weekOf(), {}, at), {});

// À égale distance, plutôt après
const synth = [
  { key: '2027-01-05', items: [], busy: [] },
  { key: '2027-01-06', items: [{ id: 'x', kind: 'run', title: 'Footing', detail: '40 min EF', checkable: true, done: false }], busy: [] },
  { key: '2027-01-07', items: [], busy: [] },
];
const synthWeather = summarizeForecast(forecast({ '2027-01-05': dry, '2027-01-06': () => RAIN, '2027-01-07': dry }));
eq('plutôt après', weatherHints(synth, synthWeather, { todayKey: '2027-01-05', nowMin: 0 }).x?.to, '2027-01-07');

// ── Adresses d'Open-Meteo ──
const url = forecastUrl({ lat: 45.764043, lon: 4.835659 });
if (!url.includes('latitude=45.76&longitude=4.84') || !url.includes('forecast_days=8') || !url.includes('timezone=auto') || !url.includes('is_day'))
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
console.log('✓ Météo : créneaux heure par heure, résumé du jour, heures prises, durée des séances, créneaux au sec et jour proposé vérifiés');
