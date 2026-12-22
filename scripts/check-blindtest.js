// Vérifie la logique du blind test avant de la livrer : lecture des titres reçus de
// Spotify, tirage (pas de doublon, titres récents évités, artistes répartis), extraits,
// annonces, voix, score, record, et partie menée par le serveur (Spotify simulé).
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
  spokenAnswer,
  spokenTitle,
  tally,
  toTrack,
  withRecent,
  withSession,
} from '../src/data/blindtest.js';
import { answerGapMs, checkStart, conduct, liveView, STALE_MS } from '../src/data/blindConductor.js';
import ttsHandler, { MAX_TEXT } from '../api/tts.js';
import { MAX_SPEECH, speechUrl } from '../src/data/blindVoice.js';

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

// ── Annonce variée ──
check(spokenAnswer({ name: 'Validée', artists: ['Booba'] }, 0) === 'C’était Validée, de Booba.', 'annonce variée : première');
check(spokenAnswer({ name: 'X (Remix)', artists: ['A'] }, 1) === 'Tu écoutais X, de A.', `annonce variée : deuxième (${spokenAnswer({ name: 'X (Remix)', artists: ['A'] }, 1)})`);
check(spokenAnswer({ name: 'X', artists: [] }, -1).endsWith(' X.'), 'annonce variée : numéro négatif, sans artiste');

// ── Partie menée par le serveur ──
const URI_A = 'spotify:track:' + 'a'.repeat(22);
const URI_B = 'spotify:track:' + 'b'.repeat(22);
const URI_C = 'spotify:track:' + 'c'.repeat(22);
const RUN = '0123456789abcdef01234567';
const round = (uri, lengthMs = 12000) => ({ uri, positionMs: 61234.6, lengthMs });

// Spotify et Firestore simulés, horloge virtuelle
function fakeServer({ play = () => 204, player = () => ({ status: 200, data: { is_playing: true, item: { name: 'Validée', artists: [{ name: 'Booba' }] } } }), control = () => ({ runId: RUN, stop: null }), chainFails = false, pause = () => 204 } = {}) {
  const log = { calls: [], paths: [], runs: [], notes: [], chained: null };
  let t = 1_000_000;
  const deps = {
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
    spotify: async (path, { method } = {}) => {
      log.calls.push(`${method} ${path.split('?')[0]}`);
      log.paths.push(path);
      if (path.startsWith('/me/player/play')) {
        const status = play(log.calls.filter((c) => c.includes('/play')).length);
        return { status, data: status >= 400 ? { error: { message: 'Premium required' } } : null };
      }
      if (method === 'GET') return player(t);
      if (path.startsWith('/me/player/pause')) {
        const status = pause();
        return { status, data: status >= 400 ? { error: { message: 'Restriction violated' } } : null };
      }
      return { status: 204, data: null };
    },
    control: async () => control(log),
    report: async (r) => {
      log.runs.push(r);
    },
    notify: async (title, body) => {
      log.notes.push(`${title} | ${body}`);
    },
    chain: async (state) => {
      if (chainFails) throw new Error('relais');
      log.chained = state;
    },
  };
  return { deps, log };
}
const base = { runId: RUN, gameAt: '2026-12-22T10:00:00.000Z', deviceId: 'dev1', total: 10 };

