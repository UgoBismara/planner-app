// Vérifie le programme de l'onglet Sport avant de le livrer : chaque jour de la saison a ses
// séances, les courses tombent le bon jour, les exercices sont tous expliqués et dessinés,
// l'ultimate est bien lu dans le calendrier et les coches comptent pour les quêtes.
// Usage : npm run check:sport (ajouter -- --list pour afficher le programme)
import { parseDateKey, shiftDateKey } from '../src/data/quests.js';
import {
  CORE_LIST,
  EXERCISES,
  IMPORTANCE,
  LEVELS,
  PHASES,
  QUEST_OF_KIND,
  RACES,
  RENFO_LIST,
  RENFO_SHORT_LIST,
  SPORT_END,
  SPORT_START,
  TERMS,
  WEEK_COUNT,
  isUltimateEvent,
  nextRace,
  planDay,
  planWeek,
  sessionExercises,
  weekInfo,
  sportDoneDays,
  ultimateOn,
  weekIndexOf,
  withPlanDone,
  withQuestCounts,
  withRecurringDone,
  withMove,
  withWeekEventDone,
  withoutMoves,
} from '../src/data/sportPlan.js';
import { FIGURES } from '../src/components/Sport/sportFigures.js';
import { SEGMENT_LENGTHS, bodySegments, figureTop } from '../src/components/Renfo/renfoFigures.js';

const errors = [];
const fail = (where, message) => errors.push(`${where} : ${message}`);
const list = process.argv.includes('--list');

// ── Les jours de la saison ──
if (parseDateKey(SPORT_START).getDay() !== 1) fail(SPORT_START, 'le programme ne commence pas un lundi');
if (WEEK_COUNT !== 27) fail('programme', `${WEEK_COUNT} semaines au lieu de 27`);
// Le vélo trip : environ 2 500 km du 14 juin au 4 juillet
let tripKm = 0;
for (let key = '2027-06-14'; key <= '2027-07-04'; key = shiftDateKey(key, 1)) {
  for (const s of planDay(key)?.sessions ?? []) {
    const km = /^Vélo trip/.test(s.title) ? Number(/^(\d+) km/.exec(s.detail)?.[1]) : 0;
    if (/^Vélo trip/.test(s.title) && !(km > 0)) fail(key, 'étape sans distance');
    tripKm += km || 0;
  }
}
if (tripKm !== 2500) fail('vélo trip', `${tripKm} km au lieu de 2 500`);
const covered = new Set();
PHASES.forEach((p, i) => {
  if (i > 0 && p.from !== PHASES[i - 1].to + 1) fail(p.id, 'phase pas collée à la précédente');
  for (let w = p.from; w <= p.to; w += 1) covered.add(w);
});
for (let w = 1; w <= WEEK_COUNT; w += 1) if (!covered.has(w)) fail(`S${w}`, 'hors de toute phase');

const counts = {};
let checkable = 0;
for (let key = SPORT_START; key <= SPORT_END; key = shiftDateKey(key, 1)) {
  const day = planDay(key);
  if (!day) {
    fail(key, 'pas de programme ce jour-là');
    continue;
  }
  const weekday = (parseDateKey(key).getDay() + 6) % 7;
  const ids = new Set();
  for (const s of day.sessions) {
    if (ids.has(s.id)) fail(key, `deux séances avec le même identifiant « ${s.id} »`);
    ids.add(s.id);
    if (!s.title.trim()) fail(key, 'séance sans titre');
    if (s.checkable && !s.detail.trim()) fail(key, `« ${s.title} » sans détail`);
    if (/^(Ultimate|Tournoi|Entra[iî]nement)/i.test(s.title)) fail(key, `l’ultimate « ${s.title} » doit venir du calendrier`);
    if (s.kind === 'swim' && /^Natation [AB]/.test(s.title) && !s.swim) fail(key, 'séance de natation introuvable');
    if (s.swim && s.swim.date !== key) fail(key, 'séance de natation d’un autre jour');
    if (s.swim && weekday !== (s.swim.slot === 'A' ? 1 : 4)) fail(key, `natation ${s.swim.slot} pas le bon jour`);
    if (s.kind === 'renfo' || s.kind === 'core') {
      const exs = sessionExercises(s);
      if (exs.length === 0) fail(key, `« ${s.title} » sans exercices`);
      exs.forEach((ex) => !ex.name && fail(key, 'exercice inconnu'));
    }
    if (s.kind === 'race' && !RACES.some((r) => r.date === key)) fail(key, `course « ${s.title} » absente du calendrier des courses`);
    if (s.checkable) checkable += 1;
    counts[s.kind] = (counts[s.kind] ?? 0) + 1;
  }
  if (list) {
    const line = day.sessions.map((s) => `${{ key: '!', bonus: '+' }[s.level] ?? ''}${s.title}`).join(' · ') || '—';
    console.log(`${key} S${day.week + 1}${day.ult ? ` [ultimate : ${day.ult}]` : ''} ${line}`);
  }
}
if (planDay(shiftDateKey(SPORT_START, -1)) || planDay(shiftDateKey(SPORT_END, 1))) fail('programme', 'un jour hors saison a des séances');

