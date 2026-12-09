// Notifications du téléphone (Web Push) pour l'onglet Aujourd'hui.
//
// GET  (appelé toutes les 5 min par cron-job.org, avec Authorization: Bearer
//      CRON_SECRET) : regarde l'heure à Paris et envoie ce qui est dû : rappel du
//      matin, rappel du soir, et « dans 15 min » pour les événements de la Semaine.
//      Seule l'heure de Paris compte, le changement d'heure est donc sans effet.
// POST { test: true, endpoint } : notification d'essai, seulement vers un appareil
//      déjà abonné.
//
// Les données sont lues et écrites dans Firestore par son API REST, avec la même clé
// web que l'appli (pas de compte de service). Secrets Vercel : VAPID_PRIVATE_KEY,
// et CRON_SECRET (Vercel l'envoie aux tâches planifiées, il protège le GET).
import webpush from 'web-push';
import { TODAY_KEY } from '../src/data/today.js';
import { PUSH_KEY, PUSH_LOG_KEY, parisNow, dueNotifications, recordSent } from '../src/data/pushPlan.js';
import { parisClock, plannerWeekKey, eventsOn, dueEventReminders } from '../src/data/eventReminders.js';
import { PACTE_KEY, normalizePacte, duePacteNotifications } from '../src/data/pacte.js';

const PROJECT = 'planner-app-83b8b';
const API_KEY = 'AIzaSyAXdi1h53I67xY4EZ0oHKtI6wtmoXR6hM8';
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || 'BL_A9qBVLAiqyk5vMO6xca_09ck41bxrBmxD0ubfXG96v4diuIWOruSQ9ayAQ1KpGAWMd_Lm4j67S3nb2jNyJbE';

const docUrl = (key) =>
  `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/planner/${key}?key=${API_KEY}`;

async function readDoc(key, fallback) {
  const res = await fetch(docUrl(key));
  if (res.status === 404) return fallback;
  if (!res.ok) throw new Error(`Firestore ${key} : ${res.status}`);
  const json = await res.json();
  try {
    return JSON.parse(json.fields?.v?.stringValue ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

// Modifie un document comme l'appli : relu juste avant, écrit avec le numéro de version
// suivant (exigé par les règles Firestore), et seulement si personne n'a écrit depuis la
// lecture. Sinon on relit et on recommence.
async function updateDoc(key, update, fallback) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(docUrl(key));
    let current = fallback;
    let rev = 0;
    let updateTime = null;
    if (res.status !== 404) {
      if (!res.ok) throw new Error(`Firestore ${key} : ${res.status}`);
      const json = await res.json();
      updateTime = json.updateTime;
      rev = Number(json.fields?.rev?.integerValue ?? 0) || 0;
      try {
        current = JSON.parse(json.fields?.v?.stringValue ?? 'null') ?? fallback;
      } catch {
        current = fallback;
      }
    }
    const value = update(current);
    const precondition = updateTime
      ? `currentDocument.updateTime=${encodeURIComponent(updateTime)}`
      : 'currentDocument.exists=false';
    const write = await fetch(`${docUrl(key)}&${precondition}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          v: { stringValue: JSON.stringify(value) },
          rev: { integerValue: String(rev + 1) },
          at: { stringValue: new Date().toISOString() },
          by: { stringValue: 'serveur' },
        },
      }),
    });
    if (write.ok) return value;
    // Écrit ailleurs entre la lecture et l'écriture : on recommence
    if (![400, 409, 412].includes(write.status)) throw new Error(`Firestore ${key} (écriture) : ${write.status}`);
  }
  throw new Error(`Firestore ${key} : modifié ailleurs pendant l'écriture`);
}

// Envoie à chaque abonnement ; renvoie ceux qui n'existent plus (appli désinstallée…)
async function sendAll(subs, payload) {
  const gone = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 3600 });
        sent += 1;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) gone.push(sub.endpoint);
        else console.error('push', err.statusCode, err.body);
      }
    }),
  );
  return { sent, gone };
}

export default async function handler(req, res) {
  if (!process.env.VAPID_PRIVATE_KEY) {
    return res.status(500).send('VAPID_PRIVATE_KEY manquante sur Vercel');
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || `https://${req.headers.host}`,
    VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );

  try {
    const subs = await readDoc(PUSH_KEY, []);

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {};
      const target = subs.filter((s) => s.endpoint === body.endpoint);
      if (!body.test || !target.length) return res.status(404).send('Appareil non abonné');
      const { sent } = await sendAll(target, {
        kind: 'test',
        title: 'Notifications activées',
        body: 'Tu recevras ici le rappel du matin et celui du soir.',
      });
      return res.status(200).json({ sent });
    }

    if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
      return res.status(401).send('Non autorisé');
    }

    const now = parisNow();
    const clock = parisClock();
    const [state, log, weekData, recurring, exceptions, overrides, pacteRaw] = await Promise.all([
      readDoc(TODAY_KEY, null),
      readDoc(PUSH_LOG_KEY, {}),
      readDoc(plannerWeekKey(clock.date), []),
      readDoc('planner_recurring', []),
      readDoc('planner_recurring_exceptions', []),
      readDoc('planner_recurring_overrides', {}),
      readDoc(PACTE_KEY, null),
    ]);
    const due = dueNotifications(state, now, log);
    // Rappels d'événements : réglables dans l'onglet Aujourd'hui (actifs par défaut, 15 min)
    const settings = state?.settings ?? {};
    if (settings.eventReminders !== false) {
      const events = eventsOn(clock.date, clock.isoDay, { weekData, recurring, exceptions, overrides });
      due.push(...dueEventReminders(events, clock.minutes, Number(settings.eventLead) || 15, log[now.key] ?? []));
    }
    // Pacte : sceller la journée le soir
    const pacte = normalizePacte(pacteRaw);
    if (pacte.signedOn) due.push(...duePacteNotifications(pacte, now, log[now.key] ?? []));
    if (!due.length || !subs.length) return res.status(200).json({ now, due: [] });

    // Journal d'abord : une tâche qui tournerait deux fois dans l'heure n'envoie pas deux fois
    await updateDoc(PUSH_LOG_KEY, (latest) => recordSent(latest, now.key, due.map((d) => d.kind)), {});
    const gone = new Set();
    let sent = 0;
    for (const n of due) {
      const r = await sendAll(subs, n);
      sent += r.sent;
      r.gone.forEach((e) => gone.add(e));
    }
    if (gone.size)
      await updateDoc(PUSH_KEY, (latest) => (Array.isArray(latest) ? latest : []).filter((s) => !gone.has(s.endpoint)), []);
    return res.status(200).json({ now, due: due.map((d) => d.kind), sent, removed: gone.size });
  } catch (err) {
    console.error(err);
    return res.status(500).send(String(err.message || err));
  }
}
