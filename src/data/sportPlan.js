// Onglet « Sport » : le programme de la saison 2027 (route, trail, triathlon), l'explication
// de chaque exercice et les allures. Construit le 2026-12-29 avec Ugo : tout le sport au
// même endroit, chaque séance à cocher, dans l'onglet comme dans Aujourd'hui. Il remplace
// les onglets Natation et Renfo (retirés des menus) et les récurrentes 🏊 🚴 🏃 de la Semaine.
//
// L'ultimate n'est pas écrit ici : il vient du calendrier de la Semaine (entraînements et
// tournois), et sa coche est celle de la Semaine. Le programme peut seulement donner un
// conseil pour un jour (« en mode léger : lendemain de tournoi »).
//
// Les séances de natation sont celles du programme natation (swimPlan.js), le mardi (A)
// et le vendredi (B). Logique pure (pas de React) : npm run check:sport.

import { EXERCISES as RENFO_EXERCISES } from './renfoPlan.js';
import { DRILLS, PHASES as SWIM_PHASES, blockLabel, sessionOn } from './swimPlan.js';
import { emptyWeek, parseDateKey, shiftDateKey, typeOf, weekKeyOf } from './quests.js';
import { plannerWeekKey } from './eventReminders.js';
import { occurrenceKey } from './recurringSeries.js';

// Séances du programme cochées et déplacées :
// { done: { [id de séance]: true }, moves: { [id de séance]: jour où elle est faite } }
export const SPORT_KEY = 'planner_sport';
export const emptySport = () => ({ done: {}, moves: {} });

// Lundi de la semaine 1 du programme
export const SPORT_START = '2026-12-28';

export const RACES = [
  { date: '2027-02-13', name: '15 km de Saint-Germain-en-Laye', time: '9 h 45' },
  { date: '2027-03-06', name: '10 km d’Oullins', time: '19 h', goal: 'objectif moins de 40 min' },
  { date: '2027-04-11', name: 'Trail Beaujolais', goal: '30 à 35 km' },
  { date: '2027-06-05', name: 'Triathlon S de Laffrey' },
  { date: '2027-08-29', name: 'Triathlon M', goal: 'date provisoire' },
];

// from, to : semaines du programme (1 = 28 déc. 2026)
export const PHASES = [
  { id: 'reprise', name: 'Reprise', from: 1, to: 5, goal: 'Retrouver le volume de course, réintégrer l’ultimate sans rechute et installer le Nordic. Le seuil repart à 4′25-4′30, une allure tenable même sans être au top.' },
  { id: 'route', name: 'Route', from: 6, to: 10, goal: 'Passer sous les 40 min au 10 km d’Oullins, à 4′00 par km, soit 30 secondes de mieux que ton record. Les séances à 4′00 arrivent, le seuil passe à 4′15-4′20, et le 15 km de Saint-Germain sert de test. Dans cette phase, le footing du mardi fait partie du plan.' },
  { id: 'trail', name: 'Trail', from: 11, to: 15, goal: 'Passer du plat à la montagne : côtes, sorties longues avec dénivelé, descentes, et manger en courant. Pour le Trail Beaujolais, 30 à 35 km.' },
  { id: 'tri', name: 'Triathlon S', from: 16, to: 23, goal: 'Le vélo et la natation prennent le relais, la course passe à deux sorties en plus de l’ultimate. Enchaînements, eau libre, et le tri S de Laffrey le 5 juin.' },
  { id: 'fin', name: 'Fin de saison ultimate', from: 24, to: 25, goal: 'Récupérer du triathlon, jouer le N1, puis souffler avant l’été.' },
];

// La semaine type, et la version des semaines sans énergie
export const WEEK_FRAME =
  'Lundi l’ultimate mixte, mardi et vendredi la natation, mercredi la séance de course, jeudi repos, samedi le vélo, dimanche la sortie longue. L’ultimate suit ton planner, entraînements et tournois. Ce qui est marqué bonus se fait si l’envie est là.';
export const LOW_ENERGY_WEEK =
  'Les semaines sans énergie : l’ultimate du lundi, une natation, un vélo (même 45 min), la sortie longue et le renfo du vendredi. Ça garde le fil des trois sports du triathlon, sans rien rattraper.';

export const RULES = [
  { title: 'L’ultimate compte comme une séance de vitesse.', text: 'En course à pied, le reste est surtout facile : environ 80 % du temps en EF.' },
  { title: 'Une semaine qui déraille ne se rattrape pas.', text: 'On garde la séance du mercredi et la sortie longue, le reste saute.' },
  { title: 'Le week-end de tournoi remplace la sortie longue.', text: 'Le lundi d’après est léger, ou repos.' },
  { title: 'Une semaine plus légère toutes les 4 à 5 semaines.', text: 'Elles sont déjà dans le plan, et les semaines de course en font office.' },
  { title: 'Au-delà de 1 h 30, on mange en route.', text: 'Un gel ou une barre toutes les 30 à 40 min : pour le trail, c’est un entraînement à part entière.' },
  { title: 'Le jeudi, c’est repos.', text: 'Le seul jour sans rien, juste après la séance du mercredi. Si un entraînement d’ultimate s’ajoute ce jour-là dans ton planner, il prend sa place.' },
  { title: 'Les durées sont des repères.', text: 'Un jour de fatigue, on raccourcit.' },
];

