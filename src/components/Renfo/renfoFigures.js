// Dessins des exercices de l'onglet Renfo : un bonhomme en traits épais, vu de profil,
// dans un cadre de 260 × 150 (sol à y = 134). Une pose donne la hanche (h), l'épaule (s),
// le centre de la tête (hd), et la cible de chaque membre : L / L2 pour la jambe proche /
// lointaine (cheville), A / A2 pour le bras proche / lointain (main). Le genou et le coude
// se placent tout seuls (cinématique inverse) ; b choisit de quel côté ils plient, f
// l'angle du pied. g : position de départ, dessinée en transparence. acc : zone qui
// travaille, en couleur (« leg » : cuisse proche, « calf » : mollet proche, « core » : tronc). ar : flèches
// [x1, y1, x2, y2] ou [x1, y1, cx, cy, x2, y2], 'b' en dernier pour deux pointes.
// props : meubles et chaussettes.

export const FLOOR = 134;
const LEN = { ua: 19, fa: 20, th: 27, sh: 26, ft: 9 };
export const SEGMENT_LENGTHS = LEN;
const R = Math.PI / 180;

const add = (p, a, l) => [p[0] + Math.cos(a * R) * l, p[1] + Math.sin(a * R) * l];

// Articulation du milieu (genou, coude) et bout du membre, pour atteindre T depuis A
const ik = (A, T, l1, l2, b) => {
  const dx = T[0] - A[0];
  const dy = T[1] - A[1];
  const a = Math.atan2(dy, dx) / R;
  const d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01));
  const al = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)) / R;
  return [add(A, a + b * al, l1), add(A, a, d)];
};

// Segments à tracer, dans l'ordre (membres lointains d'abord). kind : 'far', 'trunk',
// 'near' ; hot : zone qui travaille.
export function bodySegments(p) {
  const leg = (q) => {
    const [k, an] = ik(p.h, q.t, LEN.th, LEN.sh, q.b || -1);
    return [k, an, add(an, q.f || 0, LEN.ft)];
  };
  const arm = (q) => ik(p.s, q.t, LEN.ua, LEN.fa, q.b || -1);
  const [k1, a1, t1] = leg(p.L);
  const [k2, a2, t2] = leg(p.L2);
  const [e1, h1] = arm(p.A);
  const [e2, h2] = arm(p.A2);
  const seg = (a, b, kind, hot = false) => ({ a, b, kind, hot });
  return [
    seg(p.s, e2, 'far'),
    seg(e2, h2, 'far'),
    seg(p.h, k2, 'far'),
    seg(k2, a2, 'far'),
    seg(a2, t2, 'far'),
    seg(p.h, p.s, 'trunk', p.acc === 'core'),
    seg(p.h, k1, 'near', p.acc === 'leg'),
    seg(k1, a1, 'near', p.acc === 'calf'),
    seg(a1, t1, 'near'),
    seg(p.s, e1, 'near'),
    seg(e1, h1, 'near'),
  ];
}

export const arrowPath = (a) => {
  const both = a[a.length - 1] === 'b';
  const v = both ? a.slice(0, -1) : a;
  const d = v.length === 4 ? `M${v[0]} ${v[1]}L${v[2]} ${v[3]}` : `M${v[0]} ${v[1]}Q${v[2]} ${v[3]} ${v[4]} ${v[5]}`;
  return { d, both };
};

// Haut du dessin, pour ne pas garder de vide au-dessus des exercices au sol
export function figureTop(fig) {
  const ys = [];
  for (const p of [fig.p, fig.g].filter(Boolean)) {
    for (const s of bodySegments(p)) ys.push(s.a[1], s.b[1]);
    ys.push(p.hd[1] - 9);
  }
  for (const a of fig.ar ?? []) a.filter((v, i) => typeof v === 'number' && i % 2 === 1).forEach((y) => ys.push(y));
  for (const pr of fig.props ?? []) ys.push(pr.top ?? FLOOR);
  return Math.max(0, Math.floor(Math.min(...ys) - 10));
}

