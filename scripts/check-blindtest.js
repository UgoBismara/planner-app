// Vérifie la logique du blind test avant de la livrer : lecture des titres reçus de
// Spotify, tirage (pas de doublon, titres récents évités, artistes répartis), extraits,
// annonces, score et record.
// Usage : npm run check:blindtest
import {
  EXCERPT_MAX_MS,
  EXCERPT_MIN_MS,
  FOUND,
  MISSED,
  PLAYLIST_QUERIES,
  POPULAR,
  answerText,
  bestSession,
  catalogQueries,
  drawTracks,
  entryTrack,
  excerptPlan,
  finishSession,
  isClientId,
  isNewRecord,
  newGame,
  normalizeBlindtest,
  pickPlaylists,
  randomPageOffset,
  scoreLine,
  sourceName,
  spokenTitle,
  tally,
  toTrack,
  withRecent,
  withSession,
} from '../src/data/blindtest.js';

const errors = [];
const check = (cond, message) => {
  if (!cond) errors.push(message);
};

// Générateur pseudo-aléatoire reproductible
const seeded = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

const raw = (id, name, artist, extra = {}) => ({
  id,
  type: 'track',
  uri: `spotify:track:${id}`,
  name,
  artists: [{ name: artist }],
  album: { release_date: '2004-05-01', images: [{ url: 'big', width: 640 }, { url: 'small', width: 64 }, { url: 'tiny', width: 32 }] },
  duration_ms: 200000,
  ...extra,
});

// ── Titres reçus de Spotify ──
const t = toTrack(raw('a', 'Titre', 'Artiste'));
check(t?.id === 'a' && t.uri === 'spotify:track:a', 'toTrack : identifiant ou uri');
check(t?.image === 'small', `toTrack : pochette 64 px attendue, reçu ${t?.image}`);
check(t?.year === '2004', 'toTrack : année');
check(t?.durationMs === 200000, 'toTrack : durée');
check(toTrack(raw('b', 'x', 'y', { is_local: true })) === null, 'toTrack : fichier local gardé');
check(toTrack(raw('c', 'x', 'y', { is_playable: false })) === null, 'toTrack : titre indisponible gardé');
check(toTrack({ id: 'd', type: 'episode', name: 'Podcast' }) === null, 'toTrack : épisode gardé');
check(toTrack(null) === null && toTrack({}) === null, 'toTrack : entrée vide');
check(entryTrack({ item: raw('e', 'x', 'y') })?.id === 'e', 'entryTrack : champ item (playlists, 2026)');
check(entryTrack({ track: raw('f', 'x', 'y') })?.id === 'f', 'entryTrack : champ track (titres likés)');
check(entryTrack({ item: null }) === null, 'entryTrack : titre supprimé');

// ── Tirage ──
const pool = [];
for (let a = 0; a < 15; a++) for (let s = 0; s < 4; s++) pool.push(toTrack(raw(`t${a}-${s}`, `Chanson ${a}-${s}`, `Artiste ${a}`)));
for (let seed = 1; seed <= 30; seed++) {
  const picked = drawTracks(pool, 15, [], seeded(seed));
  check(picked.length === 15, `tirage ${seed} : ${picked.length} titres au lieu de 15`);
  check(new Set(picked.map((x) => x.id)).size === picked.length, `tirage ${seed} : doublon`);
  const perArtist = {};
  for (const x of picked) perArtist[x.artists[0]] = (perArtist[x.artists[0]] ?? 0) + 1;
  check(Math.max(...Object.values(perArtist)) <= 3, `tirage ${seed} : un artiste plus de 3 fois`);
  for (let i = 1; i < picked.length; i++) {
    check(picked[i].artists[0] !== picked[i - 1].artists[0], `tirage ${seed} : même artiste deux fois de suite`);
  }
}

// Même chanson sur deux albums (remaster) : une seule fois
const twins = [
  toTrack(raw('x1', 'Sous le vent', 'Garou')),
  toTrack(raw('x2', 'Sous le vent - Remastered 2011', 'Garou')),
  toTrack(raw('x3', 'Sous le vent (feat. Céline Dion)', 'Garou')),
  toTrack(raw('x4', 'Autre', 'Quelqu’un')),
];
check(drawTracks(twins, 10, [], seeded(3)).length === 2, 'tirage : versions d’une même chanson gardées en double');