// Après le programme du printemps : les deux blocs encore à écrire
export const AFTER_JUNE = [
  {
    name: 'Triathlon M',
    when: 'Dimanche 29 août, date provisoire',
    text: '1,5 km, 40 km, 10 km. Un bloc de 10 semaines à partir du 21 juin, quand la saison d’ultimate s’arrête : deux sorties vélo par semaine (la longue jusqu’à 2 h 30 à 3 h), de l’eau libre chaque semaine, un enchaînement toutes les deux semaines, et la course à deux ou trois sorties. La phase 5 de la natation, vers le M, reste à écrire.',
  },
  {
    name: 'Trail de 50 km',
    when: 'Date à choisir',
    text: 'Le bloc le plus long : 12 semaines, des sorties longues jusqu’à 4 h 30 à 5 h, des week-ends à deux sorties enchaînées, beaucoup de dénivelé et de descente. Une course entre mi-octobre et mi-novembre laisse 7 à 10 semaines après le M, et le vélo de l’été sert de base. Le bloc s’écrit dès que la course est choisie.',
  },
];

// ── Séances ─────────────────────────────────────────────────────────────────────
// Une séance s'écrit « Titre|détail ». « + » devant : bonus, si l'envie est là.
// « SWIM » : la séance du programme natation ce jour-là. « ~conseil » : un conseil pour
// l'ultimate du calendrier ce jour-là (rien n'est ajouté s'il n'y a pas d'ultimate).
// Le type de séance se déduit du titre (kindOf).
const SWIM = 'SWIM';
const SWIM_BONUS = '+SWIM';
const FOOT = '+Footing|40 min EF';
const FOOT45 = 'Footing|45 min EF, puis 6 lignes droites';
const CORE = 'Gainage|10 min : planche, gainage latéral, hollow';
const renfo = (nordic) => `Renfo coureur|25 min · Nordic ${nordic}`;
const RENFO = renfo('3 × 6');
const RENFO_SHORT = 'Renfo coureur, version courte|15 min : Nordic 2 × 5, Diver, planche';
const bike = (d) => `Vélo|${d} en Z2`;
const long = (d) => `Sortie longue|${d}`;
const rest = (d = '') => `Repos|${d}`;
const FREE = 'Libre|';