{
  const { deps, log } = fakeServer();
  const r = await conduct({ ...base, rounds: [round(URI_A), round(URI_B), round(URI_C)], first: 4, budgetMs: 1e9, deps });
  check(r === 'ended', `serveur : partie finie (${r})`);
  check(log.calls.filter((c) => c === 'PUT /me/player/play').length === 3, `serveur : 3 extraits joués (${log.calls.join(', ')})`);
  const seq = log.calls.join(', ');
  check(log.calls.filter((c) => c === 'PUT /me/player/pause').length === 3 && log.calls.at(-1) === 'PUT /me/player/pause', `serveur : musique coupée pendant chaque réponse, pas de pause en double à la fin (${seq})`);
  check(/PUT \/me\/player\/play, GET \/me\/player, PUT \/me\/player\/pause, GET \/me\/player, PUT \/me\/player\/play/.test(seq), `serveur : extrait, vérification, pause, puis extrait suivant (${seq})`);
  const answers = log.runs.filter((x) => x.phase === 'answer');
  check(answers.map((x) => x.played).join() === '5,6,7', `serveur : extraits comptés à partir du numéro de départ (${answers.map((x) => x.played)})`);
  check(answers[0].answer === 'C’était Validée, de Booba.', `serveur : réponse d’après ce que Spotify a joué (${answers[0].answer})`);
  check(log.runs.at(-1).phase === 'ended' && log.runs.at(-1).played === 7, 'serveur : fin écrite');
  check(log.notes.length === 4 && log.notes[0] === 'Extrait 5 | C’était Validée, de Booba.' && log.notes[3].startsWith('Fin du blind test'), `serveur : notifications (${log.notes.join(' / ')})`);
  check(log.runs.every((x) => x.runId === RUN && x.gameAt === base.gameAt && !('token' in x)), 'serveur : avancement sans jeton');
}
{
  const { deps, log } = fakeServer();
  const r = await conduct({ ...base, rounds: [round(URI_A, 15000), round(URI_B, 15000), round(URI_C, 15000)], first: 0, budgetMs: 30000, deps });
  check(r === 'chained' && log.chained?.first === 2 && log.chained.rounds.length === 1 && log.chained.rounds[0].uri === URI_C, `serveur : relais passé le temps imparti (${r}, ${JSON.stringify(log.chained)})`);
}
{
  const { deps, log } = fakeServer({ chainFails: true });
  const r = await conduct({ ...base, rounds: [round(URI_A, 15000), round(URI_B, 15000), round(URI_C, 15000)], first: 0, budgetMs: 30000, deps });
  const last = log.runs.at(-1);
  check(r === 'relay' && last.phase === 'paused' && last.reason === 'relay' && last.played === 2 && last.detail === 'relais' && log.notes.at(-1).startsWith('Blind test en pause'), `serveur : relais en échec, cause notée (${r}, ${JSON.stringify(last && { reason: last.reason, played: last.played, detail: last.detail })})`);
}
{
  // Pause refusée par Spotify pendant la réponse : notée, et musique coupée à la fin
  const { deps, log } = fakeServer({ pause: () => 403 });
  const r = await conduct({ ...base, rounds: [round(URI_A)], first: 0, budgetMs: 1e9, deps });
  const notes = log.runs.at(-1).trace.filter((t) => t.ev === 'pause');
  check(r === 'ended' && notes.length === 1 && notes[0].s === 403, `serveur : pause refusée notée (${JSON.stringify(notes)})`);
  check(log.calls.filter((c) => c === 'PUT /me/player/pause').length === 2, `serveur : nouvelle pause à la fin si la précédente a échoué (${log.calls.join(', ')})`);
}
{
  // Pause depuis le planner pendant le premier extrait
  const { deps, log } = fakeServer({ control: (l) => ({ runId: RUN, stop: l.calls.length ? RUN : null }) });
  const r = await conduct({ ...base, rounds: [round(URI_A), round(URI_B)], first: 0, budgetMs: 1e9, deps });
  check(r === 'stop' && !log.calls.includes('PUT /me/player/pause') && log.runs.at(-1).reason === 'stop' && log.notes.length === 0, `serveur : arrêt demandé (${r}, ${log.calls})`);
}
{
  // Une autre partie a pris la place : celle-ci se tait
  const { deps, log } = fakeServer({ control: (l) => ({ runId: l.calls.length ? 'ffffffffffffffffffffffff' : RUN, stop: null }) });
  const r = await conduct({ ...base, rounds: [round(URI_A), round(URI_B)], first: 0, budgetMs: 1e9, deps });
  check(r === 'replaced' && log.runs.length === 1 && log.notes.length === 0, `serveur : partie remplacée (${r}, ${log.runs.length})`);
}
{
  // Mis en pause dans Spotify pendant la réponse : pas d'extrait suivant
  let paused = false;
  const { deps, log } = fakeServer({
    player: () => {
      const r = { status: 200, data: { is_playing: !paused, item: { name: 'X', artists: [] } } };
      paused = true; // après la fin du premier extrait
      return r;
    },
  });
  const r = await conduct({ ...base, rounds: [round(URI_A), round(URI_B)], first: 0, budgetMs: 1e9, deps });
  check(r === 'ended' && log.calls.filter((c) => c === 'PUT /me/player/play').length === 2, `serveur : Spotify arrêté pendant la réponse, l’extrait suivant le relance (${r}, ${log.calls})`);
}
{
  // Spotify ne joue jamais : arrêt au deuxième extrait muet, avec la marche à suivre
  const { deps, log } = fakeServer({ player: () => ({ status: 200, data: { is_playing: false } }) });
  const r = await conduct({ ...base, rounds: [round(URI_A), round(URI_B), round(URI_C)], first: 0, budgetMs: 1e9, deps });
  check(r === 'notplaying' && log.runs.at(-1).index === 1 && log.notes.at(-1).startsWith('Blind test en pause'), `serveur : Spotify muet deux fois de suite (${r})`);
  const trace = log.runs.at(-1).trace;
  check(trace.some((e) => e.ev === 'play' && e.s === 204) && trace.some((e) => e.ev === 'fin' && e.playing === false) && trace.some((e) => e.ev === 'avant'), `serveur : journal des échanges avec Spotify (${JSON.stringify(trace)})`);
}
{
  // Le journal passe d'un appel du serveur au suivant, et reste borné
  const { deps, log } = fakeServer();
  const old = Array.from({ length: 40 }, (_, i) => ({ t: i, ev: 'vieux' }));
  await conduct({ ...base, rounds: [round(URI_A, 15000), round(URI_B, 15000), round(URI_C, 15000)], first: 0, trace: old, budgetMs: 30000, deps });
  check(log.chained.trace.length <= 30 && log.chained.trace.at(-1).ev !== 'vieux', `serveur : journal transmis au relais (${log.chained.trace.length})`);
}
{
  const { deps, log } = fakeServer({ play: () => 404 });
  const r = await conduct({ ...base, rounds: [round(URI_A)], first: 3, budgetMs: 1e9, deps });
  check(r === 'nodevice' && log.runs.at(-1).played === 3 && log.notes[0].startsWith('Blind test en pause'), `serveur : Spotify fermé (${r})`);
  check(log.runs.at(-1).detail === 'Premium required', `serveur : réponse de Spotify gardée (${log.runs.at(-1).detail})`);
}
{
  const { deps, log } = fakeServer({ play: (n) => (n === 1 ? 502 : 204) });
  const r = await conduct({ ...base, rounds: [round(URI_A)], first: 0, budgetMs: 1e9, deps });
  check(r === 'ended' && log.calls.filter((c) => c === 'PUT /me/player/play').length === 2, `serveur : Spotify réessayé après un hoquet (${r})`);
}
{
  // « Bad gateway » à chaque fois, mais le titre est bien parti : la partie continue
  const player = () => ({ status: 200, data: { is_playing: true, item: { uri: URI_A, name: 'X', artists: [] } } });
  const { deps, log } = fakeServer({ play: () => 502, player });
  const r = await conduct({ ...base, rounds: [round(URI_A)], first: 0, budgetMs: 1e9, deps });
  const plays = log.calls.filter((c) => c === 'PUT /me/player/play').length;
  check(r === 'ended' && plays === 4, `serveur : Bad gateway mais titre lancé, partie continuée (${r}, ${plays} essais)`);
  check(log.runs.at(-1).trace.some((t) => t.ev === 'lancé'), 'serveur : titre vérifié noté dans le journal');
}
{
  // « Bad gateway » à chaque fois et autre chose à l'écoute : pause, avec la cause
  const { deps, log } = fakeServer({ play: () => 502 });
  const r = await conduct({ ...base, rounds: [round(URI_A)], first: 0, budgetMs: 1e9, deps });
  check(r === 'error' && /Premium required/.test(log.runs.at(-1).message ?? ''), `serveur : Spotify en panne, pause expliquée (${r})`);
}
{
  // L'iPhone a changé d'identifiant : on rejoue sur l'appareil qui joue
  const { deps, log } = fakeServer({ play: (n) => (n === 1 ? 404 : 204) });
  const r = await conduct({ ...base, rounds: [round(URI_A), round(URI_B)], first: 0, budgetMs: 1e9, deps });
  const plays = log.paths.filter((x) => x.startsWith('/me/player/play'));
  check(r === 'ended' && plays[0].includes('device_id=dev1') && plays.slice(1).every((x) => x === '/me/player/play'), `serveur : appareil introuvable, rejoué sur l’appareil actif (${plays.join(', ')})`);
  check(log.paths.filter((x) => x.startsWith('/me/player/pause')).every((x) => x === '/me/player/pause'), 'serveur : pauses sur l’appareil actif ensuite');
  check(log.runs.filter((x) => x.phase === 'answer').every((x) => x.deviceId === null), 'serveur : le planner est prévenu du changement d’appareil');
}
{
  const { deps } = fakeServer({ play: () => 401 });
  check((await conduct({ ...base, rounds: [round(URI_A)], first: 0, budgetMs: 1e9, deps })) === 'token', 'serveur : jeton expiré');
}
{
  const { deps, log } = fakeServer({ play: () => 403 });
  const r = await conduct({ ...base, rounds: [round(URI_A)], first: 0, budgetMs: 1e9, deps });
  check(r === 'error' && /Premium required/.test(log.runs.at(-1).message), `serveur : refus de Spotify expliqué (${log.runs.at(-1).message})`);
}
check(answerGapMs('') === 3000 && answerGapMs('x'.repeat(500)) === 7000, 'serveur : silence après la réponse borné');

