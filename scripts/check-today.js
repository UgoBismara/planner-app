// Vérifie la logique de l'onglet Aujourd'hui : saisie rapide, bascule taff/perso,
// boss unique, déplacements et liens des objectifs de la Semaine.
// Usage : npm run check:today
import {
  parseQuickAdd,
  autoArea,
  setBoss,
  moveTask,
  moveDoneTask,
  makeTask,
  addDays,
  weekPlannerDayKey,
  goalsOfDay,
  goalAsTask,
  linkChanges,
  priorityOf,
  DEFAULT_SETTINGS,
  workWindow,
  workHoursLabel,
  isStale,
  overdueTasks,
  pruneTasks,
  pastDays,
  dayHistory,
  toggleStep,
  makeStep,
  addStep,
  removeStep,
  renameStep,
  moveStep,
  stepProgress,
  makeRecurring,
  ensureRecurring,
  backfillRecurring,
  unlinkRecurring,
  missedRecurring,
  togglePastTask,
  normalizeState,
  hasRoom,
  fitPriority,
  usedSlots,
  sortByRank,
  limitOf,
  repeatDays,
  repeatLabel,
  PRIORITIES,
  priorityLabel,
  cleanWhy,
  whyLabel,
  setTaskWhy,
  staleQuestion,
  ideaText,
} from '../src/data/today.js';
import { parisNow, dueNotifications, recordSent } from '../src/data/pushPlan.js';
import { parisClock, plannerWeekKey, eventsOn, dueEventReminders, dayActivities } from '../src/data/eventReminders.js';

const errors = [];
const eq = (where, got, want) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) errors.push(`${where} : obtenu ${g}, attendu ${w}`);
};

// ── Saisie rapide ──
const p1 = parseQuickAdd('Relancer le client #taff');
eq('domaine', [p1.text, p1.area], ['Relancer le client', 'taff']);
const p2 = parseQuickAdd('Ménage #perso ! demain');
eq('boss + demain', [p2.text, p2.area, p2.boss, p2.when], ['Ménage', 'perso', true, 'tomorrow']);
const p3 = parseQuickAdd('Lire #livre 20min');
eq('tag inconnu et durée gardés', [p3.text, p3.area], ['Lire #livre 20min', null]);
const p4 = parseQuickAdd('Préparer la démo plus tard');
eq('plus tard', [p4.text, p4.when], ['Préparer la démo', 'later']);

// ── Bascule taff / perso ──
const at = (y, m, d, h, min) => new Date(y, m - 1, d, h, min);
// Le taff suit la Semaine : ses vrais récurrents (Travail sur site lun-mar, TT mer-ven)
const calRec = [
  { id: 'w1', title: 'Travail sur site', time: '09:00', endTime: '12:00', days: [0, 1], startDate: '2026-03-16' },
  { id: 'w2', title: 'Travail sur site', time: '14:00', endTime: '17:30', days: [0, 1], startDate: '2026-03-16' },
  { id: 'w3', title: 'TT', time: '09:00', endTime: '12:30', category: 'work', days: [2, 3, 4], startDate: '2026-03-16' },
  { id: 'w4', title: 'TT', time: '14:00', endTime: '17:30', category: 'work', days: [2, 3, 4], startDate: '2026-03-16' },
  { id: 'sp', title: '🏊 Natation', time: '12:00', endTime: '13:00', days: [1, 4] },
];
const winOn = (date, extra = {}) =>
  workWindow(dayActivities(date, weekPlannerDayKey(date), { weekData: [], recurring: calRec, ...extra }));
const lun = at(2026, 12, 7, 12, 0);
eq('lundi : taff deviné du titre, 9 h–17 h 30', workHoursLabel(winOn(lun)), '09:00–17:30');
eq('mercredi : TT', workHoursLabel(winOn(at(2026, 12, 2, 12, 0))), '09:00–17:30');
eq('samedi : pas de taff', winOn(at(2026, 12, 5, 12, 0)), null);
const wk = plannerWeekKey(lun);
eq('lundi férié (exceptions) : pas de taff', winOn(lun, { exceptions: [`w1|${wk}|0`, `w2|${wk}|0`] }), null);
const satWeek = Array.from({ length: 7 }, () => []);
satWeek[5] = [{ id: 'e1', title: 'Salon pro', allDay: true, category: 'work' }];
eq('samedi avec un événement Travail toute la journée', winOn(at(2026, 12, 5, 12, 0), { weekData: satWeek }), { allDay: true, start: null, end: null });
eq('type « sans type » ignoré', workWindow([{ title: 'Travail perso', category: 'none', time: '10:00' }]), null);
const win = winOn(lun);
eq('lundi 10 h', autoArea(at(2026, 12, 7, 10, 0), win), 'taff');
eq('lundi 8 h 59', autoArea(at(2026, 12, 7, 8, 59), win), 'perso');
eq('lundi 17 h 30', autoArea(at(2026, 12, 7, 17, 30), win), 'perso');
eq('jour sans taff', autoArea(at(2026, 12, 5, 10, 0), null), 'perso');
eq('taff toute la journée', autoArea(at(2026, 12, 5, 22, 0), { allDay: true }), 'taff');

