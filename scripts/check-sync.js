// Vérifie la synchro avec Firestore : la fusion à trois voies, puis le vrai hook
// useLocalStorage contre un faux Firestore (scripts/sync-fakes). Les scénarios rejouent
// les écrasements des 7, 8 et 9 décembre 2026 : onglet périmé qui se réveille, appli
// lancée hors ligne, copie restée en route, ancien code.
// Usage : npm run check:sync
import assert from 'node:assert/strict';
import { merge3 } from '../src/data/merge3.js';

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`  ✗ ${name}`);
    console.log(error);
  }
}

const task = (id, extra = {}) => ({ id, text: `tâche ${id}`, done: false, ...extra });

console.log('Fusion à trois voies');

await test('ajouts des deux côtés', () => {
  const base = { tasks: [task('a')] };
  const mine = { tasks: [task('a'), task('b')] };
  const theirs = { tasks: [task('a'), task('c')] };
  assert.deepEqual(merge3(base, mine, theirs).tasks.map((t) => t.id), ['a', 'b', 'c']);
});

await test('champs différents d’une même tâche', () => {
  const base = { tasks: [task('a')] };
  const mine = { tasks: [task('a', { text: 'renommée' })] };
  const theirs = { tasks: [task('a', { done: true, doneAt: 'x' })] };
  assert.deepEqual(merge3(base, mine, theirs).tasks[0], task('a', { text: 'renommée', done: true, doneAt: 'x' }));
});

await test('supprimée ici, cochée ailleurs : gardée', () => {
  const base = { tasks: [task('a'), task('b')] };
  const mine = { tasks: [task('b')] };
  const theirs = { tasks: [task('a', { done: true }), task('b')] };
  assert.deepEqual(merge3(base, mine, theirs).tasks.map((t) => t.id).sort(), ['a', 'b']);
});

await test('supprimée ici, inchangée ailleurs : supprimée', () => {
  const base = { tasks: [task('a'), task('b')] };
  const mine = { tasks: [task('b')] };
  const theirs = { tasks: [task('a'), task('b'), task('c')] };
  assert.deepEqual(merge3(base, mine, theirs).tasks.map((t) => t.id), ['b', 'c']);
});

await test('listes d’ids : ajouts et retraits', () => {
  const base = { gen: { d1: ['r1', 'r2'] } };
  const mine = { gen: { d1: ['r1', 'r2', 'r3'] } };
  const theirs = { gen: { d1: ['r2'], d2: ['r1'] } };
  assert.deepEqual(merge3(base, mine, theirs), { gen: { d1: ['r2', 'r3'], d2: ['r1'] } });
});

await test('semaine (7 jours sans id) : case par case', () => {
  const base = [[], [], [], [], [], [], []];
  const mine = [[{ id: 1, title: 'lundi' }], [], [], [], [], [], []];
  const theirs = [[], [{ id: 2, title: 'mardi' }], [], [], [], [], []];
  const merged = merge3(base, mine, theirs);
  assert.equal(merged[0][0].title, 'lundi');
  assert.equal(merged[1][0].title, 'mardi');
});

await test('vrai conflit : la modification d’ici gagne', () => {
  assert.deepEqual(merge3({ h: 7 }, { h: 8 }, { h: 9 }), { h: 8 });
});

// ── Le vrai hook contre un faux Firestore ─────────────────────────
const store = new Map();
const localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};
const win = new EventTarget();
Object.assign(win, { localStorage, location: { hostname: 'planner-app-eta-six.vercel.app' }, navigator: { userAgent: 'test' } });
globalThis.window = win;
const docEl = new EventTarget();
docEl.visibilityState = 'visible';
globalThis.document = docEl;

