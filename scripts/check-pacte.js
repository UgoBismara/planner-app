// Vérifie la logique de l'onglet Pacte : états des piliers, séries, fissures réparées
// (kintsugi), compteur « jamais deux fois », ordre des piliers, tapisserie, sport coché
// depuis la Semaine, données, trophées et notifications.
// Usage : npm run check:pacte
import {
  normalizePacte,
  makePillar,
  pillarState,
  daySummary,
  pillarRuns,
  pillarCracks,
  crackIndex,
  perfectRuns,
  monthGrid,
  monthsBetween,
  monthStats,
  crackPath,
  bodyProgress,
  drinksAvoided,
  dayActivities,
  doneSport,
  applyAutoSport,
  riskOutcomes,
  activePillarsOn,
  neverTwiceRuns,
  insights,
  computeStats,
  unlockedIds,
  missedYesterday,
  neverTwiceBest,
  duePacteNotifications,
  addDays,
  REPAIR_DAYS,
} from '../src/data/pacte.js';
import { weekPlannerDayKey } from '../src/data/today.js';
import { plannerWeekKey } from '../src/data/eventReminders.js';

const errors = [];
const eq = (where, got, want) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) errors.push(`${where} : obtenu ${g}, attendu ${w}`);
};

const START = '2026-12-01';
const alcohol = { ...makePillar('alcohol', { since: START }), id: 'alc' };
const food = { ...makePillar('food', { since: START }), id: 'food' };
const move = { ...makePillar('move', { since: START }), id: 'move' };
const base = (days = {}, extra = {}) =>
  normalizePacte({ signedOn: START, pillars: [alcohol, food, move], days, baseline: { drinksPerWeek: 7 }, ...extra });

// ── États des piliers ──
eq('zéro : aujourd’hui en cours', pillarState(alcohol, null, { today: true }).state, 'pending');
eq('zéro : jour passé sans écart = tenu', pillarState(alcohol, null).state, 'met');
eq('zéro : écart', pillarState(alcohol, { v: { alc: 'slip' } }).state, 'slip');
eq('zéro : confirmé', pillarState(alcohol, { v: { alc: 'ok' } }, { today: true }).state, 'met');
eq('repas : 1/2 en cours', [pillarState(food, { v: { food: [true, false, false] } }, { today: true }).state, pillarState(food, { v: { food: [true, false, false] } }, { today: true }).progress], ['pending', 0.5]);
eq('repas : 2/3 = mini', pillarState(food, { v: { food: [true, true, false] } }).level, 'min');
eq('repas : 3/3 = complet', pillarState(food, { v: { food: [true, true, true] } }).level, 'full');
eq('case : raté hier', pillarState(move, {}).state, 'missed');
eq('case : mini', pillarState(move, { v: { move: 'min' } }).level, 'min');

// ── Journée ──
const today = '2026-12-05';
const s1 = base({
  '2026-12-01': { v: { food: [true, true, false], move: 'full' } },
  '2026-12-02': { v: { food: [true, true, true], move: 'min' } },
  '2026-12-03': { v: { alc: 'slip', food: [true, false, false], move: 'full' } },
  '2026-12-04': { v: { food: [true, true, false] } },
  '2026-12-05': { v: { alc: 'ok', food: [true, true, false], move: 'full' } },
});
const sum = daySummary(s1, '2026-12-03', today);
eq('journée avec écart', [sum.met, sum.total, sum.perfect, sum.slips], [1, 3, false, ['alc']]);
eq('journée parfaite', daySummary(s1, '2026-12-05', today).perfect, true);
eq('jour futur sans pilier actif', daySummary(s1, '2026-11-30', today).total, 0);

// ── Séries ──
eq('alcool : série depuis l’écart', pillarRuns(s1, alcohol, today), { current: 2, best: 2, total: 4 });
eq('bouger : série cassée le 4', pillarRuns(s1, move, today).current, 1);
eq('bouger : meilleure série', pillarRuns(s1, move, today).best, 3);
eq('ne rate pas deux fois : bouger raté hier', missedYesterday(s1, move, today), true);
eq('ne rate pas deux fois : repas tenus hier', missedYesterday(s1, food, today), false);
// Aujourd'hui en cours pour un pilier « zéro » : c'est le jour N
const s1b = base({ '2026-12-03': { v: { alc: 'slip' } } });
eq('jour N en cours', pillarRuns(s1b, alcohol, today).current, 2);
eq('parfaites', perfectRuns(s1, today), { current: 1, best: 2, total: 3, months: { '2026-12': 3 } });

