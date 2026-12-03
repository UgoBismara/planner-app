import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Mail, Sparkles, X } from 'lucide-react';
import { PillarIcon, TrophyIcon } from './icons';
import { PillarAnswer, MoodPicker } from './Sheets';
import { longDate, plural } from './format';

// Le rituel du soir : répondre pour chaque pilier, noter sa météo, puis sceller.
// Le sceau est d'or (journée parfaite), d'argent (tenue en partie) ou fendu (écart).

function Stamp({ kind, center, engraving }) {
  const size = 210;
  const c = size / 2;
  const r = c - 10;
  const sparks = Array.from({ length: 12 }, (_, i) => i);
  return (
    <div className={`pc-stamp ${kind}`}>
      <span className="pc-stamp-ripple" aria-hidden="true" />
      <span className="pc-stamp-ripple two" aria-hidden="true" />
      {kind !== 'slip' &&
        sparks.map((i) => <i key={i} className="pc-spark" style={{ '--a': `${i * 30 + (i % 2) * 12}deg`, '--d': `${70 + (i % 3) * 22}px` }} aria-hidden="true" />)}
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <defs>
          <radialGradient id="pc-stamp-gold" cx="35%" cy="30%" r="80%">
            <stop offset="0" stopColor="#FFF1C4" />
            <stop offset="0.45" stopColor="#E9B44C" />
            <stop offset="1" stopColor="#8E6418" />
          </radialGradient>
          <radialGradient id="pc-stamp-silver" cx="35%" cy="30%" r="80%">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="0.5" stopColor="#B9BDC7" />
            <stop offset="1" stopColor="#5F6470" />
          </radialGradient>
          <radialGradient id="pc-stamp-slip" cx="35%" cy="30%" r="80%">
            <stop offset="0" stopColor="#8A8F9C" />
            <stop offset="1" stopColor="#3A3D45" />
          </radialGradient>
          <path id="pc-stamp-path" d={`M ${c} ${c - r + 14} A ${r - 14} ${r - 14} 0 1 1 ${c - 0.01} ${c - r + 14}`} />
        </defs>
        <circle cx={c} cy={c} r={r} className="pc-stamp-disc" fill={`url(#pc-stamp-${kind === 'perfect' ? 'gold' : kind === 'slip' ? 'slip' : 'silver'})`} />
        <circle cx={c} cy={c} r={r - 28} className="pc-stamp-inner" />
        <text className="pc-stamp-text">
          <textPath href="#pc-stamp-path" textLength={Math.round(2 * Math.PI * (r - 14) - 6)} lengthAdjust="spacing">
            {engraving}
          </textPath>
        </text>
        {kind === 'slip' && (
          <path d={`M ${c - 18} ${c - r} L ${c + 6} ${c - 40} L ${c - 10} ${c - 4} L ${c + 14} ${c + 30} L ${c - 4} ${c + r}`} className="pc-stamp-crack" />
        )}
      </svg>
      <span className="pc-stamp-center">{center}</span>
    </div>
  );
}

