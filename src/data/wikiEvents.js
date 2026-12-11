// Événement « ? » du jour, façon Slay the Spire : une petite scène tirée de la date
// (la même sur tous les appareils), avec deux choix. Le choix est définitif et ne
// vaut que pour ce jour-là : un gain immédiat, ou un effet sur la journée.
//
// Enregistré sous EVENTS_KEY, par l'appli seule : { [date]: index du choix }.
// Tout le reste se recalcule (multijoueur : même événement pour tous le même jour).
import { hash32, seededRandom } from './wikimasters.js';

export const EVENTS_KEY = 'wikichasse-evenements';
export const EVENT_START = '2026-12-11';

// Champs d'un choix (tous facultatifs) :
// - desc : l'effet sur la journée, en clair (gains et coûts sont affichés à part, voir optionParts)
// - xp, points : gain immédiat (points négatifs : un coût, refusé s'il n'y a pas assez de points)
// - flip : pari, gagné une fois sur deux (tiré de la date) → { xp }
// - effect(card, info) → { add } | { mult } : captures du jour, comme les atouts
// - bossMult, extraCards, rerolls, pmLives, quizMult, defiMult : effets de la journée
export const EVENTS = [
  {
    id: 'bouquiniste',
    name: 'Le bouquiniste ambulant',
    text: 'Un bouquiniste ouvre une caisse de vieux livres sous ton nez.',
    options: [
      { label: 'Acheter la caisse', points: -30, xp: 250 },
      { label: 'Feuilleter sur place', xp: 40 },
    ],
  },
  {
    id: 'inondation',
    name: 'Dégât des eaux',
    text: 'Une fuite inonde la salle des archives. Tu n’as le temps de sauver qu’une étagère.',
    options: [
      { label: 'Sauver les registres', points: 25 },
      { label: 'Sauver les fiches', desc: '+2 relances aujourd’hui', rerolls: 2 },
    ],
  },
  {
    id: 'copiste',
    name: 'Le pari du copiste',
    text: 'Un copiste s’ennuie et te propose de jouer à pile ou face.',
    options: [
      { label: 'Parier', flip: { xp: 300 } },
      { label: 'Refuser poliment', xp: 60 },
    ],
  },
  {
    id: 'moine',
    name: 'Le moine érudit',
    text: 'Un vieux moine t’arrête : « Je connais chaque article par cœur. »',
    options: [
      { label: 'Écouter sa leçon', desc: 'Captures du jour ×1,5', effect: () => ({ mult: 1.5 }) },
      { label: 'Lui demander une prière', xp: 50 },
    ],
  },
  {
    id: 'armurier',
    name: 'L’armurier des marges',
    text: 'Dans la marge d’un manuscrit, un armurier aiguise des plumes.',
    options: [
      { label: 'Faire aiguiser ta plume', desc: 'Dégâts contre le boss ×2 aujourd’hui', bossMult: 2 },
      { label: 'Vendre ta vieille plume', points: 20 },
    ],
  },
  {
    id: 'eboulement',
    name: 'Éboulement',
    text: 'Un pan de rayonnage s’effondre et laisse voir un passage.',
    options: [
      { label: 'Creuser', desc: '+1 carte au tirage du jour', extraCards: 1 },
      { label: 'Contourner', xp: 50 },
    ],
  },
  {
    id: 'devin',
    name: 'La diseuse de bonne aventure',
    text: 'Elle lit l’avenir dans les statistiques de consultation.',
    options: [
      { label: 'Tendre la main', desc: 'Plus ou moins : une erreur pardonnée de plus aujourd’hui', pmLives: 1 },
      { label: 'Passer ton chemin', xp: 40 },
    ],
  },
  {
    id: 'mecene',
    name: 'Le mécène',
    text: 'Un riche amateur veut financer tes recherches.',
    options: [
      { label: 'Accepter sa bourse', points: 40 },
      { label: 'Lui demander un tableau', desc: '+30 XP par capture aujourd’hui', effect: () => ({ add: 30 }) },
    ],
  },
  {
    id: 'grimoire',
    name: 'Le grimoire scellé',
    text: 'Un grimoire fermé par un sceau de cire tremble sur l’étagère.',
    options: [
      { label: 'Briser le sceau', desc: 'Captures du jour ×2', points: -20, effect: () => ({ mult: 2 }) },
      { label: 'Le laisser fermé', points: 15 },
    ],
  },
  {
    id: 'tresor',
    name: 'La carte au trésor',
    text: 'Une carte déchirée dépasse d’un atlas.',
    options: [
      { label: 'Suivre la carte', desc: 'Récompense du défi du jour ×2', defiMult: 2 },
      { label: 'La revendre', points: 20 },
    ],
  },
  {
    id: 'gazette',
    name: 'Le concours de la gazette',
    text: 'La gazette du quartier organise un concours de culture générale.',
    options: [
      { label: 'Participer', desc: 'Récompenses du quiz du jour ×2', quizMult: 2 },
      { label: 'Lire les résultats', xp: 40 },
    ],
  },
  {
    id: 'chat',
    name: 'Le chat de la bibliothèque',
    text: 'Le chat de la bibliothèque t’attend devant deux portes.',
    options: [
      { label: 'Le suivre à gauche', desc: '+1 carte au tirage du jour', extraCards: 1 },
      { label: 'Le suivre à droite', desc: '+1 relance aujourd’hui', rerolls: 1 },
    ],
  },
];

