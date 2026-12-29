import { useState } from 'react';
import { Link2, RefreshCw } from 'lucide-react';
import {
  ERRORS,
  LOGIN_URL,
  NOTICES,
  callStrava,
  requestStravaSync,
  useStravaConnection,
  useStravaStatus,
  writeLastSync,
} from './stravaClient';

const time = (iso) => {
  const d = new Date(iso);
  const today = d.toDateString() === new Date().toDateString();
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return today ? `à ${hm}` : `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${hm}`;
};

// Le bouton de la rangée d'outils : brancher, ou relire Strava tout de suite
export function StravaTool() {
  const [conn] = useStravaConnection();
  const { busy } = useStravaStatus();
  if (!conn?.link) {
    return (
      <a className="sp-tool" href={LOGIN_URL}>
        <Link2 size={14} aria-hidden="true" /> Brancher Strava
      </a>
    );
  }
  return (
    <button type="button" className="sp-tool" onClick={requestStravaSync} disabled={busy} aria-label="Relire Strava maintenant">
      <RefreshCw size={14} aria-hidden="true" className={busy ? 'sp-spin' : undefined} /> Strava
    </button>
  );
}

// Une ligne sous les outils : ce que la dernière lecture a coché, ou ce qui bloque
export function StravaNotice() {
  const { error, notice, checked, busy } = useStravaStatus();
  if (error) return <p className="sp-hint sp-strava-error">{ERRORS[error]}</p>;
  if (notice) return <p className={`sp-hint${notice === 'linkPending' ? ' sp-strava-error' : ''}`}>{NOTICES[notice]}</p>;
  if (!busy && checked > 0) {
    return (
      <p className="sp-hint">
        Strava a coché {checked} séance{checked > 1 ? 's' : ''}.
      </p>
    );
  }
  return null;
}

// Le contenu du pli « Strava », une fois branché
export function StravaDetails() {
  const [conn, setConn] = useStravaConnection();
  const { at } = useStravaStatus();
  const [leaving, setLeaving] = useState(false);
  if (!conn?.link) return null;
  const disconnect = async () => {
    setLeaving(true);
    await callStrava({ action: 'disconnect', link: conn.link }).catch(() => {});
    setConn(null);
    writeLastSync(null);
    setLeaving(false);
  };
  return (
    <>
      <p>
        À chaque ouverture de l’appli, tes activités Strava cochent leur séance : course, vélo, natation, et le renfo
        enregistré en musculation. Une séance faite un ou deux jours avant ou après vient au jour de l’activité.
        L’ultimate se coche toujours dans la Semaine.
      </p>
      <p>Une séance décochée à la main le reste.</p>
      {at && <p className="sp-hint">Dernière lecture {time(at)}.</p>}
      <button type="button" className="sp-tool" onClick={disconnect} disabled={leaving}>
        Débrancher Strava
      </button>
    </>
  );
}
