import { useState } from 'react';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  LocateFixed,
  Search,
  Snowflake,
  Sun,
  Wind,
} from 'lucide-react';
import { DAY_FROM, DAY_TO, describeDay, skyOf } from '../../data/sportWeather';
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
  sun: Sun,
};

// Le temps d'un jour, en petit : l'icône, la max et la pluie s'il en tombe ; la phrase
// complète au survol et pour la lecture d'écran
export function WeatherChip({ w }) {
  if (!w) return null;
  const sky = skyOf(w);
  const Icon = ICONS[sky];
  const text = describeDay(w);
  return (
    <span className={`sp-wx wx-${sky}`} role="img" aria-label={`Météo : ${text}`} title={text}>
      <Icon size={14} aria-hidden="true" />
      {w.tmax}°{w.rain >= 0.5 && <small>{String(w.rain).replace('.', ',')} mm</small>}
    </span>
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
        Prévisions pour {place.by === 'gps' ? 'ta position' : place.name}
        {time ? `, lues à ${time}` : ''} (Open-Meteo, sur 8 jours). Une séance dehors est signalée quand il est prévu de
        l’orage, de la neige, plus de 3 mm de pluie ou des rafales à 60 km/h entre {DAY_FROM} h et {DAY_TO} h ; le jour
        proposé est libre de séance dehors.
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