// d : du lundi au dimanche ; n : à noter ; k : r = course, t = tournoi, l = semaine plus légère
const WEEKS = [
  // ── Reprise ──
  {
    d: [[], [SWIM, CORE, FOOT], ['Footing|45 min EF, puis 6 lignes droites'], [rest()], [renfo('2 × 4'), SWIM_BONUS], [bike('1 h')], [long('1 h 05 EF')]],
    n: 'Semaine des fêtes, sans ultimate : le mixte reprend le lundi 4 janvier. Nordic 2 × 4 seulement, pour que les ischios s’y habituent sans courbatures.',
  },
  {
    d: [[], [SWIM, CORE, FOOT], ['Seuil|15 min EF, 3 × 8 min à 4′25-4′30 (2 min de trot entre), 10 min EF · 55 min'], [rest()], [renfo('2 × 5'), SWIM_BONUS], [bike('1 h 30')], [long('1 h 15 EF')]],
    n: 'À chaque ultimate, l’échauffement complet avant le premier sprint.',
  },
  {
    d: [[], [SWIM, CORE, FOOT], ['30/30|20 min EF, 2 séries de 8 × 30/30 à 3′35-3′40 (3 min de trot entre les séries), 10 min EF · 50 min'], [rest()], [renfo('3 × 5'), SWIM_BONUS], [bike('1 h 30')], [long('1 h 20 EF')]],
    n: 'Les 30/30 réveillent la vitesse de course, que l’ultimate ne travaille pas.',
  },
  {
    d: [[], [SWIM, CORE, FOOT], ['Seuil|15 min EF, 3 × 10 min à 4′25 (2 min de trot entre), 10 min EF · 1 h'], [rest()], [RENFO, SWIM_BONUS], [bike('1 h 45')], [long('1 h 30 : 1 h 10 EF, puis 20 min à 4′10-4′15')]],
    n: 'Nordic 3 × 6 : on garde ce dosage toute la saison.',
  },
  {
    d: [[], [SWIM, CORE], ['Fartlek|15 min EF, 10 × (1 min à 3′50, 1 min de trot), 10 min EF · 45 min'], [rest()], [RENFO, SWIM_BONUS], [bike('1 h 15')], [long('1 h 10 EF')]],
    n: 'Semaine plus légère, un tiers de moins : le corps assimile.',
    k: 'l',
  },
  // ── Route ──
  {
    d: [[], [SWIM, CORE, FOOT45], ['Allure 10 km|20 min EF, 6 × 1000 m en 4′00 (1 min 30 de trot entre), 10 min EF · 1 h'], [rest()], [RENFO, SWIM_BONUS], [bike('1 h 30')], [long('1 h 35 en EF, avec 3 × 10 min à 4′08 dans la dernière heure (5 min EF entre)')]],
    n: 'Première séance à 4′00, l’allure du sous 40 min.',
  },
  {
    d: [
      [],
      [SWIM, RENFO_SHORT],
      ['Rappel d’allure|20 min EF, 2 × 2 km à 4′08 (2 min de trot entre), 10 min EF · 50 min'],
      [rest()],
      [rest()],
      ['Course : 15 km de Saint-Germain-en-Laye|9 h 45. 15 min EF + 3 lignes droites, départ à 4′08-4′10, et on accélère après le 10e km si ça va.'],
      ['Vélo|40 min très facile, ou rien'],
    ],
    n: 'Le 15 km sert de test. 1 h 01 30 ou moins (4′06/km) : le sous 40 min est réaliste. Vers 1 h 02 : ton record de 40′30 est à portée. 1 h 03 ou plus : vise 41 min le 6 mars.',
    k: 'r',
  },
  {
    d: [['~si les jambes ont récupéré du 15 km'], [SWIM, CORE, FOOT45], ['400 m|20 min EF, 10 × 400 m en 1′26-1′28 (1 min de trot entre), 10 min EF · 50 min'], [rest()], [RENFO, SWIM_BONUS], [bike('1 h 30')], [long('1 h 20 EF, sur chemins')]],
  },
  {
    d: [[], [SWIM, CORE, FOOT45], ['Séance clé|20 min EF, 3 × 2 km en 8′00, soit 4′00 par km (2 min de trot entre), 10 min EF · 1 h'], [rest()], [RENFO, SWIM_BONUS], [bike('1 h 30')], [long('1 h 30 de trail en EF, environ 400 m D+')]],
    n: 'Si les 3 × 2 km passent sans être à fond, le sous 40 min est là. Dimanche : premiers dénivelés, pour préparer le bloc trail.',
  },
  {
    d: [
      [],
      [SWIM, RENFO_SHORT],
      ['Rappel d’allure|20 min EF, 3 × 1000 m en 4′00 (2 min de trot entre), 4 lignes droites, 10 min EF · 50 min'],
      [rest()],
      [rest()],
      ['Course : 10 km d’Oullins|19 h, objectif moins de 40 min. Dernier vrai repas vers 15 h 30, 15 min EF + 3 lignes droites vers 18 h 30. 1er km entre 3′58 et 4′02, 5 km vers 20′00, puis on accélère sur les 2 derniers km si ça va.'],
      ['Footing|50 min EF en nature, sans montre'],
    ],
    k: 'r',
  },
  // ── Trail ──
  {
    d: [[], [SWIM, CORE, FOOT], ['Côtes|20 min EF, 10 × 1 min 30 en montée à 8 sur 10, retour en trottinant dans la descente, 10 min EF · 55 min'], [rest()], [RENFO, SWIM_BONUS], [bike('1 h 45')], [long('2 h de trail en EF, environ 700 m D+ ; on marche les montées raides')]],
    n: 'Descentes souples, à petits pas : ce sont elles qui fatiguent les cuisses.',
  },
  {
    d: [[], [SWIM, CORE, FOOT], ['Côtes|20 min EF, 6 × 3 min en montée à 8 sur 10, retour en trottinant, 10 min EF · 1 h'], [rest()], [RENFO, SWIM_BONUS], ['Enchaînement|vélo 1 h 30 en Z2, puis 20 min de course en EF juste après'], [long('2 h 30 de trail, environ 1 000 m D+ ; essayer gels, barres et boisson')]],
    n: 'Samedi : ton premier enchaînement vélo → course, une étape de ta quête Triathlon S.',
  },
  {
    d: [[], [SWIM, CORE, FOOT], ['Seuil en montée|20 min EF, 4 × 6 min en montée régulière à l’effort du seuil (2 min de trot entre), 10 min EF · 1 h'], [rest()], [RENFO, SWIM_BONUS], ['Vélo|1 h 30 en Z2, ou 50 min de footing vallonné'], [long('3 h de trail, 1 200 à 1 400 m D+, avec la tenue, le sac et le ravitaillement du jour J')]],
    n: 'La plus grosse semaine du printemps : la répétition générale.',
  },
  {
    d: [[], [SWIM, RENFO_SHORT], ['Footing + seuil|50 min EF, dont 5 × 2 min à 4′15-4′20'], [rest()], [rest('veille de tournoi')], [], []],
    n: 'Le tournoi remplace la sortie longue.',
    k: 't',
  },
  {
    d: [
      ['~en mode léger ou repos : lendemain de tournoi, et le trail dimanche'],
      [SWIM, RENFO_SHORT],
      ['Footing + seuil|40 min EF, dont 3 × 3 min à 4′15-4′20'],
      [rest()],
      [rest()],
      ['Footing|20 min de trot, puis 3 lignes droites'],
      ['Course : Trail Beaujolais|30 à 35 km. Partir en EF, marcher les montées raides dès le début, manger toutes les 30 à 40 min (40 à 60 g de glucides par heure).'],
    ],
    k: 'r',
  },
  // ── Triathlon S ──
  {
    d: [['~plutôt repos : lendemain du trail'], [SWIM, CORE], ['Vélo|45 min très facile, ou repos'], [rest()], [RENFO, SWIM_BONUS], ['Vélo|1 h 30 tranquille'], ['Footing|45 min EF']],
    n: 'Semaine de récupération : pas de course avant dimanche. L’ultimate reprend le lundi 19 avril, si descendre les escaliers ne fait plus mal aux cuisses.',
    k: 'l',
  },
  {
    d: [[], [SWIM, CORE, FOOT], ['Allure 10 km|20 min EF, 5 × 1000 m en 4′00 (1 min 30 de trot entre), 10 min EF · 55 min'], [rest()], [RENFO, SWIM_BONUS], ['Vélo|2 h en Z2, dont 3 × 8 min en tempo (5 min tranquille entre)'], [long('1 h 10 EF')]],
    n: 'Inscription au tri de Laffrey, si ce n’est pas déjà fait (triathlon-laffrey.fr).',
  },
  {
    d: [[], [SWIM, CORE, FOOT], ['Seuil|20 min EF, 2 × 2,5 km à 4′15 (3 min de trot entre), 10 min EF · 55 min'], [rest()], [RENFO, SWIM_BONUS], ['Enchaînement|vélo 1 h 45 en Z2, puis 20 min de course à 4′10-4′15 dès la 5e minute'], [long('1 h 10 EF')]],
    n: 'Après le vélo, les 5 premières minutes de course paraissent lourdes : ça passe.',
  },
  {
    d: [[], [SWIM, CORE, FOOT], ['30/30|20 min EF, 2 séries de 10 × 30/30 à 3′35-3′40 (3 min de trot entre les séries), 10 min EF · 50 min'], [rest()], [RENFO, SWIM_BONUS], ['Vélo|2 h 15 en Z2, dont 2 × 15 min en tempo'], ['Eau libre + footing|1re sortie en lac si un lac surveillé ouvre (15 à 20 min), puis 1 h EF']],
    n: 'Eau libre : jamais seul, combinaison, bonnet voyant, et quelques minutes pour se faire au froid avant de nager.',
  },
  {
    d: [
      [],
      [SWIM, CORE, 'Enchaînement|le soir : vélo 1 h en Z2, puis 15 min de course'],
      ['Allure 10 km|20 min EF, 6 × 800 m en 3′12, soit 4′00 par km (1 min 30 de trot entre), 10 min EF · 50 min', RENFO_SHORT],
      [rest()],
      [rest('veille de tournoi')],
      [],
      [],
    ],
    n: 'Le week-end est pris : l’enchaînement passe au mardi soir, le renfo au mercredi.',
    k: 't',
  },
  {
    d: [['~en mode léger : lendemain de tournoi'], [SWIM, RENFO_SHORT], ['Allure tri|15 min EF, 4 × 4 min à 4′10-4′15 (2 min de trot entre), 10 min EF · 45 min'], [rest()], ['+Vélo|1 h en Z2'], [], []],
    n: 'Deux tournois de suite : semaine d’entretien.',
    k: 't',
  },
  {
    d: [['~si les jambes ont récupéré du tournoi'], [SWIM, CORE, FOOT], ['Allure tri|20 min EF, 3 × 2 km à 4′10-4′15 (2 min de trot entre), 10 min EF · 55 min'], [rest()], [RENFO, SWIM_BONUS], ['Enchaînement|vélo 1 h 15 dont 20 min en tempo, puis 25 min de course dont 10 min à 4′10-4′15'], ['Eau libre + footing|20 à 30 min de nage en lac, puis 45 min EF']],
    n: 'Dernière grosse semaine. Regarder le profil du parcours vélo et l’aire de transition.',
  },
  {
    d: [
      ['~en mode léger'],
      ['Natation courte|20 à 30 min, avec 4 × 50 m vite', RENFO_SHORT],
      ['Rappel d’allure|30 min, dont 3 × 3 min à 4′10'],
      ['Vélo|40 min, dont 3 × 3 min appuyés'],
      [rest('sac prêt')],
      ['Course : Triathlon S de Laffrey|750 m de nage, 20,5 km de vélo, 5,4 km de course'],
      ['Balade|rien d’autre'],
    ],
    k: 'r',
  },
  // ── Fin de saison ultimate ──
  {
    d: [['~en mode léger : 2 jours après le tri'], [SWIM, RENFO_SHORT], ['Footing|40 min EF'], ['+Footing|30 min EF, puis 4 lignes droites'], [rest('veille de tournoi')], [], []],
    k: 't',
  },
  {
    d: [[], ['Libre|natation, vélo ou footing, si l’envie est là'], [FREE], [FREE], [FREE], [FREE], [FREE]],
    n: 'Semaine sans plan avant le bloc d’été.',
  },
];

