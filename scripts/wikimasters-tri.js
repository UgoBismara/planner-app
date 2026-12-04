// Range les nouvelles cartes du compte WikiMasters d'Ugo : étiquettes, favoris,
// doublons, liste de souhaits. Les cartes Wikichasse tirées dans l'appli sont
// étiquetées « Wikichasse » (et mises en favori) si possédées, ajoutées aux souhaits sinon.
// Régénère aussi l'album des années (wikimasters-album.html, à ouvrir dans le navigateur).
// À lancer à la main (le règlement du jeu interdit l'automatisation : pas de routine
// planifiée, et une quinzaine de requêtes par passage).
//
// Usage : npm run wm:tri                     (cartes obtenues depuis le dernier passage)
//         npm run wm:tri -- --dry-run        (montre ce qui serait fait, sans rien modifier)
//         npm run wm:tri -- --since=2026-11-17
//
// Session : dans .env.local (ignoré par git), coller la valeur du cookie
// sb-cyrxjeppjqsxxjayfrur-auth-token du site (outils de développement > Application >
// Cookies) : la partie .0 suivie immédiatement de la partie .1, sur une seule ligne :
//   WIKIMASTERS_COOKIE=base64-eyJhY2Nlc3Nf...
//
// Session permanente : avec WIKIMASTERS_AUTO_REFRESH=1, le script renouvelle lui-même
// le jeton et garde la session à jour dans .wikimasters-session.json (ignoré par git).
// Le cookie doit alors venir d'une session réservée au script : se connecter dans une
// fenêtre privée, copier le cookie, puis FERMER la fenêtre sans se déconnecter.
// (Un cookie de ta session habituelle ferait se marcher dessus le navigateur et le
// script, le jeton de renouvellement changeant à chaque usage.)
// Sans cette option, le jeton vit une heure : recoller le cookie avant chaque passage.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const STATE_FILE = ROOT + '.wikimasters-tri.json';
const SESSION_FILE = ROOT + '.wikimasters-session.json';
const SITE = 'https://www.wiki-masters.com';
const SUPABASE = 'https://cyrxjeppjqsxxjayfrur.supabase.co';
// Clé publique (anon) du site, présente dans son code JavaScript
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN5cnhqZXBwanFzeHhqYXlmcnVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4ODAzMzksImV4cCI6MjA4OTQ1NjMzOX0.BZluyXygNxuQGDPxFX1zG5i-cqp10CVK-8GGtuak4Rg';
const PAGE_SIZE = 50;
const MAX_PAGES = 40;
// Étiquettes « à céder » : elles ne valent pas un favori
const NO_STAR_TAGS = new Set(['Doublon', 'À vendre', 'A ENVOYER']);
const DUPLICATE_TAG = 'Doublon';
const WIKICHASSE_TAG = 'Wikichasse';
// Cartes Wikichasse de l'appli : lecture seule des docs planner/wikimasters-cards,
// wikimasters-bonus et wikichasse-commune
// (mêmes identifiants publics que scripts/wikimasters-draw.js)
const FIRESTORE = 'https://firestore.googleapis.com/v1/projects/planner-app-83b8b/databases/(default)/documents/planner';
const FIREBASE_KEY = 'AIzaSyAXdi1h53I67xY4EZ0oHKtI6wtmoXR6hM8';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const sinceArg = args.find((a) => a.startsWith('--since='))?.slice(8);

// ---------- Règles de classement (fixées avec Ugo le 2026-11-18) ----------

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const title = (c) => norm(c.wikipedia_title).replace(/[\u00a0\u202f]/g, ' ');
const cat = (c) => norm(c.category);
const both = (c) => title(c) + ' | ' + cat(c);

// Années de notre calendrier uniquement (pas hébraïque, musulman…), ni albums ou films.
// Pas de zéro en tête (« 007 », « 011 ») ni au-delà de 2200 (« 8964 », « 6666 »).
const isYear = (c) =>
  /^-?[1-9]\d{0,3}( av\. j\.-c\.)?( \(annee\))?$/.test(title(c)) &&
  parseInt(title(c), 10) <= 2200 &&
  !/hebra|musulm|hegir|chinois|album|chanson|film/.test(cat(c));