const { serverWrite, silentWrite, notifyAll } = await import('firebase/firestore');
const { useLocalStorage, writeStoredValue, restoreRefused } = await import('../src/hooks/useLocalStorage.js');
const F = globalThis.__fs;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const settle = () => wait(950); // attente avant envoi (800 ms) + transaction
const K = 'planner_today';
const cloud = (key = K) => {
  const e = F.docs.get(`planner/${key}`);
  return e ? { ...e.data, value: JSON.parse(e.data.v) } : null;
};
const local = (key = K) => JSON.parse(store.get(key) ?? 'null');
const ids = (s) => s.tasks.map((t) => t.id).sort().join(',');
// Écriture d'un autre appareil, avec le nouveau code (rev + 1)
const other = (value, { quiet = false, key = K } = {}) => {
  const rev = (cloud(key)?.rev ?? 0) + 1;
  const data = { v: JSON.stringify(value), rev, at: new Date().toISOString(), by: 'autre-appareil' };
  if (quiet) silentWrite('planner', key, data);
  else serverWrite('planner', key, data);
};
const backups = () => [...F.docs.keys()].filter((p) => p.startsWith('planner_backups/'));
function reset() {
  for (const k of [...store.keys()]) if (k !== 'planner_device') store.delete(k);
  F.docs.clear();
  F.listeners.clear();
  F.writes = [];
  F.online = true;
  F.rules = true;
  F.beforeCommit = null;
}
const fingerprint = (str) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}.${str.length}`;
};

console.log('Synchro (vrai hook, faux Firestore)');

await test('une modification part avec un numéro de version', async () => {
  reset();
  const [, set] = useLocalStorage(K, { tasks: [] });
  await wait(10);
  set({ tasks: [task('a')] });
  await settle();
  assert.equal(cloud().rev, 1);
  set((s) => ({ tasks: [...s.tasks, task('b')] }));
  await settle();
  assert.equal(cloud().rev, 2);
  assert.equal(ids(cloud().value), 'a,b');
  assert.equal(store.has(`planner_unsynced:${K}`), false);
  assert.deepEqual(backups(), []); // même appareil, même heure : rien à sauvegarder
});

await test('onglet périmé : sa modification se fusionne au lieu d’écraser', async () => {
  reset();
  other({ tasks: [task('a')] });
  store.set(K, JSON.stringify({ tasks: [task('a')] }));
  const [, set] = useLocalStorage(K, { tasks: [] });
  await wait(10);
  // Pendant que cet onglet dort, le téléphone ajoute b (l'onglet n'en sait rien)
  other({ tasks: [task('a'), task('b')] }, { quiet: true });
  set((s) => ({ tasks: [...s.tasks, task('c')] }));
  await settle();
  assert.equal(ids(cloud().value), 'a,b,c');
  assert.equal(ids(local()), 'a,b,c');
  // La version du téléphone a été sauvegardée avant d'être remplacée
  assert.equal(backups().length, 1);
  assert.equal(ids(JSON.parse(F.docs.get(backups()[0]).data.v)), 'a,b');
});

await test('ménage du jour d’un onglet périmé : part du cloud, pas de sa copie', async () => {
  reset();
  other({ tasks: [task('a'), task('b'), task('c')] });
  store.set(K, JSON.stringify({ tasks: [task('a')] }));
  const ok = await writeStoredValue(
    K,
    (base) => ({ ...base, tasks: base.tasks.filter((t) => t.id !== 'a') }),
    { fromServer: true },
  );
  assert.equal(ok, true);
  assert.equal(ids(cloud().value), 'b,c');
  assert.equal(ids(local()), 'b,c');
  F.online = false;
  const offline = await writeStoredValue(K, () => ({ tasks: [] }), { fromServer: true });
  assert.equal(offline, false);
  assert.equal(ids(cloud().value), 'b,c');
});

await test('appli lancée hors ligne : n’envoie rien, puis prend le cloud', async () => {
  reset();
  other({ tasks: [task('a'), task('b')] });
  store.set(K, JSON.stringify({ tasks: [task('a')] }));
  F.online = false;
  F.writes = [];
  useLocalStorage(K, { tasks: [] });
  await settle();
  assert.equal(F.writes.length, 0);
  assert.equal(store.has(`planner_unsynced:${K}`), false);
  F.online = true;
  notifyAll('planner', K);
  await wait(10);
  assert.equal(ids(local()), 'a,b');
  assert.equal(ids(cloud().value), 'a,b');
});

await test('modification hors ligne, cloud changé ailleurs, puis réseau : fusion', async () => {
  reset();
  other({ tasks: [task('a')] });
  store.set(K, JSON.stringify({ tasks: [task('a')] }));
  const [, set] = useLocalStorage(K, { tasks: [] });
  await wait(10);
  F.online = false;
  set((s) => ({ tasks: [...s.tasks, task('b')] }));
  await settle();
  assert.ok(store.has(`planner_unsynced:${K}`));
  other({ tasks: [task('a'), task('c')] }, { quiet: true });
  F.online = true;
  window.dispatchEvent(new Event('online'));
  await wait(20);
  assert.equal(ids(cloud().value), 'a,b,c');
  assert.equal(ids(local()), 'a,b,c');
  assert.equal(store.has(`planner_unsynced:${K}`), false);
});

await test('supprimée ici, cochée sur le téléphone : la coche survit', async () => {
  reset();
  other({ tasks: [task('a'), task('b')] });
  store.set(K, JSON.stringify({ tasks: [task('a'), task('b')] }));
  const [, set] = useLocalStorage(K, { tasks: [] });
  await wait(10);
  other({ tasks: [task('a'), task('b', { done: true })] }, { quiet: true });
  set((s) => ({ tasks: s.tasks.filter((t) => t.id !== 'a') }));
  await settle();
  assert.deepEqual(cloud().value.tasks, [task('b', { done: true })]);
});

await test('modifiée pendant l’envoi : rien ne se perd', async () => {
  reset();
  other({ tasks: [task('a')] });
  store.set(K, JSON.stringify({ tasks: [task('a')] }));
  const [, set] = useLocalStorage(K, { tasks: [] });
  await wait(10);
  set((s) => ({ tasks: [...s.tasks, task('b')] }));
  F.beforeCommit = () => set((s) => ({ tasks: [...s.tasks, task('c')] }));
  await settle();
  await settle();
  assert.equal(ids(cloud().value), 'a,b,c');
  assert.equal(store.has(`planner_unsynced:${K}`), false);
});

await test('autre appareil pendant la transaction : rejouée et fusionnée', async () => {
  reset();
  other({ tasks: [task('a')] });
  store.set(K, JSON.stringify({ tasks: [task('a')] }));
  const [, set] = useLocalStorage(K, { tasks: [] });
  await wait(10);
  F.beforeCommit = () => other({ tasks: [task('a'), task('z')] }, { quiet: true });
  set((s) => ({ tasks: [...s.tasks, task('b')] }));
  await settle();
  assert.equal(ids(cloud().value), 'a,b,z');
});

await test('copie laissée par l’ancien code : renvoyée si le cloud n’a pas bougé, sinon mise de côté', async () => {
  reset();
  const v1 = JSON.stringify({ tasks: [task('a')] });
  other({ tasks: [task('a')] });
  store.set(K, JSON.stringify({ tasks: [task('a'), task('b')] }));
  store.set(`planner_unsynced:${K}`, JSON.stringify({ tasks: [task('a'), task('b')] }));
  store.set(`planner_unsynced_base:${K}`, fingerprint(v1));
  window.dispatchEvent(new Event('online'));
  await wait(20);
  assert.equal(ids(cloud().value), 'a,b');

  const Q = 'planner_quests';
  other({ list: ['x', 'y'] }, { key: Q });
  store.set(`planner_unsynced:${Q}`, JSON.stringify({ list: ['vieux'] }));
  store.set(`planner_unsynced_base:${Q}`, 'empreinte-perimee');
  window.dispatchEvent(new Event('online'));
  await wait(20);
  assert.deepEqual(cloud(Q).value, { list: ['x', 'y'] });
  assert.ok(store.has(`planner_conflict:${Q}`));
  assert.equal(store.has(`planner_unsynced:${Q}`), false);
});

await test('règles : l’ancien code (sans numéro) est refusé, les autres documents passent', async () => {
  reset();
  other({ tasks: [task('a')] });
  assert.throws(() => serverWrite('planner', K, { v: '{"tasks":[]}' }), { code: 'permission-denied' });
  assert.throws(() => serverWrite('planner', K, { v: '{"tasks":[]}', rev: 1 }), { code: 'permission-denied' });
  serverWrite('planner', 'wikimasters-cards', { v: '[]' });
  assert.equal(ids(cloud().value), 'a');
});

await test('écriture ponctuelle pendant une modification locale : les deux restent', async () => {
  reset();
  other({ tasks: [task('a')] });
  store.set(K, JSON.stringify({ tasks: [task('a')] }));
  const [, set] = useLocalStorage(K, { tasks: [] });
  await wait(10);
  set((s) => ({ tasks: [...s.tasks, task('b')] }));
  await writeStoredValue(K, (base) => ({ ...base, tasks: [...base.tasks, task('r')] }), { fromServer: true });
  await settle();
  assert.equal(ids(cloud().value), 'a,b,r');
  assert.equal(ids(local()), 'a,b,r');
});

await test('document absent du cloud : la copie locale y est mise (création, rev 1)', async () => {
  reset();
  store.set('planner_ideas', JSON.stringify(['idée']));
  useLocalStorage('planner_ideas', []);
  await wait(20);
  assert.deepEqual(cloud('planner_ideas').value, ['idée']);
  assert.equal(cloud('planner_ideas').rev, 1);
});

await test('règles d’avant (planner_backups refusé) : l’écriture passe quand même', async () => {
  reset();
  F.rules = 'old';
  serverWrite('planner', K, { v: JSON.stringify({ tasks: [task('a')] }) }); // écrit par l'ancien code
  store.set(K, JSON.stringify({ tasks: [task('a')] }));
  const [, set] = useLocalStorage(K, { tasks: [] });
  await wait(10);
  set({ tasks: [task('a', { done: true })] });
  await settle();
  assert.equal(cloud().value.tasks[0].done, true);
  assert.equal(store.has(`planner_conflict:${K}`), false);
  assert.equal(store.has(`planner_unsynced:${K}`), false);
  assert.deepEqual(backups(), []); // refusée, sans conséquence
});

await test('modifications refusées le 9 décembre : reprises au lancement', async () => {
  reset();
  F.rules = 'old';
  // Cloud resté sur la version d'avant (sans numéro), copie refusée mise de côté ici
  serverWrite('planner', K, { v: JSON.stringify({ tasks: [task('a'), task('b')] }) });
  store.set(K, JSON.stringify({ tasks: [task('a'), task('b')] }));
  const refused = JSON.stringify({ tasks: [task('a', { done: true }), task('b'), task('c')] });
  store.set(`planner_conflict:${K}`, JSON.stringify({ at: '2026-12-09T09:00:00.000Z', v: refused }));
  // Une copie de l'ancien code dépassée (avec « reason ») et une d'avant l'incident : laissées
  const Q = 'planner_conflict:planner_quests';
  const I = 'planner_conflict:planner_ideas';
  store.set(Q, JSON.stringify({ at: '2026-12-09T09:00:00.000Z', v: '[]', reason: 'ancien-code' }));
  store.set(I, JSON.stringify({ at: '2026-12-01T09:00:00.000Z', v: '[]' }));
  restoreRefused();
  window.dispatchEvent(new Event('online'));
  await wait(20);
  const state = () => cloud().value.tasks.map((t) => [t.id, t.done]);
  assert.deepEqual(state(), [['a', true], ['b', false], ['c', false]]);
  assert.deepEqual(local(), cloud().value);
  assert.equal(store.has(`planner_conflict:${K}`), false);
  assert.ok(store.has(`planner_conflict_repris:${K}`));
  assert.ok(store.has(Q));
  assert.ok(store.has(I));

  // Deuxième appareil, après le premier : le cloud gagne, ce qui manque s'ajoute
  const later = JSON.stringify({ tasks: [task('a'), task('d')] });
  store.set(`planner_conflict:${K}`, JSON.stringify({ at: '2026-12-09T10:00:00.000Z', v: later }));
  restoreRefused();
  window.dispatchEvent(new Event('online'));
  await wait(20);
  assert.deepEqual(state(), [['a', true], ['b', false], ['c', false], ['d', false]]);
});

if (failures) {
  console.log(`\n${failures} vérification(s) en échec`);
  process.exit(1);
}
console.log('\n✓ Synchro : fusion, onglets périmés, hors ligne, ancien code OK');
process.exit(0);