export const WEEK_COUNT = WEEKS.length;
export const SPORT_END = shiftDateKey(SPORT_START, WEEK_COUNT * 7 - 1);

const DAY = 864e5;
const weekdayIndex = (d) => (d.getDay() + 6) % 7;
const daysBetween = (a, b) => Math.round((parseDateKey(b) - parseDateKey(a)) / DAY);

// Semaine du programme (0 = la première) d'un jour, même hors du programme
export const weekIndexOf = (key) => Math.floor(daysBetween(SPORT_START, key) / 7);
export const weekStart = (i) => shiftDateKey(SPORT_START, i * 7);
export const weekDays = (i) => Array.from({ length: 7 }, (_, j) => shiftDateKey(SPORT_START, i * 7 + j));
export const weekInfo = (i) => (i >= 0 && i < WEEK_COUNT ? { n: WEEKS[i].n ?? null, k: WEEKS[i].k ?? null } : null);
export const phaseOfWeek = (i) => PHASES.find((p) => i + 1 >= p.from && i + 1 <= p.to) ?? null;

// Type d'une séance, d'après son titre
export const kindOf = (title) => {
  if (/^Course :/.test(title)) return 'race';
  if (/^(Natation|Eau libre)/.test(title)) return 'swim';
  if (/^(Vélo|Enchaînement)/.test(title)) return 'bike';
  if (/^Renfo/.test(title)) return 'renfo';
  if (/^Gainage/.test(title)) return 'core';
  if (/^Repos/.test(title)) return 'rest';
  if (/^(Libre|Balade)/.test(title)) return 'free';
  return 'run';
};
export const isCheckable = (kind) => kind !== 'rest' && kind !== 'free';

