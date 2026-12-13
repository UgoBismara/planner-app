// Vérifie la modification des événements récurrents de la Semaine : toute la série, ou
// « à partir de cette date » (série coupée en deux, clés d'occurrence partagées).
// Usage : npm run check:recurring
import {
  occurrenceKey,
  seriesChanges,
  dayBefore,
  editSeries,
  editSeriesFrom,
  clearOverrideFields,
  isPastPart,
} from '../src/data/recurringSeries.js';
import { dayActivities, plannerWeekKey } from '../src/data/eventReminders.js';
import { weekPlannerDayKey } from '../src/data/today.js';

const errors = [];
const eq = (where, got, want) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) errors.push(`${where} : obtenu ${g}, attendu ${w}`);
};

// ── Champs changés ──
const swim = { id: 'plan_ev_swim', title: '🏊 Natation', days: [1, 4], time: '12:00', endTime: '13:00', startDate: '2026-11-07' };
// Occurrence affichée : la série et le titre de la séance du jour
const shown = { ...swim, title: '🏊 P1 · Éducatifs (600 m)', _recurring: true, _storedDayIndex: 1 };
const form = { title: shown.title, time: '12:30', endTime: '13:30', color: undefined, questIds: [], category: null, allDay: undefined, days: [1, 4] };
eq('seul l’horaire change : le titre de la séance ne passe pas à la série', seriesChanges(shown, form), { time: '12:30', endTime: '13:30' });
eq('aucun jour coché : jours gardés', seriesChanges(shown, { ...form, time: '12:00', endTime: '13:00', days: [] }), {});
eq('jours dans un autre ordre : pas un changement', seriesChanges(shown, { ...form, time: '12:00', endTime: '13:00', days: [4, 1] }), {});
eq('nouveaux jours', seriesChanges(shown, { ...form, time: '12:00', endTime: '13:00', days: [2] }), { days: [2] });

// ── Veille ──
eq('veille', [dayBefore('2027-01-01'), dayBefore('2026-03-01'), dayBefore('2026-12-14')], ['2026-12-31', '2026-02-28', '2026-12-13']);

// ── Toute la série ──
eq('toute la série', editSeries([swim], 'plan_ev_swim', { time: '12:30' })[0].time, '12:30');

// ── À partir de cette date ──
const other = { id: 'r2', title: 'Ultimate', days: [0], time: '19:00' };
const split = editSeriesFrom([swim, other], 'plan_ev_swim', '2026-12-14', { time: '12:30', endTime: '13:30' }, 'recur_1');
eq('coupée : la suite garde l’id, la partie d’avant passe en fin de liste', split.map((r) => r.id), ['plan_ev_swim', 'r2', 'recur_1']);
eq('la suite', [split[0].time, split[0].startDate, split[0].endDate], ['12:30', '2026-12-14', undefined]);
eq('la partie d’avant', [split[2].time, split[2].startDate, split[2].endDate, split[2].keyId], ['12:00', '2026-11-07', '2026-12-13', 'plan_ev_swim']);
eq('clé d’occurrence commune', occurrenceKey(split[2], 'planner_week_2026_48', 1), 'plan_ev_swim|planner_week_2026_48|1');
eq('partie d’avant cachée de la recherche', split.map((r) => isPastPart(r, split)), [false, false, true]);
eq('premier jour de la série : toute la série', editSeriesFrom([swim], 'plan_ev_swim', '2026-11-07', { time: '12:30' }, 'x').map((r) => [r.id, r.time]), [['plan_ev_swim', '12:30']]);
eq('rien de changé : rien ne bouge', editSeriesFrom([swim], 'plan_ev_swim', '2026-12-14', {}, 'x').length, 1);
const ended = editSeriesFrom([{ ...swim, endDate: '2027-06-01' }], 'plan_ev_swim', '2026-12-14', { time: '12:30' }, 'x');
eq('fin de série gardée par la suite', [ended[0].endDate, ended[1].endDate], ['2027-06-01', '2026-12-13']);
const twice = editSeriesFrom(split, 'plan_ev_swim', '2027-01-04', { time: '13:00' }, 'recur_2');
eq('coupée deux fois : même clé d’occurrence', twice.filter((r) => r.keyId).map((r) => [r.id, r.keyId, r.time]), [
  ['recur_1', 'plan_ev_swim', '12:00'],
  ['recur_2', 'plan_ev_swim', '12:30'],
]);

// ── Affichage d'un jour (Aujourd'hui, rappels) ──
const day = (y, m, d) => new Date(y, m - 1, d, 12);
const on = (date, extra = {}) =>
  dayActivities(date, weekPlannerDayKey(date), { weekData: [], recurring: split, ...extra }).map((a) => [a.id, a.time, a.done]);
const mardiAvant = day(2026, 12, 8);
const mardiApres = day(2026, 12, 15);
eq('avant la coupure : ancien horaire, coche gardée', on(mardiAvant, { recurringDone: [`plan_ev_swim|${plannerWeekKey(mardiAvant)}|1`] }), [['recur_1', '12:00', true]]);
eq('après : nouvel horaire', on(mardiApres), [['plan_ev_swim', '12:30', false]]);
eq('suppression d’une occurrence d’avant gardée', on(mardiAvant, { exceptions: [`plan_ev_swim|${plannerWeekKey(mardiAvant)}|1`] }), []);

// ── Modification ponctuelle de l'occurrence modifiée ──
const ovs = { a: { title: 'Séance', time: '12:00' }, b: { time: '9:00' } };
eq('garde le titre, perd l’horaire', clearOverrideFields(ovs, 'a', { time: '12:30' }), { a: { title: 'Séance' }, b: { time: '9:00' } });
eq('vide : retirée', clearOverrideFields(ovs, 'b', { time: '10:00' }), { a: ovs.a });
eq('rien à retirer : même objet', clearOverrideFields(ovs, 'a', { color: '#fff' }) === ovs, true);

if (errors.length) {
  console.error(`✗ ${errors.length} erreur(s)\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log('✓ Récurrents : toute la série, à partir de cette date OK');
