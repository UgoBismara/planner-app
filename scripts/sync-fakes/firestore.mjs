// Faux Firestore en mémoire : documents, transactions (avec contrôle de version et
// nouvel essai), abonnements, mode hors ligne et règles de sécurité du projet
// (rev + 1 obligatoire sur les clés planner_*).
const fs = (globalThis.__fs ??= {
  docs: new Map(), // 'col/key' -> { data, version }
  online: true,
  rules: true,
  listeners: new Set(),
  writes: [],
  beforeCommit: null, // crochet de test : appelé une fois juste avant la validation
});

const fail = (code) => Object.assign(new Error(code), { code });
export const doc = (_db, col, key) => ({ col, key, path: `${col}/${key}` });

const snapOf = (ref, fromCache = false) => {
  const entry = fromCache ? undefined : fs.docs.get(ref.path);
  return {
    exists: () => entry !== undefined,
    data: () => (entry ? { ...entry.data } : undefined),
    metadata: { fromCache, hasPendingWrites: false },
  };
};

// Règles Firestore du projet, telles que collées dans la console. rules = 'old' : les
// règles d'avant (planner/* libre, planner_backups refusé), encore en ligne le 9 décembre
function allowed(ref, data) {
  if (!fs.rules) return true;
  if (fs.rules === 'old') return ref.col === 'planner';
  if (ref.col === 'planner_backups') return true;
  if (ref.col !== 'planner') return false;
  if (!ref.key.startsWith('planner_')) return true;
  const prev = fs.docs.get(ref.path);
  const prevRev = prev ? (Number.isInteger(prev.data.rev) ? prev.data.rev : 0) : 0;
  return Number.isInteger(data.rev) && data.rev === prevRev + 1;
}

function notify(path) {
  for (const l of fs.listeners) if (l.ref.path === path) l.cb(snapOf(l.ref));
}

// Écriture directe : un autre appareil, ou l'ancien code (setDoc sans numéro)
export function serverWrite(col, key, data) {
  const ref = doc(null, col, key);
  if (!allowed(ref, data)) throw fail('permission-denied');
  const prev = fs.docs.get(ref.path);
  fs.docs.set(ref.path, { data: { ...data }, version: (prev?.version ?? 0) + 1 });
  fs.writes.push({ path: ref.path, data });
}
// setDoc de l'appli (sauvegardes)
export async function setDoc(ref, data) {
  if (!fs.online) throw fail('unavailable');
  serverWrite(ref.col, ref.key, data);
  notify(ref.path);
}
export const silentWrite = (col, key, data) => {
  const prev = fs.docs.get(`${col}/${key}`);
  fs.docs.set(`${col}/${key}`, { data: { ...data }, version: (prev?.version ?? 0) + 1 });
};
export const notifyAll = (col, key) => notify(`${col}/${key}`);

export async function runTransaction(_db, fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (!fs.online) throw fail('unavailable');
    const reads = new Map();
    const sets = [];
    const tx = {
      get: async (ref) => {
        if (!fs.online) throw fail('unavailable');
        reads.set(ref.path, fs.docs.get(ref.path)?.version ?? 0);
        return snapOf(ref);
      },
      set: (ref, data) => sets.push({ ref, data }),
    };
    const result = await fn(tx);
    if (fs.beforeCommit) {
      const hook = fs.beforeCommit;
      fs.beforeCommit = null;
      await hook();
    }
    if (!fs.online) throw fail('unavailable');
    const stale = [...reads].some(([path, v]) => (fs.docs.get(path)?.version ?? 0) !== v);
    if (stale) continue; // Firestore rejoue la transaction
    for (const { ref, data } of sets) if (!allowed(ref, data)) throw fail('permission-denied');
    for (const { ref, data } of sets) {
      const prev = fs.docs.get(ref.path);
      fs.docs.set(ref.path, { data: { ...data }, version: (prev?.version ?? 0) + 1 });
      fs.writes.push({ path: ref.path, data });
    }
    for (const { ref } of sets) notify(ref.path);
    return result;
  }
  throw fail('aborted');
}

export function onSnapshot(ref, ...args) {
  const cb = args.find((a) => typeof a === 'function');
  const l = { ref, cb };
  fs.listeners.add(l);
  // Premier instantané : serveur si en ligne, sinon cache vide (« pas de document »)
  queueMicrotask(() => fs.listeners.has(l) && cb(snapOf(ref, !fs.online)));
  return () => fs.listeners.delete(l);
}
