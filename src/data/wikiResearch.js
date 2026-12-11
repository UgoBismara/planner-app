// Recherches de Wikichasse : les captures rapportent des points de recherche,
// dépensés pour débloquer des améliorations du jeu. Comme l'XP, les points gagnés
// sont recalculés à partir des captures ; seules les recherches débloquées (et les
// relances utilisées) sont enregistrées, sous RESEARCH_KEY, écrite par l'appli seule.
import { REPAIR_CAPTURES, SHINY_RATE, captureDays, isDrawCard, isShiny, rarityOf } from './wikimasters.js';
import { ASC_AHEAD } from './wikiBoss.js';
import { POTION_TTL } from './wikiPotions.js';

export const RESEARCH_KEY = 'wikimasters-research';
export const EMPTY_RESEARCH = { unlocked: {}, rerolls: {} };

// Points par carte capturée selon sa rareté, plus un forfait par jour de capture
// et par journée parfaite
export const POINTS_BY_RARITY = { common: 1, uncommon: 2, rare: 4, epic: 8, legendary: 20 };
export const POINTS_PER_DAY = 1;
export const POINTS_PER_PERFECT_DAY = 3;

export const BRANCHES = [
  { id: 'collect', name: 'Collecte', desc: 'Plus de cartes chaque jour' },
  { id: 'flair', name: 'Flair', desc: 'De meilleures cartes' },
  { id: 'lore', name: 'Savoir', desc: 'Plus d’XP, des séries plus solides' },
  { id: 'fortune', name: 'Fortune', desc: 'Coffres, quêtes et cartes brillantes' },
  { id: 'arena', name: 'Arène', desc: 'Boss, défis, quiz et Plus ou moins · dès le jour de la recherche' },
  { id: 'archives', name: 'Archives', desc: 'Reliques, albums et atouts' },
  // Branches du 2026-12-11 : toutes datées (actives à partir du jour de la recherche)
  { id: 'alchemy', name: 'Alchimie', desc: 'Des potions qui durent, plus nombreuses, plus fortes', isNew: true },
  { id: 'glass', name: 'Verrerie', desc: 'La mosaïque du jour', isNew: true },
  { id: 'atelier', name: 'Atelier', desc: 'Éditions et emplacements d’atouts', isNew: true },
  { id: 'fate', name: 'Destin', desc: 'Événements, série et Ascension', isNew: true },
];