// Récurrentes taff seulement les jours de taff
const recT = { ...makeRecurring({ text: 'Mails', area: 'taff', days: [0, 1, 2, 3, 4, 5, 6] }), id: 'rt' };
const recP = { ...makeRecurring({ text: 'Plantes', area: 'perso', days: [0, 1, 2, 3, 4, 5, 6] }), id: 'rp' };
const offDay = ensureRecurring(normalizeState({ recurring: [recT, recP] }), '2026-12-05', { workDay: false });
eq('jour sans taff : seulement la perso', offDay.tasks.map((x) => x.text), ['Plantes']);
eq('la taff arrive si du taff apparaît', ensureRecurring(offDay, '2026-12-05', { workDay: true }).tasks.map((x) => x.text), ['Plantes', 'Mails']);
const posted = ensureRecurring(normalizeState({ recurring: [recT, recP] }), '2026-12-06', { workDay: true });
const cleaned = ensureRecurring(posted, '2026-12-06', { workDay: false });
eq('déjà posée un jour sans taff : retirée', cleaned.tasks.map((x) => x.text), ['Plantes']);
eq('et pas marquée', cleaned.recurringGen['2026-12-06'], ['rp']);
const doneT = { ...posted, tasks: posted.tasks.map((x) => (x.text === 'Mails' ? { ...x, done: true } : x)) };
eq('faite : elle reste', ensureRecurring(doneT, '2026-12-06', { workDay: false }).tasks.length, 2);

// ── Catégories ──
eq('catégorie par défaut', priorityOf({}), 'should');
eq('boss = ça compte', makeTask({ text: 'x', boss: true, priority: 'could' }).priority, 'must');

// ── Boss unique et déplacements ──
const day = '2026-12-02';
const tasks = ['t1', 't2', 't3'].map((id, i) => ({ ...makeTask({ text: id, area: 'taff', date: day }), id, boss: i === 0 }));
const b = setBoss(tasks, 't2');
eq('un seul boss', b.filter((t) => t.boss).map((t) => t.id), ['t2']);
const m = moveTask(b, 't2', addDays(day, 1));
eq('déplacé : date, plus boss, compteur', [m[1].date, m[1].boss, m[1].postponed], ['2026-12-03', false, 1]);
eq('vers à planifier', moveTask(tasks, 't3', null)[2].date, null);

// ── Objectifs de la Semaine ──
const wed = new Date(2026, 11, 2);
const gKey = weekPlannerDayKey(wed);
eq('objectifs ancien format', goalsOfDay({ [gKey]: { text: 'Lire', done: true } }, wed).map((g) => [g.text, g.done]), [['Lire', true]]);
const gt = goalAsTask({ id: 7, text: 'Maths', done: false, questIds: ['q1'] }, day);
eq('objectif en tâche', [gt.id, gt.area, gt.priority, gt.isGoal, gt.linked], ['goal:7', 'perso', 'should', true, true]);
const g1 = [
  { id: 1, done: false, questIds: ['q1'] },
  { id: 2, done: true, questIds: ['q1'] },
  { id: 3, done: false, weekGoalIds: ['w1'] },
];
eq('groupe pas encore complet', linkChanges(g1, g1.map((g) => (g.id === 3 ? { ...g, done: true } : g))), [{ id: 'w1', done: true }]);
eq('groupe complété', linkChanges(g1, g1.map((g) => (g.id === 1 ? { ...g, done: true } : g))), [{ id: 'q1', done: true }]);
const g2 = g1.map((g) => ({ ...g, done: true }));
eq('groupe défait', linkChanges(g2, g2.map((g) => (g.id === 2 ? { ...g, done: false } : g))), [{ id: 'q1', done: false }]);
eq('objectif sans lien', linkChanges([{ id: 9, done: false }], [{ id: 9, done: true }]), []);

// ── Tâches qui traînent ──
eq('reportée 2 fois', isStale({ postponed: 2, done: false }), true);
eq('reportée 1 fois', isStale({ postponed: 1, done: false }), false);
eq('récurrente jamais en question', isStale({ postponed: 3, recurringId: 'r' }), false);

