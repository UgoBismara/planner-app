// Fusion à trois voies des données synchronisées : base (la version dont une modification
// est partie), mine (la version modifiée ici) et theirs (la version du cloud, changée
// ailleurs entre-temps). Chaque côté garde ce qu'il a changé : une tâche ajoutée sur le
// téléphone et une tâche cochée sur le PC survivent toutes les deux, au lieu que la
// dernière écriture efface l'autre.
//
// Règles :
// - objets : clé par clé ;
// - listes d'objets qui ont un id (tâches, événements, étapes) : élément par élément ;
// - listes de même longueur sans id (les 7 jours d'une semaine) : case par case ;
// - listes de valeurs simples (ids, dates) : ajouts et retraits de chaque côté ;
// - vrai conflit sur une même valeur : la modification faite ici gagne, sauf face à
//   une suppression, où la version modifiée est gardée (on ne perd rien).
// Logique pure, vérifiée par npm run check:sync.

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => deepEqual(x, b[i]));
  }
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => deepEqual(a[k], b[k]));
  }
  return false;
}

const hasId = (x) => isObj(x) && (typeof x.id === 'string' || typeof x.id === 'number');
const allWithIds = (...lists) => lists.every((l) => l.every(hasId));
const isPrimitive = (x) => x === null || (typeof x !== 'object' && x !== undefined);
const allPrimitive = (...lists) => lists.every((l) => l.every(isPrimitive));
const idKey = (x) => `${typeof x.id}:${x.id}`;

function mergeById(base, mine, theirs) {
  const B = new Map(base.map((x) => [idKey(x), x]));
  const T = new Map(theirs.map((x) => [idKey(x), x]));
  const M = new Map(mine.map((x) => [idKey(x), x]));
  const out = [];
  const done = new Set();
  // L'ordre d'ici d'abord : c'est celui que l'on vient de voir et de modifier
  for (const m of mine) {
    const k = idKey(m);
    if (done.has(k)) continue;
    done.add(k);
    const b = B.get(k);
    const t = T.get(k);
    if (t !== undefined) out.push(merge3(b, m, t));
    else if (b === undefined) out.push(m); // ajouté ici
    else if (!deepEqual(b, m)) out.push(m); // supprimé ailleurs mais modifié ici : on garde
    // sinon supprimé ailleurs et inchangé ici : il part
  }
  for (const t of theirs) {
    const k = idKey(t);
    if (done.has(k)) continue;
    done.add(k);
    const b = B.get(k);
    if (b === undefined) out.push(t); // ajouté ailleurs
    else if (!M.has(k) && !deepEqual(b, t)) out.push(t); // supprimé ici mais modifié ailleurs : on garde
    // sinon supprimé ici et inchangé ailleurs : il part
  }
  return out;
}

function mergeSet(base, mine, theirs) {
  const has = (list, x) => list.some((y) => y === x);
  const out = theirs.filter((x) => !(has(base, x) && !has(mine, x)));
  for (const x of mine) if (!has(base, x) && !has(out, x)) out.push(x);
  return out;
}

export function merge3(base, mine, theirs) {
  if (deepEqual(mine, theirs)) return mine;
  if (deepEqual(base, mine)) return theirs;
  if (deepEqual(base, theirs)) return mine;
  // Les deux côtés ont changé, chacun à sa façon
  if (mine === undefined) return theirs; // supprimé ici, modifié ailleurs : on garde
  if (theirs === undefined) return mine; // supprimé ailleurs, modifié ici : on garde
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {};
    const out = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const v = merge3(b[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [];
    if (allWithIds(b, mine, theirs)) return mergeById(b, mine, theirs);
    if (allPrimitive(b, mine, theirs)) return mergeSet(b, mine, theirs);
    if (mine.length === theirs.length && b.length === mine.length) return mine.map((m, i) => merge3(b[i], m, theirs[i]));
  }
  return mine;
}