const swimPhaseShort = (s) => SWIM_PHASES.find((p) => p.id === s.phase)?.short ?? '';

const toSession = (spec, key) => {
  const bonus = spec.startsWith('+');
  const text = bonus ? spec.slice(1) : spec;
  if (text === SWIM) {
    const sw = sessionOn(key);
    return {
      id: `${key}:swim`,
      key,
      kind: 'swim',
      bonus,
      title: sw ? `Natation ${sw.slot} · ${sw.title}` : 'Natation',
      detail: sw ? `12 h · ${sw.test ? 'test' : `${sw.volume} m`} · phase ${swimPhaseShort(sw)} du programme natation` : '12 h',
      swim: sw,
      checkable: true,
    };
  }
  const [title, detail = ''] = text.split('|');
  const kind = kindOf(title);
  const nordic = /Nordic (\d × \d)/.exec(detail)?.[1] ?? null;
  return {
    id: `${key}:${kind}`,
    key,
    kind,
    bonus,
    title,
    detail,
    exercises: kind === 'renfo' ? (/version courte/.test(title) ? RENFO_SHORT_LIST : RENFO_LIST) : kind === 'core' ? CORE_LIST : null,
    nordic,
    checkable: isCheckable(kind),
  };
};

// Le jour du programme : ses séances et le conseil pour l'ultimate. null hors programme.
export function planDay(key) {
  const i = weekIndexOf(key);
  if (i < 0 || i >= WEEK_COUNT) return null;
  const specs = WEEKS[i].d[weekdayIndex(parseDateKey(key))];
  return {
    key,
    week: i,
    ult: specs.find((s) => s.startsWith('~'))?.slice(1) ?? null,
    sessions: specs.filter((s) => !s.startsWith('~')).map((s) => toSession(s, key)),
  };
}

// ── Séances déplacées ───────────────────────────────────────────────────────────
// Une séance se déplace à un autre jour de sa semaine (2026-12-29, pour répartir le
// programme selon sa semaine). Elle garde son id, donc sa coche ; movedFrom dit son jour
// prévu. Un déplacement vers une autre semaine est ignoré.
export const withMove = (store, id, fromKey, toKey) => {
  const moves = { ...(store?.moves ?? {}) };
  if (toKey === fromKey) delete moves[id];
  else moves[id] = toKey;
  return { ...(store ?? {}), moves };
};

export const withoutMoves = (store, ids) => {
  const moves = { ...(store?.moves ?? {}) };
  ids.forEach((id) => delete moves[id]);
  return { ...(store ?? {}), moves };
};

// La semaine du programme qui commence ce lundi, déplacements compris : 7 jours
// { key, plan, sessions }. Chaque séance porte day, le jour où elle est affichée. Un
// repos ou un « libre » laisse la place à une séance qui arrive ce jour-là.
export function planWeek(monday, store) {
  const keys = Array.from({ length: 7 }, (_, j) => shiftDateKey(monday, j));
  const moves = store?.moves ?? {};
  const plans = keys.map(planDay);
  const all = plans.flatMap((plan) => plan?.sessions ?? []);
  const dayOf = (s) => {
    const to = s.checkable ? moves[s.id] : null;
    return to && to !== s.key && keys.includes(to) && keys.includes(s.key) ? to : s.key;
  };
  return keys.map((key, j) => {
    const own = all.filter((s) => s.key === key && dayOf(s) === key);
    const moved = all.filter((s) => s.key !== key && dayOf(s) === key).map((s) => ({ ...s, movedFrom: s.key }));
    const sessions = [...own, ...moved].map((s) => ({ ...s, day: key }));
    const busy = sessions.some((s) => s.checkable);
    return { key, plan: plans[j], sessions: busy ? sessions.filter((s) => s.checkable) : sessions };
  });
}