// ── Étapes ──
const s1 = makeStep('a');
const s2 = makeStep('b');
let task = { ...makeTask({ text: 'x', date: day }), steps: [s1, s2] };
task = toggleStep(task, s1.id);
eq('une étape sur deux', [task.done, task.steps.map((x) => x.done)], [false, [true, false]]);
task = toggleStep(task, s2.id);
eq('dernière étape termine la tâche', task.done, true);
task = toggleStep(task, s2.id);
eq('décocher rouvre', task.done, false);

// ── Sous-étapes ──
let nest = { ...makeTask({ text: 'Déménager', date: day }), steps: [] };
nest = addStep(nest, 'Cartons');
nest = addStep(nest, 'Banque');
const cartons = nest.steps[0].id;
nest = addStep(nest, 'Cuisine', cartons);
nest = addStep(nest, 'Salon', cartons);
eq('progression sur les sous-étapes', stepProgress(nest), { done: 0, total: 3 });
nest = toggleStep(nest, nest.steps[0].steps[0].id);
eq('une sous-étape ne coche pas le parent', [nest.steps[0].done, stepProgress(nest).done], [false, 1]);
nest = toggleStep(nest, nest.steps[0].steps[1].id);
eq('dernière sous-étape coche le parent', [nest.steps[0].done, nest.done], [true, false]);
nest = toggleStep(nest, cartons);
eq('décocher le parent décoche les enfants', nest.steps[0].steps.map((x) => x.done), [false, false]);
nest = toggleStep(nest, cartons);
nest = toggleStep(nest, nest.steps[1].id);
eq('tout coché termine la tâche', nest.done, true);
nest = addStep(nest, 'Garage', cartons);
eq('nouvelle sous-étape rouvre parent et tâche', [nest.steps[0].done, nest.done], [false, false]);
nest = removeStep(nest, nest.steps[0].steps[2].id);
eq('retirer la sous-étape restante referme', nest.done, true);
nest = removeStep(nest, nest.steps[0].steps[0].id);
nest = removeStep(nest, nest.steps[0].steps[0].id);
eq('parent sans enfants redevient une étape simple', [nest.steps[0].steps, stepProgress(nest).total], [undefined, 2]);

// ── Sans limite de profondeur ──
let deep = { ...makeTask({ text: 'Projet', date: day }), steps: [] };
deep = addStep(deep, 'N1');
let parent = deep.steps[0].id;
for (let lvl = 2; lvl <= 6; lvl++) {
  deep = addStep(deep, `N${lvl}`, parent);
  let cur = deep.steps[0];
  while (cur.steps?.length) cur = cur.steps[0];
  parent = cur.id;
}
eq('6 niveaux, une seule feuille', stepProgress(deep), { done: 0, total: 1 });
deep = toggleStep(deep, parent);
eq('cocher la feuille la plus profonde remonte jusqu’à la tâche', [deep.steps[0].done, deep.done], [true, true]);

// ── Renommer, réordonner ──
let ord = { ...makeTask({ text: 'Ordre', date: day }), steps: [] };
['A', 'B', 'C'].forEach((x) => { ord = addStep(ord, x); });
ord = addStep(ord, 'B1', ord.steps[1].id);
ord = addStep(ord, 'B2', ord.steps[1].id);
ord = moveStep(ord, ord.steps[2].id, 0);
eq('C remonte en tête', ord.steps.map((x) => x.text), ['C', 'A', 'B']);
ord = moveStep(ord, ord.steps[2].steps[1].id, 0);
eq('sous-étape réordonnée dans son parent', ord.steps[2].steps.map((x) => x.text), ['B2', 'B1']);
ord = renameStep(ord, ord.steps[2].steps[0].id, '  B deux ');
eq('renommer une sous-étape', ord.steps[2].steps[0].text, 'B deux');
eq('nom vide ignoré', renameStep(ord, ord.steps[0].id, '  ').steps[0].text, 'C');

// ── Récurrente avec étapes ──
const recSt = { ...makeRecurring({ text: 'Ménage', area: 'perso', days: [3], steps: [{ id: 'm1', text: 'Cuisine', done: true, steps: [{ id: 'm2', text: 'Four', done: true }] }] }), id: 'rS' };
eq('modèle sans rien de coché', recSt.steps[0].steps[0].done, false);
let stS = ensureRecurring(normalizeState({ recurring: [recSt] }), '2026-12-03'); // jeudi
const occ = stS.tasks.find((x) => x.recurringId === 'rS');
eq('la récurrente revient avec ses étapes', [occ.steps[0].text, occ.steps[0].steps[0].text, occ.done], ['Cuisine', 'Four', false]);

