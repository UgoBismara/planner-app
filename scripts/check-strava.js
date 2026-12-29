// Vérifie le branchement Strava : les activités qui cochent les séances de l'onglet Sport
// (src/data/stravaMatch.js) et la fonction serveur (api/strava.js), Strava simulé.
// npm run check:strava
import { planWeek, withPlanDone } from '../src/data/sportPlan.js';
import { withStravaActivities } from '../src/data/stravaMatch.js';
import { readStravaReturn } from '../src/data/stravaReturn.js';
import handler, { checkState, makeState, openLink, sealLink, slim } from '../api/strava.js';

let failures = 0;
const fail = (where, msg) => {
  failures++;
  console.error(`✗ ${where} : ${msg}`);
};
const eq = (where, got, want) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) fail(where, `${g} au lieu de ${w}`);
};

const act = (id, sport, start, minutes = 40, extra = {}) => ({ id: String(id), sport, start, moving: minutes * 60, distance: 0, commute: false, ...extra });
const fresh = () => ({ done: {}, moves: {} });
const doneIds = (store) => Object.keys(store.done ?? {}).sort();

// ── Les coches ──
{
  // Les données d'Ugo le 29/12 : natation déplacée au lundi et cochée, footing coché à la main
  const real = {
    done: { '2026-12-29:swim': true, '2026-12-29:run': true },
    moves: { '2026-12-29:swim': '2026-12-28' },
  };
  const acts = [
    act(1, 'Run', '2026-12-27T15:53:35', 37), // avant le programme
    act(2, 'Swim', '2026-12-28T18:41:48', 26),
    act(3, 'Run', '2026-12-29T16:45:00', 28),
  ];
  const r = withStravaActivities(real, acts);
  eq('déjà cochées à la main', r.checked, []);
  eq('déjà cochées : rattachées', r.store.strava, { 2: '2026-12-29:swim', 3: '2026-12-29:run' });
  eq('déjà cochées : rien ne bouge', [doneIds(r.store), r.store.moves], [doneIds(real), real.moves]);
  const again = withStravaActivities(r.store, acts);
  if (again.store !== r.store || again.checked.length) fail('relecture', 'les mêmes activités changent quelque chose');
}
{
  const r = withStravaActivities(fresh(), [act(10, 'Run', '2026-12-30T12:00:00')]);
  eq('course le jour prévu', r.checked.map((c) => c.id), ['2026-12-30:run']);
  eq('course le jour prévu : pas de déplacement', r.store.moves, {});
}
{
  // Jeudi 31 : repos ; la course de la veille vient au jeudi
  const r = withStravaActivities(fresh(), [act(11, 'Run', '2026-12-31T10:00:00')]);
  eq('course un jour de repos', r.checked.map((c) => c.id), ['2026-12-30:run']);
  eq('course un jour de repos : déplacée', r.store.moves, { '2026-12-30:run': '2026-12-31' });
  const day = planWeek('2026-12-28', r.store).find((d) => d.key === '2026-12-31');
  eq('course un jour de repos : affichée jeudi', day.sessions.map((s) => [s.id, s.done ?? null]), [['2026-12-30:run', null]]);
  // Décochée à la main : la même activité ne la recoche pas
  const unchecked = withPlanDone(r.store, '2026-12-30:run', false);
  const again = withStravaActivities(unchecked, [act(11, 'Run', '2026-12-31T10:00:00')]);
  if (again.store !== unchecked || again.checked.length) fail('décochée à la main', 'recochée par la même activité');
}
{
  // Une deuxième course dans la journée, sans autre course à deux jours : rien
  const one = withStravaActivities(fresh(), [act(12, 'Run', '2026-12-30T12:00:00'), act(13, 'Run', '2026-12-30T18:00:00')]);
  eq('deux courses le même jour', one.checked.map((c) => c.id), ['2026-12-30:run']);
  eq('deux courses le même jour : la 2e rattachée', one.store.strava, { 12: '2026-12-30:run', 13: '2026-12-30:run' });
}
{
  const r = withStravaActivities(fresh(), [
    act(20, 'Ride', '2027-01-02T09:00:00', 60, { commute: true }),
    act(21, 'Run', '2027-01-03T09:00:00', 5),
    act(22, 'Walk', '2027-01-03T15:00:00', 60),
    act(23, 'Workout', '2027-01-01T18:00:00', 60),
  ]);
  if (r.checked.length || r.store.strava) fail('activités écartées', 'trajet, course de 5 min, marche ou « Workout » ont coché quelque chose');
  const ok = withStravaActivities(fresh(), [act(24, 'Ride', '2027-01-02T09:00:00', 60), act(25, 'WeightTraining', '2027-01-01T18:00:00', 30)]);
  eq('vélo et renfo', ok.checked.map((c) => c.id).sort(), ['2027-01-01:renfo', '2027-01-02:bike']);
}
{
  // Jour de course : l'échauffement et la course comptent pour la course, rien ne bouge
  const r = withStravaActivities(fresh(), [act(30, 'Run', '2027-03-06T18:30:00', 15), act(31, 'Run', '2027-03-06T19:00:00', 41)]);
  eq('jour de course', r.checked.map((c) => c.id), ['2027-03-06:race']);
  eq('jour de course : rien ne bouge', r.store.moves, {});
  // Triathlon : natation, vélo et course du jour, une seule séance
  const tri = withStravaActivities(fresh(), [
    act(32, 'Swim', '2027-06-05T09:00:00', 15),
    act(33, 'Ride', '2027-06-05T09:20:00', 45),
    act(34, 'Run', '2027-06-05T10:10:00', 22),
  ]);
  eq('triathlon', [tri.checked.map((c) => c.id), Object.values(tri.store.strava)], [['2027-06-05:race'], ['2027-06-05:race', '2027-06-05:race', '2027-06-05:race']]);
  eq('triathlon : rien ne bouge', tri.store.moves, {});
}
{
  // Enchaînement : le vélo puis la course du même jour ; la sortie longue du lendemain reste
  const r = withStravaActivities(fresh(), [act(40, 'Ride', '2027-03-20T09:00:00', 105), act(41, 'Run', '2027-03-20T10:50:00', 20)]);
  eq('enchaînement', [r.checked.map((c) => c.id), r.store.strava], [['2027-03-20:bike'], { 40: '2027-03-20:bike', 41: '2027-03-20:bike' }]);
  eq('enchaînement : rien ne bouge', r.store.moves, {});
}
{
  // Lundi : le footing bonus du mardi est à un jour, la course du mercredi à deux
  const r = withStravaActivities(fresh(), [act(50, 'Run', '2026-12-28T12:00:00')]);
  eq('course du lundi', [r.checked.map((c) => c.id), r.store.moves], [['2026-12-29:run'], { '2026-12-29:run': '2026-12-28' }]);
  // Jamais vers la semaine d'à côté : lundi 4 janvier, rien de la semaine 1
  const next = withStravaActivities(fresh(), [act(51, 'Swim', '2027-01-04T12:00:00')]);
  if (next.checked.some((c) => c.id < '2027-01-04')) fail('changement de semaine', 'une séance de la semaine précédente est venue');
}