// ── Ordre des piliers : ceux « à faire » d'abord, le pilier « zéro » à la fin ──
eq('ordre affiché', activePillarsOn(s1.pillars, today).map((p) => p.id), ['food', 'move', 'alc']);
eq('ordre du résumé', daySummary(s1, today, today).states.map((x) => x.pillar.id), ['food', 'move', 'alc']);

// ── Le grand compteur : jamais deux fois de suite ──
eq('jamais deux fois : un écart isolé ne casse rien', neverTwiceRuns(s1, today), { current: 5, best: 5 });
const t = true;
const twice = base({ '2026-12-01': { v: { food: [t, t, false], move: 'full' } }, '2026-12-02': { v: { food: [t, t, false] } }, '2026-12-03': { v: { food: [t, t, false] } } });
eq('jamais deux fois : bouger raté deux jours de suite', neverTwiceRuns(twice, '2026-12-04'), { current: 1, best: 2 });
const slipTwice = base({ '2026-12-03': { v: { alc: 'slip', food: [t, t, false], move: 'full' } }, '2026-12-04': { v: { alc: 'slip' } } });
eq('jamais deux fois : écart déclaré aujourd’hui après hier', neverTwiceRuns(slipTwice, '2026-12-04'), { current: 0, best: 1 });

// ── Kintsugi ──
const k1 = pillarCracks(s1, alcohol, today);
eq('fissure en réparation (2/3, aujourd’hui confirmé)', k1.cracks.map((c) => [c.key, c.repaired, c.progress]), [['2026-12-03', false, 2]]);
const k2 = pillarCracks(s1, alcohol, '2026-12-07');
eq('réparée le 3e jour tenu', k2.cracks.map((c) => [c.repaired, c.repairedOn]), [[true, '2026-12-06']]);
// Deux écarts proches : la même série de 3 jours répare les deux
const s2 = base({ '2026-12-02': { v: { alc: 'slip' } }, '2026-12-04': { v: { alc: 'slip' } } });
eq('deux fissures réparées ensemble', pillarCracks(s2, alcohol, '2026-12-08').cracks.map((c) => [c.key, c.repairedOn]), [
  ['2026-12-02', '2026-12-07'],
  ['2026-12-04', '2026-12-07'],
]);
eq('aujourd’hui non confirmé ne répare pas', pillarCracks(s2, alcohol, '2026-12-07').cracks.every((c) => !c.repaired), true);
eq('remontada après 7 jours', pillarCracks(s2, alcohol, '2026-12-12').comebacks, 1);
eq('index des fissures', Object.keys(crackIndex(s2, '2026-12-08')), ['2026-12-02', '2026-12-04']);
eq('REPAIR_DAYS', REPAIR_DAYS, 3);

