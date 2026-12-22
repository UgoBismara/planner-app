// Onglet « Renfo » : renforcement au poids du corps après la blessure à l'ischio (ski,
// décembre 2026), avec des abdos. Trois étapes à critères, puis un entretien une fois
// l'ultimate repris. Chaque étape a sa tâche récurrente dans Aujourd'hui : on coche là où
// on coche déjà, cet onglet sert à voir les exercices et à changer d'étape.
// Logique pure (pas de React) : npm run check:renfo.

import { ALL_DAYS, isMissedRecurring, makeRecurring, makeStep, normalizeState, unlinkRecurring } from './today.js';

// video : identifiant YouTube, chaîne, en anglais ou non. Les quatre d'Aspetar (hôpital
// de médecine du sport du Qatar) viennent de sa série sur le protocole ischio.
export const EXERCISES = {
  talon: {
    name: 'Talon dans le sol',
    dose: '5 × 10 s',
    how: 'Sur le dos, genou plié. Tu appuies le talon dans le sol comme pour le ramener vers la fesse, sans bouger.',
    cue: '30 à 50 % de ta force au début, puis plus fort ; genou un peu plus tendu de jour en jour.',
    video: { id: 'SKKxhCgQ7hM', by: 'Aspetar', en: true },
  },
  pont: {
    name: 'Pont fessier',
    dose: '3 × 10, en tenant 2 s en haut',
    step: '3 × 10',
    how: 'Sur le dos, genoux pliés. Tu montes les hanches jusqu’à aligner épaules, hanches et genoux.',
    cue: 'Tu pousses dans les talons et tu serres les fessiers en haut.',
    video: { id: 'Lgw-A8iz3mw', by: 'KOSS Sport' },
  },
  deadbug: {
    name: 'Dead bug',
    dose: '3 × 8 par côté',
    how: 'Bras vers le plafond, genoux au-dessus des hanches. Tu allonges un bras et la jambe opposée sans toucher le sol, puis tu changes.',
    cue: 'Le bas du dos reste collé au sol.',
    video: { id: 'zJMNbNYYrsY', by: 'ActionSportPhysio' },
  },
  planche: {
    name: 'Planche',
    dose: '3 × 20 à 30 s',
    how: 'Sur les avant-bras et la pointe des pieds, le corps droit de la tête aux talons.',
    cue: 'Ni les fesses en l’air, ni le ventre qui tombe.',
    video: { id: '7xrcsVTzG5E', by: 'PMAx Performance' },
  },
  latGenoux: {
    name: 'Gainage latéral sur les genoux',
    dose: '3 × 20 s par côté',
    how: 'Sur le côté, coude sous l’épaule, genoux pliés. Tu soulèves les hanches pour aligner genoux, hanches et épaules.',
    cue: 'Les hanches restent bien en avant.',
    video: { id: 'hz00PzRgxNc', by: 'KOSS Sport' },
  },
  extender: {
    name: 'Extender',
    dose: '3 × 12, tous les jours si ça va',
    step: '3 × 12',
    how: 'Sur le dos, tu tiens la cuisse vers le plafond avec les mains, puis tu tends lentement le genou jusqu’à un étirement léger.',
    cue: 'Lentement, et tu t’arrêtes avant la douleur.',
    video: { id: 'IVkDq1Kq8RM', by: 'Aspetar', en: true },
  },
  diver: {
    name: 'Diver',
    dose: '3 × 6',
    how: 'Debout sur la jambe blessée, genou un peu fléchi. Tu bascules le buste en avant, bras tendus devant, pendant que l’autre jambe part en arrière.',
    cue: 'Le dos reste droit, comme un plongeon au ralenti.',
    video: { id: 'OIVuHfS9okw', by: 'Aspetar', en: true },
  },
  glider: {
    name: 'Glider',
    dose: '3 × 4 à 6',
    how: 'Les mains sur un dossier de chaise, jambe blessée devant, poids sur son talon. L’autre jambe glisse en arrière sur une chaussette, sur du parquet.',
    cue: 'Tu reviens en tirant avec les bras, pas avec la jambe blessée.',
    video: { id: 'UU8pRuYL4b4', by: 'Aspetar', en: true },
  },
  pont1j: {
    name: 'Pont pieds éloignés, puis sur une jambe',
    dose: '3 × 10',
    how: 'Comme le pont, avec les talons plus loin des fesses. Ensuite, une jambe tendue en l’air.',
    cue: 'Plus les pieds sont loin, plus l’ischio travaille.',
    video: { id: 'Afaq5GTryV0', by: 'KOSS Sport' },
  },
  birddog: {
    name: 'Bird dog',
    dose: '3 × 8 par côté',
    how: 'À quatre pattes, tu tends un bras devant et la jambe opposée derrière, 2 s, puis tu changes.',
    cue: 'Le dos reste plat comme un plateau.',
    video: { id: 'B8rgddgiXEw', by: 'Kiné Sport Prévention' },
  },
  lateral: {
    name: 'Gainage latéral',
    dose: '3 × 30 s par côté',
    how: 'Comme sur les genoux, mais en appui sur les pieds, le corps droit des chevilles à la tête.',
    cue: 'Le bras du dessus vers le plafond aide à rester bien de profil.',
    video: { id: '4UazVDti17U', by: 'EPS La Tour' },
  },
  touches: {
    name: 'Planche, touches d’épaule',
    dose: '3 × 10 par côté',
    how: 'En planche sur les mains, tu viens toucher l’épaule opposée avec une main, puis avec l’autre.',
    cue: 'Pieds écartés, bassin immobile.',
    video: { id: 'ew6aD7hEfK8', by: 'FitSquad' },
  },
  nordic: {
    name: 'Nordic assisté',
    dose: '3 × 4 à 6',
    how: 'À genoux sur un coussin, chevilles coincées sous le canapé. Tu descends lentement le buste gainé vers l’avant, puis tu te rattrapes avec les mains.',
    cue: 'Pas plus de 2 fois par semaine. Grosses courbatures au début : c’est normal.',
    video: { id: 'KX8t9XQ4Pew', by: 'iMpuls' },
  },
  legcurl: {
    name: 'Leg curl glissé',
    dose: '3 × 6 à 8',
    how: 'En pont, talons sur des chaussettes. Tu fais glisser les pieds lentement vers l’avant, hanches en l’air, puis tu reviens. Ensuite sur une jambe.',
    cue: 'L’aller lent compte le plus ; si le retour est trop dur, tu reposes les fesses pour revenir.',
    video: { id: 'hWYIuLf9BIY', by: 'Katie Hunt', en: true },
  },
  pontCanape: {
    name: 'Pont sur une jambe, pied sur le canapé',
    dose: '3 × 10 à 12',
    how: 'Épaules au sol, talon sur le bord du canapé, l’autre jambe en l’air. Tu montes les hanches.',
    cue: 'En haut, épaules, hanches et genou forment une ligne.',
    video: { id: '8WKZ1roiU5I', by: 'Mobility Doc', en: true },
  },
  diverGlider: {
    name: 'Diver et Glider, plus amples',
    dose: '3 × 6',
    how: 'Les mêmes qu’à l’étape 2, en allant plus loin et un peu plus vite.',
    cue: 'Toujours sans appréhension.',
    video: { id: 'Fzex_zG1JtA', by: 'Aspetar', en: true },
  },
  hollow: {
    name: 'Hollow hold',
    dose: '3 × 20 à 30 s',
    how: 'Sur le dos, bras au-dessus de la tête. Tu décolles épaules et jambes du sol, le corps en banane.',
    cue: 'Le bas du dos reste au sol ; si ça creuse, tu montes les jambes plus haut.',
    video: { id: 'HAfUt2Cco74', by: 'Zack Henderson', en: true },
  },
  lateralJambe: {
    name: 'Gainage latéral, jambe levée',
    dose: '3 × 20 s par côté',
    how: 'En gainage latéral sur les pieds, tu montes la jambe du dessus et tu la tiens.',
    cue: 'Le bassin ne descend pas quand la jambe monte.',
    video: { id: 'gfCuZzdoC7g', by: 'KOSS Sport' },
  },
};