// ── Récurrentes ──
const rec = { ...makeRecurring({ text: 'Mails', area: 'taff', days: [2] }), id: 'r1' };
let st = normalizeState({ recurring: [rec] });
st = ensureRecurring(st, '2026-12-02'); // mercredi
eq('posée le mercredi', st.tasks.map((t) => [t.text, t.date, t.recurringId]), [['Mails', '2026-12-02', 'r1']]);
eq('pas deux fois', ensureRecurring(st, '2026-12-02'), st);
const removed = { ...st, tasks: [] };
eq('supprimée, ne revient pas le même jour', ensureRecurring(removed, '2026-12-02').tasks.length, 0);
eq('pas le jeudi', ensureRecurring(st, '2026-12-03').tasks.length, 1);
eq('non faite : dans les restes tant que son modèle existe, gardée pour l’historique', [
  overdueTasks(st.tasks, '2026-12-03', { recurring: [rec] }).length,
  overdueTasks(st.tasks, '2026-12-03').length,
  pruneTasks(st.tasks, '2026-12-03').length,
], [1, 0, 1]);
eq('non faite : comptée « pas faite » dans son jour', [dayHistory(st.tasks, {}, '2026-12-02').done, dayHistory(st.tasks, {}, '2026-12-02').tasks.length], [0, 1]);
eq('non faite : partie au bout de 60 jours', pruneTasks(st.tasks, addDays('2026-12-02', 61)).length, 0);
const recToday = { ...makeTask({ text: 'Mails', date: '2026-12-03' }), id: 'm2', recurringId: 'r1' };
const recDone = { ...makeTask({ text: 'Mails', date: '2026-12-01' }), id: 'm0', recurringId: 'r1', done: true };
const unlinked = unlinkRecurring([...st.tasks, recToday, recDone], ['r1'], '2026-12-03');
eq('modèle supprimé : seule la manquée garde son lien', unlinked.map((t) => t.recurringId), ['r1', null, null]);
eq('modèle supprimé : la manquée ne passe pas en retard', overdueTasks(unlinked, '2026-12-03', { recurring: [] }).length, 0);

// Récurrentes manquées reconstituées : créée le mardi 1er, aujourd'hui le samedi 5
const atNoon = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const recDaily = { ...makeRecurring({ text: 'Étirements', area: 'perso', days: [0, 1, 2, 3, 4, 5, 6] }), id: `rec_${atNoon(2026, 12, 1)}_abcd` };
const recTaff = { ...makeRecurring({ text: 'Mails', area: 'taff', days: [0, 1, 2, 3, 4] }), id: `rec_${atNoon(2026, 12, 1)}_efgh` };
const mState = normalizeState({
  recurring: [recDaily, recTaff],
  recurringGen: { '2026-12-04': [recDaily.id] },
  tasks: [{ ...makeTask({ text: 'Étirements', date: '2026-12-03' }), id: 'e3', recurringId: recDaily.id, done: true }],
});
const missedKeys = (isWork) => missedRecurring(mState, '2026-12-05', isWork).map((t) => `${t.text} ${t.date}`);
eq('manquées : ni le jour de création, ni un jour avec sa tâche, et la trace du 4 fait foi', missedKeys(() => true), [
  'Étirements 2026-12-02',
  'Mails 2026-12-02',
  'Mails 2026-12-03',
  'Étirements 2026-12-04',
]);
eq('manquées : taff seulement les jours de taff', missedKeys((k) => k !== '2026-12-03'), [
  'Étirements 2026-12-02',
  'Mails 2026-12-02',
  'Étirements 2026-12-04',
]);
const m2 = dayHistory([...mState.tasks, ...missedRecurring(mState, '2026-12-05')], {}, '2026-12-02');
eq('manquées : comptées pas faites dans leur jour', [m2.done, m2.tasks.length], [0, 2]);
eq('manquées : sans id daté, rien n’est deviné', missedRecurring(normalizeState({ recurring: [rec] }), '2026-12-05').length, 0);

// Cocher un jour passé
const missedOne = missedRecurring(mState, '2026-12-05').find((t) => t.date === '2026-12-02' && t.text === 'Étirements');
const ticked = togglePastTask(mState, missedOne);
const made = ticked.tasks.find((t) => t.date === '2026-12-02' && t.recurringId === recDaily.id);
eq('cochée : la manquée devient une vraie tâche faite ce jour-là', [made?.done, made?.text, ticked.tasks.length], [true, 'Étirements', 2]);
eq('cochée : elle ne compte plus comme manquée', missedRecurring(ticked, '2026-12-05').some((t) => t.id === missedOne.id), false);
eq('cochée deux fois : pas de doublon', togglePastTask(ticked, missedOne).tasks.length, 2);
const unticked = togglePastTask(ticked, made);
eq('décochée : reste, pas faite, de nouveau dans les restes', [
  unticked.tasks.find((t) => t.id === made.id)?.done,
  overdueTasks(unticked.tasks, '2026-12-05', { recurring: mState.recurring }).map((t) => t.id),
], [false, [made.id]]);
eq('décocher une tâche faite d’un jour passé', togglePastTask(mState, mState.tasks[0]).tasks[0].done, false);

