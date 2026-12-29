import { useState } from 'react';
import { Check, ChevronDown, Play } from 'lucide-react';
import { WARMUP, sessionExercises, swimLines, termsOf, videoUrl } from '../../data/sportPlan';
import Figure from '../Renfo/Figure';
import { FIGURES } from './sportFigures';

// Une séance : la coche, le titre et le détail ; un tap ouvre l'explication
export function SessionRow({ item, onToggle }) {
  const [open, setOpen] = useState(false);
  const detail = item.kind === 'ult' ? [item.hours, item.advice].filter(Boolean).join(' · ') : item.detail;
  if (!item.checkable) {
    return (
      <p className="sp-rest">
        {item.title}
        {item.detail ? ` · ${item.detail}` : ''}
      </p>
    );
  }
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
            {item.bonus && <em className="sp-bonus">bonus</em>}
          </span>
          {detail && <span className="sp-item-detail">{detail}</span>}
        </button>
        <ChevronDown size={16} className={`sp-chevron${open ? ' open' : ''}`} aria-hidden="true" />
      </div>
      {open && <SessionDetails item={item} />}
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