export const RULES = {
  Année: isYear,
  Rome: (c) =>
    /rome antique|empereur romain|republique romaine|province romaine|divinite romaine|(homme politique|general|senateur|consul|magistrat|vase|militaire|poete|historien|ecrivain|architecte) (et [a-z ]+ )?romain/.test(cat(c)) &&
    !/catholique romaine|eglise/.test(cat(c)),
  Maths: (c) =>
    /mathemati|theoreme|algebre|logique mathematique|geometrie|probabilite|processus de (poisson|markov)/.test(cat(c)) &&
    !/subdivisions statistiques|agence/.test(cat(c)),
  NBA: (c) => /\bnba\b|\bwnba\b/.test(title(c)) || /basket-ball americain|equipe de basket-ball americaine/.test(cat(c)),
  Simpson: (c) =>
    /les simpson|des simpson|simpsons/.test(both(c)) &&
    !/^(charlie|jessica|ashlee|john alexander) simpson/.test(title(c)),
  Smallville: (c) => /smallville/.test(both(c)),
  'Seine et Marne': (c) => /seine-et-marne/.test(both(c)),
  TdF: (c) => /tour de france/.test(both(c)),
  'Comédie musicale': (c) => /comedie musicale/.test(both(c)),
  Rocky: (c) => /^rocky (\d|balboa)|^rocky \(film|^creed/.test(title(c)),
  LOTR: (c) => /tolkien|terre du milieu|seigneur des anneaux|hobbit/.test(both(c)),
  Mentalist: (c) => /the mentalist|de mentalist|\(mentalist\)/.test(both(c)),
  Dexter: (c) => /serie dexter|\(dexter\)|dexter morgan|saison \d+ de dexter/.test(both(c)),
  Orelsan: (c) => /orelsan|casseurs flowters/.test(both(c)),
  Ugo: (c) => /^ugo\b/.test(title(c)),
};

// ---------- Session ----------

function readEnv() {
  const path = ROOT + '.env.local';
  if (!existsSync(path)) return {};
  return Object.fromEntries(
    readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .filter((l) => /^WIKIMASTERS_\w+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
  );
}

function loadSession() {
  const env = readEnv();
  if (env.WIKIMASTERS_COOKIE) {
    const raw = env.WIKIMASTERS_COOKIE.replace(/^base64-/, '').replace(/\s+/g, '');
    try {
      const s = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
      return { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, user: s.user?.id };
    } catch {
      throw new Error('WIKIMASTERS_COOKIE illisible : colle la partie .0 puis la partie .1 du cookie, sans espace entre les deux.');
    }
  }
  if (env.WIKIMASTERS_ACCESS_TOKEN) {
    const payload = JSON.parse(Buffer.from(env.WIKIMASTERS_ACCESS_TOKEN.split('.')[1], 'base64url').toString());
    return {
      access_token: env.WIKIMASTERS_ACCESS_TOKEN,
      refresh_token: env.WIKIMASTERS_REFRESH_TOKEN,
      expires_at: payload.exp,
      user: payload.sub,
    };
  }
  throw new Error('Aucune session : ajoute WIKIMASTERS_COOKIE=… dans .env.local (voir l’en-tête du script).');
}

// Session réservée au script, renouvelée par lui (WIKIMASTERS_AUTO_REFRESH=1).
// « source » = jeton de renouvellement du cookie importé : si le cookie de .env.local
// change, on repart de ce nouveau cookie.
async function autoRefreshSession(fromEnv) {
  const saved = existsSync(SESSION_FILE) ? JSON.parse(readFileSync(SESSION_FILE, 'utf8')) : null;
  let s = saved?.source === fromEnv.refresh_token ? saved : { ...fromEnv, source: fromEnv.refresh_token };
  if (s.expires_at * 1000 - Date.now() < 5 * 60000) {
    const r = await fetch(`${SUPABASE}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token }),
    });
    if (!r.ok) {
      console.error(
        `Renouvellement refusé (${r.status}) : la session du script a été fermée. Reconnecte-toi dans une fenêtre privée, ` +
          'recolle le cookie dans .env.local, puis ferme la fenêtre sans te déconnecter.',
      );
      process.exit(1);
    }
    const t = await r.json();
    s = { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, user: t.user?.id ?? s.user, source: s.source };
    console.log('Session renouvelée automatiquement.');
  }
  // Écrit tout de suite : le jeton de renouvellement précédent ne vaut plus rien
  writeFileSync(SESSION_FILE, JSON.stringify(s, null, 2) + '\n');
  return s;
}

const env = readEnv();
const session = env.WIKIMASTERS_AUTO_REFRESH === '1' ? await autoRefreshSession(loadSession()) : loadSession();
const USER = session.user;
const minutesLeft = Math.floor((session.expires_at * 1000 - Date.now()) / 60000);
if (minutesLeft < 2) {
  console.error('Session expirée : reconnecte-toi sur le site et recolle le cookie dans .env.local.');
  process.exit(1);
}
// La base accepte un jeton bien signé même si la session a été fermée (déconnexion,
// « déconnecter tous les appareils »…) ; le site, lui, le refuse. On vérifie d'emblée.
{
  const r = await fetch(`${SUPABASE}/auth/v1/user`, { headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + session.access_token } });
  if (!r.ok) {
    console.error(
      `Session fermée par le site (${r.status}) : reconnecte-toi dans une fenêtre privée, recolle le cookie dans .env.local ` +
        '(WIKIMASTERS_COOKIE), puis ferme la fenêtre SANS te déconnecter.',
    );
    process.exit(1);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cookie =
  'sb-cyrxjeppjqsxxjayfrur-auth-token=base64-' +
  Buffer.from(
    JSON.stringify({
      access_token: session.access_token,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: session.expires_at,
      refresh_token: session.refresh_token,
    }),
  ).toString('base64');

async function site(path) {
  const r = await fetch(SITE + path, { headers: { Cookie: cookie, 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error(`${path} → ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function rest(path, { method = 'GET', body, prefer } = {}) {
  const headers = { apikey: ANON_KEY, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${SUPABASE}/rest/v1/${path}`, { method, headers, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path.split('?')[0]} → ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 || prefer?.includes('return=minimal') ? null : r.json();
}

const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const write = async (fn) => {
  if (dryRun) return;
  await fn();
  await sleep(800);
};

// ---------- Passage ----------

const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : {};
const since = sinceArg
  ? new Date(sinceArg).toISOString()
  : state.lastObtainedAt ?? new Date(Date.now() - 24 * 3600 * 1000).toISOString();

console.log(`${dryRun ? '[essai à blanc] ' : ''}Session valable encore ${minutesLeft} min`);

// Étiquettes du compte
const tags = await rest(`tags?user_id=eq.${USER}&select=id,name`);
const tagId = Object.fromEntries(tags.map((t) => [t.name, t.id]));

// 0. Cartes Wikichasse tirées dans l'appli : étiquette (et favori) si possédée,
//    liste de souhaits sinon
const plannerDoc = async (key) => {
  const r = await fetch(`${FIRESTORE}/${key}?key=${FIREBASE_KEY}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`Firestore ${key} → ${r.status}`);
  const v = (await r.json()).fields?.v?.stringValue;
  return v ? JSON.parse(v) : [];
};
// Cartes communes du défi : un objet { 'AAAA-MM-JJ': carte } dans wikichasse-commune
const chase = [
  ...(await plannerDoc('wikimasters-cards')),
  ...(await plannerDoc('wikimasters-bonus')),
  ...Object.values(await plannerDoc('wikichasse-commune')),
];
const chaseTitles = [...new Set(chase.map((c) => c.title))];
const quote = (t) => '"' + t.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const chaseCards = [];
for (const list of chunks(chaseTitles, 30)) {
  const inList = encodeURIComponent(list.map(quote).join(','));
  chaseCards.push(...(await rest(`cards?lang=eq.fr&wikipedia_title=in.(${inList})&select=id,wikipedia_title`)));
}
const chaseIds = chaseCards.map((c) => c.id);
const chaseCopies = [];
const chaseWished = new Set();
for (const ids of chunks(chaseIds, 150)) {
  chaseCopies.push(...(await rest(`user_cards?user_id=eq.${USER}&card_id=in.(${ids.join(',')})&select=id,card_id,obtained_at,starred`)));
  for (const w of await rest(`wishlist_items?user_id=eq.${USER}&card_id=in.(${ids.join(',')})&select=card_id`)) chaseWished.add(w.card_id);
}
// Exemplaire gardé = le plus ancien (les autres sont des doublons)
const kept = [...Map.groupBy(chaseCopies, (c) => c.card_id).values()].map(
  (g) => g.sort((a, b) => a.obtained_at.localeCompare(b.obtained_at))[0],
);
const ownedIds = new Set(kept.map((c) => c.card_id));
const chaseTitle = (cardId) => chaseCards.find((c) => c.id === cardId)?.wikipedia_title;

let chaseTagged = [];
if (!tagId[WIKICHASSE_TAG]) {
  console.log(`Étiquette « ${WIKICHASSE_TAG} » absente du compte : cartes possédées non étiquetées.`);
} else if (kept.length) {
  const already = new Set();
  for (const ids of chunks(kept.map((c) => c.id), 150)) {
    const rows = await rest(`user_card_tags?tag_id=eq.${tagId[WIKICHASSE_TAG]}&user_card_id=in.(${ids.join(',')})&select=user_card_id`);
    for (const r of rows) already.add(r.user_card_id);
  }
  chaseTagged = kept.filter((c) => !already.has(c.id));
  if (chaseTagged.length) {
    await write(() =>
      rest('user_card_tags?on_conflict=user_card_id,tag_id', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=minimal',
        body: chaseTagged.map((c) => ({ user_card_id: c.id, tag_id: tagId[WIKICHASSE_TAG] })),
      }),
    );
  }
  const unstarred = kept.filter((c) => !c.starred).map((c) => c.id);
  if (unstarred.length) {
    await write(() =>
      rest(`user_cards?user_id=eq.${USER}&id=in.(${unstarred.join(',')})`, { method: 'PATCH', prefer: 'return=minimal', body: { starred: true } }),
    );
  }
}
const chaseToWish = chaseIds.filter((id) => !ownedIds.has(id) && !chaseWished.has(id));
if (chaseToWish.length) {
  await write(() =>
    rest('wishlist_items?on_conflict=user_id,card_id', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: chaseToWish.map((card_id) => ({ user_id: USER, card_id })),
    }),
  );
}
// Owned copies already carry the tag: fresh cards below must not count it as missing
const chaseTaggedIds = new Set(chaseTagged.map((c) => c.id));
const unknown = chaseTitles.filter((t) => !chaseCards.some((c) => c.wikipedia_title === t));
console.log(`\nWikichasse : ${chaseTitles.length} carte(s) tirée(s) dans l'appli, ${ownedIds.size} possédée(s)`);
console.log(`  Étiquetées « ${WIKICHASSE_TAG} » : ${chaseTagged.length}${chaseTagged.length ? ' (' + chaseTagged.map((c) => chaseTitle(c.card_id)).join(', ') + ')' : ''}`);
console.log(`  Ajoutées à la liste de souhaits : ${chaseToWish.length}${chaseToWish.length ? ' (' + chaseToWish.map(chaseTitle).join(', ') + ')' : ''}`);
if (unknown.length) console.log(`  Introuvables sur WikiMasters : ${unknown.join(', ')}`);

// 0 bis. Album des années : page locale régénérée à chaque passage (lecture seule)
const YEAR_PATTERN = encodeURIComponent('^-?[0-9]{1,4}( av. J.-C.)?( \\(année\\))?$');
// La base de WikiMasters coupe les requêtes trop longues (erreur 57014, « statement
// timeout ») quand elle est chargée : on réessaie deux fois en laissant souffler.
const isTimeout = (text) => /57014|statement timeout/.test(text);
async function restAll(path) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let page;
    for (let attempt = 1; !page; attempt++) {
      const r = await fetch(`${SUPABASE}/rest/v1/${path}`, {
        headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + session.access_token, Range: `${from}-${from + 999}` },
      });
      if (r.ok) page = await r.json();
      else {
        const text = await r.text();
        if (!isTimeout(text) || attempt === 3) throw new Error(`GET ${path.split('?')[0]} → ${r.status} ${text.slice(0, 200)}`);
        await sleep(5000 * attempt);
      }
    }
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
// Liste des cartes du jeu d'une collection (toutes les années, tous les Ugo) : elle ne
// change presque jamais et c'est la requête la plus lourde, donc gardée 7 jours en cache.
// Si la base est trop lente, on se rabat sur le cache même plus ancien.
const CACHE_FILE = ROOT + '.wikimasters-cache.json';
const CACHE_DAYS = 7;
const cache = existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, 'utf8')) : {};
async function gameCards(key, titleFilter, rule) {
  const hit = cache[key];
  if (hit && Date.now() - Date.parse(hit.at) < CACHE_DAYS * 86400000) return hit.cards;
  try {
    const cards = (await restAll(`cards?lang=eq.fr&wikipedia_title=${titleFilter}&select=id,wikipedia_title,category,rarity,pageviews&order=id`)).filter(rule);
    cache[key] = { at: new Date().toISOString(), cards };
    writeFileSync(CACHE_FILE, JSON.stringify(cache));
    return cards;
  } catch (e) {
    if (!hit || !isTimeout(e.message)) throw e;
    console.log(`  (base WikiMasters trop lente : liste « ${key} » du ${hit.at.slice(0, 10)} réutilisée)`);
    return hit.cards;
  }
}
// Collections à finir (Années, Ugo) : toutes les cartes du jeu qui en font partie,
// celles possédées (date du plus ancien exemplaire) et celles déjà en souhait.
// titleFilter = filtre PostgREST sur cards.wikipedia_title, affiné par la règle.
async function goalCollection(key, titleFilter, rule) {
  const all = await gameCards(key, titleFilter, rule);
  const embedded = `cards!inner(wikipedia_title)&cards.lang=eq.fr&cards.wikipedia_title=${titleFilter}`;
  const owned = new Map();
  for (const u of await restAll(`user_cards?user_id=eq.${USER}&select=card_id,obtained_at,${embedded}&order=id`)) {
    const prev = owned.get(u.card_id);
    if (!prev || u.obtained_at < prev) owned.set(u.card_id, u.obtained_at);
  }
  const wished = new Set((await restAll(`wishlist_items?user_id=eq.${USER}&select=card_id,${embedded}&order=card_id`)).map((w) => w.card_id));
  // Non possédées (jamais eues, rendues, vendues…) : remises dans la liste de souhaits
  const toWish = all.filter((c) => !owned.has(c.id) && !wished.has(c.id));
  for (const list of chunks(toWish, 500)) {
    await write(() =>
      rest('wishlist_items?on_conflict=user_id,card_id', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=minimal',
        body: list.map((c) => ({ user_id: USER, card_id: c.id })),
      }),
    );
  }
  const clean = (t) => t.replace(/\s+/g, ' ');
  return { all, owned, toWish, clean };
}