// Titres récents évités tant qu'il y a assez de nouveaux, puis les plus anciens d'abord
const recent = pool.slice(0, 40).map((x) => x.id); // 20 restent nouveaux
const fresh = drawTracks(pool, 15, recent, seeded(7));
check(fresh.every((x) => !recent.includes(x.id)), 'tirage : titre récent choisi alors qu’il restait des nouveaux');
const mostlyRecent = drawTracks(pool, 25, recent, seeded(7));
const reused = mostlyRecent.filter((x) => recent.includes(x.id)).map((x) => recent.indexOf(x.id));
check(reused.length === 5, `tirage : 5 titres récents attendus, ${reused.length} reçus`);
check(reused.every((i) => i >= 28), `tirage : réutilise d’abord les titres joués le plus anciennement (${reused})`);
check(drawTracks(pool.slice(0, 3), 10, [], seeded(1)).length === 3, 'tirage : petite source');

const rec = withRecent(['a', 'b', 'c'], ['c', 'd']);
check(rec.join() === 'c,d,a,b', `withRecent : ${rec.join()}`);
check(withRecent([], Array.from({ length: 800 }, (_, i) => `${i}`)).length === 600, 'withRecent : plafond');

// ── Extraits ──
for (let seed = 1; seed <= 200; seed++) {
  const rand = seeded(seed);
  for (const d of [200000, 60000, 31000, 12000, null]) {
    const { positionMs, lengthMs } = excerptPlan({ durationMs: d }, rand);
    const where = `extrait (titre de ${d} ms, essai ${seed})`;
    check(lengthMs >= EXCERPT_MIN_MS && lengthMs <= EXCERPT_MAX_MS, `${where} : longueur ${lengthMs}`);
    check(Number.isInteger(positionMs) && positionMs >= 0, `${where} : départ ${positionMs}`);
    if (d && d > lengthMs + 2000) check(positionMs + lengthMs <= d - 2000, `${where} : finit après le titre`);
    if (d === 200000) check(positionMs >= 40000 && positionMs <= 140000, `${where} : hors de 20-70 % (${positionMs})`);
  }
}

// ── Annonces ──
check(spokenTitle('Bohemian Rhapsody - Remastered 2011') === 'Bohemian Rhapsody', 'annonce : « - Remastered »');
check(spokenTitle('Sous le vent (feat. Céline Dion)') === 'Sous le vent', 'annonce : « (feat.) »');
check(spokenTitle('Alors on danse [Radio Edit]') === 'Alors on danse', 'annonce : « [Radio Edit] »');
check(spokenTitle('(I Can’t Get No) Satisfaction') === 'Satisfaction', `annonce : parenthèse en tête (${spokenTitle('(I Can’t Get No) Satisfaction')})`);
check(spokenTitle('(Intro)') === '(Intro)', 'annonce : titre vidé');
check(answerText({ name: 'Validée', artists: ['Booba'] }) === 'C’était Validée, de Booba.', `annonce : ${answerText({ name: 'Validée', artists: ['Booba'] })}`);
check(answerText({ name: 'X', artists: ['A', 'B', 'C'] }) === 'C’était X, de A et B.', 'annonce : deux artistes au plus');
check(answerText({ name: 'X', artists: [] }) === 'C’était X.', 'annonce : sans artiste');

// ── Playlists les plus écoutées ──
const pl = (id, total, owner = 'quelqu1') => ({ id, name: id, owner: { id: owner }, items: { total } });
const results = [
  [pl('spot1', 50, 'spotify'), pl('a1', 100), pl('a2', 10), pl('a3', 80), pl('a4', 200), pl('a5', 300)],
  [null, pl('a1', 100), pl('b1', 60), { id: 'old', owner: { id: 'x' }, tracks: { total: 40 } }],
  [],
];
for (let seed = 1; seed <= 20; seed++) {
  const picked = pickPlaylists(results, 6, seeded(seed));
  const ids = picked.map((p) => p.id).sort().join();
  check(ids === 'a1,a3,a4,b1,old', `playlists retenues (${ids}) : 3 premières valables par recherche, sans Spotify ni doublon ni playlist courte`);
}
check(pickPlaylists(results, 2, seeded(4)).length === 2, 'playlists : nombre demandé');
check(pickPlaylists([[null], undefined], 6).length === 0, 'playlists : recherches vides');
check(new Set(PLAYLIST_QUERIES).size === PLAYLIST_QUERIES.length && PLAYLIST_QUERIES.length >= 6, 'recherches de playlists');
for (let seed = 1; seed <= 50; seed++) {
  for (const total of [20, 49, 50, 51, 120, 1000]) {
    const o = randomPageOffset(total, seeded(seed));
    check(o % 50 === 0 && o >= 0 && o < total, `page au hasard : décalage ${o} pour ${total} titres`);
  }
}
for (let seed = 1; seed <= 50; seed++) {
  const qs = catalogQueries(seeded(seed), 2026);
  check(qs.length === 12, 'recherches de secours : nombre');
  for (const { q, offset } of qs) {
    const years = [...q.matchAll(/\d{4}/g)].map((m) => Number(m[0]));
    check(years.length > 0 && years.every((y) => y >= 1960 && y <= 2026), `recherche de secours hors des années : ${q}`);
    check(/^(year:\d{4}|genre:"[a-z ]+" year:\d{4}-\d{4})$/.test(q), `recherche de secours mal formée : ${q}`);
    check(offset % 10 === 0 && offset >= 0 && offset <= 30, `recherche de secours : décalage ${offset}`);
  }
  check(qs.some((x) => x.q.startsWith('genre:')), 'recherches de secours : de la musique française');
}
check(sourceName(POPULAR) === 'Playlists les plus écoutées' && sourceName({ type: 'liked' }) === 'Titres likés', 'noms des sources');
check(sourceName({ type: 'playlist', name: 'Rap FR' }) === 'Rap FR', 'nom d’une playlist');