// requires : recherche à débloquer avant. Dans chaque branche, l'ordre du tableau
// est l'ordre d'affichage.
export const RESEARCH = [
  { id: 'extra1', branch: 'collect', name: 'Filet élargi', desc: '+1 carte par jour', cost: 15 },
  { id: 'extra2', branch: 'collect', name: 'Grand filet', desc: '+1 carte par jour (soit +2)', cost: 45, requires: 'extra1' },
  { id: 'extra3', branch: 'collect', name: 'Chalutier', desc: '+1 carte par jour (soit +3)', cost: 120, requires: 'extra2' },
  { id: 'extra4', branch: 'collect', name: 'Flotte de pêche', desc: '+1 carte par jour (soit +4)', cost: 250, requires: 'extra3' },

  { id: 'reroll1', branch: 'flair', name: 'Relance', desc: 'Remplacer 1 carte du jour non capturée par jour', cost: 10 },
  { id: 'flair1', branch: 'flair', name: 'Flair', desc: 'Chaque jour, 1 carte du tirage est la plus lue de 3 candidates', cost: 30, requires: 'reroll1' },
  { id: 'reroll2', branch: 'flair', name: 'Double relance', desc: '2 relances par jour', cost: 40, requires: 'flair1' },
  { id: 'flair2', branch: 'flair', name: 'Flair aiguisé', desc: '3 cartes du tirage sur 3 candidates', cost: 90, requires: 'reroll2' },
  { id: 'reroll3', branch: 'flair', name: 'Triple relance', desc: '3 relances par jour', cost: 150, requires: 'flair2' },
  { id: 'pocket', branch: 'flair', name: 'Poche secrète', desc: '+1 emplacement d’atout', cost: 60, requires: 'reroll3' },

  { id: 'xp1', branch: 'lore', name: 'Érudition', desc: '+10 % d’XP sur tout', cost: 20 },
  { id: 'mission', branch: 'lore', name: 'Prime de mission', desc: 'Bonus de mission doublé (100 XP)', cost: 25, requires: 'xp1' },
  { id: 'freeze', branch: 'lore', name: 'Gel de série', desc: 'Une journée ratée par semaine ne casse pas la série', cost: 50, requires: 'mission' },
  { id: 'xp2', branch: 'lore', name: 'Haute érudition', desc: '+25 % d’XP sur tout (au lieu de 10 %)', cost: 80, requires: 'freeze' },
  { id: 'xp3', branch: 'lore', name: 'Omniscience', desc: '+50 % d’XP sur tout (au lieu de 25 %)', cost: 250, requires: 'xp2' },

  { id: 'chest1', branch: 'fortune', name: 'Coffre garni', desc: 'Butin des coffres +50 %', cost: 30 },
  { id: 'shiny1', branch: 'fortune', name: 'Lentille holographique', desc: 'Cartes brillantes presque 2× plus fréquentes (4 % → 7 %)', cost: 45, requires: 'chest1' },
  { id: 'quest1', branch: 'fortune', name: 'Contrats', desc: '4 quêtes par jour au lieu de 3', cost: 70, requires: 'shiny1' },
  { id: 'shiny2', branch: 'fortune', name: 'Prisme', desc: 'Les brillantes rapportent ×3 (au lieu de ×2)', cost: 120, requires: 'quest1' },
  { id: 'chest2', branch: 'fortune', name: 'Trésor royal', desc: 'Butin des coffres ×2 (au lieu de +50 %)', cost: 200, requires: 'shiny2' },

  // Arène : n'agit qu'à partir du jour de la recherche (voir dayEffects)
  { id: 'blade1', branch: 'arena', name: 'Pierre à aiguiser', desc: 'Dégâts contre le boss ×1,25', cost: 40 },
  { id: 'pm1', branch: 'arena', name: 'Seconde chance', desc: 'Plus ou moins : une erreur pardonnée par partie', cost: 60, requires: 'blade1' },
  { id: 'quiz1', branch: 'arena', name: 'Mémoire d’éléphant', desc: 'Quiz du jour : XP et points doublés', cost: 90, requires: 'pm1' },
  { id: 'defi1', branch: 'arena', name: 'Diplomatie', desc: 'Défi du jour réussi : récompense doublée (200 XP, 10 pts)', cost: 130, requires: 'quiz1' },
  { id: 'blade2', branch: 'arena', name: 'Lame runique', desc: 'Dégâts contre le boss ×1,6 (au lieu de ×1,25)', cost: 180, requires: 'defi1' },
  { id: 'boss2', branch: 'arena', name: 'Butin de guerre', desc: 'Boss vaincu : récompense doublée (400 XP, 30 pts)', cost: 250, requires: 'blade2' },

  { id: 'relic1', branch: 'archives', name: 'Reliquaire', desc: '4 reliques proposées au lieu de 3 après un boss', cost: 50 },
  { id: 'album1', branch: 'archives', name: 'Reliure dorée', desc: 'Page d’album complétée : récompense doublée (160 XP, 10 pts), dès le jour de la recherche', cost: 80, requires: 'relic1' },
  { id: 'dig', branch: 'archives', name: 'Fouilles', desc: 'Une relique de plus, à choisir tout de suite', cost: 150, requires: 'album1' },
  { id: 'pocket2', branch: 'archives', name: 'Double fond', desc: '+1 emplacement d’atout', cost: 300, requires: 'dig' },

  { id: 'alembic', branch: 'alchemy', name: 'Alambic', desc: 'Les potions s’éventent en 14 jours au lieu de 7', cost: 50 },
  { id: 'distill', branch: 'alchemy', name: 'Double distillation', desc: 'Chaque quiz parfait donne 2 potions', cost: 120, requires: 'alembic' },
  { id: 'concentrate', branch: 'alchemy', name: 'Élixir concentré', desc: 'Potions plus fortes : rage ×3, érudition ×2, pioche et relance +3, seconde vue +2', cost: 180, requires: 'distill' },
  { id: 'fountain', branch: 'alchemy', name: 'Fontaine de jouvence', desc: 'Une potion offerte chaque lundi', cost: 260, requires: 'concentrate' },

  { id: 'loupe', branch: 'glass', name: 'Loupe de verrier', desc: 'Mosaïque : 2 indices offerts chaque jour, en plus des captures', cost: 40 },
  { id: 'lynx', branch: 'glass', name: 'Œil de lynx', desc: 'Mosaïque résolue sans indice : +60 XP', cost: 80, requires: 'loupe' },
  { id: 'stained', branch: 'glass', name: 'Vitrail doré', desc: 'Mosaïque : XP et points doublés', cost: 140, requires: 'lynx' },

  { id: 'bench', branch: 'atelier', name: 'Établi', desc: 'Éditions plus rapides : 8, 24 et 60 déclenchements (au lieu de 10, 30 et 75)', cost: 70 },
  { id: 'varnish', branch: 'atelier', name: 'Vernis', desc: 'Éditions plus fortes : +40 %, +75 %, effet ×2,5 (au lieu de +25 %, +50 %, doublé)', cost: 140, requires: 'bench' },
  { id: 'ecrin', branch: 'atelier', name: 'Écrin', desc: 'L’atout du premier emplacement monte d’une édition', cost: 220, requires: 'varnish' },
  { id: 'pocket3', branch: 'atelier', name: 'Troisième poche', desc: '+1 emplacement d’atout', cost: 400, requires: 'ecrin' },

  { id: 'foresight', branch: 'fate', name: 'Clairvoyance', desc: 'Voir l’événement du lendemain', cost: 40 },
  { id: 'loaded', branch: 'fate', name: 'Pièce truquée', desc: 'Pari du copiste : deux chances sur trois de gagner', cost: 90, requires: 'foresight' },
  { id: 'patron', branch: 'fate', name: 'Mécénat', desc: 'Événements : points gagnés doublés', cost: 120, requires: 'loaded' },
  { id: 'rebirth', branch: 'fate', name: 'Plumes de phénix', desc: '« Jamais deux fois » : 2 captures suffisent au lieu de 3', cost: 160, requires: 'patron' },
  { id: 'rope', branch: 'fate', name: 'Corde de rappel', desc: 'Ascension : jusqu’à 5 niveaux au-dessus de ton record (au lieu de 3)', cost: 200, requires: 'rebirth' },
];