const CHAIR = [{ type: 'path', d: 'M140 72V132M140 100H168V132', top: 72 }];
const COUCH_LEFT = [
  { type: 'rect', x: 18, y: 66, w: 16, h: 58, top: 66 },
  { type: 'rect', x: 18, y: 98, w: 74, h: 26 },
  { type: 'path', d: 'M24 124V133M60 124V133' },
];
const COUCH_RIGHT = [
  { type: 'rect', x: 206, y: 70, w: 16, h: 58, top: 70 },
  { type: 'rect', x: 126, y: 104, w: 96, h: 24 },
  { type: 'path', d: 'M134 128V133M214 128V133' },
];
const sock = (cx) => ({ type: 'sock', cx, cy: 131 });

const BRIDGE_UP = { h: [112, 113], s: [82, 129], hd: [68, 125], L: { t: [140, 130] }, L2: { t: [144, 130] }, A: { t: [121, 130] }, A2: { t: [120, 130] } };
const DIVER = {
  g: { h: [120, 77], s: [120, 43], hd: [120, 29], L: { t: [120, 130] }, L2: { t: [116, 130] }, A: { t: [124, 81], b: 1 }, A2: { t: [118, 81], b: 1 } },
  p: { h: [114, 79], s: [146.8, 70.2], hd: [160.3, 66.6], L: { t: [120, 130] }, L2: { t: [63, 93], f: 90 }, A: { t: [184, 60] }, A2: { t: [183, 62] }, acc: 'leg' },
  ar: [[130, 22, 164, 22, 172, 52]],
};

