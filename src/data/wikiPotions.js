// Potions de Wikichasse, façon Slay the Spire : chaque quiz du jour parfait donne une
// potion (son type est tiré de la date : la même sur tous les appareils). On la boit
// le jour de son choix ; son effet vaut pour toute cette journée. Une potion non bue
// s'évente au bout de POTION_TTL jours (le double avec la recherche « Alambic »).
//
// Enregistré sous POTIONS_KEY, par l'appli seule : { [clé de la potion]: jour où elle
// a été bue }. Clé : le jour du quiz parfait ; `${jour}~2` pour la seconde potion de
// la « Double distillation », `${lundi}~lundi` pour celle de la « Fontaine de
// jouvence ». Tout le reste se recalcule (multijoueur).
import { addDays, seededRandom } from './wikimasters.js';

export const POTIONS_KEY = 'wikichasse-potions';
export const POTION_START = '2026-12-11'; // premiers quiz parfaits qui en donnent une
export const POTION_TTL = 7;

// effect(card, info) → { add } | { mult } | null, comme les atouts (captures du jour)
// Effets hors cartes : bossMult (dégâts contre le boss), extraCards (cartes en plus au
// tirage du jour), rerolls (relances du jour), pmLives (erreurs pardonnées au Plus ou moins)
// strong : la version renforcée par la recherche « Élixir concentré »
export const POTIONS = [
  {
    id: 'rage',
    name: 'Potion de rage',
    desc: 'Dégâts contre le boss ×2 aujourd’hui',
    color: '#ff453a',
    bossMult: 2,
    strong: { desc: 'Dégâts contre le boss ×3 aujourd’hui', bossMult: 3 },
  },
  {
    id: 'erudition',
    name: 'Élixir d’érudition',
    desc: 'XP des captures du jour ×1,5',
    color: '#bf5af2',
    effect: () => ({ mult: 1.5 }),
    strong: { desc: 'XP des captures du jour ×2', effect: () => ({ mult: 2 }) },
  },
  {
    id: 'pioche',
    name: 'Potion de pioche',
    desc: '+2 cartes au tirage du jour',
    color: '#30d158',
    extraCards: 2,
    strong: { desc: '+3 cartes au tirage du jour', extraCards: 3 },
  },
  {
    id: 'relance',
    name: 'Potion de relance',
    desc: '+2 relances aujourd’hui',
    color: '#64d2ff',
    rerolls: 2,
    strong: { desc: '+3 relances aujourd’hui', rerolls: 3 },
  },
  {
    id: 'vue',
    name: 'Philtre de seconde vue',
    desc: 'Plus ou moins : une erreur pardonnée de plus aujourd’hui',
    color: '#ffd60a',
    pmLives: 1,
    strong: { desc: 'Plus ou moins : deux erreurs pardonnées de plus aujourd’hui', pmLives: 2 },
  },
];

export const potionById = (id) => POTIONS.find((p) => p.id === id);

// Version renforcée d'une potion (« Élixir concentré »)
export const strongOf = (p) => (p?.strong ? { ...p, ...p.strong, strong: undefined, concentrated: true } : p);

// Potion d'une clé (jour du quiz parfait, ou clé de seconde potion / potion du lundi)
export function potionOf(key) {
  const rnd = seededRandom(`potion:${key}`);
  return POTIONS[Math.floor(rnd() * POTIONS.length)];
}

const isMonday = (d) => new Date(`${d}T12:00:00`).getDay() === 1;

// perfectDays : Set des jours de quiz parfait (quizBoard) ; used : { [clé]: jour bu } ;
// fxDay(date) : recherches datées (potionTtl, potionsPerQuiz, potionPotency, freePotion)
// → potions en main, potions bues par jour, totaux
export function potionBoard({ perfectDays = new Set(), used = {}, today, fxDay = () => ({}) }) {
  // Toutes les potions gagnées : { key, earned (jour gagné) }
  const sources = [];
  for (const d of [...perfectDays].sort()) {
    if (d < POTION_START || d > today) continue;
    sources.push({ key: d, earned: d });
    if ((fxDay(d).potionsPerQuiz ?? 1) >= 2) sources.push({ key: `${d}~2`, earned: d });
  }
  for (let d = POTION_START; d <= today; d = addDays(d, 1)) {
    if (isMonday(d) && fxDay(d).freePotion) sources.push({ key: `${d}~lundi`, earned: d });
  }
  sources.sort((a, b) => a.earned.localeCompare(b.earned) || a.key.localeCompare(b.key));

  const owned = [];
  const byDay = new Map(); // jour bu → [potion]
  let drunk = 0;
  for (const { key, earned } of sources) {
    const potion = potionOf(key);
    // Durée : celle en vigueur au dernier jour frais habituel (Alambic fait avant
    // qu'elle s'évente : elle en profite)
    const ttl = fxDay(addDays(earned, POTION_TTL - 1)).potionTtl ?? POTION_TTL;
    const last = addDays(earned, ttl - 1);
    const on = used?.[key];
    // Bue entre le jour gagné et son dernier jour (sinon l'enregistrement est ignoré)
    if (typeof on === 'string' && on >= earned && on <= last && on <= today) {
      drunk++;
      if (!byDay.has(on)) byDay.set(on, []);
      byDay.get(on).push(fxDay(on).potionPotency ? strongOf(potion) : potion);
    } else if (!on && last >= today) {
      owned.push({ date: key, earned, potion: fxDay(today).potionPotency ? strongOf(potion) : potion, last });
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
