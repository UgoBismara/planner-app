import { useId } from 'react';
import { FLOOR, arrowPath, bodySegments, figureTop } from './renfoFigures';
import './Figure.css';

// Le bonhomme d'un exercice (onglets Renfo et Sport) : départ en transparence, mouvement
// en flèches, zone qui travaille en rouge. fig : un dessin de renfoFigures.
export default function Figure({ fig, name }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const top = figureTop(fig);
  const marker = `renfo-ah-${uid}`;
  const body = (p, ghost) => {
    const segs = bodySegments(p);
    const line = (s, i) => (
      <line
        key={i}
        x1={s.a[0]}
        y1={s.a[1]}
        x2={s.b[0]}
        y2={s.b[1]}
        className={`rf-${s.kind}${s.hot && !ghost ? ' rf-hot' : ''}`}
      />
    );
    return (
      <g className={ghost ? 'rf-ghost' : undefined}>
        {segs.slice(0, 6).map(line)}
        <circle cx={p.hd[0]} cy={p.hd[1]} r="9" className="rf-head" />
        {segs.slice(6).map((s, i) => line(s, i + 6))}
      </g>
    );
  };
  return (
    <svg className="renfo-figure" viewBox={`0 ${top} 260 ${150 - top}`} role="img" aria-label={`Dessin : ${name}`}>
      <defs>
        <marker id={marker} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" className="rf-arrowhead" />
        </marker>
      </defs>
      <line x1="8" y1={FLOOR} x2="252" y2={FLOOR} className="rf-floor" />
      {(fig.props ?? []).map((pr, i) =>
        pr.type === 'rect' ? (
          <rect key={i} x={pr.x} y={pr.y} width={pr.w} height={pr.h} rx="6" className="rf-prop" />
        ) : pr.type === 'path' ? (
          <path key={i} d={pr.d} className="rf-prop-line" />
        ) : (
          <ellipse key={i} cx={pr.cx} cy={pr.cy} rx="9" ry="3.5" className="rf-sock" />
        ),
      )}
      {fig.g && body(fig.g, true)}
      {body(fig.p, false)}
      {(fig.ar ?? []).map((a, i) => {
        const { d, both } = arrowPath(a);
        return (
          <path
            key={i}
            d={d}
            className="rf-arrow"
            markerEnd={`url(#${marker})`}
            markerStart={both ? `url(#${marker})` : undefined}
          />
        );
      })}
    </svg>
  );
}
