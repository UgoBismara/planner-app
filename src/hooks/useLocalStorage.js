import { useState, useEffect, useRef } from 'react';
import { doc, getDoc, getDocFromServer, setDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';

const DEBOUNCE_MS = 800;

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
// Chaque modification part vers Firestore après DEBOUNCE_MS. Tant que Firestore ne l'a
// pas confirmée, une copie reste dans localStorage sous UNSYNCED_PREFIX + clé : si
// l'appli est fermée avant l'envoi (iPhone qui passe à une autre appli), la
// modification repart au lancement suivant au lieu d'être écrasée par l'ancienne
// version du cloud. Les envois en attente sont tenus par clé : changer de semaine
// n'annule plus celui de la semaine précédente.
//
// Une copie n'est renvoyée que si le cloud n'a pas bougé depuis la version sur
// laquelle elle a été faite (empreinte gardée sous BASE_PREFIX, la dernière version
// du cloud connue sous SEEN_PREFIX). Si un autre appareil a écrit entre-temps, le
// cloud gagne : renvoyer une copie vieille de plusieurs jours effaçait tout ce qui
// avait été fait ailleurs. La copie écartée reste sous CONFLICT_PREFIX, pour la
// récupérer à la main si besoin.
const UNSYNCED_PREFIX = 'planner_unsynced:';
const BASE_PREFIX = 'planner_unsynced_base:';
const SEEN_PREFIX = 'planner_seen:';
const CONFLICT_PREFIX = 'planner_conflict:';
const NO_DOC = 'aucun';
const pending = new Map(); // clé -> { serialized, timer }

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
const unsyncedValue = (key) => readItem(UNSYNCED_PREFIX + key);

// Empreinte d'une version (FNV-1a + longueur) : assez pour savoir si le cloud a changé
const fingerprint = (str) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}.${str.length}`;
};
const markSeen = (key, str) => writeItem(SEEN_PREFIX + key, str === null ? NO_DOC : fingerprint(str));

function markUnsynced(key, serialized) {
  // Première modification d'une série : elle part de la dernière version du cloud vue ici
  if (unsyncedValue(key) === null) writeItem(BASE_PREFIX + key, readItem(SEEN_PREFIX + key) ?? '');
  try {
    window.localStorage.setItem(UNSYNCED_PREFIX + key, serialized);
  } catch {
    // stockage plein ou indisponible : l'envoi en mémoire reste
  }
}

function clearUnsynced(key, serialized) {
  try {
    // Seulement si aucune modification plus récente n'attend
    if (window.localStorage.getItem(UNSYNCED_PREFIX + key) === serialized) {
      window.localStorage.removeItem(UNSYNCED_PREFIX + key);
      window.localStorage.removeItem(BASE_PREFIX + key);
    }
  } catch {
    // rien à nettoyer
  }
}

// Copie restée en route face à la version du cloud (remoteStr, null si pas de document) :
// 'same' déjà dans le cloud, 'resend' le cloud n'a pas bougé depuis, 'conflict' un autre
// appareil a écrit entre-temps (la copie est alors écartée et mise de côté)
function settleUnsynced(key, unsynced, remoteStr) {
  if (unsynced === remoteStr) {
    clearUnsynced(key, unsynced);
    markSeen(key, remoteStr);
    return 'same';
  }
  const remoteMark = remoteStr === null ? NO_DOC : fingerprint(remoteStr);
  if (readItem(BASE_PREFIX + key) === remoteMark) return 'resend';
  writeItem(CONFLICT_PREFIX + key, JSON.stringify({ at: new Date().toISOString(), v: unsynced }));
  clearUnsynced(key, unsynced);
  console.warn('Modification non envoyée écartée : le cloud a changé depuis sur un autre appareil', key);
  return 'conflict';
}

function sendNow(key, serialized) {
  if (!isFirebaseReady()) {
    clearUnsynced(key, serialized);
    return Promise.resolve();
  }
  return setDoc(doc(db, 'planner', key), { v: serialized })
    .then(() => {
      clearUnsynced(key, serialized);
      markSeen(key, serialized);
      // Une modification plus récente attend encore : elle part de celle-ci
      if (unsyncedValue(key) !== null) writeItem(BASE_PREFIX + key, fingerprint(serialized));
    })
    // Hors ligne, setDoc attend le réseau au lieu d'échouer : une erreur est donc un
    // vrai refus (droits, taille). On lâche la copie pour ne pas la renvoyer en boucle.
    .catch((error) => {
      console.error('Firestore a refusé l’écriture de', key, error);
      clearUnsynced(key, serialized);
    });
}

function scheduleWrite(key, serialized) {
  markUnsynced(key, serialized);
  const prev = pending.get(key);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    pending.delete(key);
    sendNow(key, serialized);
  }, DEBOUNCE_MS);
  pending.set(key, { serialized, timer });
}

// Envoie tout de suite ce qui attend (appli mise en arrière-plan ou fermée)
export function flushPendingWrites() {
  for (const [key, p] of pending) {
    clearTimeout(p.timer);
    pending.delete(key);
    sendNow(key, p.serialized);
  }
}

// Au lancement : renvoie les modifications restées en route la dernière fois, si le
// cloud n'a pas changé depuis (hors ligne, elles attendent le prochain lancement ou
// la synchro de leur clé)
function resendUnsynced() {
  if (!isFirebaseReady()) return;
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(UNSYNCED_PREFIX)) keys.push(k.slice(UNSYNCED_PREFIX.length));
    }
    keys.forEach(async (key) => {
      let remoteStr;
      try {
        const snap = await getDocFromServer(doc(db, 'planner', key));
        remoteStr = snap.exists() ? JSON.stringify(JSON.parse(snap.data().v)) : null;
      } catch {
        return;
      }
      // Entre-temps, cette page a pu modifier la clé ou l'envoyer elle-même
      const value = unsyncedValue(key);
      if (value === null || pending.has(key)) return;
      if (settleUnsynced(key, value, remoteStr) === 'resend') sendNow(key, value);
    });
  } catch {
    // stockage indisponible
  }
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingWrites();
  });
  window.addEventListener('pagehide', flushPendingWrites);
  resendUnsynced();
}

// origin : le hook qui écrit (il a déjà sa valeur et ne se la réapplique pas)
const announce = (key, serialized, origin = null) =>
  window.dispatchEvent(new CustomEvent(STORED_VALUE_EVENT, { detail: { key, serialized, origin } }));

// One-shot write to any key, for data seeded outside React state (a week the user
// isn't viewing). Firestore is read first so a week another device has edited is
// merged into rather than clobbered, and written back so the next snapshot for that
// key doesn't revert the seed.
//
// fromServer : pour les écritures automatiques (ménage du jour, récurrentes…). La base
// est lue sur le serveur, jamais dans la copie locale ni dans le cache : un onglet
// resté ouvert plusieurs jours (ou une appli en localhost, qui a son propre stockage)
// écraserait sinon le cloud avec sa vieille copie. Serveur injoignable : rien n'est
// écrit, l'appelant réessaiera. Seule une modification faite à l'instant dans cette
// page (envoi en attente) prime sur le serveur.
export async function writeStoredValue(key, updater, { fromServer = false } = {}) {
  try {
    let base = null;
    try {
      const item = window.localStorage.getItem(key);
      base = item !== null ? JSON.parse(item) : null;
    } catch {
      base = null;
    }

    // Une modification locale pas encore envoyée prime sur le cloud
    const localFirst = pending.has(key) || (!fromServer && unsyncedValue(key) !== null);
    let serverStr; // version du serveur lue ici (null : pas de document)
    if (isFirebaseReady() && !localFirst) {
      try {
        const snap = await (fromServer ? getDocFromServer : getDoc)(doc(db, 'planner', key));
        if (snap.exists()) base = JSON.parse(snap.data().v);
        if (fromServer) serverStr = snap.exists() ? JSON.stringify(base) : null;
      } catch {
        // offline or unreadable: fall back to the local copy (sauf écriture automatique)
        if (fromServer) return false;
      }
      if (fromServer) {
        // Modifiée pendant la lecture : l'envoi en attente part tel quel, on n'y touche pas
        if (pending.has(key)) return false;
        // Copie restée en route (appli fermée trop tôt) : elle sert de base si le cloud
        // n'a pas bougé depuis, sinon elle est écartée
        const leftover = unsyncedValue(key);
        if (leftover !== null && settleUnsynced(key, leftover, serverStr) === 'resend') base = JSON.parse(leftover);
      }
    }

    const next = updater(base);
    if (next === null || next === undefined) return false;
    if (serverStr !== undefined) markSeen(key, serverStr);

    const serialized = JSON.stringify(next);
    window.localStorage.setItem(key, serialized);
    // Mounted hooks for this key learn of the change right away
    announce(key, serialized);
    markUnsynced(key, serialized);
    await sendNow(key, serialized);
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

  // Writes made in this tab (by this hook, another hook on the same key, or
  // writeStoredValue): apply them right away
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
      doc(db, 'planner', key),
      (snap) => {
        // Our own write echoed back before the server confirmed it
        if (snap.metadata.hasPendingWrites) return;
        // A newer local change for this key is about to be sent
        if (pending.has(key)) return;

        const localItem = readItem(key);
        if (!snap.exists()) {
          // Firestore has no data for this key — push localStorage if we have it
          if (localItem !== null) sendNow(key, localItem);
          else if (!snap.metadata.fromCache) markSeen(key, null);
          return;
        }

        try {
          const remoteStr = JSON.stringify(JSON.parse(snap.data().v));
          // Local change Firestore never received (app closed too soon): send it
          // again if the cloud hasn't moved since, otherwise the cloud wins. Only the
          // server's answer decides (a cached snapshot may be stale; resendUnsynced
          // checks the server at launch).
          const unsynced = unsyncedValue(key);
          if (unsynced !== null) {
            if (snap.metadata.fromCache) return;
            const outcome = settleUnsynced(key, unsynced, remoteStr);
            if (outcome === 'resend') {
              sendNow(key, unsynced);
              return;
            }
          }
          markSeen(key, remoteStr);
          if (localItem === remoteStr) return;
          window.localStorage.setItem(key, remoteStr);
          setStoredValue(JSON.parse(remoteStr));
        } catch {
          // unreadable remote value: keep the local one
        }
      },
      () => {} // ignore Firestore errors (e.g. offline)
    );

    return unsub;
  }, [key]);

  const setValue = (value) => {
    try {
      let current;
      try {
        const item = window.localStorage.getItem(key);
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
      scheduleWrite(key, serialized);
    } catch (error) {
      console.error('useLocalStorage error:', error);
    }
  };

  return [storedValue, setValue];
}