// ── Tapisserie ──
const grid = monthGrid(s1, '2026-12', today);
eq('décembre 2026 commence un mardi', grid[0], null);
eq('1er décembre en 2e case', grid[1].key, '2026-12-01');
eq('cases multiples de 7', grid.length % 7, 0);
eq('futur', grid.find((c) => c?.key === '2026-12-06').future, true);
eq('rayures (pilier « zéro » en dernier)', grid.find((c) => c?.key === '2026-12-03').stripes.map((r) => r.state), ['missed', 'met', 'slip']);
eq('fissure dans la case', Boolean(grid.find((c) => c?.key === '2026-12-03').crack), true);
eq('mois', monthsBetween('2026-11-20', '2027-02-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
eq('stats du mois', monthStats(s1, '2026-12', today), { tracked: 5, perfect: 3, repaired: 0 });
eq('tracé de fissure stable', crackPath('2026-12-03'), crackPath('2026-12-03'));

// ── Corps ──
eq('corps : jour 0', bodyProgress(0).next.days, 1);
eq('corps : jour 10', [bodyProgress(10).reached.length, bodyProgress(10).next.days, bodyProgress(10).inDays], [3, 14, 4]);
eq('corps : au bout', bodyProgress(400).next, null);
eq('verres évités (7/sem, 4 jours tenus)', drinksAvoided(s1, alcohol, today), 4);

// ── Semaine : activités et sport ──
const sat = new Date(2026, 11, 5);
const weekData = [[], [], [], [], [{ id: 'a1', title: 'Apéro chez Paul', time: '20:00' }], [{ id: 'a2', title: 'Réunion projet', time: '10:00', done: true }, { id: 'a3', title: 'Anniv Léa', allDay: true }], []];
const recurring = [
  { id: 'plan_ev_bike', title: '🚴 Vélo', days: [5], time: '10:00', endTime: '11:30', startDate: '2026-10-25' },
  { id: 'r_old', title: 'Piscine', days: [5], time: '12:00', endDate: '2026-10-25' },
];
const occ = `plan_ev_bike|${plannerWeekKey(sat)}|5`;
const acts = dayActivities(sat, weekPlannerDayKey(sat), { weekData, recurring, recurringDone: [occ] });
eq('activités du samedi', acts.map((a) => [a.id, a.done]), [['a2', true], ['plan_ev_bike', true], ['a3', false]]);
eq('sport fait', doneSport(acts), 'Vélo');

const auto1 = applyAutoSport(base(), today, 'Vélo');
eq('sport coché tout seul', [auto1.days[today].v.move, auto1.days[today].auto.move], ['full', 'Vélo']);
const unticked = { ...auto1, days: { ...auto1.days, [today]: { ...auto1.days[today], v: {} } } };
eq('décoché à la main : ne revient pas', applyAutoSport(unticked, today, 'Vélo'), unticked);
eq('rien à poser', applyAutoSport(base(), today, null), base());

// Mode soirée
const r1 = base({}, { risks: { '2026-12-04': { manual: { title: 'Ce soir, tu sors', held: false, softs: 2 } } } });
eq('soirée passée sans écart = tenue', riskOutcomes(r1, today).held, 1);
const r2 = { ...r1, days: { '2026-12-04': { v: { alc: 'slip' } } } };
eq('soirée avec écart', riskOutcomes(r2, today).held, 0);

// ── Données ──
const many = {};
for (let i = 0; i < 20; i += 1) {
  const k = addDays(START, i);
  const moved = i % 2 === 0;
  many[k] = { v: { move: moved ? 'full' : undefined, food: moved ? [true, true, true] : [false, false, true] }, mood: moved ? 5 : 3 };
}
const sMany = base(many);
const ins = insights(sMany, addDays(START, 20));
eq('données prêtes', ins.ready, true);
eq('pilier-clé repéré', ins.items.some((x) => x.kind === 'keystone' && x.text.startsWith('Ton pilier-clé : ')), true);
eq('repas fragile', ins.items.some((x) => x.kind === 'meal' && x.text.includes('matin')), true);
eq('météo', ins.items.some((x) => x.kind === 'mood'), true);
eq('pas assez de jours', insights(base(), '2026-12-05').ready, false);

// ── Trophées ──
const stats = computeStats(s1, today);
eq('stats', [stats.avoidBest, stats.perfectTotal, stats.repaired], [2, 3, 0]);
eq('trophées débloqués', unlockedIds(stats), ['signed', 'first_seal']);
eq('jamais deux fois', neverTwiceBest(s1, today), 4);

// ── Notifications ──
const sNotif = base({ [today]: { v: { food: [true, true, false] } } }, { settings: { sealHour: 21 } });
eq('rappel du soir', duePacteNotifications(sNotif, { key: today, hour: 21 }, []).map((n) => [n.kind, n.body]), [
  ['pacte-seal', '2/3 piliers tenus. Reste : Bouger.'],
]);
eq('déjà envoyé', duePacteNotifications(sNotif, { key: today, hour: 21 }, ['pacte-seal']), []);
const closed = base({ [today]: { closedAt: 'x' } });
eq('journée scellée : rien', duePacteNotifications(closed, { key: today, hour: 21 }, []), []);
eq('le matin : plus d’alerte soirée', duePacteNotifications(base(), { key: today, hour: 7 }, []), []);
eq('pas de pacte signé', duePacteNotifications({}, { key: today, hour: 21 }, []), []);

if (errors.length) {
  console.error(`✗ ${errors.length} erreur(s) :\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log('✓ Pacte : toutes les vérifications passent');
