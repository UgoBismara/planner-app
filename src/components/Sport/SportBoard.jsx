import { useState } from 'react';
import { ArrowLeftRight, ChevronDown, ChevronLeft, ChevronRight, Undo2 } from 'lucide-react';
import { dateKey } from '../../data/today';
import {
  AFTER_JUNE,
  CORE_LIST,
  EXERCISES,
  IMPORTANCE,
  ISCHIO_NOTE,
  ISCHIO_SIGNALS,
  LOW_ENERGY_WEEK,
  PACES,
  PACES_INTRO,
  PHASES,
  RACES,
  READING,
  RENFO_LIST,
  RENFO_SHORT_LIST,
  RULES,
  SWIM_DRILLS,
  TERMS,
  TRIP,
  WARMUP,
  WEEK_COUNT,
  WEEK_FRAME,
  nextRace,
  phaseOfWeek,
  weekIndexOf,
  weekInfo,
  weekStart,
} from '../../data/sportPlan';
import { parseDateKey, shiftDateKey } from '../../data/quests';
import { ExerciseCard, SessionRow } from './SportSession';
import { useSportWeek } from './useSport';
import { StravaDetails, StravaNotice, StravaTool } from './StravaPanel';
import { useStravaConnection } from './stravaClient';
import { WeatherChip, WeatherDetails, WeatherHours, WeatherSetup, WeatherTool } from './WeatherPanel';
import { useSportWeather } from './weatherClient';
import { weatherHints } from '../../data/sportWeather';
import './SportBoard.css';

const VIEWS = [
  { id: 'plan', label: 'Programme' },
  { id: 'exercises', label: 'Exercices' },
  { id: 'paces', label: 'Allures' },
];