export const videoUrl = (ex) => `https://www.youtube.com/watch?v=${ex.video.id}`;

// Lundi, mercredi, vendredi (0 = lundi, comme dans Aujourd'hui)
const THREE_A_WEEK = [0, 2, 4];
const OTHER_DAYS = ALL_DAYS.filter((d) => !THREE_A_WEEK.includes(d));
const WEDNESDAY = [2];

export const RENFO_WHY = 'rejouer à l’ultimate sans rechuter';

// tasks : les tâches récurrentes de l'étape dans Aujourd'hui. role 'main' : la séance ;
// steps : exercices cochables (id, ou [id, dosage propre à l'étape]).
export const STAGES = [
  {
    id: 1,
    short: 'Étape 1',
    title: 'Réveiller la zone',
    rhythm: 'Tous les jours, environ 10 min',
    exercises: ['talon', 'pont', 'deadbug', 'planche', 'latGenoux'],
    note: 'Marcher normalement, tant que la douleur le permet, aide aussi à cicatriser.',
    next: [
      'Tu marches sans douleur.',
      'Le pont et le talon dans le sol (genou presque tendu, à fond) ne font plus mal.',
    ],
    tasks: [
      {
        role: 'main',
        text: 'Renfo ischio et abdos · étape 1',
        days: ALL_DAYS,
        steps: ['talon', 'pont', 'deadbug', 'planche', 'latGenoux'],
      },
    ],
  },
  {
    id: 2,
    short: 'Étape 2',
    title: 'Recharger',
    rhythm: '3 fois par semaine, environ 25 min, en ouvrant par l’Extender ; les autres jours, l’Extender seul',
    intro:
      'L’Extender, le Diver et le Glider forment le protocole Askling : ils font travailler l’ischio en allongement. Dans les études, ils permettent de reprendre le sport plus vite qu’un renforcement classique.',
    exercises: ['extender', 'diver', 'glider', 'pont1j', 'birddog', 'lateral', 'touches'],
    note: 'Tu peux reprendre un footing léger dès que la marche rapide ne fait plus mal.',
    next: [
      'Tu fais 3 × 12 ponts sur une jambe sans douleur, à peu près comme avec l’autre jambe.',
      'Le Diver et le Glider ne te font plus d’appréhension.',
      'Tu cours 20 min sans douleur.',
    ],
    tasks: [
      {
        role: 'main',
        text: 'Renfo ischio et abdos · étape 2',
        days: THREE_A_WEEK,
        // L'Extender ouvre la séance ; les autres jours, il revient seul : une ligne par jour
        steps: ['extender', 'diver', 'glider', 'pont1j', 'birddog', 'lateral', 'touches'],
      },
      { role: 'extender', text: 'Extender · 3 × 12', days: OTHER_DAYS, priority: 'should', steps: [] },
    ],
  },
  {
    id: 3,
    short: 'Étape 3',
    title: 'Retrouver la force et la vitesse',
    rhythm: '3 fois par semaine',
    exercises: ['nordic', 'legcurl', 'pontCanape', 'diverGlider', 'hollow', 'lateralJambe'],
    running: true,
    next: [
      'Tu sprintes à fond, démarres et changes de direction sans douleur ni appréhension.',
      'Ta souplesse et ton pont sur une jambe sont proches de ceux de l’autre côté.',
    ],
    nextLabel: 'Tu peux reprendre l’ultimate quand…',
    tasks: [
      {
        role: 'main',
        text: 'Renfo ischio et abdos · étape 3',
        days: THREE_A_WEEK,
        steps: [
          ['nordic', '3 × 4 à 6, pas plus de 2 séances sur 3'],
          'legcurl',
          'pontCanape',
          'diverGlider',
          'hollow',
          'lateralJambe',
        ],
      },
    ],
  },
  {
    id: 4,
    short: 'Entretien',
    title: 'Rejouer sans rechuter',
    rhythm: '1 fois par semaine, une fois l’ultimate repris',
    exercises: ['nordic', 'diver'],
    note: 'Le risque de rechute est le plus fort dans les deux mois qui suivent la reprise. Le Nordic réduit d’environ moitié le risque de blessure aux ischios.',
    tasks: [{ role: 'main', text: 'Nordic + Diver · entretien', days: WEDNESDAY, steps: ['nordic', 'diver'] }],
  },
];