const years = await goalCollection('Années', `match.${YEAR_PATTERN}`, isYear);
const albumData = years.all
  .map((c) => {
    const t = years.clean(c.wikipedia_title);
    const n = parseInt(t, 10);
    return [/av\./.test(t) ? -n : n, c.rarity, c.pageviews ?? 0, t, years.owned.get(c.id)?.slice(0, 10) ?? null];
  })
  .sort((a, b) => a[0] - b[0]);
const ugos = await goalCollection('Ugo', 'ilike.ugo*', RULES.Ugo);
const ugoData = ugos.all
  .map((c) => [ugos.clean(c.wikipedia_title), c.rarity, c.pageviews ?? 0, c.category ?? '', ugos.owned.get(c.id)?.slice(0, 10) ?? null])
  .sort((a, b) => a[0].localeCompare(b[0], 'fr'));

const parisToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
const ALBUM_FILE = ROOT + 'wikimasters-album.html';
const asJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
writeFileSync(
  ALBUM_FILE,
  readFileSync(ROOT + 'scripts/wikimasters-album.template.html', 'utf8')
    .replace('__DATA__', () => asJson(albumData))
    .replace('__UGO__', () => asJson(ugoData))
    .replace('__SNAP__', parisToday),
);
const progress = (label, data, ownedIdx, col) => {
  const have = data.filter((c) => c[ownedIdx]).length;
  console.log(`${label} : ${have}/${data.length} (${((100 * have) / data.length).toFixed(1)} %)`);
  if (col.toWish.length) {
    const names = col.toWish.slice(0, 40).map((c) => c.wikipedia_title).join(', ');
    console.log(`  Remises dans la liste de souhaits : ${col.toWish.length} (${names}${col.toWish.length > 40 ? '…' : ''})`);
  }
};
console.log(`\nAlbum → ${ALBUM_FILE}`);
progress('  Années', albumData, 4, years);
progress('  Ugo', ugoData, 4, ugos);