export default function Ritual({ dayKey, pillars, day, implicitIds, onSeal, onClose, onWriteCapsule }) {
  const [step, setStep] = useState('answers');
  const [draft, setDraft] = useState(() => {
    const v = { ...(day?.v ?? {}) };
    // Un pilier « zéro » sans écart est proposé comme tenu : il suffit de valider
    pillars.forEach((p) => {
      if (p.kind === 'avoid' && v[p.id] === undefined) v[p.id] = 'ok';
    });
    return v;
  });
  const [mood, setMood] = useState(day?.mood ?? null);
  const [win, setWin] = useState(day?.win ?? '');
  const [result, setResult] = useState(null);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const engraving = useMemo(() => {
    const d = longDate(dayKey).toUpperCase();
    return `LE PACTE · ${d} · PAROLE TENUE ·`;
  }, [dayKey]);

  const setValue = (id, value) =>
    setDraft((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return next;
    });

  const seal = () => {
    setResult(onSeal({ values: draft, mood, win: win.trim() }));
    setStep('seal');
  };

  return (
    <div className="pc-full ritual" role="dialog" aria-modal="true" aria-label="Sceller la journée">
      <div className="pc-full-inner">
        <header className="pc-full-head">
          <span className="pc-eyebrow">Rituel du soir · {longDate(dayKey)}</span>
          <button type="button" className="pc-icon-btn ghost" onClick={onClose} aria-label="Fermer">
            <X size={20} />
          </button>
        </header>

        {step === 'answers' && (
          <div className="pc-step" key="answers">
            <h2 className="pc-display">Comment s’est passée ta journée ?</h2>
            <div className="pc-answers">
              {pillars.map((p) => (
                <div key={p.id} className="pc-answer-card" style={{ '--c': p.color }}>
                  <span className="pc-answer-q">
                    <span className="pc-answer-icon">
                      <PillarIcon preset={p.preset} size={17} />
                    </span>
                    {p.question ?? p.label}
                  </span>
                  <PillarAnswer pillar={p} value={draft[p.id]} implicit={implicitIds.includes(p.id)} onChange={(v) => setValue(p.id, v)} />
                </div>
              ))}
            </div>
            <button type="button" className="pc-btn primary big" onClick={() => setStep('mood')}>
              Continuer <ArrowRight size={17} />
            </button>
          </div>
        )}

        {step === 'mood' && (
          <div className="pc-step" key="mood">
            <h2 className="pc-display">Ta météo intérieure</h2>
            <MoodPicker value={mood} onChange={setMood} />
            <label className="pc-label" htmlFor="pc-win">
              Une victoire, même petite
            </label>
            <input
              id="pc-win"
              className="pc-input"
              value={win}
              onChange={(e) => setWin(e.target.value)}
              placeholder="Ex. refusé une bière à l’afterwork"
              maxLength={140}
            />
            <div className="pc-step-actions">
              <button type="button" className="pc-btn ghost" onClick={() => setStep('answers')}>
                Retour
              </button>
              <button type="button" className="pc-btn gold big" onClick={seal}>
                <Sparkles size={17} /> Sceller la journée
              </button>
            </div>
          </div>
        )}

        {step === 'seal' && result && (
          <div className="pc-step pc-seal-step" key="seal">
            <Stamp
              kind={result.kind}
              engraving={result.kind === 'slip' ? `LE PACTE · ${longDate(dayKey).toUpperCase()} · À RÉPARER ·` : engraving}
              center={
                result.kind === 'perfect' ? (
                  <>
                    <span className="pc-stamp-big">✦</span>
                    <span className="pc-stamp-cap">Scellée</span>
                  </>
                ) : (
                  <>
                    <span className="pc-stamp-big">
                      {result.met}/{result.total}
                    </span>
                    <span className="pc-stamp-cap">{result.kind === 'slip' ? 'Fissure' : 'Tenue'}</span>
                  </>
                )
              }
            />
            <p className="pc-seal-line">{result.line}</p>
            <div className="pc-chips">
              {result.chips.map((c) => (
                <span key={c} className="pc-chip">
                  {c}
                </span>
              ))}
            </div>

            {result.milestone && (
              <div className="pc-unlock body">
                <span className="pc-unlock-kicker">Ton corps · {result.milestone.title}</span>
                <p>{result.milestone.text}</p>
              </div>
            )}
            {result.unlocked.map((a) => (
              <div key={a.id} className="pc-unlock trophy">
                <span className="pc-trophy-badge on">
                  <TrophyIcon id={a.id} size={18} />
                </span>
                <span>
                  <span className="pc-unlock-kicker">Trophée débloqué</span>
                  <strong>{a.title}</strong>
                  <small>{a.description}</small>
                </span>
              </div>
            ))}
            {result.tomorrowRisks.length > 0 && (
              <div className="pc-unlock risk">
                <span className="pc-unlock-kicker">Demain</span>
                <p>
                  {result.tomorrowRisks.map((r) => `${r.label}${r.time ? ` à ${r.time}` : ''}`).join(', ')} : relis ton plan avant d’y aller.
                </p>
              </div>
            )}
            {result.offerCapsule && (
              <button type="button" className="pc-unlock capsule" onClick={onWriteCapsule}>
                <Mail size={18} />
                <span>
                  <strong>Écris au toi de dans 30 jours</strong>
                  <small>Une lettre scellée, qui s’ouvrira toute seule le moment venu.</small>
                </span>
              </button>
            )}
            <button type="button" className="pc-btn primary big" onClick={onClose}>
              {result.kind === 'slip' ? 'Demain, on répare' : 'Bonne nuit'}
            </button>
            <p className="pc-soft-text small center">{plural(result.closedStreak, 'soir scellé', 'soirs scellés')} d’affilée</p>
          </div>
        )}
      </div>
    </div>
  );
}
