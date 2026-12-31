import { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  LocateFixed,
  Moon,
  Search,
  Snowflake,
  Sun,
  Wind,
} from 'lucide-react';
import {
  GUST_MAX,
  SKY_LABELS,
  SLOT_FROM,
  SLOT_TO,
  describeDay,
  isFreeSlot,
  mm,
  skyOf,
  skyOfSlot,
  slotOk,
} from '../../data/sportWeather';
import { WEATHER_ERRORS, choosePlace, forgetPlace, locateMe, searchPlaces, useSportWeather } from './weatherClient';

const ICONS = {
  storm: CloudLightning,
  snow: Snowflake,
  rain: CloudRain,
  drizzle: CloudDrizzle,
  wind: Wind,
  fog: CloudFog,
  cloud: Cloud,
  partly: CloudSun,
  'partly-night': CloudMoon,
  sun: Sun,
  moon: Moon,
};

const decimal = (x) => String(x).replace('.', ',');

// Le temps d'un jour, en petit : l'icône, la max et la pluie s'il en tombe. Avec onToggle,
// c'est le bouton du détail heure par heure.
export function WeatherChip({ w, open = false, onToggle }) {
  if (!w) return null;
  const sky = skyOf(w);
  const Icon = ICONS[sky];
  const text = describeDay(w);
  const body = (
    <>
      <Icon size={14} aria-hidden="true" />
      {w.tmax}°{w.rain >= 0.5 && <small>{decimal(w.rain)} mm</small>}
    </>
  );
  if (!onToggle) {
    return (
      <span className={`sp-wx wx-${sky}`} role="img" aria-label={`Météo : ${text}`} title={text}>
        {body}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`sp-wx wx-${sky}${open ? ' open' : ''}`}
      aria-expanded={open}
      aria-label={`Météo : ${text}. ${open ? 'Fermer' : 'Voir'} le détail heure par heure`}
      title={text}
      onClick={onToggle}
    >
      {body}
    </button>
  );
}

// Le détail d'un jour, heure par heure de 6 h à 22 h : l'icône, la température et la pluie
// de l'heure. Les heures prises (taff, événements) et passées sont en grisé.
export function WeatherHours({ w, busy = [], nowMin = null }) {
  const list = useRef(null);
  // Aujourd'hui, la rangée s'ouvre sur l'heure en cours
  useEffect(() => {
    const el = list.current;
    const at = el?.querySelector('[data-now]');
    if (el && at) el.scrollLeft += at.getBoundingClientRect().left - el.getBoundingClientRect().left;
  }, []);
  if (!w?.slots?.length) return null;
  const nowSlot = nowMin === null ? null : w.slots.find((s) => (s.h + 1) * 60 > nowMin)?.h;
  const taken = w.slots.some((s) => !isFreeSlot(s, busy, null));
  const past = nowMin !== null && w.slots.some((s) => s.h * 60 < nowMin);
  return (
    <div className="sp-wx-detail">
      <ol ref={list} className="sp-wx-hours" aria-label={`Météo heure par heure, de ${SLOT_FROM} h à ${SLOT_TO} h`}>
        {w.slots.map((s) => {
          const sky = skyOfSlot(s);
          const Icon = ICONS[sky];
          const free = isFreeSlot(s, busy, nowMin);
          const label = [
            `${s.h} h`,
            SKY_LABELS[sky],
            `${Math.round(s.temp)} °C`,
            s.rain >= 0.1 ? mm(s.rain) : null,
            s.gust >= 40 ? `rafales à ${s.gust} km/h` : null,
            !free ? (s.h * 60 < (nowMin ?? -1) ? 'passée' : 'prise') : null,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <li
              key={s.h}
              className={`sp-wx-hour wx-${sky}${free ? '' : ' taken'}${slotOk(s) ? '' : ' wet'}`}
              aria-label={label}
              data-now={s.h === nowSlot ? '' : undefined}
            >
              <span className="sp-wx-h">{s.h} h</span>
              <Icon size={16} aria-hidden="true" />
              <span className="sp-wx-t">{Math.round(s.temp)}°</span>
              <small>{s.rain >= 0.1 ? decimal(s.rain) : s.gust >= GUST_MAX ? `${s.gust}` : ''}</small>
            </li>
          );
        })}
      </ol>
      {(taken || past) && (
        <p className="sp-wx-legend">
          En grisé : {[taken && 'le taff et tes événements', past && 'les heures passées'].filter(Boolean).join(', ')}.
        </p>
      )}
    </div>
  );
}

