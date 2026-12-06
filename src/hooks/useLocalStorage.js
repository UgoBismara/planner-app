import { useState, useEffect, useRef } from 'react';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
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
const UNSYNCED_PREFIX = 'planner_unsynced:';
const pending = new Map(); // clé -> { serialized, timer }

const readItem = (key) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const unsyncedValue = (key) => readItem(UNSYNCED_PREFIX + key);

function markUnsynced(key, serialized) {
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
    }
  } catch {
    // rien à nettoyer
  }
}

function sendNow(key, serialized) {
  if (!isFirebaseReady()) {
    clearUnsynced(key, serialized);
    return Promise.resolve();
  }
  return setDoc(doc(db, 'planner', key), { v: serialized })
    .then(() => clearUnsynced(key, serialized))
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

// Au lancement : renvoie les modifications restées en route la dernière fois
function resendUnsynced() {
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(UNSYNCED_PREFIX)) keys.push(k.slice(UNSYNCED_PREFIX.length));
    }
    keys.forEach((key) => {
      const value = unsyncedValue(key);
      if (value !== null) sendNow(key, value);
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
export async function writeStoredValue(key, updater) {
  try {
    let base = null;
    try {
      const item = window.localStorage.getItem(key);
      base = item !== null ? JSON.parse(item) : null;
    } catch {
      base = null;
    }

    // Une modification locale pas encore envoyée prime sur le cloud
    if (isFirebaseReady() && !pending.has(key) && unsyncedValue(key) === null) {
      try {
        const snap = await getDoc(doc(db, 'planner', key));
        if (snap.exists()) base = JSON.parse(snap.data().v);
      } catch {
        // offline or unreadable: fall back to the local copy
      }
    }

    const next = updater(base);
    if (next === null || next === undefined) return;

    const serialized = JSON.stringify(next);
    window.localStorage.setItem(key, serialized);
    // Mounted hooks for this key learn of the change right away
    announce(key, serialized);
    markUnsynced(key, serialized);
    await sendNow(key, serialized);
  } catch (error) {
    console.error('writeStoredValue error:', error);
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
          return;
        }

        try {
          const remoteStr = JSON.stringify(JSON.parse(snap.data().v));
          // Local change Firestore never received (app closed too soon): send it
          // again rather than let the older cloud version wipe it
          const unsynced = unsyncedValue(key);
          if (unsynced !== null) {
            if (unsynced === remoteStr) clearUnsynced(key, unsynced);
            else {
              sendNow(key, unsynced);
              return;
            }
          }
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
