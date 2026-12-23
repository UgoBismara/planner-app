// Quiz de course : calcul mental, tiré au hasard selon le niveau (1 à 10).
//
// Chaque calcul se lit à voix haute (« 47 fois 38 ») et s'affiche (« 47 × 38 ») ; la
// réponse est toujours un nombre entier. Le temps de réflexion dépend du type de calcul.
// Certains types ont une astuce, dite après la réponse avec les nombres du calcul, les
// premières fois seulement (3 fois au plus par type).
// Logique pure, vérifiée par npm run check:quiz.

const int = (rand, a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const SAY_OP = { '+': 'plus', '−': 'moins', '×': 'fois', '÷': 'divisé par' };

// Nombre affiché à la française (12 544), lu tel quel par la voix (12544)
export const showNumber = (n) => n.toLocaleString('fr-FR').replace(/\s/g, '\u202f');

const op = (a, sign, b, answer, think, extra = {}) => ({
  q: `${showNumber(a)} ${sign} ${showNumber(b)}`,
  say: `${a} ${SAY_OP[sign]} ${b}`,
  a: answer,
  think,
  ...extra,
});

// Tire jusqu'à obtenir une valeur qui respecte ok
function until(rand, make, ok) {
  for (let k = 0; k < 50; k++) {
    const v = make();
    if (ok(v)) return v;
  }
  return make();
}

const FRACTIONS = [
  [3, 4, 'les trois quarts', '¾'],
  [2, 3, 'les deux tiers', '⅔'],
  [3, 5, 'les trois cinquièmes', '⅗'],
  [2, 5, 'les deux cinquièmes', '⅖'],
  [4, 5, 'les quatre cinquièmes', '⅘'],
  [5, 8, 'les cinq huitièmes', '⅝'],
  [3, 8, 'les trois huitièmes', '⅜'],
  [7, 10, 'les sept dixièmes', '7/10'],
  [5, 6, 'les cinq sixièmes', '⅚'],
];
const SUPERSCRIPT = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = (n) => String(n).replace(/\d/g, (d) => SUPERSCRIPT[d]);

// Carré par la dizaine la plus proche : a² = (a + d)(a − d) + d²
function squareTip(a) {
  const t = Math.round(a / 10) * 10;
  const d = Math.abs(a - t);
  return `Astuce : ${a} au carré, c’est ${a + d} fois ${a - d}, plus ${d} au carré : ${(a + d) * (a - d)} plus ${d * d}.`;
}

const square = (a, think, extra = {}) => ({ q: `${showNumber(a)}²`, say: `${a} au carré`, a: a * a, think, ...extra });

// Types de calcul : chacun renvoie { q, say, a, think, tip?, tipKey? }
export const CALC_TYPES = {
  addSmall: (r) => {
    const a = int(r, 12, 89);
    const b = int(r, 3, 9);
    return op(a, '+', b, a + b, 4);
  },
  subSmall: (r) => {
    const a = int(r, 21, 99);
    const b = int(r, 3, 9);
    return op(a, '−', b, a - b, 4);
  },
  tableEasy: (r) => {
    const a = int(r, 2, 5);
    const b = int(r, 2, 9);
    return op(a, '×', b, a * b, 3.5);
  },
  double: (r) => {
    const a = int(r, 13, 49);
    return { q: `Double de ${a}`, say: `Le double de ${a}`, a: 2 * a, think: 4 };
  },
  add2: (r) => {
    const [a, b] = until(r, () => [int(r, 23, 79), int(r, 14, 69)], ([x, y]) => (x % 10) + (y % 10) >= 10);
    return op(a, '+', b, a + b, 5);
  },
  sub2: (r) => {
    const [a, b] = until(r, () => {
      const x = int(r, 41, 98);
      return [x, int(r, 13, x - 11)];
    }, ([x, y]) => x % 10 < y % 10);
    return op(a, '−', b, a - b, 5);
  },
  table: (r) => {
    const a = int(r, 3, 9);
    const b = int(r, 3, 9);
    return op(a, '×', b, a * b, 3.5);
  },
  half: (r) => {
    const a = 2 * int(r, 15, 99);
    return { q: `Moitié de ${showNumber(a)}`, say: `La moitié de ${a}`, a: a / 2, think: 4 };
  },
  mul10: (r) => {
    const a = int(r, 13, 999);
    const m = pick(r, [10, 100]);
    return op(a, '×', m, a * m, 3);
  },
  add32: (r) => {
    const a = int(r, 120, 880);
    const b = int(r, 23, 89);
    return op(a, '+', b, a + b, 6);
  },
  sub32: (r) => {
    const a = int(r, 120, 980);
    const b = int(r, 23, 89);
    return op(a, '−', b, a - b, 6);
  },
  table12: (r) => {
    const a = int(r, 6, 12);
    const b = int(r, 11, 12);
    return op(a, '×', b, a * b, 4);
  },
  mul5: (r) => {
    const a = until(r, () => int(r, 14, 98), (x) => x % 10 !== 0);
    return op(a, '×', 5, a * 5, 6, {
      tipKey: 'mul5',
      tip: `Astuce : ${a} fois 5, c’est ${a} fois 10, soit ${a * 10}, divisé par 2.`,
    });
  },
  mul11a: (r) => {
    const a = until(r, () => int(r, 12, 72), (x) => x % 10 !== 0 && Math.floor(x / 10) + (x % 10) <= 9);
    const x = Math.floor(a / 10);
    const y = a % 10;
    return op(a, '×', 11, a * 11, 5, {
      tipKey: 'mul11',
      tip: `Astuce : pour ${a} fois 11, on glisse ${x} plus ${y}, soit ${x + y}, entre le ${x} et le ${y} : ${a * 11}.`,
    });
  },
  complement: (r) => {
    const a = until(r, () => int(r, 11, 89), (x) => x % 10 !== 0);
    return {
      q: `${a} + ? = 100`,
      say: `Combien faut-il ajouter à ${a} pour faire 100 ?`,
      a: 100 - a,
      think: 5,
      tipKey: 'complement',
      tip: 'Astuce : pour aller à 100, on complète les unités à 10, et les dizaines à 9.',
    };
  },
  mul21: (r) => {
    const a = until(r, () => int(r, 13, 98), (x) => x % 10 !== 0);
    const b = int(r, 3, 9);
    return op(a, '×', b, a * b, 7);
  },
  div: (r) => {
    const b = int(r, 3, 9);
    const q = int(r, 12, 39);
    return op(b * q, '÷', b, q, 6);
  },
  add33: (r) => {
    const a = int(r, 120, 899);
    const b = int(r, 120, 899);
    return op(a, '+', b, a + b, 7);
  },
  pctEasy: (r) => {
    const p = pick(r, [10, 50, 25]);
    const base = p === 10 ? 10 * int(r, 12, 99) : p === 50 ? 2 * int(r, 15, 199) : 4 * int(r, 10, 100);
    return { q: `${p} % de ${showNumber(base)}`, say: `${p} pour cent de ${base}`, a: (base * p) / 100, think: 6 };
  },
  sq20: (r) => square(int(r, 11, 20), 5),
  mul11b: (r) => {
    const a = until(r, () => int(r, 28, 98), (x) => x % 10 !== 0 && Math.floor(x / 10) + (x % 10) >= 10);
    const x = Math.floor(a / 10);
    const y = a % 10;
    return op(a, '×', 11, a * 11, 7, {
      tipKey: 'mul11',
      tip: `Astuce : pour ${a} fois 11, on glisse ${x} plus ${y}, soit ${x + y}, entre le ${x} et le ${y}, avec la retenue : ${a * 11}.`,
    });
  },
  mul25: (r) => {
    const a = until(r, () => int(r, 12, 48), (x) => x % 10 !== 0);
    return op(a, '×', 25, a * 25, 7, {
      tipKey: 'mul25',
      tip: `Astuce : ${a} fois 25, c’est ${a} fois 100, soit ${a * 100}, divisé par 4.`,
    });
  },
  mul9: (r) => {
    const a = until(r, () => int(r, 13, 99), (x) => x % 10 !== 0);
    return op(a, '×', 9, a * 9, 7, {
      tipKey: 'mul9',
      tip: `Astuce : ${a} fois 9, c’est ${a * 10} moins ${a}.`,
    });
  },
  pctMid: (r) => {
    const p = pick(r, [5, 15, 20, 75]);
    const base = p === 20 ? 5 * int(r, 5, 100) : p === 75 ? 4 * int(r, 6, 100) : 20 * int(r, 2, p === 5 ? 40 : 20);
    return { q: `${p} % de ${showNumber(base)}`, say: `${p} pour cent de ${base}`, a: (base * p) / 100, think: 8 };
  },
  sub33: (r) => {
    const a = int(r, 400, 999);
    const b = int(r, 120, a - 50);
    return op(a, '−', b, a - b, 8);
  },
  mul31easy: (r) => {
    const a = int(r, 102, 399);
    const b = int(r, 2, 4);
    return op(a, '×', b, a * b, 8);
  },
  mul22small: (r) => {
    const a = int(r, 12, 19);
    const b = until(r, () => int(r, 13, 59), (x) => x % 10 !== 0);
    return op(a, '×', b, a * b, 10);
  },
  diffsq: (r) => {
    const m = 10 * int(r, 2, 9);
    const d = int(r, 1, 4);
    return op(m - d, '×', m + d, (m - d) * (m + d), 9, {
      tipKey: 'diffsq',
      tip: `Astuce : ${m - d} fois ${m + d}, c’est ${m} au carré moins ${d} au carré : ${m * m} moins ${d * d}.`,
    });
  },
  sq5: (r) => {
    const x = int(r, 1, 9);
    const a = 10 * x + 5;
    return square(a, 7, {
      tipKey: 'sq5',
      tip: `Astuce : pour ${a} au carré, ${x} fois ${x + 1} font ${x * (x + 1)}, puis on écrit 25 : ${a * a}.`,
    });
  },
  swapPct: (r) => {
    const base = pick(r, [25, 50, 75]);
    const p = base === 50 ? 2 * int(r, 1, 24) : 4 * int(r, 1, 11);
    return {
      q: `${p} % de ${base}`,
      say: `${p} pour cent de ${base}`,
      a: (p * base) / 100,
      think: 8,
      tipKey: 'swapPct',
      tip: `Astuce : ${p} pour cent de ${base}, c’est aussi ${base} pour cent de ${p}.`,
    };
  },
  div31: (r) => {
    const b = int(r, 3, 9);
    const q = until(r, () => int(r, 24, 99), (x) => b * x >= 100);
    return op(b * q, '÷', b, q, 8);
  },
  mul22: (r) => {
    const a = until(r, () => int(r, 23, 79), (x) => x % 10 !== 0);
    const b = until(r, () => int(r, 23, 79), (x) => x % 10 !== 0 && x !== a);
    return op(a, '×', b, a * b, 13);
  },
  sq50: (r) => {
    const a = until(r, () => int(r, 21, 50), (x) => x % 5 !== 0);
    return square(a, 10, { tipKey: 'square', tip: squareTip(a) });
  },
  mul15: (r) => {
    const a = 2 * int(r, 7, 48);
    return op(a, '×', 15, a * 15, 8, {
      tipKey: 'mul15',
      tip: `Astuce : ${a} fois 15, c’est ${a * 10}, plus sa moitié, ${a * 5}.`,
    });
  },
  add43: (r) => {
    const a = int(r, 1200, 8999);
    const b = int(r, 230, 980);
    return r() < 0.5 ? op(a, '+', b, a + b, 10) : op(a, '−', b, a - b, 10);
  },
  frac: (r) => {
    const [num, den, words, shown] = pick(r, FRACTIONS);
    const base = den * int(r, Math.ceil(24 / den), Math.floor(400 / den));
    return { q: `${shown} de ${showNumber(base)}`, say: `${words} de ${base}`, a: (base / den) * num, think: 8 };
  },
  mul31: (r) => {
    const a = int(r, 123, 987);
    const b = int(r, 3, 9);
    return op(a, '×', b, a * b, 11);
  },
  sq99: (r) => {
    const a = until(r, () => int(r, 51, 99), (x) => x % 5 !== 0);
    return square(a, 13, { tipKey: 'square', tip: squareTip(a) });
  },
  near100: (r) => {
    const a = int(r, 91, 99);
    const b = int(r, 91, 99);
    const left = a - (100 - b);
    const right = (100 - a) * (100 - b);
    return op(a, '×', b, a * b, 11, {
      tipKey: 'near100',
      tip: `Astuce : près de 100, ${a} moins ${100 - b} font ${left}, et ${100 - a} fois ${100 - b} font ${right}, sur deux chiffres : ${a * b}.`,
    });
  },
  pctChange: (r) => {
    const p = pick(r, [10, 15, 20, 25, 30, 40]);
    const base = 20 * int(r, 2, 20);
    const up = r() < 0.5;
    const delta = (base * p) / 100;
    return {
      q: `${showNumber(base)} ${up ? '+' : '−'} ${p} %`,
      say: `${base} ${up ? 'augmenté' : 'diminué'} de ${p} pour cent`,
      a: up ? base + delta : base - delta,
      think: 10,
    };
  },
  div41: (r) => {
    const b = int(r, 3, 9);
    const q = until(r, () => int(r, 112, 999), (x) => b * x >= 1000);
    return op(b * q, '÷', b, q, 12);
  },
  mul32easy: (r) => {
    const a = int(r, 102, 299);
    const b = int(r, 11, 19);
    return op(a, '×', b, a * b, 13);
  },
  mul22big: (r) => {
    const a = until(r, () => int(r, 51, 99), (x) => x % 10 !== 0);
    const b = until(r, () => int(r, 51, 99), (x) => x % 10 !== 0 && x !== a);
    return op(a, '×', b, a * b, 15);
  },
  sq130: (r) => square(until(r, () => int(r, 101, 130), (x) => x % 10 !== 0), 12),
  chain: (r) => {
    const a = int(r, 12, 19);
    const b = int(r, 3, 9);
    const c = int(r, 11, 49);
    const minus = r() < 0.5 && c < a * b; // résultat toujours positif
    return {
      q: `${a} × ${b} ${minus ? '−' : '+'} ${c}`,
      say: `${a} fois ${b}, ${minus ? 'moins' : 'plus'} ${c}`,
      a: minus ? a * b - c : a * b + c,
      think: 10,
    };
  },
  add44: (r) => {
    const a = int(r, 1200, 8999);
    const b = int(r, 1200, 8999);
    return op(a, '+', b, a + b, 12);
  },
  mul32: (r) => {
    const a = int(r, 123, 987);
    const b = until(r, () => int(r, 13, 97), (x) => x % 10 !== 0);
    return op(a, '×', b, a * b, 20);
  },
  sq200: (r) => square(until(r, () => int(r, 131, 199), (x) => x % 10 !== 0), 15),
  cube: (r) => {
    const a = int(r, 4, 15);
    return { q: `${a}³`, say: `${a} au cube`, a: a ** 3, think: 10 };
  },
  pow2: (r) => {
    const n = int(r, 6, 16);
    return { q: `2${sup(n)}`, say: `2 puissance ${n}`, a: 2 ** n, think: 6 };
  },
};

// Niveaux : types tirés (avec leur poids) et nom affiché dans les réglages
export const CALC_LEVELS = [
  { label: 'Additions et petites tables', types: { addSmall: 3, subSmall: 2, tableEasy: 3, double: 2 } },
  { label: 'Tables de multiplication', types: { add2: 3, sub2: 2, table: 4, half: 2, mul10: 1 } },
  { label: 'Trois chiffres, ×5 et ×11', types: { add32: 2, sub32: 2, table12: 2, mul5: 2, mul11a: 2, complement: 2 } },
  { label: 'Fois un chiffre, divisions, carrés', types: { mul21: 3, div: 2, add33: 2, pctEasy: 2, sq20: 2 } },
  { label: 'Pourcentages, ×25 et ×9', types: { mul11b: 2, mul25: 2, mul9: 2, pctMid: 2, sub33: 2, mul31easy: 2 } },
  { label: 'Deux chiffres fois deux, faciles', types: { mul22small: 3, diffsq: 2, sq5: 2, swapPct: 2, div31: 2 } },
  { label: 'Deux chiffres fois deux, carrés jusqu’à 50', types: { mul22: 3, sq50: 2, mul15: 2, add43: 2, frac: 2 } },
  { label: 'Trois chiffres fois un, carrés jusqu’à 99', types: { mul31: 3, sq99: 2, near100: 2, pctChange: 2, div41: 2 } },
  { label: 'Grands produits, carrés après 100', types: { mul32easy: 2, mul22big: 3, sq130: 2, chain: 2, add44: 1 } },
  { label: 'Trois chiffres fois deux, cubes', types: { mul32: 3, sq200: 2, cube: 2, pow2: 1, mul22big: 2 } },
];
export const MIN_LEVEL = 1;
export const MAX_LEVEL = CALC_LEVELS.length;
export const clampLevel = (n) => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Number.isInteger(n) ? n : 4));
export const levelLabel = (n) => CALC_LEVELS[clampLevel(n) - 1].label;

