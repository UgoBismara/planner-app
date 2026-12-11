// Potions de Wikichasse, façon Slay the Spire : chaque quiz du jour parfait donne une
// potion (son type est tiré de la date : la même sur tous les appareils). On la boit
// le jour de son choix ; son effet vaut pour toute cette journée. Une potion non bue
// s'évente au bout de POTION_TTL jours.
//
// Enregistré sous POTIONS_KEY, par l'appli seule : { [jour du quiz parfait]: jour où
// elle a été bue }. Tout le reste se recalcule (multijoueur).
import { addDays, seededRandom } from './wikimasters.js';

export const POTIONS_KEY = 'wikichasse-potions';
export const POTION_START = '2026-12-11'; // premiers quiz parfaits qui en donnent une
export const POTION_TTL = 7;

// effect(card, info) → { add } | { mult } | null, comme les atouts (captures du jour)
// Effets hors cartes : bossMult (dégâts contre le boss), extraCards (cartes en plus au
// tirage du jour), rerolls (relances du jour), pmLives (erreurs pardonnées au Plus ou moins)
export const POTIONS = [
  { id: 'rage', name: 'Potion de rage', desc: 'Dégâts contre le boss ×2 aujourd’hui', color: '#ff453a', bossMult: 2 },
  { id: 'erudition', name: 'Élixir d’érudition', desc: 'XP des captures du jour ×1,5', color: '#bf5af2', effect: () => ({ mult: 1.5 }) },
  { id: 'pioche', name: 'Potion de pioche', desc: '+2 cartes au tirage du jour', color: '#30d158', extraCards: 2 },
  { id: 'relance', name: 'Potion de relance', desc: '+2 relances aujourd’hui', color: '#64d2ff', rerolls: 2 },
  { id: 'vue', name: 'Philtre de seconde vue', desc: 'Plus ou moins : une erreur pardonnée de plus aujourd’hui', color: '#ffd60a', pmLives: 1 },
];

export const potionById = (id) => POTIONS.find((p) => p.id === id);

// Potion gagnée par le quiz parfait d'une date
export function potionOf(date) {
  const rnd = seededRandom(`potion:${date}`);
  return POTIONS[Math.floor(rnd() * POTIONS.length)];
}

// perfectDays : Set des jours de quiz parfait (quizBoard) ; used : { [jour gagné]: jour bu }
// → potions en main, potions bues par jour, totaux
export function potionBoard({ perfectDays = new Set(), used = {}, today }) {
  const owned = [];
  const byDay = new Map(); // jour bu → [potion]
  let drunk = 0;
  for (const d of [...perfectDays].sort()) {
    if (d < POTION_START || d > today) continue;
    const potion = potionOf(d);
    const last = addDays(d, POTION_TTL - 1);
    const on = used?.[d];
    // Bue entre le jour gagné et son dernier jour (sinon l'enregistrement est ignoré)
    if (typeof on === 'string' && on >= d && on <= last && on <= today) {
      drunk++;
      if (!byDay.has(on)) byDay.set(on, []);
      byDay.get(on).push(potion);
    } else if (!on && last >= today) {
      owned.push({ date: d, potion, last });
    }
  }
  return {
    owned: owned.reverse(), // la plus récente d'abord
    on: (date) => byDay.get(date) ?? [],
    drunk,
    maxSameDay: Math.max(0, ...[...byDay.values()].map((l) => l.length)),
  };
}

// Somme et produit d'un effet hors carte sur une liste de potions
export const potionSum = (list, key) => list.reduce((s, p) => s + (p[key] ?? 0), 0);
export const potionProduct = (list, key) => list.reduce((m, p) => m * (p[key] ?? 1), 1);