export const stageById = (id) => STAGES.find((s) => s.id === id) ?? null;

// Accélérations de l'étape 3 : un palier tous les 2 à 3 jours si rien ne tire
export const RUNNING_STEPS = [
  { label: 'Footing léger, 20 min', pct: 35, base: true },
  { label: 'Accélérations à 60 %', pct: 60 },
  { label: '70 %', pct: 70 },
  { label: '80 %', pct: 80 },
  { label: '90 %', pct: 90 },
  { label: 'Démarrages, changements de direction', pct: 100 },
];

export const RED_FLAGS = [
  'un « clac » entendu ou senti au moment de la blessure',
  'un gros bleu qui descend derrière la cuisse',
  'mal en position assise, sur l’os de la fesse',
  'du mal à plier le genou quand on résiste, ou à marcher',
  'des fourmillements dans la jambe',
];

// Texte d'une étape de tâche : « Pont fessier · 3 × 10 »
export const stepText = (entry) => {
  const [id, dose] = Array.isArray(entry) ? entry : [entry, null];
  const ex = EXERCISES[id];
  return `${ex.name} · ${dose ?? ex.step ?? ex.dose}`;
};

// ── Lien avec Aujourd'hui ─────────────────────────────────────────
// Une récurrente du programme porte renfo (rôle) et renfoStage. La toute première,
// posée à la main le 2026-12-14, n'a que son titre « Renfo ischio et abdos · étape 1 ».
const LEGACY = /^Renfo ischio/i;
export const isRenfoRecurring = (r) => Boolean(r?.renfo) || LEGACY.test(r?.text ?? '');
const roleOf = (r) => r.renfo ?? 'main';

