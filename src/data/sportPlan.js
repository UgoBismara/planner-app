// Onglet « Sport » : le programme de la saison 2027, l'explication de chaque exercice et
// les allures. Construit le 2026-12-29 avec Ugo : tout le sport au même endroit, chaque
// séance à cocher, dans l'onglet comme dans Aujourd'hui. Il remplace les onglets Natation
// et Renfo (retirés des menus) et les récurrentes 🏊 🚴 🏃 de la Semaine.
//
// Ses priorités (dites le 2026-12-29) : l'ultimate d'abord, puis le triathlon, puis tenir le
// trail, puis le vélo trip de l'été (environ 2 500 km en 3 semaines, après le N1), et le
// 10 km en dernier. Le programme est donc construit autour des deux ultimates de la semaine
// et des tournois : vitesse et appuis le mercredi, renfo ultimate le vendredi.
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
  { date: '2027-02-13', name: '15 km de Saint-Germain-en-Laye', time: '9 h 45', goal: 'avec la forme du moment' },
  { date: '2027-03-06', name: '10 km d’Oullins', time: '19 h', goal: 'autour de ton record de 40′30' },
  { date: '2027-04-11', name: 'Trail Beaujolais', goal: '30 à 35 km, pour finir bien' },
  { date: '2027-06-05', name: 'Triathlon S de Laffrey' },
  { date: '2027-08-29', name: 'Triathlon M', goal: 'date provisoire' },
];

// from, to : semaines du programme (1 = 28 déc. 2026)
export const PHASES = [
  { id: 'reprise', name: 'Fondations', from: 1, to: 5, goal: 'Installer la force qui protège et qui rend explosif (Nordic, Copenhagen, sauts) et retrouver le volume de course facile. Le mixte reprend le 4 janvier, l’open du jeudi le 14.' },
  { id: 'route', name: 'Vitesse et appuis', from: 6, to: 10, goal: 'Démarrages, sprints répétés, changements d’appui et 200 m : la vitesse de l’ultimate. Le 15 km et le 10 km se courent avec la forme du moment, sans affûtage.' },
  { id: 'trail', name: 'Trail', from: 11, to: 15, goal: 'Tenir le Trail Beaujolais (30 à 35 km) sans entamer l’ultimate : sorties longues jusqu’à 2 h 45 avec dénivelé, la vitesse reste chaque mercredi, et le tournoi mixte aller les 3 et 4 avril.' },
  { id: 'tri', name: 'Tournois et triathlon S', from: 16, to: 23, goal: 'Les tournois mixte retour et open aller, et le tri S de Laffrey le 5 juin : le vélo et la natation remontent, enchaînements et eau libre, la vitesse est entretenue. Le week-end du 1er mai, la répétition du vélo trip.' },
  { id: 'fin', name: 'N1 open', from: 24, to: 24, goal: 'Arriver frais au N1 open des 12 et 13 juin, l’objectif de la saison. Le vélo et les sacoches sont prêts avant le tournoi : le voyage part le lundi.' },
  { id: 'trip', name: 'Vélo trip', from: 25, to: 27, goal: 'Environ 2 500 km en autonomie, du 14 juin au 4 juillet : 19 étapes autour de 130 km et 2 jours de repos. Le parcours reste à choisir.' },
];

// La semaine type, et la version des semaines sans énergie
export const WEEK_FRAME =
  'Lundi l’ultimate mixte et jeudi l’open (à partir du 14 janvier), d’après ton planner. Mardi, le jour calme : natation et gainage. Mercredi, vitesse et appuis, ta séance de course. Vendredi, le renfo ultimate et la natation. Samedi le vélo, dimanche la sortie longue.';
export const LOW_ENERGY_WEEK =
  'Les semaines sans énergie : les séances clés seulement, raccourcies si besoin. L’ultimate passe en premier, le reste attend.';

// L'importance des séances (2027-01-02) : la marque sur chaque séance, et quoi faire quand
// elle saute. Les priorités de la saison : ultimate, tri, tenir le trail, vélo trip, 10 km.
export const IMPORTANCE = [
  {
    id: 'key',
    name: 'Clé',
    text: 'Ce qui fait ta saison : l’ultimate, la séance de vitesse du mercredi, le renfo, la natation du mardi et les courses. Au printemps s’y ajoutent les sorties longues du bloc trail, l’eau libre avant le tri et la répétition du vélo trip. Une séance clé qui saute peut changer de jour dans sa semaine ; la vitesse et le renfo, pas la veille d’un ultimate.',
  },
  {
    id: 'base',
    name: 'Sans marque',
    text: 'Le volume qui construit : le vélo, le gainage, la sortie longue hors bloc trail, la natation du vendredi, les enchaînements. Un jour chargé, une séance sans marque se raccourcit ; si elle saute, rien à rattraper.',
  },
  { id: 'bonus', name: 'Bonus', text: 'Si l’envie est là, et sans regret si ça saute.' },
];