export const FIGURES = {
  talon: {
    p: { h: [125, 129], s: [91, 129], hd: [77.5, 125.4], L: { t: [162, 130], f: -70 }, L2: { t: [178, 130], f: -80 }, A: { t: [130, 130] }, A2: { t: [129, 130] }, acc: 'leg' },
    ar: [[178, 143, 150, 143]],
  },
  pont: {
    g: { h: [116, 129], s: [82, 129], hd: [68, 125], L: { t: [140, 130] }, L2: { t: [144, 130] }, A: { t: [121, 130] }, A2: { t: [120, 130] } },
    p: { ...BRIDGE_UP, acc: 'leg' },
    ar: [[104, 104, 104, 84]],
  },
  deadbug: {
    g: { h: [130, 129], s: [96, 129], hd: [82, 125], L: { t: [156, 102], f: -20 }, L2: { t: [158, 103], f: -20 }, A: { t: [96, 90] }, A2: { t: [98, 90] } },
    p: { h: [130, 129], s: [96, 129], hd: [82, 125], L: { t: [180, 121], f: -30 }, L2: { t: [158, 103], f: -20 }, A: { t: [96, 90] }, A2: { t: [58, 122] }, acc: 'core' },
  },
  planche: {
    p: { h: [116.4, 116.1], s: [150, 111], hd: [163.8, 108.9], L: { t: [64, 124], f: 80 }, L2: { t: [66, 124], f: 80 }, A: { t: [170, 130], b: 1 }, A2: { t: [172, 130], b: 1 }, acc: 'core' },
  },
  latGenoux: {
    p: { h: [127.7, 121.6], s: [160, 111], hd: [173.3, 106.7], L: { t: [94, 105], f: -150 }, L2: { t: [96, 106], f: -150 }, A: { t: [180, 130], b: 1 }, A2: { t: [131, 117], b: 1 }, acc: 'core' },
    ar: [[118, 114, 118, 96]],
  },
  extender: {
    g: { h: [126, 129], s: [92, 129], hd: [78, 125], L: { t: [148, 104], f: -60 }, L2: { t: [179, 130], f: -80 }, A: { t: [123, 108] }, A2: { t: [124, 110] } },
    p: { h: [126, 129], s: [92, 129], hd: [78, 125], L: { t: [129, 77], f: -170 }, L2: { t: [179, 130], f: -80 }, A: { t: [123, 108] }, A2: { t: [124, 110] }, acc: 'leg' },
    ar: [[156, 100, 160, 74, 140, 68]],
  },
  diver: DIVER,
  glider: {
    props: [...CHAIR, sock(70)],
    g: { h: [112, 77], s: [113, 43], hd: [114, 29], L: { t: [118, 130] }, L2: { t: [112, 130] }, A: { t: [138, 72], b: 1 }, A2: { t: [137, 73], b: 1 } },
    p: { h: [98, 86], s: [103.3, 52.4], hd: [105.5, 38.6], L: { t: [126, 130], f: -25 }, L2: { t: [68, 130] }, A: { t: [138, 72], b: 1 }, A2: { t: [137, 73], b: 1 }, acc: 'leg' },
    ar: [[104, 143, 72, 143]],
  },
  pont1j: {
    g: { h: [116, 129], s: [82, 129], hd: [68, 125], L: { t: [146, 130] }, L2: { t: [164, 112] }, A: { t: [121, 130] }, A2: { t: [120, 130] } },
    p: { h: [112, 113], s: [82, 129], hd: [68, 125], L: { t: [146, 130] }, L2: { t: [159, 88], f: -30 }, A: { t: [121, 130] }, A2: { t: [120, 130] }, acc: 'leg' },
    ar: [[104, 104, 104, 84]],
  },
  birddog: {
    g: { h: [117, 101], s: [150, 91.5], hd: [163.5, 87.9], L: { t: [91, 130], f: 180 }, L2: { t: [93, 130], f: 180 }, A: { t: [151, 130], b: 1 }, A2: { t: [153, 130], b: 1 } },
    p: { h: [117, 101], s: [150, 91.5], hd: [163.5, 87.9], L: { t: [64, 100], f: 95 }, L2: { t: [93, 130], f: 180 }, A: { t: [151, 130], b: 1 }, A2: { t: [189, 86] }, acc: 'core' },
  },
  lateral: {
    p: { h: [131.4, 116.5], s: [165, 111], hd: [178.8, 108.4], L: { t: [79.1, 125], f: 80 }, L2: { t: [81, 124], f: 80 }, A: { t: [185, 130], b: 1 }, A2: { t: [166, 72] }, acc: 'core' },
  },
  touches: {
    p: { h: [118.7, 104.3], s: [150, 91], hd: [162.9, 85.5], L: { t: [69.9, 125], f: 80 }, L2: { t: [72, 126], f: 80 }, A: { t: [150, 130] }, A2: { t: [156, 93], b: 1 }, acc: 'core' },
  },
  nordic: {
    props: COUCH_LEFT,
    g: { h: [110, 103], s: [110, 69], hd: [110, 55], L: { t: [84, 130], f: 180 }, L2: { t: [86, 130], f: 180 }, A: { t: [126, 96], b: 1 }, A2: { t: [124, 98], b: 1 } },
    p: { h: [130.7, 112.6], s: [156.7, 90.7], hd: [167.4, 81.7], L: { t: [84, 130], f: 180 }, L2: { t: [86, 130], f: 180 }, A: { t: [172, 126] }, A2: { t: [175, 127] }, acc: 'leg' },
    ar: [[122, 44, 164, 40, 182, 68]],
  },
  legcurl: {
    props: [sock(168)],
    g: BRIDGE_UP,
    p: { h: [115, 120], s: [82, 129], hd: [68, 125], L: { t: [167, 130], f: -60 }, L2: { t: [168, 130], f: -60 }, A: { t: [121, 130] }, A2: { t: [120, 130] }, acc: 'leg' },
    ar: [[144, 143, 170, 143, 'b']],
  },
  pontCanape: {
    props: COUCH_RIGHT,
    g: { h: [106, 129], s: [72, 129], hd: [58, 125], L: { t: [134, 100] }, L2: { t: [130, 80] }, A: { t: [111, 130] }, A2: { t: [110, 130] } },
    p: { h: [98, 105], s: [72, 129], hd: [58, 125], L: { t: [134, 100] }, L2: { t: [124.5, 59], f: -60 }, A: { t: [111, 130] }, A2: { t: [110, 130] }, acc: 'leg' },
    ar: [[90, 104, 90, 86]],
  },
  diverGlider: DIVER,
  hollow: {
    p: { h: [130, 129], s: [98, 117.4], hd: [84.8, 112.6], L: { t: [180, 111], f: -20 }, L2: { t: [180, 112.5], f: -20 }, A: { t: [60, 107] }, A2: { t: [61, 108.5] }, acc: 'core' },
  },
  lateralJambe: {
    p: { h: [131.4, 116.5], s: [165, 111], hd: [178.8, 108.4], L: { t: [81.6, 98.4], f: 200 }, L2: { t: [79.1, 125], f: 80 }, A: { t: [185, 130], b: 1 }, A2: { t: [136, 114], b: 1 }, acc: 'core' },
    ar: [[70, 124, 60, 112, 70, 100]],
  },
};