// Les courses du printemps sont dans le programme, le jour J
RACES.filter((r) => r.date <= SPORT_END).forEach((r) => {
  const day = planDay(r.date);
  if (!day?.sessions.some((s) => s.kind === 'race')) fail(r.date, `${r.name} absente du programme`);
});
if (nextRace('2027-02-13')?.date !== '2027-02-13') fail('nextRace', 'la course du jour doit compter');
if (nextRace('2026-12-29')?.days !== 46) fail('nextRace', 'compte des jours faux');

// Le Nordic progresse en janvier puis reste à 3 × 6
const nordicOf = (key) => sessionExercises(planDay(key).sessions.find((s) => s.kind === 'renfo')).find((e) => e.id === 'nordic').dose;
[['2027-01-01', '2 × 4'], ['2027-01-08', '2 × 5'], ['2027-01-15', '3 × 5'], ['2027-01-22', '3 × 6'], ['2027-03-19', '3 × 6']].forEach(
  ([key, dose]) => nordicOf(key) !== dose && fail(key, `Nordic ${nordicOf(key)} au lieu de ${dose}`),
);
if (weekIndexOf('2026-12-28') !== 0 || weekIndexOf('2027-01-03') !== 0 || weekIndexOf('2027-01-04') !== 1) fail('weekIndexOf', 'semaine fausse');

// ── L'importance des séances ──
// Clé : l'ultimate, la vitesse du mercredi, le renfo, la natation A du mardi, les courses, et
// au printemps les sorties longues du bloc trail, l'eau libre et la répétition du vélo trip
const keyCounts = Array(WEEK_COUNT).fill(0);
for (let key = SPORT_START; key <= SPORT_END; key = shiftDateKey(key, 1)) {
  const day = planDay(key);
  const weekday = (parseDateKey(key).getDay() + 6) % 7;
  for (const s of day.sessions) {
    if (!LEVELS.includes(s.level)) fail(key, `« ${s.title} » sans niveau d’importance`);
    if (s.bonus !== (s.level === 'bonus')) fail(key, `« ${s.title} » : bonus et niveau ne collent pas`);
    if (!s.checkable && s.level === 'key') fail(key, `« ${s.title} » clé sans rien à cocher`);
    const mustKey = s.kind === 'race' || s.kind === 'renfo' || s.swim?.slot === 'A' || /^Eau libre/.test(s.title);
    if (mustKey && s.level !== 'key') fail(key, `« ${s.title} » devrait être clé`);
    if (s.swim?.slot === 'B' && s.level === 'key') fail(key, 'la natation du vendredi n’est pas clé');
    if (['core', 'rest', 'free'].includes(s.kind) && s.level === 'key') fail(key, `« ${s.title} » ne devrait pas être clé`);
    if (s.level === 'key') keyCounts[day.week] += 1;
    // Le mercredi des semaines sans course ni tournoi : la séance de vitesse, clé
    const k = weekInfo(day.week).k;
    if (weekday === 2 && (!k || k === 'l') && s.kind === 'run' && s.level !== 'key') fail(key, `la séance du mercredi « ${s.title} » devrait être clé`);
  }
}
// Hors vélo trip, 2 à 5 séances clés par semaine (l'ultimate en plus) : assez pour tenir la
// semaine, pas tant que tout devient clé. Une semaine de tournoi peut n'en avoir qu'une : le
// tournoi est la clé.
keyCounts.slice(0, 24).forEach((n, i) => (n < (weekInfo(i).k === 't' ? 1 : 2) || n > 5) && fail(`S${i + 1}`, `${n} séances clés`));
const levelOf = (key, kind) => planDay(key).sessions.find((s) => s.kind === kind)?.level;
[
  ['2027-03-28', 'run', 'key', 'la sortie de 2 h 45 du bloc trail'],
  ['2027-01-10', 'run', 'base', 'la sortie longue de janvier'],
  ['2027-01-09', 'bike', 'base', 'le vélo du samedi'],
  ['2027-05-01', 'bike', 'key', 'la répétition du vélo trip'],
  ['2027-01-05', 'core', 'base', 'le gainage'],
  ['2027-03-31', 'run', 'base', 'l’activation avant un tournoi'],
  ['2027-01-06', 'run', 'key', 'les 30/30 du mercredi'],
].forEach(([key, kind, level, what]) => levelOf(key, kind) !== level && fail(key, `${what} : ${levelOf(key, kind)} au lieu de ${level}`));
if (IMPORTANCE.map((l) => l.id).join() !== LEVELS.join() || IMPORTANCE.some((l) => !l.text.trim())) fail('importance', 'explication incomplète');

