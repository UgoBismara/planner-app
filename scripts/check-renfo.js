// Vérifie le programme Renfo avant de le livrer : des exercices complets avec leur dessin,
// des dessins qui tiennent dans le cadre, et un changement d'étape qui remplace proprement
// la séance dans Aujourd'hui.
// Usage : npm run check:renfo
import {
  EXERCISES,
  STAGES,
  currentStage,
  isRenfoRecurring,
  stepText,
  withRenfoStage,
} from '../src/data/renfoPlan.js';
import { FIGURES, SEGMENT_LENGTHS, bodySegments, figureTop } from '../src/components/Renfo/renfoFigures.js';
import { ensureRecurring, normalizeState } from '../src/data/today.js';

const errors = [];
const fail = (where, message) => errors.push(`${where} : ${message}`);

// ── Exercices et dessins ──
for (const [id, ex] of Object.entries(EXERCISES)) {
  for (const f of ['name', 'dose', 'how', 'cue']) if (!ex[f]?.trim()) fail(id, `${f} vide`);
  if (!/^[\w-]{11}$/.test(ex.video?.id ?? '')) fail(id, 'identifiant de vidéo YouTube invalide');
  if (!ex.video?.by) fail(id, 'chaîne de la vidéo manquante');
  const fig = FIGURES[id];
  if (!fig) {
    fail(id, 'pas de dessin');
    continue;
  }
  for (const [name, pose] of [['pose', fig.p], ['départ', fig.g]]) {
    if (!pose) continue;
    for (const s of bodySegments(pose)) {
      for (const [x, y] of [s.a, s.b]) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) fail(id, `${name} : point invalide`);
        else if (x < 0 || x > 260 || y < 0 || y > 140) fail(id, `${name} : point hors du cadre (${x.toFixed(0)}, ${y.toFixed(0)})`);
      }
    }
    // Les membres gardent leur longueur (bras et jambes pas étirés)
    const segs = bodySegments(pose);
    const len = (s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const near = (v, l) => Math.abs(v - l) < 0.5;
    if (!near(len(segs[6]), SEGMENT_LENGTHS.th)) fail(id, `${name} : cuisse de ${len(segs[6]).toFixed(1)}`);
    if (!near(len(segs[9]), SEGMENT_LENGTHS.ua)) fail(id, `${name} : bras de ${len(segs[9]).toFixed(1)}`);
    const trunk = len(segs[5]);
    if (trunk < 30 || trunk > 40) fail(id, `${name} : tronc de ${trunk.toFixed(1)}`);
  }
  const top = figureTop(fig);
  if (!(top >= 0 && top < 120)) fail(id, `haut du dessin incohérent (${top})`);
}
for (const id of Object.keys(FIGURES)) if (!EXERCISES[id]) fail(id, 'dessin sans exercice');

// ── Étapes ──
STAGES.forEach((s, i) => {
  if (s.id !== i + 1) fail(`étape ${s.id}`, 'numéros pas dans l’ordre');
  for (const id of s.exercises) if (!EXERCISES[id]) fail(`étape ${s.id}`, `exercice inconnu « ${id} »`);
  if (!s.tasks.some((t) => t.role === 'main')) fail(`étape ${s.id}`, 'pas de séance principale');
  for (const t of s.tasks) {
    if (!t.days.length || t.days.some((d) => d < 0 || d > 6)) fail(`étape ${s.id}`, `jours invalides pour « ${t.text} »`);
    for (const e of t.steps) {
      const id = Array.isArray(e) ? e[0] : e;
      if (!EXERCISES[id]) fail(`étape ${s.id}`, `étape de tâche inconnue « ${id} »`);
      else if (!s.exercises.includes(id)) fail(`étape ${s.id}`, `« ${id} » dans la tâche mais pas dans la page`);
      else if (stepText(e).length > 70) fail(`étape ${s.id}`, `étape de tâche trop longue : ${stepText(e)}`);
    }
  }
});

// ── Changement d'étape dans Aujourd'hui ──
const MONDAY = '2026-12-14';
const TUESDAY = '2026-12-15';
const legacy = {
  id: 'rec_legacy',
  text: 'Renfo ischio et abdos · étape 1',
  area: 'perso',
  priority: 'should',
  days: [0, 1, 2, 3, 4, 5, 6],
  steps: [{ id: 's1', text: 'Talon dans le sol · 5 × 10 s', done: false }],
  why: 'me sentir solide',
};
const other = { id: 'rec_other', text: 'Mettre à jour JIRA', area: 'taff', priority: 'should', days: [0, 1, 2, 3, 4], steps: [] };
const base = normalizeState({
  recurring: [other, legacy],
  recurringGen: { [MONDAY]: ['rec_other', 'rec_legacy'] },
  tasks: [
    { id: 'task_rec_legacy_2026-12-13', text: legacy.text, date: '2026-12-13', done: true, recurringId: 'rec_legacy' },
    { id: 'task_rec_legacy_2026-12-14', text: legacy.text, date: MONDAY, done: false, recurringId: 'rec_legacy' },
    { id: 'task_rec_other_2026-12-14', text: other.text, date: MONDAY, done: false, recurringId: 'rec_other' },
    { id: 'libre', text: 'Rasage', date: MONDAY, done: false },
  ],
});