const REVIEW_SHARE = 0.25; // part des calculs pris au niveau d'en dessous, pour varier

function pickType(level, rand) {
  const lv = level > MIN_LEVEL && rand() < REVIEW_SHARE ? level - 1 : level;
  const entries = Object.entries(CALC_LEVELS[lv - 1].types);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let x = rand() * total;
  for (const [type, w] of entries) {
    x -= w;
    if (x < 0) return type;
  }
  return entries[entries.length - 1][0];
}

// count calculs du niveau donné, tous différents. tipsHeard : { clé d'astuce: fois dite } ;
// une astuce n'est gardée qu'au premier calcul de son type dans la partie, et si elle a été
// dite moins de 3 fois en tout.
export const TIP_TIMES = 3;

export function drawCalc(level, count, rand = Math.random, tipsHeard = {}) {
  const lv = clampLevel(level);
  const out = [];
  const seen = new Set();
  const tipped = new Set();
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    const type = pickType(lv, rand);
    const item = CALC_TYPES[type](rand);
    if (seen.has(item.q)) continue;
    seen.add(item.q);
    const { tip, tipKey, ...rest } = item;
    const calc = { kind: 'calc', type, ...rest, sayA: String(item.a) };
    if (tip && !tipped.has(tipKey) && (tipsHeard[tipKey] ?? 0) < TIP_TIMES) {
      tipped.add(tipKey);
      calc.tip = tip;
      calc.tipKey = tipKey;
    }
    out.push(calc);
  }
  return out;
}