// ── Exercices et dessins ──
for (const [id, ex] of Object.entries(EXERCISES)) {
  for (const f of ['name', 'how', 'cue']) if (!ex[f]?.trim()) fail(id, `${f} vide`);
  const fig = FIGURES[id];
  if (!fig) {
    fail(id, 'pas de dessin');
    continue;
  }
  for (const [name, pose] of [['pose', fig.p], ['départ', fig.g]]) {
    if (!pose) continue;
    const segs = bodySegments(pose);
    for (const s of segs) {
      for (const [x, y] of [s.a, s.b]) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) fail(id, `${name} : point invalide`);
        else if (x < 0 || x > 260 || y < 0 || y > 140) fail(id, `${name} : point hors du cadre (${x.toFixed(0)}, ${y.toFixed(0)})`);
      }
    }
    const len = (s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const near = (v, l) => Math.abs(v - l) < 0.5;
    if (!near(len(segs[6]), SEGMENT_LENGTHS.th)) fail(id, `${name} : cuisse de ${len(segs[6]).toFixed(1)}`);
    if (!near(len(segs[7]), SEGMENT_LENGTHS.sh)) fail(id, `${name} : tibia de ${len(segs[7]).toFixed(1)}`);
    if (!near(len(segs[9]), SEGMENT_LENGTHS.ua)) fail(id, `${name} : bras de ${len(segs[9]).toFixed(1)}`);
    const trunk = len(segs[5]);
    if (trunk < 30 || trunk > 40) fail(id, `${name} : tronc de ${trunk.toFixed(1)}`);
  }
  const top = figureTop(fig);
  if (!(top >= 0 && top < 120)) fail(id, `haut du dessin incohérent (${top})`);
}
for (const id of Object.keys(FIGURES)) if (!EXERCISES[id]) fail(id, 'dessin sans exercice');
for (const [id] of [...RENFO_LIST, ...RENFO_SHORT_LIST, ...CORE_LIST]) if (!EXERCISES[id]) fail(id, 'exercice de séance inconnu');
// Les mots des séances : chacun sert au moins une fois
const usedTerms = new Set();
for (let key = SPORT_START; key <= SPORT_END; key = shiftDateKey(key, 1)) {
  planDay(key).sessions.forEach((s) => TERMS.forEach((t) => t.match.test(`${s.title} ${s.detail}`) && usedTerms.add(t.id)));
}
TERMS.forEach((t) => !usedTerms.has(t.id) && fail(t.id, 'mot jamais utilisé dans les séances'));

