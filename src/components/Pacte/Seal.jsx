import { useId } from 'react';

// Le sceau du jour : un arc par pilier, qui s'allume dans sa couleur une fois tenu.
// Scellé (journée parfaite et rituel fait), il prend un anneau d'or gravé.

const polar = (c, r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [c + r * Math.cos(a), c + r * Math.sin(a)];
};

const arcPath = (c, r, start, end) => {
  const [x1, y1] = polar(c, r, start);
  const [x2, y2] = polar(c, r, end);
  const large = end - start > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

export default function Seal({ states, size = 236, sealed = false, engraving = '', onClick, label, children }) {
  const uid = useId().replace(/:/g, '');
  const c = size / 2;
  const r = c - 24;
  const n = Math.max(1, states.length);
  const gap = states.length > 1 ? 13 : 0.01;
  const span = 360 / n;
  const ringR = c - 7;
  const textPath = `M ${c} ${c - ringR} A ${ringR} ${ringR} 0 1 1 ${c - 0.01} ${c - ringR}`;

  return (
    <button type="button" className={`pc-seal${sealed ? ' sealed' : ''}`} style={{ width: size, height: size }} onClick={onClick} aria-label={label}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <defs>
          <filter id={`glow${uid}`} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4.5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id={`gold${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FFE7A8" />
            <stop offset="0.5" stopColor="#E9B44C" />
            <stop offset="1" stopColor="#B07F24" />
          </linearGradient>
          <path id={`ring${uid}`} d={textPath} />
        </defs>

        <g className="pc-seal-ring">
          <circle cx={c} cy={c} r={ringR} className="pc-seal-ring-line" stroke={sealed ? `url(#gold${uid})` : undefined} />
          {sealed && engraving && (
            <text className="pc-seal-engraving">
              <textPath href={`#ring${uid}`} textLength={Math.round(2 * Math.PI * ringR - 8)} lengthAdjust="spacing">
                {engraving}
              </textPath>
            </text>
          )}
        </g>

        {states.map((s, i) => {
          const start = i * span + gap / 2;
          const end = (i + 1) * span - gap / 2;
          const d = arcPath(c, r, start, end);
          const len = (((end - start) * Math.PI) / 180) * r;
          const shown = s.state === 'pending' && s.pillar.kind === 'avoid' ? 1 : s.state === 'met' ? 1 : s.progress;
          return (
            <g key={s.pillar.id} style={{ '--c': s.pillar.color }}>
              <path d={d} className="pc-arc-track" />
              <path
                d={d}
                className={`pc-arc ${s.state}${s.pillar.kind === 'avoid' ? ' avoid' : ''}`}
                strokeDasharray={len}
                strokeDashoffset={len * (1 - Math.max(0, Math.min(1, shown || 0)))}
                filter={s.state === 'met' ? `url(#glow${uid})` : undefined}
              />
            </g>
          );
        })}
      </svg>
      <span className="pc-seal-center">{children}</span>
    </button>
  );
}