// Recherche fondamentale : à racheter sans fin, de plus en plus chère. Niveau n
// enregistré sous l'id `fond${n}` avec les autres recherches. Hors du compte des
// recherches (succès « Prix Nobel », compteur du Labo).
export const FOND = { name: 'Recherche fondamentale', xpPerLevel: 0.03, base: 100, step: 50 };
const FOND_ID = /^fond(\d+)$/;
export const fondNode = (n) => ({
  id: `fond${n}`,
  branch: 'fond',
  name: `${FOND.name} ${n}`,
  desc: `+${Math.round(FOND.xpPerLevel * 100)} % d’XP sur tout`,
  cost: FOND.base + FOND.step * (n - 1),
  requires: n > 1 ? `fond${n - 1}` : undefined,
});
export const fondLevel = (unlocked = {}) => {
  let n = 0;
  while (unlocked[`fond${n + 1}`]) n++;
  return n;
};

export const researchById = (id) => {
  const r = RESEARCH.find((x) => x.id === id);
  if (r) return r;
  const m = FOND_ID.exec(id ?? '');
  return m && Number(m[1]) >= 1 ? fondNode(Number(m[1])) : undefined;
};

// Recherches de l'arbre terminées (sans la recherche fondamentale)
export const researchCount = (unlocked = {}) => RESEARCH.filter((r) => unlocked[r.id]).length;

// Relique de plus offerte par « Fouilles » : clé de son choix sous RELICS_KEY
export const DIG_RELIC = 'labo-fouilles';