export const RULES = [
  { title: 'L’ultimate passe en premier.', text: 'Une séance qui fatigue trop pour l’entraînement du lendemain se raccourcit, ou saute.' },
  { title: 'Les sprints se font frais.', text: 'En début de séance, juste après l’échauffement, jamais en fin de sortie.' },
  { title: 'Avant un tournoi, rien de dur dans les 3 jours.', text: 'Une activation courte le mercredi, repos la veille. Le lundi d’après est léger, ou repos.' },
  { title: 'Le mardi, c’est calme.', text: 'Natation tranquille et gainage, entre deux ultimates : le seul jour sans effort de la semaine.' },
  { title: 'Une semaine qui déraille ne se rattrape pas.', text: 'On garde les séances clés, le reste saute.' },
  { title: 'Une semaine plus légère toutes les 4 à 5 semaines.', text: 'Elles sont déjà dans le plan, et les semaines de tournoi ou de course en font office.' },
  { title: 'Au-delà de 1 h 30, on mange en route.', text: 'Un gel ou une barre toutes les 30 à 40 min : pour le trail et le vélo trip, c’est un entraînement à part entière.' },
  { title: 'Les durées sont des repères.', text: 'Un jour de fatigue, on raccourcit.' },
];

// Après le programme du printemps
// Le vélo trip (du 14 juin au 4 juillet, en autonomie avec sacoches) : les repères du voyage
export const TRIP = {
  when: 'Du lundi 14 juin au dimanche 4 juillet, en autonomie avec sacoches',
  tips: [
    'Environ 2 500 km en 21 jours : 19 jours roulés, autour de 130 km, et 2 jours de repos, les dimanches 20 et 27 juin. Les distances des étapes sont des repères : une journée de montagne se raccourcit.',
    'Les trois premières étapes en dessous de 110 km : tu sors du N1, les jambes s’y font.',
    'En Z2 toute la journée : tu peux parler. Le cœur qui monte dans chaque côte se paie le lendemain.',
    'Manger toutes les 45 min en roulant, et un vrai repas midi et soir : une étape chargée de 130 km demande facilement 4 000 à 5 000 kcal sur la journée.',
    'Le matériel se teste le week-end du 1er mai : tente ou bivouac, sac de couchage, réchaud, chambres à air et rustines, multi-outil, chaîne graissée, lampe, crème contre les frottements.',
  ],
};

// Après le voyage
export const AFTER_JUNE = [
  {
    name: 'Triathlon M',
    when: 'Dimanche 29 août, date provisoire',
    text: '1,5 km, 40 km, 10 km. Le vélo trip laisse une très bonne base de vélo. Après le retour et Vichy, environ 7 semaines : remettre la course à pied (deux à trois sorties par semaine), la natation et l’eau libre, et des enchaînements. La phase 5 de la natation, vers le M, reste à écrire.',
  },
  {
    name: 'Trail de 50 km',
    when: 'Date à choisir',
    text: 'Le but : le tenir, comme le Beaujolais. Un bloc de 10 à 12 semaines, des sorties longues jusqu’à 4 h 30, du dénivelé et des descentes. Une course entre mi-octobre et mi-novembre laisse le temps après le M. Le bloc s’écrit dès que la course est choisie.',
  },
];

// ── Séances ─────────────────────────────────────────────────────────────────────
// Une séance s'écrit « Titre|détail ». Devant, son importance (2027-01-02) : « ! » clé, à
// garder même quand la semaine déraille ; « + » bonus, si l'envie est là ; rien : le reste
// du programme. Les courses sont toujours clés, l'ultimate du calendrier aussi.
// « SWIM » : la séance du programme natation ce jour-là. « ~conseil » : un conseil pour
// l'ultimate du calendrier ce jour-là (rien n'est ajouté s'il n'y a pas d'ultimate).
// Le type de séance se déduit du titre (kindOf).
const SWIM = 'SWIM';
const SWIM_KEY = '!SWIM'; // la natation A du mardi : la technique, là où le tri se joue
const SWIM_BONUS = '+SWIM';
const FOOT = '+Footing|40 min EF';
const CORE = 'Gainage et épaules|12 min : planche, gainage latéral, hollow, Y au sol';
const renfo = (nordic) => `!Renfo ultimate|30 min · Nordic ${nordic}`;
const RENFO = renfo('3 × 6');
const RENFO_SHORT = '!Renfo ultimate, version courte|15 min : Nordic 2 × 5, Copenhagen, Diver';
const bike = (d) => `Vélo|${d} en Z2`;
const long = (d) => `Sortie longue|${d}`;
// Les sorties longues du bloc trail : ce sont elles qui font tenir les 30 à 35 km
const trailLong = (d) => `!${long(d)}`;
const rest = (d = '') => `Repos|${d}`;
const FREE = 'Libre|';
// Le mercredi : vitesse et appuis d'abord, jambes fraîches, puis la partie principale
const APPUIS = '15 min EF, gammes, 6 démarrages de 15 m et 4 changements d’appui';
const wed = (title, main, total) => `!${title}|${APPUIS}, puis ${main}, 10 min EF · ${total}`;
const ACTIVATION = 'Activation|15 min EF, gammes, 4 démarrages de 15 m, 4 changements d’appui, 4 lignes droites · 30 min';

