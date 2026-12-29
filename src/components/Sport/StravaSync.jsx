import { useEffect, useRef, useState } from 'react';
import { flushPendingWrites, isSynced, useLocalStorage } from '../../hooks/useLocalStorage';
import { QUESTS_KEY, WEEK_LOG_KEY } from '../../data/quests';
import { QUEST_OF_KIND, SPORT_KEY, SPORT_START, emptySport, withQuestCounts } from '../../data/sportPlan';
import { withStravaActivities } from '../../data/stravaMatch';
import { readStravaReturn } from '../../data/stravaReturn';
import {
  AUTO_EVERY,
  STRAVA_KEY,
  SYNC_EVENT,
  callStrava,
  errorCode,
  isInstalledApp,
  readLastSync,
  setStravaStatus,
  writeLastSync,
} from './stravaClient';

const DAY = 86400000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const OVERLAP = 3 * DAY; // une activité envoyée en retard sur Strava (montre restée hors ligne)
let running = false;
let returnHandled = false;

// Montée une fois dans l'appli, sans rien afficher : au lancement, au retour sur l'appli
// (au plus tous les quarts d'heure) et sur demande de l'onglet, lit les activités Strava
// récentes et coche les séances qu'elles font. Reçoit aussi le retour de la page
// d'autorisation de Strava.
export default function StravaSync() {
  // Lu au premier rendu : l'appli retire ensuite ?tab=… de l'adresse
  const [ret] = useState(() => readStravaReturn(window.location.search));
  const [conn, setConn] = useLocalStorage(STRAVA_KEY, null);
  const [store, setStore] = useLocalStorage(SPORT_KEY, emptySport());
  const [quests] = useLocalStorage(QUESTS_KEY, []);
  const [, setWeekLog] = useLocalStorage(WEEK_LOG_KEY, {});
  const latest = useRef(null);
  latest.current = { conn, store, quests, setConn, setStore, setWeekLog };

  const run = useRef(async (force, link) => {
    const cur = latest.current;
    const useLink = link ?? cur.conn?.link;
    if (!useLink || running) return;
    const last = readLastSync();
    if (!force && last && Date.now() - Date.parse(last) < AUTO_EVERY) return;
    running = true;
    setStravaStatus({ busy: true, error: null });
    try {
      const start = Date.parse(`${SPORT_START}T00:00:00`);
      const since = Math.max(start, last ? Date.parse(last) - OVERLAP : start);
      const data = await callStrava({ action: 'activities', link: useLink, after: Math.floor(since / 1000) });
      const now = latest.current;
      if (data.link) now.setConn((prev) => (prev ? { ...prev, link: data.link } : prev));
      const { checked } = withStravaActivities(now.store, data.activities);
      now.setStore((prev) => withStravaActivities(prev, data.activities).store);
      checked.forEach((c) => {
        const questId = QUEST_OF_KIND[c.kind];
        if (questId) now.setWeekLog((prev) => withQuestCounts(prev, now.quests, [questId], c.key, true));
      });
      const at = new Date().toISOString();
      writeLastSync(at);
      setStravaStatus({ busy: false, at, checked: checked.length });
    } catch (e) {
      setStravaStatus({ busy: false, error: errorCode(e) });
    } finally {
      running = false;
    }
  }).current;

  // Retour de la page d'autorisation
  useEffect(() => {
    if (!ret || returnHandled) return;
    returnHandled = true;
    // Le code ne sert qu'une fois : hors de l'adresse, un rechargement ne le renvoie pas
    window.history.replaceState(null, '', window.location.pathname);
    if (ret.error || !ret.code) {
      setStravaStatus({ error: ret.error === 'setup' ? 'setup' : 'refused' });
      return;
    }
    if (!/activity:read/.test(ret.scope)) {
      setStravaStatus({ error: 'scope' });
      return;
    }
    setStravaStatus({ busy: true, error: null, notice: 'linking' });
    callStrava({ action: 'exchange', code: ret.code, state: ret.state })
      .then(async (d) => {
        writeLastSync(null);
        // Gardé ici, et envoyé au cloud tout de suite, sans l'attente habituelle : cette page
        // ne dit qu'elle peut se fermer qu'une fois le cloud servi
        latest.current.setConn({ link: d.link, at: new Date().toISOString() });
        flushPendingWrites();
        for (let i = 0; i < 30 && !isSynced(STRAVA_KEY); i++) await sleep(1000);
        const notice = !isSynced(STRAVA_KEY) ? 'linkPending' : isInstalledApp() ? 'linked' : 'linkedClose';
        setStravaStatus({ busy: false, notice });
        run(true, d.link);
      })
      .catch((e) => setStravaStatus({ busy: false, notice: null, error: errorCode(e) }));
  }, [ret, run]);

  // Au lancement, au retour sur l'appli, sur demande
  const link = conn?.link ?? null;
  useEffect(() => {
    if (!link) return undefined;
    run(false);
    const onVisible = () => document.visibilityState === 'visible' && run(false);
    const onAsk = () => run(true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(SYNC_EVENT, onAsk);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(SYNC_EVENT, onAsk);
    };
  }, [link, run]);

  return null;
}