// Recherches qui n'agissent qu'à partir du jour où elles ont été faites : les
// récompenses déjà gagnées ne bougent pas (une recherche ne se rembourse pas sur le passé).
// La date à passer dépend de l'effet : jour de la capture, du quiz, de la potion bue…
export function dayEffects(unlocked = {}, date = '') {
  const on = (id) => Boolean(unlocked[id] && unlocked[id] <= date);
  return {
    bossMult: on('blade2') ? 1.6 : on('blade1') ? 1.25 : 1,
    bossRewardMult: on('boss2') ? 2 : 1,
    quizMult: on('quiz1') ? 2 : 1,
    defiMult: on('defi1') ? 2 : 1,
    pageMult: on('album1') ? 2 : 1,
    pmLives: on('pm1') ? 2 : 1,
    // Alchimie : durée (dernier jour frais d'une potion), potions par quiz parfait (jour
    // du quiz), potions renforcées (jour bu), potion du lundi
    potionTtl: on('alembic') ? 2 * POTION_TTL : POTION_TTL,
    potionsPerQuiz: on('distill') ? 2 : 1,
    potionPotency: on('concentrate'),
    freePotion: on('fountain'),
    // Verrerie (jour de la mosaïque)
    mosaicHints: on('loupe') ? 2 : 0,
    mosaicNoHintXp: on('lynx') ? 60 : 0,
    mosaicMult: on('stained') ? 2 : 1,
    // Atelier (jour de la capture)
    editionScale: on('bench') ? 0.8 : 1,
    editionBoosts: on('varnish') ? [0, 0.4, 0.75, 1.5] : null,
    ecrin: on('ecrin'),
    // Destin : événement de demain visible, pari, points des événements (jour de
    // l'événement), captures pour sauver la série (jour du retour), Ascension (fin de semaine)
    foresight: on('foresight'),
    flipOdds: on('loaded') ? 2 / 3 : 1 / 2,
    eventPointsMult: on('patron') ? 2 : 1,
    repairNeed: on('rebirth') ? REPAIR_CAPTURES - 1 : REPAIR_CAPTURES,
    ascAhead: on('rope') ? ASC_AHEAD + 2 : ASC_AHEAD,
  };
}

// Points des captures, des jours de capture et des journées parfaites (les
// brillantes comptent multiplié)
export function pointsEarned(cards, caught, fx = effectsOf()) {
  let pts = 0;
  const days = new Map();
  for (const c of cards) {
    if (caught[c.id]) pts += (POINTS_BY_RARITY[rarityOf(c).id] ?? 1) * (isShiny(c, fx.shinyRate) ? fx.shinyMult : 1);
    if (!isDrawCard(c)) continue;
    const d = days.get(c.date) ?? { total: 0, done: 0 };
    d.total++;
    if (caught[c.id]) d.done++;
    days.set(c.date, d);
  }
  for (const d of days.values()) if (d.done === d.total) pts += POINTS_PER_PERFECT_DAY;
  return pts + captureDays(cards, caught).size * POINTS_PER_DAY;
}

export const pointsSpent = (unlocked) =>
  Object.keys(unlocked ?? {}).reduce((s, id) => s + (researchById(id)?.cost ?? 0), 0);

// Effets cumulés des recherches débloquées
export function effectsOf(unlocked = {}) {
  const has = (id) => Boolean(unlocked[id]);
  return {
    extraCards: ['extra1', 'extra2', 'extra3', 'extra4'].filter(has).length,
    rerollsPerDay: has('reroll3') ? 3 : has('reroll2') ? 2 : has('reroll1') ? 1 : 0,
    flairCards: has('flair2') ? 3 : has('flair1') ? 1 : 0,
    xpMult: (has('xp3') ? 1.5 : has('xp2') ? 1.25 : has('xp1') ? 1.1 : 1) + fondLevel(unlocked) * FOND.xpPerLevel,
    missionMult: has('mission') ? 2 : 1,
    freeze: has('freeze'),
    chestMult: has('chest2') ? 2 : has('chest1') ? 1.5 : 1,
    shinyRate: has('shiny1') ? 0.07 : SHINY_RATE,
    shinyMult: has('shiny2') ? 3 : 2,
    questCount: has('quest1') ? 4 : 3,
    atoutSlots: ['pocket', 'pocket2', 'pocket3'].filter(has).length,
    relicChoices: has('relic1') ? 4 : 3,
    extraRelics: has('dig') ? [DIG_RELIC] : [],
    // Effets datés (Arène, Reliure dorée) en vigueur à une date
    day: (date) => dayEffects(unlocked, date),
  };
}

// État d'une recherche pour l'affichage : done | available | expensive | locked
export function statusOf(r, unlocked, points) {
  if (unlocked[r.id]) return 'done';
  if (r.requires && !unlocked[r.requires]) return 'locked';
  return points >= r.cost ? 'available' : 'expensive';
}