console.log(`\nCartes obtenues depuis ${since}`);

// 1. Nouvelles cartes, de la plus récente à la plus ancienne
const fresh = [];
for (let page = 0; page < MAX_PAGES; page++) {
  const { collection } = await site(`/api/my-collection?sort=added&page=${page}&stats=0`);
  const newer = collection.filter((c) => c.obtained_at > since);
  fresh.push(...newer);
  if (newer.length < collection.length || collection.length < PAGE_SIZE) break;
  await sleep(700);
}
if (!fresh.length) {
  console.log('Aucune nouvelle carte.');
  process.exit(0);
}
console.log(`${fresh.length} nouvelle(s) carte(s).`);

// 2. Étiquettes de règles absentes du compte
const missing = Object.keys(RULES).filter((n) => !tagId[n]);
if (missing.length) console.log(`Étiquettes absentes du compte, ignorées : ${missing.join(', ')}`);

// 3. Doublons : tous les exemplaires possédés des cartes reçues
const copies = [];
for (const ids of chunks([...new Set(fresh.map((c) => c.card_id))], 150)) {
  copies.push(...(await rest(`user_cards?user_id=eq.${USER}&card_id=in.(${ids.join(',')})&select=id,card_id,obtained_at`)));
}
const byCard = Map.groupBy(copies, (c) => c.card_id);
const freshIds = new Set(fresh.map((c) => c.id));
const duplicates = new Set();
for (const group of byCard.values()) {
  if (group.length < 2) continue;
  // On garde l'exemplaire le plus ancien, les nouveaux en trop sont des doublons
  group.sort((a, b) => a.obtained_at.localeCompare(b.obtained_at));
  for (const c of group.slice(1)) if (freshIds.has(c.id)) duplicates.add(c.id);
}

