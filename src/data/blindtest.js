// Blind test de course : le serveur du planner pilote Spotify extrait par extrait (10 à 15 s pris au
// hasard dans un titre), puis une voix annonce le titre et l'artiste, et on enchaîne. On
// touche « Trouvé » si on l'avait, et on corrige au retour.
// Ce fichier ne garde que la logique pure (tirage, extraits, score, record), vérifiée par
// npm run check:blindtest. Spotify est dans spotify.js, le déroulé d'une partie (mené par le
// serveur) dans blindConductor.js, la voix dans blindVoice.js.

export const BLINDTEST_KEY = 'planner_blindtest';
export const MAX_ROUNDS = 200; // une partie s'arrête avant, quand on touche « Terminer »
export const EXCERPT_MIN_MS = 10000;
export const EXCERPT_MAX_MS = 15000;
export const RECORD_MIN_HEARD = 5; // en dessous, une partie ne peut pas battre le record
const RECENT_MAX = 600; // titres déjà joués, évités aux tirages suivants
const SESSIONS_MAX = 40;
const ARTIST_CAP = 3; // un même artiste au plus trois fois par partie, si la musique le permet

export const emptyBlindtest = () => ({
  clientId: '', // Client ID de l'appli Spotify d'Ugo (public, partagé entre ses appareils)
  source: null, // { type: 'liked' } ou { type: 'playlist', id, name }
  game: null, // partie en cours : { at, source, tracks, played, results, finished }
  sessions: [], // parties notées, la plus récente d'abord
  recent: [], // identifiants des titres déjà joués, le plus récent d'abord
});

export function normalizeBlindtest(raw) {
  const base = emptyBlindtest();
  if (!raw || typeof raw !== 'object') return base;
  const out = { ...base, ...raw };
  if (typeof out.clientId !== 'string') out.clientId = '';
  if (!Array.isArray(out.sessions)) out.sessions = [];
  if (!Array.isArray(out.recent)) out.recent = [];
  const g = out.game;
  if (g && !Array.isArray(g.tracks)) out.game = null;
  else if (g) {
    out.game = {
      ...g,
      played: Math.min(g.tracks.length, Math.max(0, Number.isInteger(g.played) ? g.played : 0)),
      results: g.results && typeof g.results === 'object' ? g.results : {},
      finished: Boolean(g.finished),
    };
  }
  return out;
}

export const newGame = (source, tracks, at = new Date().toISOString()) => ({
  at,
  source,
  tracks,
  played: 0,
  results: {},
  finished: false,
});

export const isClientId = (s) => /^[0-9a-f]{32}$/i.test(String(s ?? '').trim());

// ── « Playlists les plus écoutées » ──────────────────────────────
// Les playlists de Spotify lui-même (Top 50, Today's Top Hits…) sont fermées aux applis
// « Personal » : on prend les playlists publiques les mieux classées de la recherche, faites
// par des utilisateurs. À chaque partie, quelques recherches tirées au sort.
export const POPULAR = { type: 'popular' };
export const PLAYLIST_QUERIES = [
  'top hits',
  'hits du moment',
  'top france',
  'tubes',
  'rap fr',
  'rap français',
  'hits 2000',
  'hits années 80',
  'hits années 90',
  'hits 2010',
  'pop hits',
  'classiques',
  'soirée',
  'chansons françaises',
];
const SPOTIFY_OWNER = 'spotify';

// Garde les perQuery premières playlists de chaque recherche (les plus populaires), sans
// celles de Spotify ni les trop courtes, puis en tire count au hasard
export function pickPlaylists(resultsPerQuery, count = 6, rand = Math.random, perQuery = 3) {
  const seen = new Set();
  const kept = [];
  for (const items of resultsPerQuery) {
    let n = 0;
    for (const p of items ?? []) {
      if (n >= perQuery) break;
      if (!p?.id || seen.has(p.id) || p.owner?.id === SPOTIFY_OWNER) continue;
      const total = p.items?.total ?? p.tracks?.total ?? 0;
      if (total < 20) continue;
      seen.add(p.id);
      kept.push({ id: p.id, name: p.name ?? '', total });
      n++;
    }
  }
  return shuffle(kept, rand).slice(0, count);
}

// Une page de 50 titres prise au hasard dans une playlist de total titres
export const randomPageOffset = (total, rand = Math.random) => Math.floor(rand() * Math.ceil(Math.max(1, total) / 50)) * 50;

// Secours si aucune playlist n'est lisible : les titres les plus écoutés d'années tirées au
// sort (la recherche classe par popularité), plus de poids sur les dernières décennies, et
// un tiers de musique française
const DECADES = [
  [1960, 4],
  [1970, 8],
  [1980, 14],
  [1990, 16],
  [2000, 20],
  [2010, 22],
  [2020, 16],
];
const FRENCH_GENRES = ['rap francais', 'french hip hop', 'pop urbaine', 'variete francaise', 'chanson', 'french pop'];