export const renfoRecurring = (raw) => normalizeState(raw).recurring.filter(isRenfoRecurring);

// Étape en cours d'après Aujourd'hui, ou null s'il n'y a pas de séance
export const currentStage = (raw) => {
  const main = renfoRecurring(raw).find((r) => roleOf(r) === 'main');
  if (!main) return null;
  if (stageById(main.renfoStage)) return main.renfoStage;
  const n = Number(/étape\s*(\d)/i.exec(main.text)?.[1]);
  return stageById(n) ? n : 1;
};

// Remplace les récurrentes du programme par celles de l'étape `stageId`. Les occurrences
// pas encore faites de l'ancienne étape s'en vont (la nouvelle arrive dès aujourd'hui si
// c'est son jour) ; celles déjà faites restent, détachées. Si la séance du jour est déjà
// faite, celle de la nouvelle étape ne revient pas aujourd'hui. Le pourquoi et la
// catégorie choisis pour la séance sont gardés.
export function withRenfoStage(raw, stageId, todayKey) {
  const state = normalizeState(raw);
  const stage = stageById(stageId);
  if (!stage) return state;
  const old = state.recurring.filter(isRenfoRecurring);
  const oldIds = old.map((r) => r.id);
  const oldMain = old.find((r) => roleOf(r) === 'main');

  const created = stage.tasks.map((t) => {
    const main = t.role === 'main';
    return {
      ...makeRecurring({
        text: t.text,
        area: 'perso',
        priority: main ? oldMain?.priority ?? 'must' : t.priority ?? 'should',
        days: t.days,
        steps: t.steps.map((e) => makeStep(stepText(e))),
        why: main ? oldMain?.why ?? RENFO_WHY : null,
      }),
      renfo: t.role,
      renfoStage: stage.id,
    };
  });

  const doneToday = new Set(
    old
      .filter((r) => state.tasks.some((t) => t.recurringId === r.id && t.done && t.date === todayKey))
      .map(roleOf),
  );
  const skipToday = created.filter((r) => doneToday.has(r.renfo)).map((r) => r.id);
  const genToday = (state.recurringGen[todayKey] ?? []).filter((id) => !oldIds.includes(id));

  return {
    ...state,
    recurring: [...state.recurring.filter((r) => !isRenfoRecurring(r)), ...created],
    // Les séances non faites de l'étape quittée s'en vont, sauf celles des jours passés,
    // gardées pour l'historique
    tasks: unlinkRecurring(
      state.tasks.filter(
        (t) => !(oldIds.includes(t.recurringId) && !t.done && !isMissedRecurring(t, todayKey)),
      ),
      oldIds,
      todayKey,
    ),
    recurringGen: { ...state.recurringGen, [todayKey]: [...genToday, ...skipToday] },
  };
}