// ── Ultimate lu dans le calendrier ──
const monday = parseDateKey('2027-01-04');
const sunday13 = parseDateKey('2027-03-28'); // dimanche de la semaine 2027_12
const mixte = { id: 'recur_mixte', title: 'Entrainement mixte', days: [0], time: '19:00', endTime: '21:00', startDate: '2026-09-13', questIds: ['plan_ultimate'] };
const ended = { id: 'recur_open', title: 'Entraînement open', days: [3], time: '20:00', startDate: '2026-09-13', endDate: '2026-11-17' };
const cal = { recurring: [mixte, ended], exceptions: [], overrides: {}, recurringDone: [] };
let u = ultimateOn(monday, '2027-01-03', cal);
if (u.length !== 1 || u[0].hours !== '19:00 – 21:00') fail('ultimate', 'mixte du lundi absent');
if (ultimateOn(parseDateKey('2027-01-07'), '2027-01-06', cal).length) fail('ultimate', 'récurrent terminé encore lu');
const occ = u[0].source.key;
if (ultimateOn(monday, '2027-01-03', { ...cal, exceptions: [occ] }).length) fail('ultimate', 'occurrence supprimée encore lue');
if (!ultimateOn(monday, '2027-01-03', { ...cal, recurringDone: [occ] })[0]?.done) fail('ultimate', 'coche de la Semaine pas lue');
u = ultimateOn(monday, '2027-01-03', { ...cal, overrides: { [occ]: { title: 'Sélection mixte' } } });
if (u[0]?.title !== 'Sélection mixte') fail('ultimate', 'titre modifié pas lu');
// Tournoi de deux jours, posé le samedi dans la semaine
const tournoi = { id: 'ev1', title: 'Mixte aller', allDay: true, endDayOffset: 1, done: true };
const weekData = [[], [], [], [], [], [tournoi, { id: 'ev2', title: 'Laser Game Open 1' }], []];
const sat = ultimateOn(parseDateKey('2027-03-27'), '2027-03-26', { ...cal, recurring: [], weekData });
const sun = ultimateOn(sunday13, '2027-03-27', { ...cal, recurring: [], weekData });
if (sat.length !== 1 || !sat[0].done) fail('tournoi', 'tournoi du samedi absent, ou laser game pris pour de l’ultimate');
if (sun.length !== 1 || sun[0].source.day !== 5 || !sun[0].title.endsWith('2e jour')) fail('tournoi', '2e jour du tournoi absent');
if (u.some((x) => x.level !== 'key')) fail('ultimate', 'l’ultimate doit être clé');
if (isUltimateEvent({ title: 'Impro' }) || !isUltimateEvent({ title: 'Hat de Noël' })) fail('ultimate', 'détection des titres');

// ── Coches ──
let store = withPlanDone({ done: {} }, '2027-01-05:run', true);
if (!store.done['2027-01-05:run']) fail('coche', 'séance pas cochée');
store = withPlanDone(store, '2027-01-05:run', false);
if ('2027-01-05:run' in store.done) fail('coche', 'séance pas décochée');
if (withRecurringDone(['a'], 'a', true).length !== 1 || withRecurringDone(['a'], 'a', false).length) fail('coche', 'récurrent');
const wd = withWeekEventDone(weekData, 5, 'ev1', false);
if (wd[5][0].done !== false || wd[5][1].done !== undefined || weekData[5][0].done !== true) fail('coche', 'événement de la semaine');
const quests = [{ id: 'plan_run', type: 'weekly', perWeek: 1 }, { id: 'plan_core', type: 'habit' }];
let log = withQuestCounts({}, quests, [QUEST_OF_KIND.run], '2027-01-06', true);
if (log['2027-01-04']?.counts.plan_run !== 1 || log['2027-01-04'].targets.plan_run !== 1) fail('quête', 'course pas comptée dans sa semaine');
log = withQuestCounts(log, quests, ['plan_run'], '2027-01-06', false);
log = withQuestCounts(log, quests, ['plan_run'], '2027-01-06', false);
if (log['2027-01-04'].counts.plan_run !== 0) fail('quête', 'compte négatif');
if (Object.keys(withQuestCounts({}, quests, ['plan_core', 'inconnue'], '2027-01-06', true)).length) fail('quête', 'quête non hebdo comptée');