// Restées d'avant un jour sans taff
const leftovers = [
  { ...makeTask({ text: 'Relancer le client', area: 'taff', date: '2026-12-04' }), id: 'lt' },
  { ...makeTask({ text: 'Racheter du café', area: 'perso', date: '2026-12-04' }), id: 'lp' },
];
eq('restées d’avant : tout un jour de taff', overdueTasks(leftovers, '2026-12-05').map((t) => t.id), ['lt', 'lp']);
eq('restées d’avant : sans le taff un jour sans taff', overdueTasks(leftovers, '2026-12-05', { workDay: false }).map((t) => t.id), ['lp']);

// Récurrentes manquées dans « Restées d'avant » : une ligne par jour manqué
const rDaily = { ...makeRecurring({ text: 'Fichier points', area: 'taff', days: [0, 1, 2, 3, 4, 5, 6] }), id: `rec_${atNoon(2026, 12, 20)}_aaaa` };
const rSun = { ...makeRecurring({ text: 'Extender', area: 'perso', days: [6] }), id: `rec_${atNoon(2026, 12, 20)}_bbbb` };
const occ23 = { ...makeTask({ text: 'Fichier points', area: 'taff', date: '2026-12-23' }), id: 'p23', recurringId: rDaily.id };
const occ24 = { ...makeTask({ text: 'Fichier points', area: 'taff', date: '2026-12-24' }), id: 'p24', recurringId: rDaily.id };
const occ28 = { ...makeTask({ text: 'Fichier points', area: 'taff', date: '2026-12-28' }), id: 'p28', recurringId: rDaily.id };
const late = { ...makeTask({ text: 'Appeler', date: '2026-12-24' }), id: 'x24' };
const rs = normalizeState({ recurring: [rDaily, rSun], tasks: [occ24, late, occ23, occ28] });
eq('restes : chaque jour manqué, du plus ancien au plus récent', overdueTasks(rs.tasks, '2026-12-28', { recurring: rs.recurring }).map((t) => t.id), ['p23', 'p24', 'x24']);
eq('restes : récurrentes taff cachées un jour sans taff', overdueTasks(rs.tasks, '2026-12-28', { recurring: rs.recurring, workDay: false }).map((t) => t.id), ['x24']);
const brought = moveTask(rs.tasks, 'p23', '2026-12-28').find((t) => t.id === 'p23');
eq('ramenée : jour prévu gardé', [brought.date, brought.fromDate], ['2026-12-28', '2026-12-23']);
eq('ramenée deux fois : jour prévu d’origine', moveTask(moveTask(rs.tasks, 'p23', null), 'p23', '2026-12-28').find((t) => t.id === 'p23').fromDate, '2026-12-23');
eq('tâche simple : pas de jour prévu', 'fromDate' in moveTask(rs.tasks, 'x24', '2026-12-28').find((t) => t.id === 'x24'), false);
const broughtState = { ...rs, tasks: moveTask(rs.tasks, 'p23', '2026-12-28') };
eq('ramenée : son jour prévu n’est pas reconstitué « pas faite »', missedRecurring(broughtState, '2026-12-29').some((t) => t.recurringId === rDaily.id && t.date === '2026-12-23'), false);
eq('ramenée un jour sans taff : elle reste', ensureRecurring({ ...broughtState, recurringGen: { '2026-12-28': [rDaily.id] } }, '2026-12-28', { workDay: false }).tasks.some((t) => t.id === 'p23'), true);

const dropped = { ...rs, recurringGen: { '2026-12-23': [rDaily.id] }, tasks: rs.tasks.filter((t) => t.id !== 'p23') };
eq('supprimée des restes : partie, mais « pas faite » dans son jour', [
  overdueTasks(dropped.tasks, '2026-12-28', { recurring: dropped.recurring }).map((t) => t.id),
  missedRecurring(dropped, '2026-12-28').some((t) => t.recurringId === rDaily.id && t.date === '2026-12-23'),
], [['p24', 'x24'], true]);