const startBody = { token: 'x'.repeat(200), deviceId: 'dev1', runId: RUN, gameAt: base.gameAt, first: 0, rounds: [round(URI_A)], push: 'https://web.push.apple.com/abc' };
check(checkStart(startBody) === null, `départ : valide (${checkStart(startBody)})`);
check(checkStart({ ...startBody, rounds: [{ ...round(URI_A), uri: 'spotify:album:x' }] }), 'départ : uri refusée');
check(checkStart({ ...startBody, rounds: [round(URI_A, 30000)] }), 'départ : extrait trop long refusé');
check(checkStart({ ...startBody, runId: 'abc' }), 'départ : identifiant de partie refusé');
check(checkStart({ ...startBody, push: 'http://x' }), 'départ : abonnement refusé');
check(checkStart({ ...startBody, rounds: Array(201).fill(round(URI_A)) }), 'départ : trop d’extraits refusé');
check(checkStart({ ...startBody, token: '' }), 'départ : sans jeton refusé');

const at = 5_000_000;
const live = { runId: RUN, gameAt: base.gameAt, phase: 'listen', index: 2, played: 2, lengthMs: 12000, at };
check(liveView(live, base.gameAt, at + 1000).phase === 'listen', 'suivi : extrait en cours');
check(liveView(live, base.gameAt, at + STALE_MS + 1).reason === 'lost', 'suivi : serveur muet');
check(liveView({ ...live, phase: 'ended' }, base.gameAt, at + STALE_MS * 10).phase === 'ended', 'suivi : fin jamais périmée');
check(liveView(live, 'autre partie', at) === null && liveView(null, base.gameAt, at) === null, 'suivi : autre partie ignorée');