const expect = (cond, message) => {
  if (!cond) fail('changement d’étape', message);
};

expect(currentStage(base) === 1, 'la récurrente posée à la main doit compter comme étape 1');
expect(currentStage({}) === null, 'sans séance, pas d’étape en cours');

const s2 = withRenfoStage(base, 2, MONDAY);
const renfo2 = s2.recurring.filter(isRenfoRecurring);
expect(currentStage(s2) === 2, 'après passage, étape 2 en cours');
expect(renfo2.length === 2, `étape 2 : 2 récurrentes attendues, ${renfo2.length} trouvées`);
expect(s2.recurring.some((r) => r.id === 'rec_other'), 'une récurrente hors programme a disparu');
const main2 = renfo2.find((r) => r.renfo === 'main');
expect(main2?.why === 'me sentir solide' && main2?.priority === 'should', 'le pourquoi et la catégorie de la séance ne sont pas gardés');
expect(main2?.steps.length === STAGES[1].tasks[0].steps.length, 'étapes de la séance 2 manquantes');
expect(!s2.tasks.some((t) => t.id === 'task_rec_legacy_2026-12-14'), 'la séance pas faite de l’étape 1 est restée');
expect(s2.tasks.find((t) => t.id === 'task_rec_legacy_2026-12-13')?.recurringId === null, 'la séance faite doit rester, détachée');
expect(s2.tasks.some((t) => t.id === 'libre') && s2.tasks.some((t) => t.id === 'task_rec_other_2026-12-14'), 'des tâches hors programme ont disparu');

// Séance manquée un jour passé : elle reste pour l'historique, liée (donc pas en retard)
const missed = { id: 'task_rec_legacy_2026-12-12', text: legacy.text, date: '2026-12-12', done: false, recurringId: 'rec_legacy' };
const s2c = withRenfoStage(normalizeState({ ...base, tasks: [...base.tasks, missed] }), 2, MONDAY);
expect(s2c.tasks.find((t) => t.id === missed.id)?.recurringId === 'rec_legacy', 'la séance manquée d’un jour passé doit rester, liée');

// Une seule ligne de renfo par jour : lundi la séance, qui commence par l'Extender ;
// mardi l'Extender seul. Et l'Extender revient bien chaque jour de la semaine.
const monday = ensureRecurring(s2, MONDAY).tasks.filter((t) => t.date === MONDAY && renfo2.some((r) => r.id === t.recurringId));
expect(monday.length === 1 && monday[0].steps?.[0]?.text.startsWith('Extender'), 'lundi : la séance seule, Extender en premier exercice');
const tuesday = ensureRecurring(s2, TUESDAY).tasks.filter((t) => t.date === TUESDAY && renfo2.some((r) => r.id === t.recurringId));
expect(tuesday.length === 1 && tuesday[0].text.startsWith('Extender'), 'mardi : seul l’Extender attendu');
const extenderDays = new Set(renfo2.flatMap((r) => (r.renfo === 'extender' || r.steps.some((st) => st.text.startsWith('Extender')) ? r.days : [])));
expect(extenderDays.size === 7, `étape 2 : l’Extender doit revenir chaque jour, ${extenderDays.size} jours sur 7`);
for (const s of STAGES) {
  const perDay = [0, 1, 2, 3, 4, 5, 6].map((d) => s.tasks.filter((t) => t.days.includes(d)).length);
  if (perDay.some((n) => n > 1)) fail(`étape ${s.id}`, 'deux tâches de renfo le même jour');
}

// Séance du jour déjà faite : la nouvelle ne revient pas aujourd'hui
const doneToday = normalizeState({
  ...base,
  tasks: base.tasks.map((t) => (t.id === 'task_rec_legacy_2026-12-14' ? { ...t, done: true } : t)),
});
const s2b = withRenfoStage(doneToday, 2, MONDAY);
const again = ensureRecurring(s2b, MONDAY).tasks.filter(
  (t) => t.date === MONDAY && !t.done && s2b.recurring.some((r) => r.renfo === 'main' && r.id === t.recurringId),
);
expect(again.length === 0, 'séance faite aujourd’hui : la nouvelle ne doit pas revenir le même jour');

// Étape 3 puis entretien : l'Extender s'en va, une seule séance reste
const s3 = withRenfoStage(s2, 3, TUESDAY);
expect(s3.recurring.filter(isRenfoRecurring).length === 1 && currentStage(s3) === 3, 'étape 3 : une seule récurrente attendue');
const s4 = withRenfoStage(s3, 4, TUESDAY);
expect(currentStage(s4) === 4 && s4.recurring.filter(isRenfoRecurring)[0].days.join() === '2', 'entretien : une séance le mercredi');
expect(withRenfoStage(base, 99, MONDAY).recurring.length === base.recurring.length, 'étape inconnue : rien ne doit changer');

if (errors.length) {
  console.error(`✗ ${errors.length} problème(s) :\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(
  `✓ Renfo : ${Object.keys(EXERCISES).length} exercices dessinés, ${STAGES.length} étapes, changement d’étape vérifié`,
);