// ── Score et record ──
const tracks = pool.slice(0, 6);
// 4 extraits joués ; un « trouvé » sur un titre pas encore joué ne compte pas
const game = { ...newGame({ type: 'liked' }, tracks), played: 4, results: { [tracks[0].id]: FOUND, [tracks[2].id]: FOUND, [tracks[5].id]: FOUND } };
const sc = tally(game);
check(sc.heard === 4 && sc.found === 2, `tally : ${JSON.stringify(sc)}`);
check(scoreLine(sc) === '2 trouvés sur 4 extraits', `scoreLine : ${scoreLine(sc)}`);
check(scoreLine({ found: 1, heard: 1 }) === '1 trouvé sur 1 extrait', 'scoreLine : singulier');
check(scoreLine({ found: 0, heard: 1 }) === '0 trouvé sur 1 extrait', 'scoreLine : zéro');

const session = finishSession(game, '2026-12-22T10:00:00Z');
check(session.sourceName === 'Titres likés' && session.heard === 4 && session.found === 2, 'finishSession : source ou score');
check(session.tracks.length === 4, 'finishSession : seulement les extraits joués');
check(session.tracks[1].result === MISSED && session.tracks[2].result === FOUND, 'finishSession : non marqué = raté');
check(!('image' in session.tracks[0]), 'finishSession : l’historique garde le strict nécessaire');

const s = (found, heard) => ({ at: `${found}-${heard}`, found, heard });
check(bestSession([s(3, 3), s(4, 6)])?.at === '4-6', 'record : 3 sur 3 compte alors qu’il faut 5 titres entendus');
check(bestSession([s(5, 6), s(9, 10)])?.at === '9-10', 'record : meilleur pourcentage');
check(bestSession([s(8, 10), s(4, 5)])?.at === '8-10', 'record : à égalité, le plus de trouvés');
check(isNewRecord(s(10, 10), [s(9, 10)]), 'nouveau record non vu');
check(!isNewRecord(s(9, 10), [s(9, 10)]), 'égalité parfaite comptée comme record');
check(!isNewRecord(s(4, 4), []), 'record avec moins de 5 titres entendus');
check(isNewRecord(s(1, 5), []), 'première partie valable : record');
check(withSession(Array.from({ length: 40 }, (_, i) => s(i, 40)), s(1, 1)).length === 40, 'historique plafonné');
const detailed = Array.from({ length: 15 }, (_, i) => ({ ...s(i, 20), at: `d${i}`, tracks: [{ id: 'x' }] }));
const kept = withSession(detailed, { ...s(1, 1), tracks: [{ id: 'y' }] });
check(kept.filter((x) => x.tracks).length === 10 && kept[0].tracks && !kept[12].tracks, 'détail gardé pour les 10 dernières parties');
check(kept[12].found === detailed[11].found, 'résumé gardé pour les anciennes parties');

// ── Données stockées abîmées ──
const n = normalizeBlindtest({ sessions: 'x', recent: null, game: { tracks: 'x' } });
check(Array.isArray(n.sessions) && Array.isArray(n.recent) && n.game === null, 'normalize');
check(normalizeBlindtest(null).clientId === '', 'normalize : vide');
const ng = normalizeBlindtest({ game: { tracks: [1, 2], results: null, played: 9 } }).game;
check(ng.results !== null && ng.played === 2 && ng.finished === false, `normalize : partie (${JSON.stringify(ng)})`);
check(normalizeBlindtest({ game: { tracks: [1], played: -3 } }).game.played === 0, 'normalize : extraits joués négatifs');
check(isClientId('0123456789abcdef0123456789ABCDEF') && !isClientId('abc') && !isClientId(null), 'isClientId');

if (errors.length) {
  console.error(`✗ ${errors.length} problème(s) :\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log('✓ Blind test : lecture des titres, tirage, extraits, annonces, score et record OK');