function weightedDecade(rand) {
  const sum = DECADES.reduce((s, [, w]) => s + w, 0);
  let r = rand() * sum;
  for (const [decade, w] of DECADES) {
    r -= w;
    if (r < 0) return decade;
  }
  return DECADES[DECADES.length - 1][0];
}

export function catalogQueries(rand = Math.random, year = new Date().getFullYear(), count = 12) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const decade = weightedDecade(rand);
    if (i % 3 === 2) {
      const genre = FRENCH_GENRES[Math.floor(rand() * FRENCH_GENRES.length)];
      const from = Math.max(decade, 1980);
      out.push({ q: `genre:"${genre}" year:${from}-${Math.min(from + 9, year)}`, offset: 10 * Math.floor(rand() * 4) });
    } else {
      out.push({ q: `year:${Math.min(year, decade + Math.floor(rand() * 10))}`, offset: 10 * Math.floor(rand() * 3) });
    }
  }
  return out;
}

export const sourceName = (source) =>
  source?.type === 'popular'
    ? 'Playlists les plus écoutées'
    : source?.type === 'liked'
      ? 'Titres likés'
      : (source?.name ?? 'Playlist');

// ── Titres reçus de Spotify ──────────────────────────────────────

// Objet « track » de l'API → ce que le jeu garde. Écarte les fichiers locaux, les épisodes
// de podcast et les titres indisponibles dans le pays du compte.
export function toTrack(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  if (raw.type && raw.type !== 'track') return null;
  if (raw.is_local || raw.is_playable === false) return null;
  const images = Array.isArray(raw.album?.images) ? raw.album.images : [];
  const bySize = [...images].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const image = bySize.find((i) => (i.width ?? 0) >= 60) ?? bySize[bySize.length - 1] ?? null;
  return {
    id: raw.id,
    uri: raw.uri ?? `spotify:track:${raw.id}`,
    name: raw.name ?? '',
    artists: (raw.artists ?? []).map((a) => a?.name).filter(Boolean),
    year: String(raw.album?.release_date ?? '').slice(0, 4) || null,
    image: image?.url ?? null,
    durationMs: Number.isFinite(raw.duration_ms) ? raw.duration_ms : null,
  };
}

// ── Extraits et annonces ─────────────────────────────────────────

// Un extrait de 10 à 15 s, pris entre 20 % et 70 % du titre : ni l'intro silencieuse, ni
// la fin qui s'éteint, et toujours de quoi finir l'extrait avant la fin du titre
export function excerptPlan(track, rand = Math.random) {
  const lengthMs = Math.round(EXCERPT_MIN_MS + rand() * (EXCERPT_MAX_MS - EXCERPT_MIN_MS));
  const d = track.durationMs;
  if (!d) return { positionMs: 30000, lengthMs };
  const last = d - lengthMs - 2000; // dernier départ possible
  if (last <= 0) return { positionMs: 0, lengthMs };
  const lo = Math.min(d * 0.2, last);
  const hi = Math.max(lo, Math.min(d * 0.7, last));
  return { positionMs: Math.round(lo + rand() * (hi - lo)), lengthMs };
}

// Titre à annoncer, sans « - Remastered 2011 », « (feat. …) », « [Live] »
export const spokenTitle = (name) =>
  String(name ?? '')
    .replace(/\s+[-–]\s+.*$/, '')
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .trim() || String(name ?? '');

const spokenArtists = (artists = []) => {
  const list = artists.slice(0, 2);
  return list.length === 2 ? `${list[0]} et ${list[1]}` : (list[0] ?? '');
};

export function answerText(track) {
  const artists = spokenArtists(track.artists);
  return artists ? `C’était ${spokenTitle(track.name)}, de ${artists}.` : `C’était ${spokenTitle(track.name)}.`;
}

// La même réponse dite à voix haute, avec une entrée qui change d'un extrait à l'autre
// (comme un animateur) : index est le numéro de l'extrait
const LEADS = ['C’était', 'Tu écoutais', 'La réponse :', 'C’était', 'Il fallait trouver'];
export function spokenAnswer(track, index = 0) {
  const lead = LEADS[((index % LEADS.length) + LEADS.length) % LEADS.length];
  const artists = spokenArtists(track.artists);
  const title = spokenTitle(track.name);
  return artists ? `${lead} ${title}, de ${artists}.` : `${lead} ${title}.`;
}

// Entrée d'une page de titres : « item » dans les playlists depuis février 2026 (« track »
// avant), « track » dans les titres likés
export const entryTrack = (entry) => toTrack(entry?.item ?? entry?.track ?? null);

// ── Tirage ───────────────────────────────────────────────────────