// ── Ultimate, d'après le calendrier de la Semaine ─────────────────────────────────
const ULT = /ultimate|entra[iî]nement|s[ée]lection|\bhat\b|tournoi|mixte|\bopen\b/i;
const NOT_ULT = /laser|impro|game/i;
export const ULTIMATE_QUEST = 'plan_ultimate';
export const isUltimateEvent = (e) =>
  Boolean(e) && ((e.questIds ?? []).includes(ULTIMATE_QUEST) || (ULT.test(e.title ?? '') && !NOT_ULT.test(e.title ?? '')));

const hours = (e) => (e.time ? (e.endTime ? `${e.time} – ${e.endTime}` : e.time) : '');

// Les entraînements et tournois d'ultimate d'un jour. isoDay : la clé de jour de la Semaine
// (weekPlannerDayKey), comparée aux dates de début et de fin des récurrents. source dit où
// est sa coche : l'occurrence d'un récurrent (planner_recurring_done) ou l'événement de la
// semaine (champ done). Un tournoi de deux jours revient le lendemain, avec la même coche.
export function ultimateOn(date, isoDay, { weekData, recurring = [], exceptions = [], overrides = {}, recurringDone = [] } = {}) {
  const list = (v) => (Array.isArray(v) ? v : []);
  const dict = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const day = weekdayIndex(date);
  const weekKey = plannerWeekKey(date);
  const week = list(weekData);
  const out = [];
  const item = (id, e, done, source, suffix = '') => ({
    id: `ult:${id}`,
    kind: 'ult',
    title: `${e.title}${suffix}`,
    time: e.time || '',
    hours: hours(e),
    done,
    source,
    questIds: list(e.questIds),
    checkable: true,
  });
  list(week[day]).forEach((e) => {
    if (!e || String(e.id).startsWith('default_') || !isUltimateEvent(e)) return;
    out.push(item(e.id, e, Boolean(e.done), { type: 'week', day, eventId: e.id }));
  });
  for (let d = 0; d < day; d += 1) {
    list(week[d]).forEach((e) => {
      if (!e || !isUltimateEvent(e) || !((e.endDayOffset ?? 0) >= day - d)) return;
      out.push(item(`${e.id}:${day}`, e, Boolean(e.done), { type: 'week', day: d, eventId: e.id }, ', 2e jour'));
    });
  }
  list(recurring)
    .filter((r) => Array.isArray(r.days) && r.days.includes(day))
    .filter((r) => (!r.startDate || isoDay >= r.startDate) && (!r.endDate || isoDay <= r.endDate))
    .forEach((r) => {
      const occ = occurrenceKey(r, weekKey, day);
      if (list(exceptions).includes(occ)) return;
      const e = { ...r, ...(dict(overrides)[occ] ?? {}), questIds: r.questIds };
      if (!isUltimateEvent(e)) return;
      out.push(item(occ, e, list(recurringDone).includes(occ), { type: 'recurring', key: occ }));
    });
  return out.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}

// ── Coches ──────────────────────────────────────────────────────────────────────
export const isPlanDone = (store, id) => Boolean(store?.done?.[id]);

export const withPlanDone = (store, id, done) => {
  const next = { ...(store?.done ?? {}) };
  if (done) next[id] = true;
  else delete next[id];
  return { ...(store ?? {}), done: next };
};

export const withRecurringDone = (list, key, done) => {
  const prev = Array.isArray(list) ? list : [];
  if (done) return prev.includes(key) ? prev : [...prev, key];
  return prev.filter((k) => k !== key);
};

export const withWeekEventDone = (weekData, day, eventId, done) =>
  (Array.isArray(weekData) ? weekData : []).map((events, d) =>
    d !== day || !Array.isArray(events) ? events : events.map((e) => (e?.id === eventId ? { ...e, done } : e)),
  );

// Une séance cochée compte pour la quête hebdo de son sport (+1 / −1), comme un événement
// relié coché dans la Semaine. Seules les quêtes hebdo existantes sont concernées.
export const QUEST_OF_KIND = { swim: 'plan_swim', bike: 'plan_bike', run: 'plan_run', race: 'plan_run' };

export const withQuestCounts = (weekLog, quests, questIds, key, done) => {
  let log = weekLog ?? {};
  (questIds ?? []).forEach((questId) => {
    const quest = (quests ?? []).find((q) => q.id === questId);
    if (!quest || typeOf(quest) !== 'weekly') return;
    const wk = weekKeyOf(parseDateKey(key));
    const week = { ...emptyWeek(), ...log[wk] };
    const count = Math.max(0, (week.counts[questId] ?? 0) + (done ? 1 : -1));
    log = {
      ...log,
      [wk]: {
        ...week,
        counts: { ...week.counts, [questId]: count },
        targets: { ...week.targets, [questId]: week.targets[questId] ?? quest.perWeek },
      },
    };
  });
  return log;
};

// Prochaine course à partir d'un jour (celle du jour comprise), avec le nombre de jours
export const nextRace = (key) => {
  const race = RACES.find((r) => r.date >= key);
  return race ? { ...race, days: daysBetween(key, race.date) } : null;
};