// ── Séances déplacées ──
// Semaine 2 (4-10 janv.) : le seuil du mercredi passe au jeudi (repos), la natation B du
// vendredi au samedi ; un déplacement vers une autre semaine est ignoré
const w2 = '2027-01-04';
const ids = (day) => day.sessions.map((s) => s.id);
let moved = withMove({ done: { '2027-01-06:run': true } }, '2027-01-06:run', '2027-01-06', '2027-01-07');
moved = withMove(moved, '2027-01-08:swim', '2027-01-08', '2027-01-09');
moved = withMove(moved, '2027-01-10:run', '2027-01-10', '2027-01-12');
let wk = planWeek(w2, moved);
if (ids(wk[2]).includes('2027-01-06:run') || !ids(wk[3]).includes('2027-01-06:run')) fail('déplacement', 'le seuil n’est pas passé au jeudi');
if (wk[3].sessions.some((s) => s.kind === 'rest')) fail('déplacement', 'le repos du jeudi reste affiché à côté d’une séance');
if (wk[3].sessions.find((s) => s.id === '2027-01-06:run')?.movedFrom !== '2027-01-06') fail('déplacement', 'jour prévu perdu');
if (wk[3].sessions.find((s) => s.id === '2027-01-06:run')?.day !== '2027-01-07') fail('déplacement', 'jour affiché faux');
if (wk[2].sessions.length !== 0) fail('déplacement', 'le mercredi vidé garde quelque chose');
if (!ids(wk[5]).includes('2027-01-08:swim') || ids(wk[5]).indexOf('2027-01-08:swim') < ids(wk[5]).indexOf('2027-01-09:bike')) fail('déplacement', 'la natation arrive après la séance du jour');
if (!ids(wk[6]).includes('2027-01-10:run')) fail('déplacement', 'un déplacement vers une autre semaine doit être ignoré');
if (!moved.done['2027-01-06:run']) fail('déplacement', 'la coche est perdue');
const total = (w) => w.reduce((n, d) => n + d.sessions.filter((s) => s.checkable).length, 0);
if (total(wk) !== total(planWeek(w2, { done: {} }))) fail('déplacement', 'des séances disparaissent ou se doublent');
moved = withMove(moved, '2027-01-06:run', '2027-01-06', '2027-01-06');
if ('2027-01-06:run' in moved.moves) fail('déplacement', 'revenir au jour prévu doit effacer le déplacement');
moved = withoutMoves(moved, ['2027-01-08:swim', '2027-01-10:run']);
if (Object.keys(moved.moves).length) fail('déplacement', '« Comme prévu » n’efface pas tout');
wk = planWeek(w2, undefined);
if (total(wk) === 0 || wk[3].sessions[0]?.kind !== 'rest') fail('déplacement', 'semaine sans déplacements fausse');

// Jours cochés, pour « Jours précédents » d'Aujourd'hui : le jour affiché, du plus récent au plus ancien
const doneStore = withMove(
  { done: { '2026-12-29:run': true, '2027-01-06:run': true, '1999-01-01:run': true, '2027-01-02:inconnu': true, '2026-12-30:run': false } },
  '2027-01-06:run',
  '2027-01-06',
  '2027-01-07',
);
const doneDays = sportDoneDays(doneStore).join(',');
if (doneDays !== '2027-01-07,2026-12-29') fail('jours cochés', `attendu 2027-01-07,2026-12-29, obtenu ${doneDays}`);
if (sportDoneDays(undefined).length || sportDoneDays({ done: {} }).length) fail('jours cochés', 'rien de coché doit donner une liste vide');

if (errors.length) {
  console.error(`✗ ${errors.length} problème(s) :\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(
  `✓ Sport : ${WEEK_COUNT} semaines (${SPORT_START} → ${SPORT_END}), ${checkable} séances à cocher ` +
    `(${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(', ')}), ${Object.keys(EXERCISES).length} exercices dessinés, importance (${keyCounts.slice(0, 24).reduce((a, b) => a + b, 0)} séances clés), ultimate, coches, déplacements et jours cochés vérifiés`,
);
