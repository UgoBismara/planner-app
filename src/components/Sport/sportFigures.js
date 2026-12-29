// Dessins des exercices de l'onglet Sport : ceux du renfo des ischios, plus les mollets
// sur une marche, le Copenhagen, les sauts avec réception tenue et le Y au sol. Même cadre
// et mêmes règles que renfoFigures.js.
import { FIGURES as RENFO_FIGURES } from '../Renfo/renfoFigures.js';

// La marche (arête nette, pour voir le talon dépasser) et le mur
const STEP = [
  { type: 'path', d: 'M120 133V121H151', top: 121 },
  { type: 'path', d: 'M152 22V133', top: 22 },
];

export const FIGURES = {
  nordic: RENFO_FIGURES.nordic,
  diver: RENFO_FIGURES.diver,
  planche: RENFO_FIGURES.planche,
  lateral: RENFO_FIGURES.lateral,
  hollow: RENFO_FIGURES.hollow,
  // L'avant du pied au bord de la marche, une main au mur ; départ talon sous la marche
  mollets: {
    props: STEP,
    g: { h: [116, 71], s: [116, 37], hd: [116, 23], L: { t: [115.5, 123.1], f: -20 }, L2: { t: [95, 105], f: 150 }, A: { t: [148, 52] }, A2: { t: [118, 74], b: 1 } },
    p: { h: [117, 62], s: [117, 28], hd: [117, 14], L: { t: [117.1, 114.2], f: 40 }, L2: { t: [96, 96], f: 150 }, A: { t: [148, 46] }, A2: { t: [119, 66], b: 1 }, acc: 'calf' },
    ar: [[107, 130, 107, 112, 'b']],
  },
  // Gainage latéral, le pied du dessus sur le canapé, la jambe du dessous remontée dessous
  copenhagen: {
    props: [{ type: 'rect', x: 44, y: 104, w: 44, h: 30, top: 104 }],
    p: { h: [130.5, 106.6], s: [165, 111], hd: [178.5, 108], L: { t: [78, 101], f: 180 }, L2: { t: [92, 112], f: 180 }, A: { t: [183, 130], b: 1 }, A2: { t: [132, 100], b: 1 }, acc: 'leg' },
    ar: [[112, 128, 112, 110]],
  },
  // Réception sur une jambe, genou fléchi ; départ en l'air, plus à gauche
  sauts: {
    g: { h: [78, 70], s: [84, 37], hd: [86.5, 23.2], L: { t: [86, 110], f: 20 }, L2: { t: [64, 104], f: 150 }, A: { t: [100, 52] }, A2: { t: [98, 54] } },
    p: { h: [140, 86], s: [150, 53.5], hd: [154, 40], L: { t: [142, 130] }, L2: { t: [118, 110], f: 150 }, A: { t: [174, 70] }, A2: { t: [172, 73] }, acc: 'leg' },
    ar: [[100, 24, 124, 12, 142, 30]],
  },
  // À plat ventre, les bras tendus devant décollent du sol ; départ bras au sol
  ysol: {
    g: { h: [110, 127], s: [144, 125], hd: [158, 122], L: { t: [58, 129], f: 90 }, L2: { t: [60, 130], f: 90 }, A: { t: [182, 129] }, A2: { t: [181, 130] } },
    p: { h: [110, 127], s: [144, 125], hd: [158, 122], L: { t: [58, 129], f: 90 }, L2: { t: [60, 130], f: 90 }, A: { t: [181, 115] }, A2: { t: [180, 117] }, acc: 'core' },
    ar: [[194, 128, 194, 110]],
  },
};