// Le bouton des outils de la semaine, tant qu'aucun lieu n'est choisi
export function WeatherTool({ open, onToggle }) {
  const { place } = useSportWeather();
  if (place) return null;
  return (
    <button type="button" className={`sp-tool${open ? ' on' : ''}`} aria-expanded={open} onClick={onToggle}>
      <CloudSun size={14} aria-hidden="true" /> Météo
    </button>
  );
}

// Choisir le lieu : la position de l'appareil, ou une ville
export function WeatherSetup({ onDone }) {
  const { busy, error } = useSportWeather();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null);
  const [searching, setSearching] = useState(false);
  const search = async (e) => {
    e.preventDefault();
    setSearching(true);
    setFound(await searchPlaces(query));
    setSearching(false);
  };
  return (
    <div className="sp-wx-setup">
      <p className="sp-hint">
        La météo de chaque jour, et quand une séance dehors tombe sous la pluie, l’orage ou un vent fort, un jour plus beau
        de la semaine où la passer. Le lieu reste sur cet appareil ; seul Open-Meteo le reçoit, pour la prévision.
      </p>
      <button
        type="button"
        className="sp-tool"
        disabled={busy}
        onClick={async () => {
          if (await locateMe()) onDone?.();
        }}
      >
        <LocateFixed size={14} aria-hidden="true" /> Ma position
      </button>
      <form className="sp-wx-search" onSubmit={search}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ou une ville"
          aria-label="Ville pour la météo"
        />
        <button type="submit" className="sp-tool" disabled={!query.trim() || searching} aria-label="Chercher la ville">
          <Search size={14} aria-hidden="true" />
        </button>
      </form>
      {found && found.length === 0 && !error && <p className="sp-hint">Aucune ville de ce nom.</p>}
      {found?.length > 0 && (
        <ul className="sp-wx-places">
          {found.map((p) => (
            <li key={`${p.lat},${p.lon}`}>
              <button
                type="button"
                onClick={async () => {
                  await choosePlace(p);
                  onDone?.();
                }}
              >
                <strong>{p.name}</strong>
                {p.detail && <small>{p.detail}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="sp-hint sp-strava-error">{WEATHER_ERRORS[error]}</p>}
    </div>
  );
}

// Le pli « Météo », une fois le lieu choisi
export function WeatherDetails() {
  const { place, at, error } = useSportWeather();
  const [change, setChange] = useState(false);
  if (!place) return null;
  const time = at ? new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <>
      <p>
        Prévisions heure par heure pour {place.by === 'gps' ? 'ta position' : place.name}
        {time ? `, lues à ${time}` : ''} (Open-Meteo, sur 8 jours). Touche la météo d’un jour pour son détail de {SLOT_FROM} h
        à {SLOT_TO} h.
      </p>
      <p>
        Une séance dehors regarde tes heures libres de la journée, sans le taff ni les événements de la Semaine. S’il y
        pleut (dès 0,2 mm dans l’heure), ou s’il y a de l’orage, de la neige ou des rafales à {GUST_MAX} km/h, l’appli
        donne les créneaux au sec assez longs pour la séance. S’il n’y en a pas, elle propose le jour le plus proche de la
        semaine qui en a un, sans autre séance dehors.
      </p>
      {error && !change && <p className="sp-hint sp-strava-error">{WEATHER_ERRORS[error]}</p>}
      {change ? (
        <WeatherSetup onDone={() => setChange(false)} />
      ) : (
        <div className="sp-wx-actions">
          <button type="button" className="sp-tool" onClick={() => setChange(true)}>
            Changer de lieu
          </button>
          <button type="button" className="sp-tool" onClick={forgetPlace}>
            Retirer la météo
          </button>
        </div>
      )}
    </>
  );
}