// 4. Plan : étiquettes et favoris
const toTag = new Map(); // nom d'étiquette → [user_card_id]
const toStar = [];
const report = [];
let untagged = 0;
for (const c of fresh) {
  const has = new Set(c.tags.map((t) => t.name));
  if (chaseTaggedIds.has(c.id)) has.add(WIKICHASSE_TAG);
  const add = duplicates.has(c.id)
    ? [DUPLICATE_TAG]
    : Object.entries(RULES).filter(([n, rule]) => tagId[n] && !has.has(n) && rule(c.card)).map(([n]) => n);
  for (const n of add) {
    if (!tagId[n]) continue;
    if (!toTag.has(n)) toTag.set(n, []);
    toTag.get(n).push(c.id);
  }
  const all = [...has, ...add];
  if (!all.length) untagged++;
  const star = !c.starred && all.some((n) => !NO_STAR_TAGS.has(n));
  if (star) toStar.push(c.id);
  if (add.length) report.push(`  ${c.card.wikipedia_title} (${c.card.rarity}) → ${add.join(', ')}${star ? ' ★' : ''}`);
}

// 5. Application
if (duplicates.size && !tagId[DUPLICATE_TAG]) console.log(`Étiquette « ${DUPLICATE_TAG} » absente : doublons non marqués.`);
for (const [name, ids] of toTag) {
  await write(() =>
    rest('user_card_tags?on_conflict=user_card_id,tag_id', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: ids.map((id) => ({ user_card_id: id, tag_id: tagId[name] })),
    }),
  );
}
for (const ids of chunks(toStar, 150)) {
  await write(() =>
    rest(`user_cards?user_id=eq.${USER}&id=in.(${ids.join(',')})`, { method: 'PATCH', prefer: 'return=minimal', body: { starred: true } }),
  );
}