// ── Voix (fichier son fabriqué par api/tts.js) ──
check(MAX_SPEECH === MAX_TEXT, 'voix : même limite côté page et côté serveur');
check(speechUrl(' C’était X, de Y. ') === `/api/tts?t=${encodeURIComponent('C’était X, de Y.')}`, 'voix : adresse du son');
check(decodeURIComponent(speechUrl('x'.repeat(500)).split('t=')[1]).length === MAX_SPEECH, 'voix : texte trop long coupé (page)');
{
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const calls = [];
  let google = () => new Response(new Uint8Array([0xff, 0xf3, 1, 2]), { status: 200 });
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return google();
  };
  console.error = () => {};
  const call = async (query, headers = {}, method = 'GET') => {
    const out = { status: 0, headers: {}, body: null };
    const res = {
      status(c) {
        out.status = c;
        return this;
      },
      setHeader(k, v) {
        out.headers[k.toLowerCase()] = v;
      },
      send(b) {
        out.body = b;
        return this;
      },
    };
    await ttsHandler({ method, query, headers }, res);
    return out;
  };
  try {
    const sent = await call({ t: 'C’était X.' }, { 'sec-fetch-site': 'same-origin' });
    check(sent.status === 200 && sent.headers['content-type'] === 'audio/mpeg' && sent.body?.length === 4, `voix : son renvoyé (${sent.status})`);
    check(/s-maxage/.test(sent.headers['cache-control'] ?? ''), 'voix : gardée en cache par Vercel');
    check(calls[0]?.includes('tl=fr') && calls[0].includes(encodeURIComponent('C’était X.')), 'voix : texte transmis à Google');
    check((await call({ t: 'x' }, { 'sec-fetch-site': 'cross-site' })).status === 403, 'voix : autre site refusé');
    check((await call({ t: '  ' })).status === 400, 'voix : sans texte refusé');
    check((await call({ t: 'x' }, {}, 'POST')).status === 405, 'voix : POST refusé');
    calls.length = 0;
    await call({ t: 'y'.repeat(500) });
    check(decodeURIComponent(calls[0]?.split('q=')[1] ?? '').length === MAX_TEXT, 'voix : texte trop long coupé (serveur)');
    google = () => new Response('', { status: 429 });
    check((await call({ t: 'x' })).status === 502, 'voix : Google indisponible');
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
}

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
console.log('✓ Blind test : lecture des titres, tirage, extraits, annonces, voix, score, record et partie menée par le serveur OK');