// Rattrapage des jours où l'appli ne s'est pas ouverte
const gap = normalizeState({ recurring: [rDaily, rSun], recurringGen: { '2026-12-26': [rDaily.id] } });
const filled = backfillRecurring(gap, '2026-12-28', (k) => k !== '2026-12-27');
eq('rattrapage : le dimanche 27 (sans taff ce jour-là)', filled.tasks.map((t) => [t.text, t.date, t.done]), [['Extender', '2026-12-27', false]]);
eq('rattrapage : jour marqué posé', filled.recurringGen['2026-12-27'], [rSun.id]);
eq('rattrapage : une seule fois', backfillRecurring(filled, '2026-12-28', () => true).tasks.length, 1);
eq('rattrapage : rien sans jour posé avant', backfillRecurring(normalizeState({ recurring: [rSun] }), '2026-12-28').tasks.length, 0);
const fresh = { ...makeRecurring({ text: 'Neuve', area: 'perso', days: [6] }), id: `rec_${atNoon(2026, 12, 28)}_cccc` };
eq('rattrapage : pas un modèle créé après ce jour-là', backfillRecurring({ ...gap, recurring: [fresh] }, '2026-12-28').tasks.length, 0);
const longGap = backfillRecurring(normalizeState({ recurring: [rSun], recurringGen: { '2026-12-01': [] } }), '2026-12-28');
eq('rattrapage : 7 jours au plus', longGap.tasks.map((t) => t.date), ['2026-12-27']);

// ── Notifications ──
eq('Paris en hiver (UTC+1)', parisNow(new Date(Date.UTC(2026, 11, 3, 6, 30))), { key: '2026-12-03', hour: 7 });
eq('Paris en été (UTC+2)', parisNow(new Date(Date.UTC(2026, 6, 3, 5, 30))), { key: '2026-07-03', hour: 7 });
eq('Paris après minuit', parisNow(new Date(Date.UTC(2026, 11, 3, 23, 30))), { key: '2026-12-04', hour: 0 });
const nk = '2026-12-03';
const kinds = (st, hour, log) => dueNotifications(st, { key: nk, hour }, log).map((n) => n.kind);
eq('matin à 7 h', kinds({}, 7), ['morning']);
eq('rien à 8 h', kinds({}, 8), []);
eq('matin : journée déjà préparée', kinds({ prepared: { [nk]: true } }, 7), []);
eq('matin : déjà envoyé', kinds({}, 7, { [nk]: ['morning'] }), []);
eq('soir à 19 h', kinds({}, 19), ['evening']);
eq('soir : bilan fait', kinds({ reviews: { [nk]: { done: 1 } } }, 19), []);
eq('heures réglées', kinds({ settings: { morningHour: 6, reviewHour: 21 } }, 21), ['evening']);
eq('rappel coupé', kinds({ settings: { notifyMorning: false } }, 7), []);
const evening = dueNotifications({ tasks: [{ id: 'a', date: nk, done: true }, { id: 'b', date: nk, done: false }] }, { key: nk, hour: 19 });
eq('texte du soir', evening[0].body, '1/2 tâches faites. Fais le bilan et prépare demain.');
const log = recordSent({ '2026-11-01': ['morning'], '2026-12-02': ['evening'] }, nk, ['morning']);
eq('journal', log[nk], ['morning']);

// ── Rappels d'événements ──
const c1 = parisClock(new Date(Date.UTC(2026, 11, 2, 17, 20))); // mercredi 18 h 20 à Paris
eq('horloge Paris hiver', [c1.key, c1.minutes, c1.isoDay, c1.date.getDay()], ['2026-12-02', 1100, '2026-12-01', 3]);
const c2 = parisClock(new Date(Date.UTC(2026, 6, 1, 16, 20))); // mercredi 1er juillet 18 h 20
eq('horloge Paris été', [c2.key, c2.minutes, c2.isoDay], ['2026-07-01', 1100, '2026-06-30']);
const evWk = plannerWeekKey(c1.date);
eq('semaine du planning', evWk, 'planner_week_2026_49');
const week = [[], [], [
  { id: 'a', title: '🥏 Ultimate', time: '18:30', endTime: '20:30' },
  { id: 'b', title: 'Toute la journée', allDay: true },
  { id: 'c', title: 'Dîner', time: '20:00' },
], [], [], [], []];
const recEvents = [
  { id: 'r1', title: 'Natation', time: '18:35', endTime: '19:30', days: [2] },
  { id: 'r2', title: 'Annulé', time: '18:30', days: [2] },
  { id: 'r3', title: 'Fini', time: '18:30', days: [2], endDate: '2026-11-30' },
];
const evs = eventsOn(c1.date, c1.isoDay, { weekData: week, recurring: recEvents, exceptions: [`r2|${evWk}|2`], overrides: {} });
eq('événements du jour', evs.map((e) => e.id), ['a', 'r1', 'c']);
const rem = dueEventReminders(evs, c1.minutes, 15);
eq('rappels dus à 18 h 20', rem.map((r) => [r.kind, r.title, r.body]), [
  ['event:a', 'Dans 10 min : Ultimate', '18:30 – 20:30'],
  ['event:r1', 'Dans 15 min : Natation', '18:35 – 19:30'],
]);
eq('pas deux fois', dueEventReminders(evs, c1.minutes, 15, ['event:a']).map((r) => r.kind), ['event:r1']);
eq('événement commencé : rien', dueEventReminders(evs, 18 * 60 + 31, 15).map((r) => r.kind), ['event:r1']);