// ── Le serveur ──
const SECRET = 'secret-de-test';
const sealed = sealLink({ r: 'jeton-1' }, SECRET);
eq('lien : relu', openLink(sealed, SECRET), { r: 'jeton-1' });
if (openLink(sealed, 'autre-secret')) fail('lien', 'ouvert avec un autre secret');
if (openLink(`${sealed.slice(0, -2)}AA`, SECRET)) fail('lien', 'ouvert après modification');
if (sealed.includes('jeton')) fail('lien', 'le jeton se lit en clair');
const state = makeState(SECRET);
if (!checkState(state, SECRET)) fail('state', 'refusé');
if (checkState(state, 'autre-secret')) fail('state', 'accepté avec un autre secret');
if (checkState(makeState(SECRET, Date.now() - 31 * 60 * 1000), SECRET)) fail('state', 'accepté après 31 min');
eq(
  'activité réduite',
  slim({ id: 9, name: 'Sortie', sport_type: 'Run', start_date_local: '2026-12-29T16:45:00Z', moving_time: 1671, distance: 5248.9, map: { polyline: 'x' }, commute: false }),
  { id: '9', sport: 'Run', start: '2026-12-29T16:45:00', moving: 1671, distance: 5249, commute: false },
);

const call = async (req, routes = {}) => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const route = Object.keys(routes).find((p) => String(url).includes(p));
    if (!route) throw new Error(`appel inattendu : ${url}`);
    const [status, data] = routes[route](String(url), init);
    return { ok: status < 300, status, json: async () => data };
  };
  const res = { statusCode: 200, headers: {}, body: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (o) => ((res.body = o), res);
  res.send = (t) => ((res.body = t), res);
  res.setHeader = (k, v) => (res.headers[k] = v);
  res.end = () => res;
  await handler({ headers: { host: 'planner-app-eta-six.vercel.app', 'sec-fetch-site': 'same-origin' }, ...req }, res);
  return { res, calls };
};
const post = (body, extra = {}) => ({ method: 'POST', body, ...extra });
const params = (init) => Object.fromEntries(new URLSearchParams(init.body));

