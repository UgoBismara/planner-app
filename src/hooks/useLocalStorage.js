import { useState, useEffect, useRef } from 'react';
import { doc, onSnapshot, runTransaction, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { merge3 } from '../data/merge3';

const DEBOUNCE_MS = 800;
const RETRY_MS = 20000;
const COLLECTION = 'planner';
const BACKUPS = 'planner_backups';

// Returns true if Firebase is configured (not placeholder values)
function isFirebaseReady() {
  try {
    return db.app.options.projectId !== 'REMPLACE_MOI';
  } catch {
    return false;
  }
}

// Fired after every local write so all mounted hooks for that key pick it up
const STORED_VALUE_EVENT = 'planner:stored-value';

// ── Écritures vers Firestore ─────────────────────────────────────
// Chaque donnée est un document { v, rev, at, by } : la valeur en JSON, son numéro de
// version, l'heure et l'appareil de la dernière écriture.
//
// Une écriture ne remplace jamais le cloud à l'aveugle. Elle passe par une transaction :
// la version du cloud est relue sur le serveur, et si un autre appareil l'a changée
// depuis la version dont la modification est partie, les deux sont fusionnées
// (merge3). Les règles Firestore exigent rev + 1 : un onglet resté sur l'ancien code,
// qui écrit sans numéro, est refusé par le serveur. Les 7, 8 et 9 décembre 2026, des
// onglets périmés ont écrasé la liste Aujourd'hui ; ce chemin l'empêche.
//
// Tant qu'une modification n'est pas dans le cloud, elle reste dans localStorage
// (UNSYNCED_PREFIX), avec la version dont elle est partie (BASE_PREFIX) : appli fermée
// ou hors ligne, elle repart et se fusionne au lancement suivant ou au retour du réseau.
//
// Avant qu'un appareil remplace la version écrite par un autre, ou au premier envoi de
// chaque heure, la version remplacée est copiée dans planner_backups (une case par jour
// de la semaine et par heure : 7 jours d'historique glissant).
const UNSYNCED_PREFIX = 'planner_unsynced:';
const BASE_PREFIX = 'planner_base:';
const OLD_BASE_PREFIX = 'planner_unsynced_base:'; // empreintes laissées par l'ancien code
const OLD_SEEN_PREFIX = 'planner_seen:';
const CONFLICT_PREFIX = 'planner_conflict:';
const NO_DOC = '#aucun'; // base d'une modification faite sans version connue du cloud
const pending = new Map(); // clé -> { serialized, timer } (attente avant envoi)
const syncing = new Set(); // clés dont une transaction est en cours
const again = new Set(); // clés à renvoyer dès la fin de la transaction en cours
const retries = new Map(); // clé -> minuteur de nouvel essai (hors ligne)

const readItem = (key) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writeItem = (key, value) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // stockage plein ou indisponible
  }
};
const removeItem = (key) => {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // rien à faire
  }
};
const unsyncedValue = (key) => readItem(UNSYNCED_PREFIX + key);

// Forme canonique d'une valeur stockée (null si illisible)
const canon = (str) => {
  try {
    return JSON.stringify(JSON.parse(str));
  } catch {
    return null;
  }
};