const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+[-–([].*$/, '') // « - Remastered 2011 », « (feat. …) »
    .trim();
const artistOf = (t) => norm(t.artists?.[0] ?? '');
const songKey = (t) => `${norm(t.name)}|${artistOf(t)}`;

export function shuffle(list, rand = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Reste-t-il un ordre sans deux fois le même artiste à la suite, pour les titres left
// placés après un titre de l'artiste prev ?
function canSpread(left, prev) {
  const m = left.length;
  const counts = new Map();
  for (const t of left) counts.set(artistOf(t), (counts.get(artistOf(t)) ?? 0) + 1);
  for (const [a, c] of counts) if (c > (a === prev ? Math.floor(m / 2) : Math.ceil(m / 2))) return false;
  return true;
}

// Garde l'ordre mélangé, sauf pour éviter deux titres du même artiste à la suite : à chaque
// place, le premier titre qui laisse encore un ordre possible pour la suite
function spreadArtists(list) {
  const left = [...list];
  const out = [];
  while (left.length) {
    const prev = out.length ? artistOf(out[out.length - 1]) : null;
    const fits = (i) => artistOf(left[i]) !== prev && canSpread(left.filter((_, k) => k !== i), artistOf(left[i]));
    let i = left.findIndex((_, k) => fits(k));
    if (i < 0) i = Math.max(0, left.findIndex((t) => artistOf(t) !== prev)); // impossible : au mieux
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}

// count titres tirés de pool : jamais deux fois la même chanson (même titre sur un autre
// album compris), d'abord des titres pas encore joués, puis les plus anciens joués.
// Un même artiste au plus ARTIST_CAP fois, sauf s'il faut ça pour éviter un titre récent.
export function drawTracks(pool, count, recentIds = [], rand = Math.random) {
  const ids = new Set();
  const keys = new Set();
  const unique = [];
  for (const t of pool) {
    if (!t?.id || ids.has(t.id) || keys.has(songKey(t))) continue;
    ids.add(t.id);
    keys.add(songKey(t));
    unique.push(t);
  }
  const rank = new Map(recentIds.map((id, i) => [id, i])); // 0 = joué le plus récemment
  const fresh = shuffle(
    unique.filter((t) => !rank.has(t.id)),
    rand,
  );
  const old = unique.filter((t) => rank.has(t.id)).sort((a, b) => rank.get(b.id) - rank.get(a.id));

  const picked = [];
  const perArtist = new Map();
  const take = (t) => {
    picked.push(t);
    perArtist.set(artistOf(t), (perArtist.get(artistOf(t)) ?? 0) + 1);
  };
  for (const group of [fresh, old]) {
    const skipped = [];
    for (const t of group) {
      if (picked.length >= count) break;
      if ((perArtist.get(artistOf(t)) ?? 0) >= ARTIST_CAP) skipped.push(t);
      else take(t);
    }
    for (const t of skipped) {
      if (picked.length >= count) break;
      take(t);
    }
  }
  return spreadArtists(shuffle(picked, rand));
}

export const withRecent = (recent, ids) =>
  [...ids, ...recent.filter((id) => !ids.includes(id))].slice(0, RECENT_MAX);

// ── Score ────────────────────────────────────────────────────────

export const FOUND = 'found';
export const MISSED = 'missed';

// Les extraits joués jusqu'au bout ; ceux qu'on n'a pas marqués « Trouvé » sont ratés
export const playedTracks = (game) => game.tracks.slice(0, game.played);

export function tally(game) {
  const played = playedTracks(game);
  return { heard: played.length, found: played.filter((t) => game.results[t.id] === FOUND).length };
}

// Partie notée, telle qu'on la garde dans l'historique
export function finishSession(game, at = new Date().toISOString()) {
  const { heard, found } = tally(game);
  return {
    at,
    sourceName: sourceName(game.source),
    heard,
    found,
    tracks: playedTracks(game).map((t) => ({
      id: t.id,
      name: t.name,
      artists: t.artists,
      result: game.results[t.id] === FOUND ? FOUND : MISSED,
    })),
  };
}

// Le détail des titres reste pour les dernières parties seulement : tout tient dans un seul
// document Firestore (1 Mo au plus), même avec 200 extraits par partie
const DETAILED_SESSIONS = 10;
export const withSession = (sessions, session) =>
  [session, ...sessions].slice(0, SESSIONS_MAX).map((s, i) => {
    if (i < DETAILED_SESSIONS || !s.tracks) return s;
    const { tracks: _tracks, ...summary } = s;
    return summary;
  });

const ratio = (s) => (s.heard ? s.found / s.heard : 0);
const beats = (a, b) => !b || ratio(a) > ratio(b) || (ratio(a) === ratio(b) && a.found > b.found);
const eligible = (s) => s.heard >= RECORD_MIN_HEARD;

export function bestSession(sessions) {
  let best = null;
  for (const s of sessions) if (eligible(s) && beats(s, best)) best = s;
  return best;
}

export const isNewRecord = (session, previousSessions) =>
  eligible(session) && beats(session, bestSession(previousSessions));

export const percent = (s) => (s.heard ? Math.round((100 * s.found) / s.heard) : 0);

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
export const scoreLine = ({ found, heard }) => `${plural(found, 'trouvé')} sur ${plural(heard, 'extrait')}`;