// ── Places par catégorie ──
const slotDay = '2026-12-03';
const slot = (id, priority, extra = {}) => ({ id, text: id, area: 'perso', date: slotDay, priority, done: false, ...extra });
const full = [
  slot('s1', 'should'),
  slot('s2', 'should'),
  slot('s3', 'should'),
  slot('c1', 'could'),
  slot('sd', 'should', { done: true }),
  slot('st', 'should', { area: 'taff' }),
];
eq('places par défaut', [limitOf({}, 'should'), limitOf({}, 'could'), limitOf({}, 'must')], [3, 2, null]);
eq('places prises (ni faites ni taff)', usedSlots(full, 'perso', 'should'), 3);
eq('bien plein', hasRoom(full, {}, 'perso', 'should'), false);
eq('bien libre côté taff', hasRoom(full, {}, 'taff', 'should'), true);
eq('la tâche déplacée ne compte pas', hasRoom(full, {}, 'perso', 'should', 's1'), true);
eq('ça compte jamais plein', hasRoom(full, {}, 'perso', 'must'), true);
eq('réglage des places', hasRoom(full, { limitShould: 4 }, 'perso', 'should'), true);
eq('descend dans décalable', fitPriority(full, {}, 'perso', 'should'), 'could');
eq('tout plein', fitPriority([...full, slot('c2', 'could')], {}, 'perso', 'should'), null);
eq('ne remonte pas', fitPriority([...full, slot('c2', 'could')], {}, 'perso', 'could'), null);
eq('boss rangé dans ça compte', usedSlots([slot('b', 'could', { boss: true })], 'perso', 'could'), 0);

// ── Ordre à la main ──
eq(
  'tri par rang, sans rang à la suite',
  sortByRank([{ id: 'a' }, { id: 'b', rank: 1 }, { id: 'c', rank: 0 }, { id: 'd' }]).map((t) => t.id),
  ['c', 'b', 'a', 'd'],
);
const ranked = moveTask([slot('r', 'should', { rank: 0 })], 'r', addDays(slotDay, 1));
eq('changer de jour remet le rang', ranked[0].rank, null);
eq('même jour garde le rang', moveTask([slot('r', 'should', { rank: 2 })], 'r', slotDay)[0].rank, 2);

// ── Déplacer une tâche faite ──
const doneState = (extra = {}) =>
  normalizeState({
    tasks: [
      { id: 'd1', date: '2026-12-13', done: true, boss: true, priority: 'must', postponed: 1, rank: 0 },
      { id: 'd2', date: '2026-12-13', done: false, priority: 'should' },
      { id: 'd3', date: '2026-12-11', done: true, boss: true },
      ...[1, 2, 3].map((n) => ({ id: `f${n}`, date: '2026-12-12', done: false, priority: 'must' })),
    ],
    ...extra,
  });
const movedDone = (s, id, date) => moveDoneTask(s, id, date).tasks.find((t) => t.id === id);
const toYesterday = movedDone(doneState(), 'd1', '2026-12-12');
eq('faite déplacée : date, toujours faite, pas un report, rang remis', [toYesterday.date, toYesterday.done, toYesterday.postponed, toYesterday.rank], ['2026-12-12', true, 1, null]);
eq('boss vaincu : garde son titre si le jour est libre', toYesterday.boss, true);
eq('boss vaincu : pas deux boss le même jour', movedDone(doneState(), 'd1', '2026-12-11').boss, false);
eq('boss vaincu : jour d’arrivée avec un objectif boss', movedDone(doneState({ goalBoss: { '2026-12-12': 7 } }), 'd1', '2026-12-12').boss, false);
eq(
  'boss vaincu : déjà compté au bilan, pas compté deux fois',
  movedDone(doneState({ reviews: { '2026-12-13': { boss: { text: 'x', done: true } } } }), 'd1', '2026-12-12').boss,
  false,
);
eq('pas faite, sans date ou même jour : rien ne bouge', [
  movedDone(doneState(), 'd2', '2026-12-12').date,
  movedDone(doneState(), 'd1', null).date,
  movedDone(doneState(), 'd1', '2026-12-13').rank,
], ['2026-12-13', '2026-12-13', 0]);