// d : du lundi au dimanche ; n : à noter ; k : r = course, t = tournoi, l = semaine plus légère
const WEEKS = [
  // ── Fondations ──
  {
    d: [[], [SWIM_KEY, CORE, FOOT], ['!Footing + démarrages|40 min EF, puis 6 démarrages de 15 m en accélérant progressivement · 45 min'], [rest()], [renfo('2 × 4'), SWIM_BONUS], [bike('1 h')], [long('1 h 05 EF')]],
    n: 'Semaine des fêtes, sans ultimate : le mixte reprend le lundi 4 janvier, l’open le jeudi 14. Nordic 2 × 4 et Copenhagen genou sur le canapé : les muscles s’y habituent sans courbatures.',
  },
  {
    d: [[], [SWIM_KEY, CORE, FOOT], [wed('30/30', '2 séries de 8 × 30/30 à 3′35-3′40 (3 min de trot entre les séries)', '50 min')], [rest()], [renfo('2 × 5'), SWIM_BONUS], [bike('1 h 15')], [long('1 h 10 EF')]],
    n: 'À chaque ultimate, l’échauffement complet avant le premier sprint.',
  },
  {
    d: [[], [SWIM_KEY, CORE], [wed('Côtes courtes', '8 côtes de 10 s à fond (retour en marchant)', '45 min')], [], [renfo('3 × 5'), SWIM_BONUS], [bike('1 h 30')], [long('1 h 15 EF')]],
    n: 'Jeudi, le premier open : le mardi devient le jour calme, sans footing.',
  },
  {
    d: [[], [SWIM_KEY, CORE], [wed('Sprints répétés', '2 séries de 6 sprints de 30 m, un départ toutes les 25 s (4 min de trot entre les séries)', '50 min')], [], [RENFO, SWIM_BONUS], [bike('1 h 30')], [long('1 h 20 EF')]],
    n: 'Nordic 3 × 6 : on garde ce dosage toute la saison. Le Copenhagen passe le pied sur le canapé.',
  },
  {
    d: [[], [SWIM_KEY, CORE], ['!Fartlek|15 min EF, gammes, 10 × (1 min à 3′50, 1 min de trot), 10 min EF · 45 min'], [], [RENFO, SWIM_BONUS], [bike('1 h 15')], [long('1 h 10 EF')]],
    n: 'Semaine plus légère, un tiers de moins : le corps assimile.',
    k: 'l',
  },
  // ── Vitesse et appuis ──
  {
    d: [[], [SWIM_KEY, CORE], [wed('200 m', '10 × 200 m en 42 s environ (1 min de trot entre)', '50 min')], [], [RENFO, SWIM_BONUS], [bike('1 h 30')], [long('1 h 20 EF')]],
    n: 'Un 200 m en 42 s, c’est 3′30 par km : plus vite que l’allure 10 km, pour la vitesse de l’ultimate.',
  },
  {
    d: [
      [],
      [SWIM_KEY, RENFO_SHORT],
      ['Rappel d’allure|15 min EF, gammes, 4 démarrages, puis 2 × 2 km à 4′10 (2 min de trot entre), 10 min EF · 45 min'],
      ['~en mode léger : 15 km samedi'],
      [rest()],
      ['Course : 15 km de Saint-Germain-en-Laye|9 h 45. 15 min EF + 3 lignes droites, départ à 4′10-4′15, et on accélère après le 10e km si ça va.'],
      ['Vélo|40 min très facile, ou rien'],
    ],
    n: 'Le 15 km se court avec la forme du moment : une belle sortie au seuil, sans affûtage.',
    k: 'r',
  },
  {
    d: [['~si les jambes ont récupéré du 15 km'], [SWIM_KEY, CORE], [wed('Sprints répétés', '2 séries de 6 sprints de 30 m, un départ toutes les 25 s (4 min de trot entre les séries)', '50 min')], [], [RENFO, SWIM_BONUS], [bike('1 h 30')], [long('1 h 20 EF, sur chemins')]],
  },
  {
    d: [[], [SWIM_KEY, CORE], [wed('30/30', '2 séries de 10 × 30/30 à 3′35-3′40 (3 min de trot entre les séries)', '55 min')], [], [RENFO, SWIM_BONUS], [bike('1 h 30')], [long('1 h 30 de trail en EF, environ 400 m D+')]],
    n: 'Dimanche : premiers dénivelés, pour préparer le trail.',
  },
  {
    d: [
      [],
      [SWIM_KEY, RENFO_SHORT],
      ['Rappel d’allure|15 min EF, gammes, 4 démarrages, puis 3 × 1000 m à 4′00-4′05 (2 min de trot entre), 10 min EF · 45 min'],
      ['~en mode léger : 10 km samedi'],
      [rest()],
      ['Course : 10 km d’Oullins|19 h. Dernier vrai repas vers 15 h 30, 15 min EF + 3 lignes droites vers 18 h 30. Départ à 4′05, 5 km vers 20′20, puis on accélère sur les 2 derniers km si ça va.'],
      ['Footing|50 min EF en nature, sans montre'],
    ],
    n: 'Le 10 km passe en dernier dans tes objectifs : on le court avec la forme du moment. Autour de ton record de 40′30, ce serait déjà une belle course.',
    k: 'r',
  },
  // ── Trail ──
  {
    d: [[], [SWIM_KEY, CORE], [wed('Côtes', '8 × 1 min en montée à 8 sur 10 (retour en trottinant)', '50 min')], [], [RENFO, SWIM_BONUS], [bike('1 h 30')], [trailLong('2 h de trail en EF, environ 600 m D+ ; on marche les montées raides')]],
    n: 'Descentes souples, à petits pas : ce sont elles qui fatiguent les cuisses.',
  },
  {
    d: [[], [SWIM_KEY, CORE], [wed('Sprints répétés', '3 séries de 6 sprints de 30 m, un départ toutes les 25 s (4 min de trot entre les séries)', '55 min')], [], [RENFO, SWIM_BONUS], ['Enchaînement|vélo 1 h 15 en Z2, puis 15 min de course en EF juste après'], [trailLong('2 h 15 de trail, environ 900 m D+ ; essayer gels, barres et boisson')]],
    n: 'Samedi : ton premier enchaînement vélo → course, une étape de ta quête Triathlon S.',
  },
  {
    d: [[], [SWIM_KEY, CORE], [wed('Seuil en montée', '4 × 5 min en montée régulière à l’effort du seuil (2 min de trot entre)', '55 min')], [], [RENFO, SWIM_BONUS], ['Vélo|1 h 15 en Z2, ou repos'], [trailLong('2 h 45 de trail, 1 000 à 1 200 m D+, avec la tenue, le sac et le ravitaillement du jour J')]],
    n: 'La plus longue sortie du printemps : la répétition du trail.',
  },
  {
    d: [[], [SWIM_KEY, RENFO_SHORT], [ACTIVATION], ['~en mode léger : tournoi samedi'], [rest('veille de tournoi')], [], []],
    n: 'Premier tournoi de la saison : on arrive frais. Le tournoi remplace la sortie longue.',
    k: 't',
  },
  {
    d: [
      ['~en mode léger ou repos : lendemain de tournoi, et le trail dimanche'],
      [SWIM_KEY, CORE],
      ['Footing + seuil|40 min EF, dont 3 × 3 min à 4′15-4′20'],
      ['~en mode léger : trail dimanche'],
      [rest()],
      ['Footing|20 min de trot, puis 3 lignes droites'],
      ['Course : Trail Beaujolais|30 à 35 km. Partir en EF, marcher les montées raides dès le début, manger toutes les 30 à 40 min (40 à 60 g de glucides par heure). Le but : finir bien, sans se cramer pour l’ultimate.'],
    ],
    k: 'r',
  },
  // ── Tournois et triathlon S ──
  {
    d: [['~plutôt repos : lendemain du trail'], [SWIM_KEY, CORE], ['Vélo|45 min très facile, ou repos'], ['~si descendre les escaliers ne fait plus mal aux cuisses'], [RENFO, SWIM_BONUS], ['Vélo|1 h 30 tranquille'], ['Footing|45 min EF']],
    n: 'Semaine de récupération : pas de course avant dimanche, et l’ultimate reprend quand les cuisses ont récupéré.',
    k: 'l',
  },
  {
    d: [[], [SWIM_KEY, CORE], [wed('Sprints répétés', '2 séries de 8 sprints de 30 m, un départ toutes les 25 s (4 min de trot entre les séries)', '55 min')], [], [RENFO, SWIM], ['Vélo|2 h en Z2, dont 3 × 8 min en tempo (5 min tranquille entre)'], [long('1 h 15 EF')]],
    n: 'Le triathlon prend le relais : la natation du vendredi n’est plus un bonus. Inscription au tri de Laffrey, si ce n’est pas déjà fait (triathlon-laffrey.fr).',
  },
  {
    d: [[], [SWIM_KEY, CORE], [wed('30/30', '2 séries de 10 × 30/30 à 3′35-3′40 (3 min de trot entre les séries)', '55 min')], [], [RENFO, SWIM], ['!Vélo|répétition du vélo trip, jour 1 : 100 km en Z2 avec tout le matériel, et la nuit dehors (bivouac ou camping)'], ['!Vélo|répétition du vélo trip, jour 2 : 70 à 80 km chargé, tranquille']],
    n: 'Ce week-end, la répétition du vélo trip : deux jours chargé, avec une nuit dehors. Tente, réchaud, sacoches, réparations : tout ce qui manque se voit là. Pas de sortie longue en course cette semaine.',
  },
  {
    d: [[], [SWIM_KEY, CORE], [wed('200 m', '10 × 200 m en 42 s environ (1 min de trot entre)', '50 min')], [], [RENFO, SWIM], ['Enchaînement|vélo 1 h 45 en Z2, puis 20 min de course à 4′10-4′15 dès la 5e minute'], ['!Eau libre + footing|1re sortie en lac si un lac surveillé ouvre (15 à 20 min), puis 45 min EF']],
    n: 'Après le vélo, les 5 premières minutes de course paraissent lourdes : ça passe. Eau libre : jamais seul, combinaison, bonnet voyant.',
  },
  {
    d: [[], [SWIM_KEY, RENFO_SHORT], [ACTIVATION], ['~en mode léger : tournoi samedi'], [rest('veille de tournoi')], [], []],
    n: 'Semaine de tournoi : l’enchaînement attendra.',
    k: 't',
  },
  {
    d: [['~en mode léger : lendemain de tournoi'], [SWIM_KEY, CORE], ['Activation + allure tri|15 min EF, gammes, 4 démarrages, puis 4 × 4 min à 4′10-4′15 (2 min de trot entre), 10 min EF · 45 min'], ['~en mode léger : tournoi samedi'], [rest('veille de tournoi')], [], []],
    n: 'Deux tournois de suite : semaine d’entretien.',
    k: 't',
  },
  {
    d: [['~si les jambes ont récupéré des tournois'], [SWIM_KEY, CORE], [wed('Allure tri', '3 × 2 km à 4′10-4′15 (2 min de trot entre)', '55 min')], [], [RENFO, SWIM], ['Enchaînement|vélo 1 h 15 dont 20 min en tempo, puis 25 min de course dont 10 min à 4′10-4′15'], ['!Eau libre + footing|20 à 30 min de nage en lac, puis 45 min EF']],
    n: 'Dernière grosse semaine avant le tri et le N1. Regarder le profil du parcours vélo et l’aire de transition.',
  },
  {
    d: [
      ['~en mode léger'],
      ['Natation courte|20 à 30 min, avec 4 × 50 m vite', RENFO_SHORT],
      ['Rappel d’allure|30 min, dont 3 × 3 min à 4′10', 'Vélo|40 min, dont 3 × 3 min appuyés'],
      ['~en mode léger, ou repos : tri samedi'],
      [rest('sac prêt')],
      ['Course : Triathlon S de Laffrey|750 m de nage, 20,5 km de vélo, 5,4 km de course'],
      ['Vélo|45 min très facile avec le vélo chargé, pour régler selle et sacoches'],
    ],
    n: 'Le tri compte, et le N1 arrive dans une semaine : on le court à fond, puis on récupère. Dimanche, juste un tour avec le vélo du voyage.',
    k: 'r',
  },
  // ── N1 open ──
  {
    d: [['~en mode léger : 2 jours après le tri'], [SWIM_KEY, CORE], [ACTIVATION], ['~en mode léger : N1 samedi'], [rest('veille du N1')], [], []],
    n: 'Le N1 open, l’objectif de la saison : rien de dur cette semaine, du sommeil, et l’échauffement complet avant chaque match. Le vélo trip part lundi : sacoches faites avant le tournoi, pour n’avoir rien à préparer dimanche soir.',
    k: 't',
  },
  // ── Vélo trip ──
  {
    d: [['Vélo trip, étape 1|90 km en Z2, tranquille : lendemain du N1'], ['Vélo trip, étape 2|100 km en Z2'], ['Vélo trip, étape 3|110 km en Z2'], ['Vélo trip, étape 4|120 km en Z2'], ['Vélo trip, étape 5|130 km en Z2'], ['Vélo trip, étape 6|130 km en Z2'], ['Repos|jour de repos du voyage : manger, dormir, laver, régler le vélo']],
    n: 'Le vélo trip part le lendemain du N1 : trois premières étapes courtes, le temps que les jambes s’y fassent. Les distances se calent sur le parcours.',
  },
  {
    d: [['Vélo trip, étape 7|140 km en Z2'], ['Vélo trip, étape 8|140 km en Z2'], ['Vélo trip, étape 9|150 km en Z2'], ['Vélo trip, étape 10|140 km en Z2'], ['Vélo trip, étape 11|150 km en Z2'], ['Vélo trip, étape 12|140 km en Z2'], ['Repos|jour de repos du voyage : manger, dormir, laver, régler le vélo']],
    n: 'Le rythme du voyage : 140 à 150 km par jour. Une journée qui monte se raccourcit.',
  },
  {
    d: [['Vélo trip, étape 13|150 km en Z2'], ['Vélo trip, étape 14|140 km en Z2'], ['Vélo trip, étape 15|150 km en Z2'], ['Vélo trip, étape 16|140 km en Z2'], ['Vélo trip, étape 17|150 km en Z2'], ['Vélo trip, étape 18|130 km en Z2'], ['Vélo trip, étape 19|100 km en Z2 : l’arrivée']],
    n: 'Dernière semaine du voyage : environ 2 500 km à l’arrivée, dimanche 4 juillet.',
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

// L'importance d'une séance : level key (clé), base ou bonus, d'après la marque devant elle
const MARKS = { '!': 'key', '+': 'bonus' };
export const LEVELS = ['key', 'base', 'bonus'];

const toSession = (spec, key) => {
  const mark = MARKS[spec[0]] ?? null;
  const text = mark ? spec.slice(1) : spec;
  const bonus = mark === 'bonus';
  if (text === SWIM) {
    const sw = sessionOn(key);
    return {
      id: `${key}:swim`,
      key,
      kind: 'swim',
      bonus,
      level: mark ?? 'base',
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
    level: mark ?? (kind === 'race' ? 'key' : 'base'),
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
    level: 'key',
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

// Les jours où une séance cochée du programme est affichée (déplacements compris), du plus
// récent au plus ancien : ceux que « Jours précédents » d'Aujourd'hui garde même sans tâche.
// L'ultimate n'y est pas : sa coche vit dans la Semaine.
export function sportDoneDays(store) {
  const ids = Object.keys(store?.done ?? {}).filter((id) => isPlanDone(store, id));
  const weeks = new Set(ids.map((id) => weekIndexOf(id.slice(0, 10))).filter((i) => i >= 0 && i < WEEK_COUNT));
  return [...weeks]
    .flatMap((i) => planWeek(weekStart(i), store))
    .filter((d) => d.sessions.some((s) => s.checkable && isPlanDone(store, s.id)))
    .map((d) => d.key)
    .sort()
    .reverse();
}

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
// et ceux de l'ultimate : Copenhagen (adducteurs), sauts avec réception tenue (genoux et
// chevilles), Y au sol (épaule du lancer), mollets.
const fromRenfo = (id, patch = {}) => ({ id, ...RENFO_EXERCISES[id], ...patch });

export const EXERCISES = {
  nordic: fromRenfo('nordic', {
    name: 'Nordic',
    cue: 'Le plus important pour protéger les ischios : il réduit d’environ moitié le risque de blessure, d’après les études. Pas plus de 2 fois par semaine.',
  }),
  copenhagen: {
    id: 'copenhagen',
    name: 'Copenhagen (adducteurs)',
    how: 'En gainage latéral sur l’avant-bras, la jambe du dessus posée sur le canapé. Tu montes les hanches en appuyant la jambe sur le canapé, l’autre jambe remonte sous lui, puis tu redescends en 3 secondes.',
    cue: 'Les adducteurs encaissent chaque changement d’appui. Chez les footballeurs, cet exercice réduit d’environ 40 % les problèmes d’adducteurs. Les 3 premières semaines, le genou sur le canapé plutôt que le pied : c’est plus facile.',
  },
  sauts: {
    id: 'sauts',
    name: 'Sauts sur une jambe, réception tenue',
    how: 'Un saut vers l’avant sur une jambe, et tu te réceptionnes sur la même, genou fléchi, sans bouger pendant 2 secondes. Tu repars de là.',
    cue: 'Le genou reste aligné avec le pied, sans rentrer vers l’intérieur : c’est la réception des sauts et des freinages de l’ultimate, celle qui protège genoux et chevilles.',
  },
  diver: fromRenfo('diver', {
    how: 'Debout sur une jambe, genou un peu fléchi. Tu bascules le buste en avant, bras tendus devant, pendant que l’autre jambe part en arrière.',
  }),
  mollets: {
    id: 'mollets',
    name: 'Mollets sur une marche, sur une jambe',
    how: 'L’avant du pied au bord d’une marche, une main au mur. Tu montes sur la pointe, puis tu descends lentement, le talon sous le niveau de la marche.',
    cue: 'La descente en 3 secondes compte le plus : elle renforce le tendon d’Achille pour les démarrages, les sauts et le trail.',
  },
  planche: fromRenfo('planche'),
  lateral: fromRenfo('lateral', {
    how: 'Sur le côté, en appui sur un avant-bras, le coude sous l’épaule, et sur le bord des pieds. Le corps reste droit des chevilles à la tête.',
  }),
  hollow: fromRenfo('hollow'),
  ysol: {
    id: 'ysol',
    name: 'Y au sol',
    how: 'À plat ventre, bras tendus devant en Y, pouces vers le plafond. Tu décolles les bras du sol en serrant le bas des omoplates, 2 secondes en haut, puis tu redescends.',
    cue: 'Pour l’épaule du lancer : ce sont les muscles qui tiennent l’omoplate. Léger et lent, sans hausser les épaules.',
  },
};

// [id, dosage] de chaque séance de renfo
export const RENFO_LIST = [
  ['nordic', '3 × 6'],
  ['copenhagen', '3 × 6 par côté'],
  ['sauts', '3 × 5 par côté'],
  ['diver', '3 × 8 par côté'],
  ['mollets', '3 × 15 par côté'],
  ['lateral', '2 × 30 s par côté'],
];
export const RENFO_SHORT_LIST = [
  ['nordic', '2 × 5'],
  ['copenhagen', '2 × 6 par côté'],
  ['diver', '2 × 8 par côté'],
];
export const CORE_LIST = [
  ['planche', '3 × 40 s'],
  ['lateral', '2 × 30 s par côté'],
  ['hollow', '3 × 20 s'],
  ['ysol', '2 × 12'],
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
  '4 changements d’appui progressifs, à 50 puis 70 %.',
  '4 à 6 accélérations progressives, de 60 à 90 %, avant le premier sprint à fond.',
];

// Le risque de rechute, depuis la reprise de l'ultimate
export const ISCHIO_NOTE =
  'Tu sprintes sans douleur, l’ultimate reprend. Le risque de rechute reste le plus fort dans les deux mois qui suivent la reprise, donc jusqu’à fin février environ.';

// Si l'ischio tire
export const ISCHIO_SIGNALS = [
  'Pendant une séance : elle devient de l’EF, sans vitesse.',
  'Douleur au-dessus de 3 sur 10, ou pire le lendemain matin : quelques jours sans vitesse ni ultimate, et le renfo en version courte.',
  'Un « clac », un gros bleu ou une faiblesse : consultation rapide.',
];

// Comment lire une séance de course
export const READING = {
  example: '« 4 × 5 min en montée (2 min de trot entre) »',
  text: 'Quatre fois 5 minutes en montée, avec 2 minutes de trot entre chaque. Chaque séance donne l’échauffement, la partie principale et le retour au calme ; la durée après le point (« · 55 min ») est celle de la séance entière.',
};
export const PACES_INTRO =
  'Ton record est à 40′30, ton dernier 10 km à 43′30, un jour sans forme. Les courses sur route passent après l’ultimate : les allures servent surtout à doser les séances.';

// Les mots des séances de course et de vélo. match : repère le mot dans une séance.
export const TERMS = [
  { id: 'demarrages', name: 'Démarrages', text: '15 m en partant arrêté, comme sur un démarquage : 3 ou 4 appuis explosifs, buste penché en avant, puis tu relâches. Varie le départ : de face, de côté, en pivotant.', match: /démarrages/ },
  { id: 'appuis', name: 'Changements d’appui', text: 'Tu cours à 70 %, tu plantes le pied extérieur et tu repars à 45°, puis à 90° : genou fléchi au-dessus du pied, bassin bas. Le geste du démarquage, celui qui protège genou et cheville quand il est propre.', match: /changements? d’appui/ },
  { id: 'sprints', name: 'Sprints répétés', text: 'Des sprints de 30 m à fond avec peu de récupération, comme l’enchaînement des points : « un départ toutes les 25 s », c’est sprinter, puis revenir en marchant jusqu’au départ suivant.', match: /sprints de 30 m/ },
  { id: 'activation', name: 'Activation', text: 'Deux ou trois jours avant un tournoi ou une course : quelques démarrages et appuis pour réveiller les jambes, sans les fatiguer.', match: /Activation/ },
  { id: 'ef', name: 'EF, endurance fondamentale', text: '5′00 à 5′30 par km. Tu peux parler en phrases complètes : c’est la plupart de tes kilomètres.', match: /\bEF\b/ },
  { id: 'seuil', name: 'Seuil', text: '4′15-4′25 par km. Dur mais tenable une heure : trois ou quatre mots à la fois.', match: /seuil/i },
  { id: 'a10', name: 'Allure 10 km', text: '4′00 à 4′05 par km : autour de ton record de 40′30.', match: /4′00|4′05/ },
  { id: 'atri', name: 'Allure tri', text: '4′10 à 4′15 par km : la course du triathlon, après le vélo, et le départ du 15 km.', match: /4′10/ },
  { id: 'trente', name: '30/30', text: '30 secondes vite (3′35-3′40 par km), 30 secondes de trot. « 2 séries de 8 × 30/30 » : 8 fois de suite, 3 min de trot, puis encore 8 fois.', match: /30\/30/ },
  { id: 'deux', name: '200 m', text: 'Un 200 m en 42 s environ, soit 3′30 par km : vite et relâché, foulée propre.', match: /200 m/ },
  { id: 'fartlek', name: 'Fartlek', text: 'Des accélérations au feeling au milieu d’un footing, ici 1 min vite et 1 min de trot.', match: /fartlek/i },
  { id: 'cotes', name: 'Côtes', text: 'À l’effort, 8 sur 10 (côtes courtes : à fond, 10 s) : en montée, l’allure ne veut rien dire. Petits pas, bras actifs, et retour en trottinant ou en marchant.', match: /côtes|montée/i },
  { id: 'lignes', name: 'Lignes droites', text: '80 à 100 m en accélérant peu à peu jusqu’à 90 % environ, retour en marchant. Elles travaillent la foulée, sans fatiguer.', match: /lignes droites/ },
  { id: 'trot', name: 'Trot', text: 'Entre deux répétitions, on trottine très lentement, sans s’arrêter ni marcher.', match: /trot/ },
  { id: 'dplus', name: 'D+', text: 'Le dénivelé positif cumulé : la somme de toutes les montées de la sortie.', match: /D\+/ },
  { id: 'ravito', name: 'Manger en route', text: 'Au-delà de 1 h 30 : un gel ou une barre toutes les 30 à 40 min en courant, toutes les 45 min à vélo (40 à 60 g de glucides par heure), et boire un peu à chaque fois.', match: /gels|ravitaillement|glucides|manger/ },
  { id: 'z2', name: 'Vélo en Z2', text: 'Tu peux parler, environ 65 à 75 % de ta FC max. La plupart de tes sorties vélo, et l’allure du vélo trip.', match: /Z2|tranquille|très facile/ },
  { id: 'tempo', name: 'Tempo', text: 'Plus appuyé, phrases courtes : ce que tu tiendrais une heure, environ 80 à 85 % de ta FC max.', match: /tempo|appuyés/ },
  { id: 'ench', name: 'Enchaînement', text: 'La course à pied juste après le vélo, sans pause, comme en triathlon. Les 5 premières minutes paraissent lourdes : ça passe.', match: /enchaînement/i },
  { id: 'eau', name: 'Eau libre', text: 'Jamais seul, combinaison, bonnet voyant. Quelques minutes pour se faire au froid, puis tu lèves les yeux toutes les 6 à 8 brasses pour viser.', match: /eau libre|lac/i },
];

export const termsOf = (s) => TERMS.filter((t) => t.match.test(`${s.title} ${s.detail ?? ''}`));

export const PACES = [
  { name: 'EF, endurance fondamentale', pace: '5′00 – 5′30', how: 'Tu parles en phrases complètes.', w: 35 },
  { name: 'Seuil', pace: '4′15 – 4′25', how: 'Dur mais tenable une heure.', w: 76 },
  { name: 'Allure tri', pace: '4′10 – 4′15', how: 'La course du triathlon, et le départ du 15 km.', w: 80 },
  { name: 'Allure 10 km', pace: '4′00 – 4′05', how: 'Le 6 mars : autour de ton record.', w: 86 },
  { name: '30/30', pace: '3′35 – 3′40', how: 'Presque à fond, foulée propre.', w: 93 },
  { name: '200 m', pace: '3′30', how: '42 s environ, vite et relâché.', w: 97 },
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
