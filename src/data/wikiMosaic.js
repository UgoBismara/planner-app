// Mosaïque du jour : un picross (nonogramme) tiré de la date, le même sur tous les
// appareils. Les nombres au bord de chaque ligne et de chaque colonne donnent les
// suites de cases pleines, dans l'ordre. La grille grandit dans la semaine (5×5 le
// lundi, 8×8 le week-end). Chaque grille se résout par simple logique, ligne après
// ligne, sans jamais deviner : le tirage recommence tant que ce n'est pas le cas.
//
// Chaque capture du jour donne un indice (une case juste, posée et bloquée).
// Seules les grilles résolues sont enregistrées, sous MOSAIC_KEY, par l'appli :
// { [date]: { s (secondes), h (indices utilisés) } }. La grille en cours reste sur
// l'appareil (brouillon local, jamais envoyé).
import { addDays, hash32, seededRandom } from './wikimasters.js';

export const MOSAIC_KEY = 'wikichasse-mosaique';
export const MOSAIC_DRAFT_KEY = 'wikichasse-mosaique-brouillon'; // localStorage seul
export const MOSAIC_START = '2026-12-11';

// Taille de la grille par jour de la semaine (lundi d'abord)
const SIZES = [5, 6, 6, 7, 7, 8, 8];
export const mosaicSize = (date) => SIZES[(new Date(`${date}T12:00:00`).getDay() + 6) % 7];

// Récompense d'une grille ; lab : recherches de la Verrerie en vigueur ce jour-là
// (mosaicMult : « Vitrail doré », mosaicNoHintXp : « Œil de lynx », si aucun indice)
export function mosaicReward(size, lab = {}, hints = null) {
  const m = lab.mosaicMult ?? 1;
  const bonus = hints === 0 ? (lab.mosaicNoHintXp ?? 0) : 0;
  return { xp: 12 * size * m + bonus, points: (size >= 7 ? 3 : 2) * m };
}
// Secret « Doigts de fée » : une 8×8 en moins de FAST_SECONDS
export const FAST_SECONDS = 180;

// Couleurs du vitrail, une par jour
const COLORS = ['#0a84ff', '#30d158', '#bf5af2', '#ff9f0a', '#ff375f', '#64d2ff', '#ffd60a', '#5e5ce6'];

// Indices d'une ligne : longueurs des suites de cases pleines ([] si vide)
export function cluesOf(line) {
  const out = [];
  let run = 0;
  for (const v of line) {
    if (v) run++;
    else if (run) {
      out.push(run);
      run = 0;
    }
  }
  if (run) out.push(run);
  return out;
}

// Toutes les lignes possibles de longueur n, rangées par indices
const optionsCache = new Map();
function optionsFor(n) {
  if (!optionsCache.has(n)) {
    const byClue = new Map();
    for (let m = 0; m < 1 << n; m++) {
      const line = Array.from({ length: n }, (_, i) => (m >> i) & 1);
      const k = cluesOf(line).join(',');
      if (!byClue.has(k)) byClue.set(k, []);
      byClue.get(k).push(line);
    }
    optionsCache.set(n, byClue);
  }
  return optionsCache.get(n);
}

// Résolution ligne par ligne (sans hypothèse) : grille entièrement déduite ?
export function lineSolvable(rows, cols) {
  const n = rows.length;
  const known = Array.from({ length: n }, () => Array(n).fill(-1));
  const rowOpts = rows.map((c) => optionsFor(n).get(c.join(',')) ?? []);
  const colOpts = cols.map((c) => optionsFor(n).get(c.join(',')) ?? []);
  const get = (isRow, i, j) => (isRow ? known[i][j] : known[j][i]);
  const set = (isRow, i, j, v) => {
    if (isRow) known[i][j] = v;
    else known[j][i] = v;
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (const [isRow, opts] of [
      [true, rowOpts],
      [false, colOpts],
    ]) {
      for (let i = 0; i < n; i++) {
        opts[i] = opts[i].filter((line) => line.every((v, j) => get(isRow, i, j) === -1 || get(isRow, i, j) === v));
        if (opts[i].length === 0) return false;
        for (let j = 0; j < n; j++) {
          if (get(isRow, i, j) !== -1) continue;
          const v = opts[i][0][j];
          if (opts[i].every((line) => line[j] === v)) {
            set(isRow, i, j, v);
            changed = true;
          }
        }
      }
    }
  }
  return known.every((r) => r.every((v) => v !== -1));
}