// ── Raccourcis de récurrence ──
eq('chaque jour', repeatDays('daily', '2026-12-03'), [0, 1, 2, 3, 4, 5, 6]);
eq('chaque semaine = jour de la tâche (jeudi)', repeatDays('weekly', '2026-12-03'), [3]);
eq('libellés', [repeatLabel([0, 1, 2, 3, 4, 5, 6]), repeatLabel([4, 3, 2, 1, 0]), repeatLabel([3]), repeatLabel([5, 0])], [
  'Tous les jours',
  'En semaine',
  'Chaque jeudi',
  'lun, sam',
]);
const daily = makeRecurring({ text: 'Vaisselle', area: 'perso', days: repeatDays('daily', '2026-12-03') });
const stDaily = ensureRecurring(normalizeState({ recurring: [daily] }), '2026-12-06');
eq('récurrence quotidienne posée le dimanche', stDaily.tasks.map((t) => t.text), ['Vaisselle']);

// ── Jours précédents ──
const hist = [
  slot('h1', 'could', { date: '2026-12-07', done: true }),
  slot('h2', 'must', { date: '2026-12-07' }),
  slot('h3', 'should', { date: '2026-12-07', boss: true, done: true }),
  slot('h4', 'should', { date: '2026-12-09' }),
  slot('h5', 'should', { date: null }),
];
eq('jours passés, du plus récent au plus ancien', pastDays(hist, { '2026-12-05': { done: 1, total: 2 } }, '2026-12-09'), [
  '2026-12-07',
  '2026-12-05',
]);
const d7 = dayHistory(hist, {}, '2026-12-07');
eq('journée : boss, puis ça compte, bien, décalable', d7.tasks.map((t) => t.id), ['h3', 'h2', 'h1']);
eq('journée : nombre de faites', [d7.done, d7.tasks.length], [2, 3]);

// ── « Pour… » et ton des textes ──
eq('nom du jour', PRIORITIES.map((p) => priorityLabel(p)), ['Ça compte aujourd’hui', 'Ce serait bien', 'Cool mais décalable']);
eq('nom de demain', PRIORITIES.map((p) => priorityLabel(p, true)), ['Ça compte demain', 'Ce serait bien', 'Cool mais décalable']);
eq('pour : nettoyé', ['  Pour  avoir la tête libre ', 'pour… souffler', 'me poser', 'pourquoi pas', 'Pour', '', null].map(cleanWhy), [
  'avoir la tête libre',
  'souffler',
  'me poser',
  'pourquoi pas',
  '',
  '',
  '',
]);
eq('pour : affiché', ['souffler', 'parce que j’y tiens', 'carte à jouer'].map(whyLabel), [
  'pour souffler',
  'parce que j’y tiens',
  'pour carte à jouer',
]);
eq('tâche sans pour : pas de champ', ['why' in makeTask({ text: 'x' }), 'why' in makeTask({ text: 'x', why: 'pour ' })], [false, false]);
eq('tâche avec pour', makeTask({ text: 'x', why: 'Pour souffler' }).why, 'souffler');
const recW = { ...makeRecurring({ text: 'JIRA', area: 'taff', days: [0, 1, 2, 3, 4, 5, 6], why: 'pour souffler' }), id: 'rw' };
let stW = ensureRecurring(normalizeState({ recurring: [recW] }), '2026-12-14');
eq('récurrente : posée avec son pour', stW.tasks[0].why, 'souffler');
stW = { ...stW, tasks: stW.tasks.map((t) => ({ ...t, done: true })) };
stW = ensureRecurring(ensureRecurring(stW, '2026-12-15'), '2026-12-16');
stW = setTaskWhy(stW, stW.tasks[1].id, 'pour partir l’esprit tranquille');
eq('récurrente : modèle et occurrences à venir', [stW.recurring[0].why, ...stW.tasks.map((t) => t.why)], [
  'partir l’esprit tranquille',
  'souffler',
  'partir l’esprit tranquille',
  'partir l’esprit tranquille',
]);
eq('pour effacé partout', setTaskWhy(stW, stW.tasks[2].id, ' ').recurring[0].why, null);
eq('tâche simple : les autres ne bougent pas', setTaskWhy(normalizeState({ tasks: [{ id: 'a' }, { id: 'b' }] }), 'a', 'souffler').tasks, [
  { id: 'a', why: 'souffler' },
  { id: 'b' },
]);
eq('objectif avec pour', goalAsTask({ id: 1, text: 'x', why: 'souffler' }, '2026-12-14').why, 'souffler');
eq('reportée : question', [staleQuestion({ postponed: 2 }), staleQuestion({ postponed: 3, why: 'souffler' })], [
  'Reportée 2 fois. Qu’est-ce que ça t’apporterait ?',
  'Reportée 3 fois. Ça compte toujours pour toi ?',
]);
eq('idée : garde le pour', [ideaText({ text: 'FIRE', why: 'être libre' }), ideaText({ text: 'FIRE' })], ['FIRE, pour être libre', 'FIRE']);

if (errors.length) {
  console.error(`✗ ${errors.length} erreur(s)\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log('✓ Aujourd’hui : saisie, bascule taff/perso, boss, objectifs OK');
