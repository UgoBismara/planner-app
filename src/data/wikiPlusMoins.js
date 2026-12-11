// « Plus ou moins » : mini-jeu du jour sur tes propres cartes. On voit les vues
// (30 jours) d'un article et on devine si le suivant en a plus ou moins. La partie
// s'arrête à la première erreur (la deuxième avec « Seconde chance ») ou après
// PM_LENGTH manches.
//
// La suite d'articles est tirée de la date (même suite sur tous les appareils toute
// la journée), parmi les cartes capturées avant ce jour-là. Seules les réponses sont
// enregistrées, sous PM_KEY, par l'appli : { [date]: [true, true, false] }.
import { hash32 } from './wikimasters.js';

export const PM_KEY = 'wikichasse-plusmoins';
export const PM_LENGTH = 10;
export const PM_MIN_CARDS = PM_LENGTH + 1;
export const PM_STEP = { xp: 10 }; // par bonne réponse
export const PM_GOOD = { at: 5, points: 1 }; // partie à 5 bonnes réponses ou plus
export const PM_PERFECT = { xp: 50, points: 3 }; // partie parfaite

// Suite de PM_LENGTH + 1 articles d'une date (vues toutes différentes d'un article au suivant)
export function plusMoinsOf(date, cards, caught) {
  const pool = cards
    .filter((c) => caught[c.id] && caught[c.id] < date && typeof c.views === 'number')
    .sort((a, b) => hash32(`pm:${date}:${a.id}`) - hash32(`pm:${date}:${b.id}`));
  const seq = [];
  for (const c of pool) {
    if (seq.length && seq[seq.length - 1].views === c.views) continue;
    seq.push(c);
    if (seq.length === PM_LENGTH + 1) break;
  }
  return seq.length === PM_LENGTH + 1 ? seq : [];
}

// Bonne réponse ? (up : « plus »)
export const pmRight = (from, to, up) => (up ? to.views > from.views : to.views < from.views);

// Partie d'un jour : réponses enregistrées → score (bonnes réponses), terminée ?
// lives : erreurs permises (2 avec la recherche « Seconde chance ») ; la partie
// s'arrête à la dernière erreur permise ou après PM_LENGTH manches
export function pmRun(list = [], lives = 1) {
  let score = 0;
  let misses = 0;
  let played = 0;
  for (const ok of list) {
    if (misses >= lives || played >= PM_LENGTH) break;
    played++;
    if (ok) score++;
    else misses++;
  }
  return { score, misses, livesLeft: lives - misses, over: misses >= lives || played >= PM_LENGTH, perfect: score >= PM_LENGTH };
}

// Bilan de toutes les parties. livesOn(date) : erreurs permises ce jour-là
export function plusMoinsBoard(runs = {}, today, livesOn = () => 1) {
  let correct = 0;
  let best = 0;
  let perfect = 0;
  let good = 0;
  let played = 0;
  for (const [date, list] of Object.entries(runs)) {
    if (date > today || !Array.isArray(list) || list.length === 0) continue;
    const r = pmRun(list, livesOn(date));
    played++;
    correct += r.score;
    best = Math.max(best, r.score);
    if (r.perfect) perfect++;
    if (r.score >= PM_GOOD.at) good++;
  }
  return {
    correct,
    best,
    perfect,
    played,
    xp: correct * PM_STEP.xp + perfect * PM_PERFECT.xp,
    points: good * PM_GOOD.points + perfect * PM_PERFECT.points,
  };
}