const linesOf = (grid) => ({
  rows: grid.map(cluesOf),
  cols: grid[0].map((_, j) => cluesOf(grid.map((r) => r[j]))),
});

// Grille du jour → { date, size, solution (lignes de 0/1), rows, cols, color, order }
// Motif symétrique (gauche-droite), comme un vitrail ; order : ordre des indices
const cache = new Map();
export function mosaicOf(date) {
  if (cache.has(date)) return cache.get(date);
  const n = mosaicSize(date);
  let found = null;
  for (let k = 0; k < 200 && !found; k++) {
    const rnd = seededRandom(`mosaic:${date}:${k}`);
    const density = 0.5 + rnd() * 0.15;
    const grid = Array.from({ length: n }, () => Array(n).fill(0));
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < Math.ceil(n / 2); c++) {
        const v = rnd() < density ? 1 : 0;
        grid[r][c] = v;
        grid[r][n - 1 - c] = v;
      }
    }
    const filled = grid.flat().filter(Boolean).length;
    if (filled < n * n * 0.35 || filled > n * n * 0.75) continue;
    const { rows, cols } = linesOf(grid);
    if (lineSolvable(rows, cols)) found = { grid, rows, cols };
  }
  // Repli (jamais atteint en pratique) : grille pleine, triviale mais valide
  if (!found) {
    const grid = Array.from({ length: n }, () => Array(n).fill(1));
    found = { grid, ...linesOf(grid) };
  }
  const order = Array.from({ length: n * n }, (_, i) => i).sort(
    (a, b) => hash32(`mosaic-hint:${date}:${a}`) - hash32(`mosaic-hint:${date}:${b}`),
  );
  const m = {
    date,
    size: n,
    solution: found.grid,
    rows: found.rows,
    cols: found.cols,
    color: COLORS[hash32(`mosaic-color:${date}`) % COLORS.length],
    order,
  };
  cache.set(date, m);
  return m;
}

// Grille du joueur (tableau de n·n valeurs : 1 plein, 0 vide ou croix) résolue ?
// Tous les indices respectés suffit (la solution est unique)
export function mosaicSolved(m, filled) {
  const n = m.size;
  const grid = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (filled[r * n + c] ? 1 : 0)));
  const { rows, cols } = linesOf(grid);
  const same = (a, b) => a.length === b.length && a.every((x, i) => x.join(',') === b[i].join(','));
  return same(rows, m.rows) && same(cols, m.cols);
}

// Prochain indice : la première case (ordre du jour) qui n'est pas encore juste.
// cells : chaînes '1' (plein), 'x' (croix), '0' (vide) → index ou -1
export function nextHint(m, cells) {
  const n = m.size;
  for (const i of m.order) {
    const want = m.solution[Math.floor(i / n)][i % n];
    const have = cells[i];
    if (want ? have !== '1' : have !== 'x') return i;
  }
  return -1;
}

// Bilan des grilles résolues (le jour même, à partir de MOSAIC_START) ;
// fxDay(date) : recherches datées de la Verrerie
export function mosaicBoard(records = {}, today, fxDay = () => ({})) {
  let solved = 0;
  let xp = 0;
  let points = 0;
  let fast = 0;
  let noHint = 0;
  const days = [];
  for (const [date, r] of Object.entries(records ?? {})) {
    if (date < MOSAIC_START || date > today || !r || typeof r !== 'object') continue;
    const size = mosaicSize(date);
    const rew = mosaicReward(size, fxDay(date), Number.isFinite(r.h) ? r.h : null);
    solved++;
    xp += rew.xp;
    points += rew.points;
    days.push(date);
    if (size === 8 && Number.isFinite(r.s) && r.s < FAST_SECONDS) fast++;
    if (!r.h) noHint++;
  }
  // Meilleure suite de jours d'affilée
  days.sort();
  let best = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && addDays(days[i - 1], 1) === days[i] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return { solved, xp, points, fast, noHint, bestRun: best, today: records?.[today] ?? null };
}
