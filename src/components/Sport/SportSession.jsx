import { useState } from 'react';
import { Check, ChevronDown, Play } from 'lucide-react';
import { WARMUP, sessionExercises, swimLines, termsOf, videoUrl } from '../../data/sportPlan';
import { parseDateKey, shiftDateKey } from '../../data/quests';
import { dateKey } from '../../data/today';
import { windowsText } from '../../data/sportWeather';
import Figure from '../Renfo/Figure';
import { FIGURES } from './sportFigures';

const LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const weekday = (key) => parseDateKey(key).toLocaleDateString('fr-FR', { weekday: 'long' });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dayWord = (key) => {
  const today = dateKey(new Date());
  return key === today ? 'aujourd’hui' : key === shiftDateKey(today, 1) ? 'demain' : weekday(key);
};

// Une séance : la coche, le titre (marqué clé ou bonus) et le détail ; un tap ouvre l'explication. Avec onMove
// et weekKeys (les 7 jours de sa semaine), une séance du programme change de jour ;
// arrange : la rangée des jours est affichée sans ouvrir la séance. hint (weatherHints) : pour
// une séance dehors sous la pluie, ses créneaux au sec du jour, ou un autre jour à prendre
// d'un geste.
export function SessionRow({ item, onToggle, weekKeys, onMove, arrange = false, hint = null }) {
  const [open, setOpen] = useState(false);
  const detail = item.kind === 'ult' ? [item.hours, item.advice].filter(Boolean).join(' · ') : item.detail;
  const movable = Boolean(onMove && weekKeys) && item.kind !== 'ult';
  if (!item.checkable) {
    return (
      <p className="sp-rest">
        {item.title}
        {item.detail ? ` · ${item.detail}` : ''}
      </p>
    );
  }
  const picker = movable && <DayPicker item={item} weekKeys={weekKeys} onMove={(k) => onMove(item, k)} />;
  return (
    <div className={`sp-item k-${item.kind}${item.done ? ' done' : ''}`}>
      <div className="sp-item-row">
        <button
          type="button"
          className="sp-check"
          aria-pressed={item.done}
          aria-label={`${item.done ? 'Décocher' : 'Cocher'} : ${item.title}`}
          onClick={onToggle}
        >
          {item.done && <Check size={15} strokeWidth={3} />}
        </button>
        <button type="button" className="sp-item-main" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="sp-item-title">
            {item.title}
            {item.level === 'key' && <em className="sp-bonus sp-key">clé</em>}
            {item.bonus && <em className="sp-bonus">bonus</em>}
            {item.movedFrom && <em className="sp-bonus sp-moved">prévue {weekday(item.movedFrom)}</em>}
            {item.strava && <em className="sp-bonus sp-strava">Strava</em>}
          </span>
          {detail && <span className="sp-item-detail">{detail}</span>}
        </button>
        <ChevronDown size={16} className={`sp-chevron${open ? ' open' : ''}`} aria-hidden="true" />
      </div>
      {hint && movable && !item.done && (
        <p className="sp-wx-hint">
          {hint.kind === 'move' ? (
            <>
              <span>
                {cap(dayWord(hint.from))} : {hint.reason}, sans créneau au sec assez long. {cap(dayWord(hint.to))},{' '}
                {windowsText(hint.windows)}.
              </span>
              <button type="button" onClick={() => onMove(item, hint.to)}>
                Passer à {dayWord(hint.to)}
              </button>
            </>
          ) : (
            <span>
              {cap(hint.reason)}. {cap(windowsText(hint.windows))}.
            </span>
          )}
        </p>
      )}
      {arrange && picker}
      {open && (
        <>
          {!arrange && picker}
          {item.kind === 'ult' && onMove && (
            <p className="sp-hint sp-details">L’ultimate vient de ton calendrier : il se déplace dans la Semaine.</p>
          )}
          <SessionDetails item={item} />
        </>
      )}
    </div>
  );
}

// La rangée L M M J V S D : le jour où la séance est faite, et un point sous le jour prévu
function DayPicker({ item, weekKeys, onMove }) {
  return (
    <div className="sp-move" role="group" aria-label={`Jour de la séance « ${item.title} »`}>
      <span className="sp-move-label">Jour</span>
      {weekKeys.map((k, i) => {
        const on = k === item.day;
        const planned = k === item.key;
        return (
          <button
            key={k}
            type="button"
            className={`${on ? 'on' : ''}${planned ? ' planned' : ''}`}
            aria-pressed={on}
            aria-label={`${weekday(k)}${planned ? ', le jour prévu' : ''}`}
            onClick={() => !on && onMove(k)}
          >
            {LETTERS[i]}
          </button>
        );
      })}
    </div>
  );
}

function SessionDetails({ item }) {
  if (item.kind === 'swim' && item.swim) {
    const sw = item.swim;
    return (
      <div className="sp-details">
        {sw.closed && <p className="sp-warn">{sw.closed}</p>}
        {sw.note && <p className="sp-hint">{sw.note}</p>}
        <ol className="sp-blocks">
          {swimLines(sw).map((b, i) => (
            <li key={i}>
              <strong>{[b.label, b.drill].filter(Boolean).join(' · ')}</strong>
              <small>
                {[b.note, b.rest].filter(Boolean).join(', ')}
                {b.note || b.rest ? '. ' : ''}
                {b.tip}
              </small>
            </li>
          ))}
        </ol>
      </div>
    );
  }
  if (item.kind === 'renfo' || item.kind === 'core') {
    return (
      <div className="sp-details">
        <ul className="sp-ex-list">
          {sessionExercises(item).map((ex) => (
            <ExerciseCard key={ex.id} ex={ex} doses={[ex.dose]} compact />
          ))}
        </ul>
      </div>
    );
  }
  if (item.kind === 'ult') {
    return (
      <div className="sp-details">
        <p className="sp-hint">L’échauffement, avant le premier sprint :</p>
        <ol className="sp-steps">
          {WARMUP.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ol>
      </div>
    );
  }
  const terms = termsOf(item);
  return (
    <div className="sp-details">
      {terms.length === 0 ? (
        <p className="sp-hint">Rien de plus à savoir : tout est dans le détail.</p>
      ) : (
        <dl className="sp-terms">
          {terms.map((t) => (
            <div key={t.id}>
              <dt>{t.name}</dt>
              <dd>{t.text}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export function ExerciseCard({ ex, doses, compact = false }) {
  return (
    <li className={`sp-ex${compact ? ' compact' : ''}`} id={compact ? undefined : `sp-ex-${ex.id}`}>
      <Figure fig={FIGURES[ex.id]} name={ex.name} />
      <div className="sp-ex-body">
        <h4 className="sp-ex-name">{ex.name}</h4>
        {doses.map((d) => (
          <span key={d} className="sp-dose">
            {d}
          </span>
        ))}
        <p className="sp-how">{ex.how}</p>
        <p className="sp-cue">{ex.cue}</p>
        {videoUrl(ex) && (
          <a className="sp-video" href={videoUrl(ex)} target="_blank" rel="noopener noreferrer">
            <Play size={14} aria-hidden="true" />
            Vidéo · {ex.video.by}
            {ex.video.en && ' (en anglais)'}
          </a>
        )}
      </div>
    </li>
  );
}