export const eventById = (id) => EVENTS.find((e) => e.id === id);

// Ce que fait un choix, en morceaux à afficher. lab : xpMult (multiplicateur du Labo),
// flipOdds (« Pièce truquée »), eventPointsMult (« Mécénat »)
export function optionParts(opt, { xpMult = 1, flipOdds = 1 / 2, eventPointsMult = 1 } = {}) {
  const parts = [];
  if (opt.points < 0) parts.push(`−${-opt.points} pts`);
  if (opt.xp) parts.push(`+${Math.round(opt.xp * xpMult)} XP`);
  if (opt.points > 0) parts.push(`+${opt.points * eventPointsMult} pts`);
  if (opt.flip) parts.push(`${flipOdds > 0.5 ? 'deux chances sur trois' : 'une chance sur deux'} : +${Math.round(opt.flip.xp * xpMult)} XP`);
  if (opt.desc) parts.push(opt.desc);
  return parts;
}

// Événement d'une date (même résultat partout)
export function eventOf(date) {
  const rnd = seededRandom(`event:${date}`);
  return EVENTS[Math.floor(rnd() * EVENTS.length)];
}

// Pari gagné ce jour-là ? Tirage fixé par la date ; odds : chances de gagner (½, ⅔
// avec « Pièce truquée » : un pari gagné à ½ l'est aussi à ⅔)
export const flipWon = (date, odds = 1 / 2) => (hash32(`event-flip:${date}`) % 10000) / 10000 < odds;

// picks : { [date]: index du choix } ; fxDay(date) : recherches datées du Destin
// (flipOdds, eventPointsMult) → gains, effets par jour, totaux
export function eventBoard({ picks = {}, today, fxDay = () => ({}) }) {
  let xp = 0;
  let points = 0;
  let chosen = 0;
  let flips = 0;
  let wins = 0;
  const byDay = new Map(); // date → [effet de la journée]
  for (const [date, idx] of Object.entries(picks ?? {})) {
    if (date < EVENT_START || date > today) continue;
    const ev = eventOf(date);
    const opt = ev.options[idx];
    if (!opt) continue;
    chosen++;
    const lab = fxDay(date);
    xp += opt.xp ?? 0;
    // Mécénat : seuls les gains doublent, pas les coûts
    points += (opt.points ?? 0) * ((opt.points ?? 0) > 0 ? (lab.eventPointsMult ?? 1) : 1);
    if (opt.flip) {
      flips++;
      if (flipWon(date, lab.flipOdds)) {
        wins++;
        xp += opt.flip.xp ?? 0;
      }
    }
    byDay.set(date, [{ ...opt, id: ev.id, name: ev.name }]);
  }
  return { xp, points, chosen, flips, wins, on: (date) => byDay.get(date) ?? [] };
}
