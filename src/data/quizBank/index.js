// Banque de questions de culture générale du quiz de course.
// Chaque question : { id, theme, level (1 facile, 2 moyen, 3 difficile), q, a, info?, sa?,
// family? }. q et a sont lus par la voix tels quels (sa remplace a pour la voix quand
// l'écrit ne se lit pas bien, comme H₂O) ; info est une anecdote dite après la réponse.
// family regroupe les questions faites sur le même moule (capitales, auteurs…) : une partie
// n'en prend que deux de chaque.
// Vérifiée par npm run check:quiz (identifiants uniques, longueur lue par la voix…).
import { CAPITALS, GEO } from './geo.js';
import { HIST } from './hist.js';
import { SCI } from './sci.js';
import { NATURE } from './nature.js';
import { ARTS, BOOKS, PAINTINGS } from './arts.js';
import { ECRAN, FILMS, WORKS } from './ecran.js';
import { SPORT } from './sport.js';
import { LANGUE } from './langue.js';
import { MYTH } from './myth.js';
import { MATHS } from './maths.js';

// say : annonce du thème avant la question
export const THEMES = [
  { id: 'geo', label: 'Géographie', say: 'Géographie.' },
  { id: 'hist', label: 'Histoire', say: 'Histoire.' },
  { id: 'sci', label: 'Sciences', say: 'Sciences.' },
  { id: 'nature', label: 'Nature et animaux', say: 'Nature et animaux.' },
  { id: 'arts', label: 'Arts et littérature', say: 'Arts et littérature.' },
  { id: 'ecran', label: 'Cinéma et musique', say: 'Cinéma et musique.' },
  { id: 'sport', label: 'Sport', say: 'Sport.' },
  { id: 'langue', label: 'Langue française', say: 'Langue française.' },
  { id: 'myth', label: 'Mythologie', say: 'Mythologie.' },
  { id: 'maths', label: 'Maths et jeux', say: 'Maths et jeux.' },
];
export const THEME_IDS = THEMES.map((t) => t.id);
export const themeOf = (id) => THEMES.find((t) => t.id === id) ?? null;

const rows = (theme, list) =>
  list.map(([id, level, q, a, info, opts]) => ({
    id,
    theme,
    level,
    q,
    a,
    ...(info ? { info } : {}),
    ...(opts?.sa ? { sa: opts.sa } : {}),
  }));

const capitals = CAPITALS.map(([slug, of, capital, level, info]) => ({
  id: `cap-${slug}`,
  theme: 'geo',
  level,
  q: `Quelle est la capitale ${of} ?`,
  a: capital,
  ...(info ? { info } : {}),
  family: 'capitale',
}));

const books = BOOKS.map(([slug, kind, title, author, level]) => ({
  id: `livre-${slug}`,
  theme: 'arts',
  level,
  q: `Qui a écrit ${kind ? `${kind} ` : ''}« ${title} » ?`,
  a: author,
  family: 'livre',
}));

const paintings = PAINTINGS.map(([slug, title, painter, level]) => ({
  id: `tableau-${slug}`,
  theme: 'arts',
  level,
  q: `Qui a peint « ${title} » ?`,
  a: painter,
  family: 'tableau',
}));

const films = FILMS.map(([slug, title, director, level, q]) => ({
  id: `film-${slug}`,
  theme: 'ecran',
  level,
  q: q ?? `Qui a réalisé « ${title} » ?`,
  a: director,
  family: 'film',
}));

const works = WORKS.map(([slug, work, composer, level]) => ({
  id: `oeuvre-${slug}`,
  theme: 'ecran',
  level,
  q: `Qui a composé ${work} ?`,
  a: composer,
  family: 'oeuvre',
}));

export const BANK = [
  ...rows('geo', GEO),
  ...capitals,
  ...rows('hist', HIST),
  ...rows('sci', SCI),
  ...rows('nature', NATURE),
  ...rows('arts', ARTS),
  ...books,
  ...paintings,
  ...rows('ecran', ECRAN),
  ...films,
  ...works,
  ...rows('sport', SPORT),
  ...rows('langue', LANGUE),
  ...rows('myth', MYTH),
  ...rows('maths', MATHS),
];

export const BANK_BY_ID = new Map(BANK.map((q) => [q.id, q]));
