import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { dateKey } from '../../data/today';
import {
  CORE_LIST,
  EXERCISES,
  ISCHIO_SIGNALS,
  PACES,
  RACES,
  RENFO_LIST,
  RENFO_SHORT_LIST,
  SWIM_DRILLS,
  TERMS,
  WARMUP,
  WEEK_COUNT,
  nextRace,
  phaseOfWeek,
  weekIndexOf,
  weekInfo,
  weekStart,
} from '../../data/sportPlan';
import { parseDateKey, shiftDateKey } from '../../data/quests';
import { ExerciseCard, SessionRow } from './SportSession';
import { useSportWeek } from './useSport';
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
  const { days, toggle } = useSportWeek(monday);
  const info = weekInfo(week);
  const phase = phaseOfWeek(week);
  const items = days.flatMap((d) => d.items).filter((i) => i.checkable);
  const done = items.filter((i) => i.done).length;
  const planned = items.filter((i) => !i.bonus || i.done).length;
  const ended = todayKey > shiftDateKey(weekStart(WEEK_COUNT - 1), 6);

  return (
    <>
      {ended && <p className="sp-note">Le programme du printemps est fini : le bloc d’été arrive avec la date du 50 km.</p>}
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
      {week !== current && (
        <button type="button" className="sp-back" onClick={() => onWeek(current)}>
          Revenir à cette semaine
        </button>
      )}
      {info?.n && <p className="sp-note">{info.n}</p>}

      <ol className="sp-days">
        {days.map((d) => (
          <li key={d.key} className={`sp-day${d.key === todayKey ? ' today' : ''}`}>
            <h3 className="sp-day-name">
              {weekdayName(d.key)} <span>{shortDate(d.key)}</span>
              {d.key === todayKey && <em>aujourd’hui</em>}
            </h3>
            {d.items.length === 0 ? (
              <p className="sp-rest">Repos</p>
            ) : (
              d.items.map((item) => <SessionRow key={item.id} item={item} onToggle={() => toggle(item)} />)
            )}
          </li>
        ))}
      </ol>

      {phase && (
        <details className="sp-fold">
          <summary>
            Phase {phase.name} : le but <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <p>{phase.goal}</p>
        </details>
      )}
    </>
  );
}

// Dosage de chaque exercice dans chaque séance : « Renfo : 3 × 6 »
const SESSIONS_OF_EXERCISES = [
  ['Renfo', RENFO_LIST],
  ['Version courte', RENFO_SHORT_LIST],
  ['Gainage', CORE_LIST],
];
const dosesOf = (id) =>
  SESSIONS_OF_EXERCISES.flatMap(([name, list]) => list.filter(([x]) => x === id).map(([, dose]) => `${name} : ${dose}`));

function ExercisesView() {
  return (
    <>
      <p className="sp-intro">
        <strong>Renfo coureur</strong>, 25 min le vendredi. <strong>Version courte</strong>, 15 min le mardi des semaines
        de course ou de tournoi. <strong>Gainage</strong>, 10 min le mardi. Le Nordic monte de 2 × 4 à 3 × 6 en janvier :
        la séance du jour donne le bon dosage.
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
        Les allures des séances, en minutes par kilomètre. En côte, on court à l’effort : l’allure ne veut plus rien dire.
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
      <p className="sp-hint">Le trail de 50 km n’a pas encore de date : son bloc s’ajoutera quand elle sera choisie.</p>
    </>
  );
}