const shortDate = (key) => parseDateKey(key).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const longDate = (key) => parseDateKey(key).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const weekdayName = (key) => {
  const s = parseDateKey(key).toLocaleDateString('fr-FR', { weekday: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const inDays = (n) => (n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : `dans ${n} jours`);
const TAGS = { r: 'course', t: 'tournoi', l: 'plus légère' };

// Onglet « Sport » : le programme de la saison jour par jour, chaque séance à cocher (les
// jours passés aussi), l'explication de chaque exercice et les allures.
export default function SportBoard() {
  const todayKey = dateKey(new Date());
  const current = Math.min(WEEK_COUNT - 1, Math.max(0, weekIndexOf(todayKey)));
  const [view, setView] = useState('plan');
  const [week, setWeek] = useState(current);
  const race = nextRace(todayKey);

  return (
    <div className="sp-board">
      <h2 className="sp-title">Sport</h2>
      <p className="sp-next">
        {race ? (
          <>
            Prochaine course : <strong>{race.name}</strong>, {longDate(race.date)}
            {race.time ? ` à ${race.time}` : ''}, {inDays(race.days)}.
          </>
        ) : (
          'Pas d’autre course prévue pour l’instant.'
        )}
      </p>

      <div className="sp-views" role="tablist" aria-label="Partie de l’onglet">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            className={`sp-view${view === v.id ? ' on' : ''}`}
            onClick={() => setView(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>

      {view === 'plan' && <PlanView week={week} current={current} todayKey={todayKey} onWeek={setWeek} />}
      {view === 'exercises' && <ExercisesView />}
      {view === 'paces' && <PacesView todayKey={todayKey} />}
    </div>
  );
}

function PlanView({ week, current, todayKey, onWeek }) {
  const monday = weekStart(week);
  const { days, weekKeys, toggle, move, resetMoves } = useSportWeek(monday);
  const [arrange, setArrange] = useState(false);
  const info = weekInfo(week);
  const phase = phaseOfWeek(week);
  const items = days.flatMap((d) => d.items).filter((i) => i.checkable);
  const done = items.filter((i) => i.done).length;
  const planned = items.filter((i) => !i.bonus || i.done).length;
  const movedIds = items.filter((i) => i.movedFrom).map((i) => i.id);
  const ended = todayKey > shiftDateKey(weekStart(WEEK_COUNT - 1), 6);
  const [strava] = useStravaConnection();
  const weather = useSportWeather();
  const [weatherSetup, setWeatherSetup] = useState(false);
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const hints = weatherHints(days, weather.days, { todayKey, nowMin });

  return (
    <>
      {ended && <p className="sp-note">Le programme est fini : le bloc du tri M et celui du 50 km restent à écrire.</p>}
      <div className="sp-weeknav">
        <button type="button" className="sp-nav-btn" onClick={() => onWeek(week - 1)} disabled={week === 0} aria-label="Semaine précédente">
          <ChevronLeft size={18} />
        </button>
        <div className="sp-week-label">
          <strong>
            Semaine {week + 1} · {shortDate(monday)} – {shortDate(shiftDateKey(monday, 6))}
          </strong>
          <small>
            {phase?.name}
            {info?.k ? ` · ${TAGS[info.k]}` : ''}
            {planned > 0 ? ` · ${done} sur ${planned} faite${done > 1 ? 's' : ''}` : ''}
          </small>
        </div>
        <button
          type="button"
          className="sp-nav-btn"
          onClick={() => onWeek(week + 1)}
          disabled={week === WEEK_COUNT - 1}
          aria-label="Semaine suivante"
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="sp-tools">
        {week !== current && (
          <button type="button" className="sp-tool link" onClick={() => onWeek(current)}>
            Revenir à cette semaine
          </button>
        )}
        <button
          type="button"
          className={`sp-tool${arrange ? ' on' : ''}`}
          aria-pressed={arrange}
          onClick={() => setArrange((a) => !a)}
        >
          <ArrowLeftRight size={14} aria-hidden="true" /> {arrange ? 'Fini' : 'Répartir la semaine'}
        </button>
        {movedIds.length > 0 && (
          <button type="button" className="sp-tool" onClick={() => resetMoves(movedIds)}>
            <Undo2 size={14} aria-hidden="true" /> Comme prévu
          </button>
        )}
        <StravaTool />
        <WeatherTool open={weatherSetup} onToggle={() => setWeatherSetup((o) => !o)} />
      </div>
      <StravaNotice />
      {weatherSetup && !weather.place && <WeatherSetup onDone={() => setWeatherSetup(false)} />}
      {arrange && (
        <p className="sp-hint sp-arrange-hint">
          Touche le jour où tu fais chaque séance ; le point marque le jour prévu. L’ultimate se déplace dans la Semaine.
        </p>
      )}
      {info?.n && <p className="sp-note">{info.n}</p>}

      <ol className="sp-days">
        {days.map((d) => (
          <SportDay
            key={d.key}
            day={d}
            todayKey={todayKey}
            nowMin={nowMin}
            weather={d.key >= todayKey ? weather.days[d.key] : null}
            hints={hints}
            weekKeys={weekKeys}
            onToggle={toggle}
            onMove={move}
            arrange={arrange}
          />
        ))}
      </ol>

      <Fold title="Les phases de la saison">
        <ol className="sp-phases">
          {PHASES.map((p) => (
            <li key={p.id} className={p.id === phase?.id ? 'on' : ''}>
              <strong>
                {p.name}
                <span>
                  {' '}
                  · {shortDate(weekStart(p.from - 1))} – {shortDate(shiftDateKey(weekStart(p.to - 1), 6))}
                  {p.id === phase?.id ? ' · cette semaine' : ''}
                </span>
              </strong>
              <small>{p.goal}</small>
            </li>
          ))}
        </ol>
      </Fold>
      <Fold title="La semaine type">
        <p>{WEEK_FRAME}</p>
        <p>{LOW_ENERGY_WEEK}</p>
      </Fold>
      <Fold title="L’importance des séances">
        <ul className="sp-rules">
          {IMPORTANCE.map((l) => (
            <li key={l.id}>
              <strong>{l.name}.</strong> {l.text}
            </li>
          ))}
        </ul>
      </Fold>
      <Fold title="Les règles du jeu">
        <ul className="sp-rules">
          {RULES.map((r) => (
            <li key={r.title}>
              <strong>{r.title}</strong> {r.text}
            </li>
          ))}
        </ul>
      </Fold>
      <Fold title="Le vélo trip">
        <div className="sp-after">
          <small>{TRIP.when}</small>
        </div>
        <ul className="sp-rules">
          {TRIP.tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Fold>
      <Fold title="Après le voyage : le triathlon M, puis le 50 km">
        {AFTER_JUNE.map((b) => (
          <div key={b.name} className="sp-after">
            <strong>{b.name}</strong>
            <small>{b.when}</small>
            <p>{b.text}</p>
          </div>
        ))}
      </Fold>
      {weather.place && (
        <Fold title="Météo">
          <WeatherDetails />
        </Fold>
      )}
      {strava?.link && (
        <Fold title="Strava">
          <StravaDetails />
        </Fold>
      )}
    </>
  );
}

// Un jour de la semaine : son nom, sa météo (un tap ouvre le détail heure par heure), ses séances
function SportDay({ day: d, todayKey, nowMin, weather, hints, weekKeys, onToggle, onMove, arrange }) {
  const [hours, setHours] = useState(false);
  const today = d.key === todayKey;
  return (
    <li className={`sp-day${today ? ' today' : ''}`}>
      <h3 className="sp-day-name">
        {weekdayName(d.key)} <span>{shortDate(d.key)}</span>
        {today && <em>aujourd’hui</em>}
        <WeatherChip w={weather} open={hours} onToggle={() => setHours((o) => !o)} />
      </h3>
      {hours && <WeatherHours w={weather} busy={d.busy} nowMin={today ? nowMin : null} />}
      {d.items.length === 0 ? (
        <p className="sp-rest">Repos</p>
      ) : (
        d.items.map((item) => (
          <SessionRow
            key={item.id}
            item={item}
            onToggle={() => onToggle(item)}
            weekKeys={weekKeys}
            onMove={onMove}
            arrange={arrange}
            hint={hints[item.id]}
          />
        ))
      )}
    </li>
  );
}

function Fold({ title, children }) {
  return (
    <details className="sp-fold">
      <summary>
        {title} <ChevronDown size={15} aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}

// Dosage de chaque exercice dans chaque séance : « Renfo : 3 × 6 »
const SESSIONS_OF_EXERCISES = [
  ['Renfo', RENFO_LIST],
  ['Version courte', RENFO_SHORT_LIST],
  ['Gainage et épaules', CORE_LIST],
];
const dosesOf = (id) =>
  SESSIONS_OF_EXERCISES.flatMap(([name, list]) => list.filter(([x]) => x === id).map(([, dose]) => `${name} : ${dose}`));

function ExercisesView() {
  return (
    <>
      <p className="sp-intro">
        <strong>Renfo ultimate</strong>, 30 min le vendredi : la force qui protège (ischios, adducteurs, chevilles) et
        qui rend explosif. <strong>Version courte</strong>, 15 min le mardi des semaines de tournoi ou de course.{' '}
        <strong>Gainage et épaules</strong>, 12 min le mardi. Le Nordic démarre doucement : 2 × 4 la 1re semaine, 2 × 5
        la 2e, 3 × 5 la 3e, puis 3 × 6 toute la saison.
      </p>
      <ul className="sp-ex-list">
        {Object.values(EXERCISES).map((ex) => (
          <ExerciseCard key={ex.id} ex={ex} doses={dosesOf(ex.id)} />
        ))}
      </ul>

      <details className="sp-fold">
        <summary>
          Avant l’ultimate : l’échauffement <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <ol className="sp-steps">
          {WARMUP.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ol>
      </details>

      <details className="sp-fold">
        <summary>
          Course et vélo : les mots des séances <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <dl className="sp-terms">
          <div>
            <dt>{READING.example}</dt>
            <dd>{READING.text}</dd>
          </div>
          {TERMS.map((t) => (
            <div key={t.id}>
              <dt>{t.name}</dt>
              <dd>{t.text}</dd>
            </div>
          ))}
        </dl>
      </details>

      <details className="sp-fold">
        <summary>
          Natation : les éducatifs <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <dl className="sp-terms">
          {SWIM_DRILLS.map((d) => (
            <div key={d.id}>
              <dt>{d.name}</dt>
              <dd>{d.tip}</dd>
            </div>
          ))}
        </dl>
      </details>

      <details className="sp-fold">
        <summary>
          Si l’ischio tire <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <p>{ISCHIO_NOTE}</p>
        <ul className="sp-steps">
          {ISCHIO_SIGNALS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </details>
    </>
  );
}

function PacesView({ todayKey }) {
  return (
    <>
      <p className="sp-intro">
        {PACES_INTRO} En minutes par kilomètre ; en côte, on court à l’effort : l’allure ne veut plus rien dire.
      </p>
      <ul className="sp-paces">
        {PACES.map((p) => (
          <li key={p.name}>
            <div className="sp-pace-text">
              <strong>{p.name}</strong>
              <small>{p.how}</small>
            </div>
            <div className="sp-pace-bar" aria-hidden="true">
              <div style={{ width: `${p.w}%` }} />
            </div>
            <span className="sp-pace-value">
              {p.pace} <small>/km</small>
            </span>
          </li>
        ))}
      </ul>

      <h3 className="sp-section">Les courses</h3>
      <ul className="sp-races">
        {RACES.map((r) => (
          <li key={r.date} className={r.date < todayKey ? 'past' : ''}>
            <span className="sp-race-date">{shortDate(r.date)}</span>
            <span>
              <strong>{r.name}</strong>
              {r.goal && <small>{r.goal}</small>}
            </span>
          </li>
        ))}
      </ul>
      <p className="sp-hint">Le vélo trip, le tri M et le 50 km : dans Programme, en bas.</p>
    </>
  );
}