// ── Exercices ───────────────────────────────────────────────────────────────────
// Ceux du renfo des ischios (onglet Renfo, dessins et vidéos), retouchés pour un ischio guéri,
// et deux nouveaux pour le trail : les mollets et les fentes.
const fromRenfo = (id, patch = {}) => ({ id, ...RENFO_EXERCISES[id], ...patch });

export const EXERCISES = {
  nordic: fromRenfo('nordic', {
    name: 'Nordic',
    cue: 'Le plus important pour protéger les ischios : il réduit d’environ moitié le risque de blessure, d’après les études. Pas plus de 2 fois par semaine.',
  }),
  diver: fromRenfo('diver', {
    how: 'Debout sur une jambe, genou un peu fléchi. Tu bascules le buste en avant, bras tendus devant, pendant que l’autre jambe part en arrière.',
  }),
  pont1j: fromRenfo('pont1j', {
    name: 'Pont sur une jambe',
    how: 'Sur le dos, genoux pliés, talons un peu loin des fesses. Une jambe tendue en l’air, tu montes les hanches en poussant dans l’autre talon.',
  }),
  mollets: {
    id: 'mollets',
    name: 'Mollets sur une marche, sur une jambe',
    how: 'L’avant du pied au bord d’une marche, une main au mur. Tu montes sur la pointe, puis tu descends lentement, le talon sous le niveau de la marche.',
    cue: 'La descente en 3 secondes compte le plus : elle renforce le tendon d’Achille pour les montées et les descentes du trail.',
  },
  fentes: {
    id: 'fentes',
    name: 'Fentes arrière',
    how: 'Debout, un grand pas en arrière, et tu descends jusqu’à ce que le genou arrière frôle le sol. Tu reviens en poussant sur le pied avant.',
    cue: 'Le genou avant reste au-dessus du pied, le buste droit. Elles préparent les cuisses aux descentes.',
  },
  planche: fromRenfo('planche'),
  lateral: fromRenfo('lateral', {
    how: 'Sur le côté, en appui sur un avant-bras, le coude sous l’épaule, et sur le bord des pieds. Le corps reste droit des chevilles à la tête.',
  }),
  hollow: fromRenfo('hollow'),
};

// [id, dosage] de chaque séance de renfo
export const RENFO_LIST = [
  ['nordic', '3 × 6'],
  ['diver', '3 × 8 par côté'],
  ['pont1j', '3 × 10 par côté'],
  ['mollets', '3 × 15 par côté'],
  ['fentes', '3 × 8 par côté'],
  ['planche', '3 × 40 s'],
  ['lateral', '3 × 30 s par côté'],
];
export const RENFO_SHORT_LIST = [
  ['nordic', '2 × 5'],
  ['diver', '3 × 8 par côté'],
  ['planche', '3 × 40 s'],
];
export const CORE_LIST = [
  ['planche', '3 × 40 s'],
  ['lateral', '2 × 30 s par côté'],
  ['hollow', '3 × 20 s'],
];

// Les exercices d'une séance de renfo, avec le Nordic de la semaine
export const sessionExercises = (s) =>
  (s.exercises ?? []).map(([id, dose]) => ({ ...EXERCISES[id], dose: id === 'nordic' && s.nordic ? s.nordic : dose }));

export const videoUrl = (ex) => (ex.video ? `https://www.youtube.com/watch?v=${ex.video.id}` : null);

// Avant chaque ultimate
export const WARMUP = [
  '8 à 10 min de trot.',
  'Gammes : talons-fesses, montées de genoux, pas chassés.',
  '2 × 8 balancés de jambe par côté.',
  '4 à 6 accélérations progressives, de 60 à 90 %, avant le premier sprint à fond.',
];

// Si l'ischio tire
// Le risque de rechute, depuis la reprise de l'ultimate
export const ISCHIO_NOTE =
  'Tu sprintes sans douleur, l’ultimate reprend. Le risque de rechute reste le plus fort dans les deux mois qui suivent la reprise, donc jusqu’à fin février environ.';

export const ISCHIO_SIGNALS = [
  'Pendant une séance : elle devient de l’EF, sans vitesse.',
  'Douleur au-dessus de 3 sur 10, ou pire le lendemain matin : quelques jours sans vitesse ni ultimate, et le renfo en version courte.',
  'Un « clac », un gros bleu ou une faiblesse : consultation rapide.',
];

// Comment lire une séance de course
export const READING = {
  example: '« 3 × 8 min à 4′25 (2 min de trot entre) »',
  text: 'Trois fois 8 minutes à 4′25 par km, avec 2 minutes de trot entre chaque. Chaque séance donne l’échauffement, la partie principale et le retour au calme ; la durée après le point (« · 55 min ») est celle de la séance entière.',
};
export const PACES_INTRO =
  'Ton record est à 40′30, ton dernier 10 km à 43′30, un jour sans forme. Les allures partent de là et montent par paliers jusqu’à 4′00 par km, l’allure du sous 40 min.';

