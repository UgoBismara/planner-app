// Reliques de Wikichasse, façon Slay the Spire : chaque boss vaincu laisse choisir
// une relique parmi trois. Une relique est un bonus permanent, toujours actif, qui
// ne prend pas d'emplacement d'atout.
//
// Enregistré sous RELICS_KEY, par l'appli seule : { [semaine du boss]: { id, on } },
// `on` étant le jour du choix. Une relique compte pour les captures faites à partir
// de ce jour : le passé n'est jamais réécrit, tout reste recalculable (multijoueur).
// Les trois reliques proposées pour une semaine sont tirées de la semaine (même
// tirage partout), parmi celles qu'on n'a pas encore.
import { hash32, rarityOf } from './wikimasters.js';

export const RELICS_KEY = 'wikichasse-reliques';
export const RELIC_CHOICES = 3; // 4 avec la recherche « Reliquaire »

// effect(card, info) → { add } | { mult } | null, comme les atouts (info : voir wikiAtouts.js)
// Effets hors cartes : rerolls (+ relances par jour), bossMult (dégâts contre le boss),
// quizXp (XP par bonne réponse au quiz), defiPoints (points par défi réussi)
export const RELICS = [
  {
    id: 'plume',
    name: 'Plume d’oie',
    desc: '+10 XP sur toutes les captures',
    effect: () => ({ add: 10 }),
  },
  {
    id: 'loupe',
    name: 'Loupe',
    desc: '+25 XP pour une carte à moins de 100 vues en 30 jours',
    effect: (c) => (typeof c.views === 'number' && c.views < 100 ? { add: 25 } : null),
  },
  {
    id: 'sablier',
    name: 'Sablier',
    desc: '+20 XP pour une carte tirée un autre jour',
    effect: (c, i) => (i.late ? { add: 20 } : null),
  },
  {
    id: 'banniere',
    name: 'Bannière',
    desc: '+50 XP pour la carte commune capturée le jour même',
    effect: (c, i) => (i.commune ? { add: 50 } : null),
  },
  {
    id: 'fer',
    name: 'Fer à cheval',
    desc: '×1,5 pour une carte brillante',
    effect: (c, i) => (i.shiny ? { mult: 1.5 } : null),
  },
  {
    id: 'sceptre',
    name: 'Sceptre',
    desc: '×1,25 pour une carte Rare',
    effect: (c) => (rarityOf(c).id === 'rare' ? { mult: 1.25 } : null),
  },
  {
    id: 'pierre',
    name: 'Pierre de lune',
    desc: '×1,5 pour une carte Épique ou Légendaire',
    effect: (c) => (['epic', 'legendary'].includes(rarityOf(c).id) ? { mult: 1.5 } : null),
  },
  {
    id: 'encrier',
    name: 'Encrier',
    desc: '+5 XP par mot du titre (jusqu’à +25)',
    effect: (c) => {
      const words = c.title.split(/[\s'’-]+/).filter(Boolean).length;
      return { add: Math.min(25, 5 * words) };
    },
  },
  {
    id: 'cle',
    name: 'Clé du donjon',
    desc: 'Dégâts contre le boss ×1,5',
    bossMult: 1.5,
  },
  {
    id: 'de',
    name: 'Dé pipé',
    desc: '+1 relance par jour',
    rerolls: 1,
  },
  {
    id: 'parchemin',
    name: 'Parchemin',
    desc: '+10 XP par bonne réponse au quiz du jour',
    quizXp: 10,
  },
  {
    id: 'bourse',
    name: 'Bourse de cuir',
    desc: '+2 points de recherche par défi du jour réussi',
    defiPoints: 2,
  },
];

export const relicById = (id) => RELICS.find((r) => r.id === id);

// Reliques actives à une date : celles choisies au plus tard ce jour-là
export function relicsOn(picks, date) {
  return Object.values(picks ?? {})
    .filter((p) => p?.on && p.on <= date && relicById(p.id))
    .map((p) => p.id);
}

// Reliques proposées pour le boss d'une semaine, parmi celles pas encore choisies
// (les `count` premières d'un ordre tiré de la semaine : la 4e du « Reliquaire »
// s'ajoute aux trois habituelles)
export function relicOffer(week, picks, count = RELIC_CHOICES) {
  const owned = new Set(Object.values(picks ?? {}).map((p) => p?.id));
  return RELICS.filter((r) => !owned.has(r.id))
    .sort((a, b) => hash32(`relic:${week}:${a.id}`) - hash32(`relic:${week}:${b.id}`))
    .slice(0, count);
}

// killedWeeks : semaines dont le boss est vaincu (bossBoard) ; extra : choix en plus
// offerts par le Labo (clés hors semaines, après les boss) ; choices : reliques proposées
export function relicBoard({ picks = {}, killedWeeks = [], extra = [], choices = RELIC_CHOICES }) {
  const owned = Object.entries(picks)
    .filter(([, p]) => relicById(p?.id))
    .map(([week, p]) => ({ week, ...p }))
    .sort((a, b) => a.week.localeCompare(b.week));
  // Plus aucune relique à gagner : les boss suivants n'en proposent plus
  const left = RELICS.length - owned.length;
  const pending = left > 0 ? [...killedWeeks.filter((w) => !picks[w]).sort(), ...extra.filter((k) => !picks[k])] : [];
  const week = pending[0] ?? null;
  return {
    owned,
    pending,
    week,
    offer: week ? relicOffer(week, picks, choices) : [],
    total: RELICS.length,
  };
}

// Somme d'un effet hors carte sur les reliques actives à `date`
export const relicSum = (ids, key) => ids.reduce((s, id) => s + (relicById(id)?.[key] ?? 0), 0);
export const relicProduct = (ids, key) => ids.reduce((p, id) => p * (relicById(id)?.[key] ?? 1), 1);
