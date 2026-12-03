import { useMemo, useState } from 'react';
import { PillarIcon } from './icons';
import {
  crackIndex,
  crackPath,
  monthGrid,
  monthStats,
  monthsBetween,
  monthTitle,
  REPAIR_DAYS,
} from '../../data/pacte';

// La tapisserie : chaque jour est une case tissée d'une rayure par pilier (pleine si
// tenu, à moitié remplie si en partie). Une journée parfaite est bordée d'or ; un
// écart fend la case, et la fissure devient d'or une fois réparée.

const WEEK = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

function Tile({ cell, small, onPick }) {
  if (!cell) return <span className="pc-tile empty" aria-hidden="true" />;
  if (cell.future || cell.before) {
    return (
      <span className={`pc-tile ${cell.future ? 'future' : 'before'}`} aria-hidden="true">
        {!small && <span className="pc-tile-num">{cell.day}</span>}
      </span>
    );
  }
  const cls = ['pc-tile', cell.perfect && 'perfect', cell.today && 'today', cell.crack && 'cracked'].filter(Boolean).join(' ');
  const content = (
    <>
      <span className="pc-stripes">
        {cell.stripes.map((s) => (
          <i key={s.id} className={s.state} style={{ '--c': s.color, '--p': s.progress }} />
        ))}
      </span>
      {cell.crack && (
        <svg className={`pc-crack${cell.crack.repaired ? ' gold' : ''}`} viewBox="0 0 40 40" preserveAspectRatio="none" aria-hidden="true">
          <path d={crackPath(cell.key)} />
        </svg>
      )}
      {!small && <span className="pc-tile-num">{cell.day}</span>}
    </>
  );
  if (small) return <span className={cls}>{content}</span>;
  const label = `${cell.day} : ${cell.perfect ? 'journée parfaite' : `${cell.stripes.filter((s) => s.state === 'met').length} piliers tenus`}${cell.crack ? (cell.crack.repaired ? ', fissure réparée' : ', fissure') : ''}`;
  return (
    <button type="button" className={cls} onClick={() => onPick(cell.key)} aria-label={label}>
      {content}
    </button>
  );
}

function Month({ state, monthKey, todayKey, cracks, small, onPick }) {
  const cells = monthGrid(state, monthKey, todayKey, cracks);
  return (
    <div className={`pc-month-grid${small ? ' small' : ''}`}>
      {!small && WEEK.map((d, i) => <span key={i} className="pc-weekday">{d}</span>)}
      {cells.map((c, i) => (
        <Tile key={c?.key ?? `e${i}`} cell={c} small={small} onPick={onPick} />
      ))}
    </div>
  );
}

export default function Tapestry({ state, todayKey, pillars, onPick }) {
  const cracks = useMemo(() => crackIndex(state, todayKey), [state, todayKey]);
  const months = monthsBetween(state.signedOn ?? todayKey, todayKey);
  const [shown, setShown] = useState(months[months.length - 1]);
  const current = months.includes(shown) ? shown : months[months.length - 1];
  const stats = monthStats(state, current, todayKey, cracks);
  const others = months.filter((m) => m !== current).reverse();

  return (
    <div className="pc-tapestry">
      <div className="pc-month-head">
        <h4>{monthTitle(current)}</h4>
        <span>
          {stats.perfect} journée{stats.perfect > 1 ? 's' : ''} d’or
          {stats.repaired ? ` · ${stats.repaired} fissure${stats.repaired > 1 ? 's' : ''} réparée${stats.repaired > 1 ? 's' : ''}` : ''}
        </span>
      </div>
      <Month state={state} monthKey={current} todayKey={todayKey} cracks={cracks} onPick={onPick} />

      <div className="pc-legend">
        {pillars.map((p) => (
          <span key={p.id} style={{ '--c': p.color }}>
            <i />
            <PillarIcon preset={p.preset} size={12} /> {p.label}
          </span>
        ))}
        <span className="gold">
          <i /> Fissure réparée après {REPAIR_DAYS} jours tenus
        </span>
      </div>

      {others.length > 0 && (
        <div className="pc-gallery">
          {others.map((m) => {
            const st = monthStats(state, m, todayKey, cracks);
            return (
              <button key={m} type="button" className="pc-gallery-item" onClick={() => setShown(m)}>
                <Month state={state} monthKey={m} todayKey={todayKey} cracks={cracks} small onPick={onPick} />
                <span className="pc-gallery-title">{monthTitle(m).split(' ')[0]}</span>
                <span className="pc-gallery-meta">✦ {st.perfect}</span>
              </button>
            );
          })}
          {current !== months[months.length - 1] && (
            <button type="button" className="pc-gallery-back" onClick={() => setShown(months[months.length - 1])}>
              Revenir à ce mois-ci
            </button>
          )}
        </div>
      )}
    </div>
  );
}