// 6. Liste de souhaits : retirer les cartes reçues
const wished = [];
for (const ids of chunks([...new Set(fresh.map((c) => c.card_id))], 150)) {
  wished.push(...(await rest(`wishlist_items?user_id=eq.${USER}&card_id=in.(${ids.join(',')})&select=card_id`)));
}
for (const ids of chunks(wished.map((w) => w.card_id), 150)) {
  await write(() => rest(`wishlist_items?user_id=eq.${USER}&card_id=in.(${ids.join(',')})`, { method: 'DELETE', prefer: 'return=minimal' }));
}

// 7. Résumé
const titleOf = (id) => fresh.find((c) => c.card_id === id)?.card.wikipedia_title;
console.log(`\nClassées : ${report.length} carte(s)${report.length ? '\n' + report.join('\n') : ''}`);
console.log(`Favoris ajoutés : ${toStar.length}`);
console.log(`Doublons marqués : ${duplicates.size}`);
console.log(`Retirées de la liste de souhaits : ${wished.length}${wished.length ? ' (' + wished.map((w) => titleOf(w.card_id)).join(', ') + ')' : ''}`);
console.log(`Toujours sans étiquette : ${untagged}`);

if (!dryRun) {
  const latest = fresh.reduce((m, c) => (c.obtained_at > m ? c.obtained_at : m), since);
  writeFileSync(STATE_FILE, JSON.stringify({ lastObtainedAt: latest, lastRun: new Date().toISOString() }, null, 2) + '\n');
} else {
  console.log('\n[essai à blanc] rien n’a été modifié.');
}