// Les mots des séances de course et de vélo. match : repère le mot dans une séance.
export const TERMS = [
  { id: 'ef', name: 'EF, endurance fondamentale', text: '5′00 à 5′30 par km. Tu peux parler en phrases complètes : c’est la plupart de tes kilomètres.', match: /\bEF\b/ },
  { id: 'seuil', name: 'Seuil', text: '4′25-4′30 par km en janvier, 4′15-4′20 ensuite. Dur mais tenable une heure : trois ou quatre mots à la fois.', match: /seuil/i },
  { id: 'a15', name: 'Allure 15 km', text: '4′08 par km, soit 1 h 02 à l’arrivée le 13 février.', match: /4′08/ },
  { id: 'a10', name: 'Allure 10 km', text: '4′00 par km : 40 min tout rond, l’objectif du 6 mars.', match: /4′00|8′00|3′12/ },
  { id: 'atri', name: 'Allure tri', text: '4′10 à 4′15 par km : la course du triathlon, après le vélo.', match: /4′10/ },
  { id: 'trente', name: '30/30', text: '30 secondes vite (3′35-3′40 par km), 30 secondes de trot. « 2 séries de 8 × 30/30 » : 8 fois de suite, 3 min de trot, puis encore 8 fois.', match: /30\/30/ },
  { id: 'quatre', name: '400 m', text: 'Un 400 m en 1′26 à 1′28, soit 3′35-3′40 par km : presque à fond, foulée propre.', match: /400 m/ },
  { id: 'fartlek', name: 'Fartlek', text: 'Des accélérations au feeling au milieu d’un footing, ici 1 min vite et 1 min de trot.', match: /fartlek/i },
  { id: 'cotes', name: 'Côtes', text: 'À l’effort, 8 sur 10 : en montée, l’allure ne veut rien dire. Petits pas, bras actifs, et retour en trottinant.', match: /côtes|montée/i },
  { id: 'lignes', name: 'Lignes droites', text: '80 à 100 m en accélérant peu à peu jusqu’à 90 % environ, retour en marchant. Elles travaillent la foulée, sans fatiguer.', match: /lignes droites/ },
  { id: 'trot', name: 'Trot', text: 'Entre deux répétitions, on trottine très lentement, sans s’arrêter ni marcher.', match: /trot/ },
  { id: 'dplus', name: 'D+', text: 'Le dénivelé positif cumulé : la somme de toutes les montées de la sortie.', match: /D\+/ },
  { id: 'ravito', name: 'Manger en courant', text: 'Au-delà de 1 h 30 : un gel ou une barre toutes les 30 à 40 min (40 à 60 g de glucides par heure), et boire un peu à chaque fois.', match: /gels|ravitaillement|glucides/ },
  { id: 'z2', name: 'Vélo en Z2', text: 'Tu peux parler, environ 65 à 75 % de ta FC max. La plupart de tes sorties vélo.', match: /Z2|tranquille|très facile/ },
  { id: 'tempo', name: 'Tempo', text: 'Plus appuyé, phrases courtes : ce que tu tiendrais une heure, environ 80 à 85 % de ta FC max.', match: /tempo|appuyés/ },
  { id: 'ench', name: 'Enchaînement', text: 'La course à pied juste après le vélo, sans pause, comme en triathlon. Les 5 premières minutes paraissent lourdes : ça passe.', match: /enchaînement/i },
  { id: 'eau', name: 'Eau libre', text: 'Jamais seul, combinaison, bonnet voyant. Quelques minutes pour se faire au froid, puis tu lèves les yeux toutes les 6 à 8 brasses pour viser.', match: /eau libre|lac/i },
];

export const termsOf = (s) => TERMS.filter((t) => t.match.test(`${s.title} ${s.detail ?? ''}`));

export const PACES = [
  { name: 'EF, endurance fondamentale', pace: '5′00 – 5′30', how: 'Tu parles en phrases complètes.', w: 35 },
  { name: 'Seuil', pace: '4′15 – 4′30', how: '4′25-4′30 en janvier, 4′15-4′20 ensuite.', w: 76 },
  { name: 'Allure tri', pace: '4′10 – 4′15', how: 'La course du triathlon, après le vélo.', w: 80 },
  { name: 'Allure 15 km', pace: '4′08', how: 'Le 13 février : 1 h 02 à l’arrivée.', w: 83 },
  { name: 'Allure 10 km', pace: '4′00', how: 'Le 6 mars : 40 min tout rond.', w: 88 },
  { name: '30/30 et 400 m', pace: '3′35 – 3′40', how: 'Presque à fond, foulée propre.', w: 96 },
];

// Les éducatifs du programme natation, dans l'ordre où ils arrivent
export const SWIM_DRILLS = Object.entries(DRILLS).map(([id, d]) => ({ id, ...d }));

// Lignes d'une séance de natation : « 4 × 25 m · Nage au choix, tranquille »
export const swimLines = (sw) =>
  (sw?.blocks ?? []).map((b) => ({
    label: blockLabel(b),
    drill: DRILLS[b.drill]?.name ?? b.drill,
    tip: DRILLS[b.drill]?.tip ?? '',
    rest: b.rest ? `${b.rest} s de repos` : null,
    note: b.note,
  }));