// Empreinte (FNV-1a + longueur), seulement pour relire les copies de l'ancien code
const fingerprint = (str) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}.${str.length}`;
};

// Appareil qui écrit, lisible dans les sauvegardes (« iphone-4k2xq », « local-… »)
const CLIENT_ID = (() => {
  if (typeof window === 'undefined') return 'serveur';
  let id = readItem('planner_device');
  if (!id) {
    const host = window.location?.hostname ?? '';
    const ua = window.navigator?.userAgent ?? '';
    const kind = /^(localhost|127\.|192\.168\.|10\.)/.test(host)
      ? 'local'
      : /iPhone|iPad/.test(ua)
        ? 'iphone'
        : /Android/.test(ua)
          ? 'android'
          : 'pc';
    id = `${kind}-${Math.random().toString(36).slice(2, 7)}`;
    writeItem('planner_device', id);
  }
  return id;
})();

function markUnsynced(key, serialized, previous) {
  // Première modification d'une série : elle part de la version affichée juste avant
  if (unsyncedValue(key) === null) {
    writeItem(BASE_PREFIX + key, previous ?? NO_DOC);
    removeItem(OLD_BASE_PREFIX + key);
  }
  writeItem(UNSYNCED_PREFIX + key, serialized);
}

function clearUnsynced(key, serialized) {
  // Seulement si aucune modification plus récente n'attend
  if (unsyncedValue(key) !== serialized) return;
  removeItem(UNSYNCED_PREFIX + key);
  removeItem(BASE_PREFIX + key);
  removeItem(OLD_BASE_PREFIX + key);
}

// Copie qu'on n'a pas pu fusionner : gardée pour la récupérer à la main.
// reason : 'refus' (le serveur a refusé l'écriture) ou 'ancien-code' (copie dépassée)
function setAside(key, serialized, reason) {
  writeItem(CONFLICT_PREFIX + key, JSON.stringify({ at: new Date().toISOString(), v: serialized, reason }));
  console.warn('Modification non envoyée mise de côté', key);
}

// ── Reprise des modifications refusées le 9 décembre 2026 ─────────
// Pendant une journée, le serveur a refusé toutes les écritures (sauvegarde dans la
// transaction, règles non publiées) : chaque modification a été mise de côté
// (planner_conflict:<clé>, sans « reason ») puis effacée de la liste à envoyer. Au
// lancement, elles repartent. Le cloud n'a pas pu bouger entre-temps : s'il n'a
// toujours pas de numéro de version, la copie d'ici gagne les conflits ; si un autre
// appareil a déjà repris les siennes, c'est le cloud qui gagne (on n'ajoute que ce qui
// manque). Une fusion sans base ne supprime rien. La copie reprise reste dans
// planner_conflict_repris:<clé>.
const REFUSALS_FROM = '2026-12-09T01:00:00.000Z';
const RESTORED_PREFIX = 'planner_conflict_repris:';
const RESTORE = '#reprise'; // base d'une modification reprise

export function restoreRefused() {
  const keys = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k?.startsWith(CONFLICT_PREFIX)) keys.push(k.slice(CONFLICT_PREFIX.length));
  }
  for (const key of keys) {
    let entry = null;
    try {
      entry = JSON.parse(readItem(CONFLICT_PREFIX + key));
    } catch {
      continue;
    }
    if (!entry || entry.reason || typeof entry.v !== 'string' || !(entry.at >= REFUSALS_FROM)) continue;
    if (unsyncedValue(key) !== null || pending.has(key) || syncing.has(key)) continue; // au prochain lancement
    writeItem(BASE_PREFIX + key, RESTORE);
    writeItem(UNSYNCED_PREFIX + key, entry.v);
    writeItem(RESTORED_PREFIX + key, readItem(CONFLICT_PREFIX + key));
    removeItem(CONFLICT_PREFIX + key);
  }
}

const mergeRestored = (serverStr, data, mine) => {
  if (serverStr === null) return mine;
  const server = JSON.parse(serverStr);
  const here = JSON.parse(mine);
  const cloudTouched = Number.isInteger(data?.rev);
  return JSON.stringify(cloudTouched ? merge3(undefined, server, here) : merge3(undefined, here, server));
};

// origin : le hook qui écrit (il a déjà sa valeur et ne se la réapplique pas)
const announce = (key, serialized, origin = null) =>
  window.dispatchEvent(new CustomEvent(STORED_VALUE_EVENT, { detail: { key, serialized, origin } }));

const applyLocal = (key, serialized) => {
  writeItem(key, serialized);
  announce(key, serialized);
};

// Refus définitif du serveur (règles, valeur invalide) ; le reste (hors ligne, serveur
// occupé) se réessaie
const isRefusal = (error) => error?.code === 'permission-denied' || error?.code === 'invalid-argument';

const hourOf = (iso) => (typeof iso === 'string' ? iso.slice(0, 13) : null);
const backupSlot = (d) => `${d.getUTCDay()}-${String(d.getUTCHours()).padStart(2, '0')}`;

// Écrit compute(version du cloud) en une transaction. compute reçoit la version du
// serveur (forme canonique, null s'il n'y a pas de document) et le document lui-même, et
// renvoie la chaîne à stocker, ou null pour ne rien écrire. Firestore rejoue compute si
// le document change pendant la transaction. Hors ligne, la promesse échoue.
//
// La sauvegarde de la version remplacée part à côté, une fois l'écriture faite : si
// les règles en ligne n'autorisent pas planner_backups, elle échoue seule. Le 9 décembre
// 2026, elle était dans la transaction et les règles n'étaient pas publiées : toutes les
// écritures ont été refusées pendant une journée.
async function commit(key, compute) {
  const now = new Date();
  const at = now.toISOString();
  const result = await runTransaction(db, async (tx) => {
    const ref = doc(db, COLLECTION, key);
    const snap = await tx.get(ref);
    const data = snap.exists() ? snap.data() : null;
    const serverStr = data && typeof data.v === 'string' ? canon(data.v) : null;
    const next = compute(serverStr, data);
    if (next === null || next === serverStr) return { stored: serverStr, wrote: false, replaced: null };
    const rev = (data && Number.isInteger(data.rev) ? data.rev : 0) + 1;
    tx.set(ref, { v: next, rev, at, by: CLIENT_ID });
    const replaced = data && (data.by !== CLIENT_ID || hourOf(data.at) !== hourOf(at)) ? data : null;
    return { stored: next, wrote: true, replaced };
  });
  const { replaced } = result;
  if (replaced) {
    setDoc(doc(db, BACKUPS, `${key}__${backupSlot(now)}`), {
      key,
      v: replaced.v ?? null,
      rev: Number.isInteger(replaced.rev) ? replaced.rev : 0,
      at: replaced.at ?? null,
      by: replaced.by ?? null,
      savedAt: at,
    }).catch(() => {}); // sauvegarde refusée ou impossible : l'écriture, elle, est faite
  }
  return result;
}

function scheduleRetry(key) {
  if (retries.has(key)) return;
  retries.set(
    key,
    setTimeout(() => {
      retries.delete(key);
      sync(key);
    }, RETRY_MS),
  );
}

// Envoie la modification en attente pour key, fusionnée avec le cloud s'il a bougé
async function sync(key) {
  const mine = unsyncedValue(key);
  if (mine === null || pending.has(key)) return; // rien à envoyer, ou l'attente s'en chargera
  if (!isFirebaseReady()) {
    clearUnsynced(key, mine);
    return;
  }
  if (syncing.has(key)) {
    again.add(key);
    return;
  }
  const base = readItem(BASE_PREFIX + key);
  const oldBase = base === null ? readItem(OLD_BASE_PREFIX + key) : null;
  syncing.add(key);
  let outcome = null;
  let failure = null;
  try {
    outcome = await commit(key, (serverStr, data) => {
      if (serverStr === mine) return null;
      if (base === RESTORE) return mergeRestored(serverStr, data, mine);
      if (base !== null) {
        const baseStr = base === NO_DOC ? null : canon(base);
        if (serverStr === baseStr || serverStr === null) return mine;
        const merged =
          base === NO_DOC
            ? // Aucune version connue au départ : on garde tout, le cloud gagne les conflits
              merge3(undefined, JSON.parse(serverStr), JSON.parse(mine))
            : merge3(JSON.parse(baseStr), JSON.parse(mine), JSON.parse(serverStr));
        return JSON.stringify(merged);
      }
      // Copie laissée par l'ancien code : seule l'empreinte de sa base est connue
      const serverMark = serverStr === null ? 'aucun' : fingerprint(serverStr);
      return oldBase === serverMark ? mine : null;
    });
  } catch (error) {
    failure = error;
  }
  syncing.delete(key);

  if (failure) {
    if (isRefusal(failure)) {
      console.error('Firestore a refusé l’écriture de', key, failure);
      setAside(key, mine, 'refus');
      clearUnsynced(key, mine);
    } else {
      scheduleRetry(key);
    }
  } else if (unsyncedValue(key) === mine) {
    // Copie de l'ancien code que le cloud a dépassée : mise de côté
    if (outcome.stored !== mine && base === null) setAside(key, mine, 'ancien-code');
    clearUnsynced(key, mine);
    if (outcome.stored !== null && readItem(key) !== outcome.stored) applyLocal(key, outcome.stored);
  } else {
    // Modifiée pendant l'envoi : la suite part de ce qui vient d'être envoyé
    writeItem(BASE_PREFIX + key, mine);
    removeItem(OLD_BASE_PREFIX + key);
    again.add(key);
  }
  if (again.delete(key)) sync(key);
}

function scheduleWrite(key, serialized, previous) {
  markUnsynced(key, serialized, previous);
  const prev = pending.get(key);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    pending.delete(key);
    sync(key);
  }, DEBOUNCE_MS);
  pending.set(key, { serialized, timer });
}

// Envoie tout de suite ce qui attend (appli mise en arrière-plan ou fermée)
export function flushPendingWrites() {
  for (const [key, p] of pending) {
    clearTimeout(p.timer);
    pending.delete(key);
    sync(key);
  }
}

// Toutes les modifications restées en route (lancement, retour du réseau)
function syncAll() {
  try {
    const keys = [];
    const stale = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(UNSYNCED_PREFIX)) keys.push(k.slice(UNSYNCED_PREFIX.length));
      else if (k?.startsWith(OLD_SEEN_PREFIX)) stale.push(k);
    }
    stale.forEach(removeItem);
    keys.forEach((key) => sync(key));
  } catch {
    // stockage indisponible
  }
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingWrites();
    else syncAll();
  });
  window.addEventListener('pagehide', flushPendingWrites);
  window.addEventListener('online', syncAll);
  try {
    restoreRefused();
  } catch {
    // stockage indisponible
  }
  syncAll();
}

// Plus rien n'attend d'être envoyé pour key : le cloud a la dernière version écrite ici
export const isSynced = (key) => unsyncedValue(key) === null && !pending.has(key) && !syncing.has(key);

// Écriture ponctuelle sur n'importe quelle clé : données préparées hors de l'affichage
// (une semaine qu'on ne regarde pas), écritures automatiques (ménage du jour,
// récurrentes…). updater reçoit la version du cloud, lue sur le serveur dans la même
// transaction que l'écriture : jamais une copie locale ou un cache périmés. Il renvoie
// la nouvelle valeur, ou null pour ne rien écrire. Une modification locale en attente
// sur la même clé est fusionnée par-dessus juste après.
//
// fromServer : écriture automatique. Hors ligne, rien n'est écrit (l'appelant réessaiera).
// Sinon, hors ligne, l'updater s'applique à la copie locale, envoyée au retour du réseau.
export async function writeStoredValue(key, updater, { fromServer = false } = {}) {
  try {
    if (isFirebaseReady()) {
      let produced = false;
      try {
        const { stored } = await commit(key, (serverStr) => {
          let base = serverStr === null ? null : JSON.parse(serverStr);
          if (serverStr === null && !fromServer) base = JSON.parse(readItem(key) ?? 'null');
          const next = updater(base);
          produced = next !== null && next !== undefined;
          return produced ? JSON.stringify(next) : null;
        });
        if (!produced) return false;
        if (unsyncedValue(key) !== null || pending.has(key) || syncing.has(key)) sync(key);
        else if (stored !== null && readItem(key) !== stored) applyLocal(key, stored);
        return true;
      } catch (error) {
        if (fromServer) return false;
        if (isRefusal(error)) {
          console.error('Firestore a refusé l’écriture de', key, error);
          return false;
        }
        // hors ligne : on continue sur la copie locale
      }
    }

    const item = readItem(key);
    let base = null;
    try {
      base = item !== null ? JSON.parse(item) : null;
    } catch {
      base = null;
    }
    const next = updater(base);
    if (next === null || next === undefined) return false;
    const serialized = JSON.stringify(next);
    writeItem(key, serialized);
    announce(key, serialized);
    scheduleWrite(key, serialized, item);
    return true;
  } catch (error) {
    console.error('writeStoredValue error:', error);
    return false;
  }
}

export function useLocalStorage(key, initialValue) {
  const [storedValue, setStoredValue] = useState(() => {
    try {
      const item = window.localStorage.getItem(key);
      return item !== null ? JSON.parse(item) : initialValue;
    } catch {
      return initialValue;
    }
  });

  const selfRef = useRef(null);
  if (selfRef.current === null) selfRef.current = Symbol('useLocalStorage');

  // Re-read from localStorage when key changes (e.g. week navigation)
  const prevKeyRef = useRef(key);
  useEffect(() => {
    if (prevKeyRef.current === key) return;
    prevKeyRef.current = key;
    try {
      const item = window.localStorage.getItem(key);
      setStoredValue(item !== null ? JSON.parse(item) : initialValue);
    } catch {
      setStoredValue(initialValue);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Writes made in this tab (by this hook, another hook on the same key, a merge with
  // the cloud, or writeStoredValue): apply them right away
  useEffect(() => {
    const onWrite = (e) => {
      if (e.detail.key !== key || e.detail.origin === selfRef.current) return;
      try {
        setStoredValue(JSON.parse(e.detail.serialized));
      } catch {
        // unparsable value: keep the current state
      }
    };
    window.addEventListener(STORED_VALUE_EVENT, onWrite);
    return () => window.removeEventListener(STORED_VALUE_EVENT, onWrite);
  }, [key]);

  // Real-time Firestore sync: on mount and on key change, listen for remote updates
  useEffect(() => {
    if (!isFirebaseReady()) return;

    const unsub = onSnapshot(
      doc(db, COLLECTION, key),
      // Prévenu aussi quand le serveur confirme sans rien changer (cache → serveur)
      { includeMetadataChanges: true },
      (snap) => {
        // Seule la réponse du serveur compte : hors ligne, le cache dit « pas de
        // document » et l'appli renvoyait sa copie locale par-dessus le cloud
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;

        if (!snap.exists()) {
          // Firestore n'a rien pour cette clé : on y met la copie locale, s'il y en a une
          const localItem = readItem(key);
          if (localItem !== null && unsyncedValue(key) === null) markUnsynced(key, localItem, NO_DOC);
          sync(key);
          return;
        }

        // Modification locale en route : elle se fusionne avec cette version du cloud
        if (unsyncedValue(key) !== null || pending.has(key) || syncing.has(key)) {
          sync(key);
          return;
        }

        const remoteStr = typeof snap.data().v === 'string' ? canon(snap.data().v) : null;
        if (remoteStr === null || readItem(key) === remoteStr) return;
        writeItem(key, remoteStr);
        setStoredValue(JSON.parse(remoteStr));
      },
      () => {}, // ignore Firestore errors (e.g. offline)
    );

    return unsub;
  }, [key]);

  const setValue = (value) => {
    try {
      let current;
      let item = null;
      try {
        item = window.localStorage.getItem(key);
        current = item !== null ? JSON.parse(item) : initialValue;
      } catch {
        current = storedValue;
      }
      const valueToStore = value instanceof Function ? value(current) : value;
      const serialized = JSON.stringify(valueToStore);

      setStoredValue(valueToStore);
      window.localStorage.setItem(key, serialized);
      // Other hooks mounted on the same key (another tab of the app) follow
      announce(key, serialized, selfRef.current);
      scheduleWrite(key, serialized, item);
    } catch (error) {
      console.error('useLocalStorage error:', error);
    }
  };

  return [storedValue, setValue];
}