process.env.STRAVA_CLIENT_ID = '123';
process.env.STRAVA_CLIENT_SECRET = SECRET;
{
  const { res } = await call({ method: 'GET', query: { action: 'login' } });
  const loc = new URL(res.headers.Location ?? 'http://x');
  eq('connexion : redirection', [res.statusCode, loc.origin + loc.pathname], [302, 'https://www.strava.com/oauth/authorize']);
  eq('connexion : paramètres', [loc.searchParams.get('client_id'), loc.searchParams.get('redirect_uri'), loc.searchParams.get('scope')], ['123', 'https://planner-app-eta-six.vercel.app/', 'read,activity:read_all']);
  const st = loc.searchParams.get('state');
  if (!checkState(st, SECRET)) fail('connexion', 'state invalide');
  // Le retour de Strava, avec ou sans nos paramètres
  eq('retour reconnu', readStravaReturn(`?state=${st}&code=c0de&scope=read,activity:read_all`), { code: 'c0de', state: st, scope: 'read,activity:read_all', error: null });
  eq('retour refusé reconnu', readStravaReturn(`?state=${st}&error=access_denied`)?.error, 'access_denied');
  eq('retour du serveur', readStravaReturn('?tab=sport&strava=1&error=setup')?.error, 'setup');
  eq('autre adresse', [readStravaReturn('?tab=sport'), readStravaReturn('?code=x&state=autre'), readStravaReturn(`?state=${st}`)], [null, null, null]);
}
{
  const { res, calls } = await call(post({ action: 'exchange', code: 'c0de', state: makeState(SECRET) }), {
    'oauth/token': (_, init) => [200, params(init).code === 'c0de' ? { access_token: 'a1', refresh_token: 'r1', athlete: { id: 5, firstname: 'Ugo' } } : {}],
  });
  eq('échange', [res.statusCode, openLink(res.body?.link, SECRET), Object.keys(res.body ?? {})], [200, { r: 'r1' }, ['link']]);
  eq('échange : secret envoyé à Strava seulement', params(calls[0].init).client_secret, SECRET);
  const bad = await call(post({ action: 'exchange', code: 'c0de', state: 'n.importe' }));
  eq('échange : state étranger', [bad.res.statusCode, bad.res.body?.code], [400, 'state']);
}
{
  const routes = (refresh = 'r1') => ({
    'oauth/token': (_, init) => [200, params(init).refresh_token === 'r1' ? { access_token: 'a2', refresh_token: refresh } : {}],
    'athlete/activities': () => [200, [{ id: 7, name: 'Nom', sport_type: 'Swim', start_date_local: '2026-12-28T18:41:48Z', moving_time: 1569, distance: 1250, map: {} }]],
  });
  const link = sealLink({ r: 'r1' }, SECRET);
  const { res, calls } = await call(post({ action: 'activities', link, after: 1798412400 }), routes());
  eq('activités', [res.statusCode, res.body?.activities, res.body?.link], [200, [{ id: '7', sport: 'Swim', start: '2026-12-28T18:41:48', moving: 1569, distance: 1250, commute: false }], null]);
  const list = calls.find((c) => c.url.includes('athlete/activities'));
  eq('activités : demande', [new URL(list.url).searchParams.get('after'), list.init.headers?.Authorization], ['1798412400', 'Bearer a2']);
  const turned = await call(post({ action: 'activities', link }), routes('r2'));
  eq('activités : nouveau jeton', openLink(turned.res.body?.link, SECRET), { r: 'r2' });
  const revoked = await call(post({ action: 'activities', link }), { 'oauth/token': () => [400, { message: 'Bad Request' }] });
  eq('activités : accès retiré', [revoked.res.statusCode, revoked.res.body?.code], [401, 'revoked']);
  const forged = await call(post({ action: 'activities', link: 'abc' }));
  eq('activités : lien inventé', [forged.res.statusCode, forged.res.body?.code], [401, 'revoked']);
  const cross = await call(post({ action: 'activities', link }, { headers: { host: 'x', 'sec-fetch-site': 'cross-site' } }));
  eq('activités : autre site', cross.res.statusCode, 403);
}
{
  delete process.env.STRAVA_CLIENT_SECRET;
  const { res } = await call(post({ action: 'activities', link: 'x' }));
  eq('sans clés', [res.statusCode, res.body?.code], [500, 'setup']);
  const login = await call({ method: 'GET', query: { action: 'login' } });
  eq('sans clés : retour dans l’onglet', [login.res.statusCode, login.res.headers.Location], [302, 'https://planner-app-eta-six.vercel.app/?tab=sport&strava=1&error=setup']);
}

if (failures) {
  console.error(`\n${failures} problème(s)`);
  process.exit(1);
}
console.log('✓ Strava : coches (jour prévu, jour décalé, déjà cochée, décochée, course, triathlon, enchaînement, semaine) et serveur (lien chiffré, state, échange, activités, accès retiré) vérifiés');
