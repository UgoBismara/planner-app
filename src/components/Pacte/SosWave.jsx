import { useEffect, useRef, useState } from 'react';
import { Heart, Phone, ScrollText, Sparkle, Waves, X } from 'lucide-react';
import { PillarIcon } from './icons';
import { ALCOHOL_HELPLINE, surfedCount } from '../../data/pacte';

// « Surfer la vague » (urge surfing) : une envie monte, culmine puis retombe. On ne
// lutte pas, on l'observe en respirant, le temps qu'elle passe. La vague à l'écran
// suit cette courbe ; le cercle guide la respiration (4 s inspire, 6 s expire).

const W = 360;
const H = 210;
const smooth = (x) => x * x * (3 - 2 * x);
// Amplitude selon l'avancée : monte jusqu'à 30 %, puis redescend lentement
const envelope = (p) => (p < 0.3 ? 0.35 + 0.65 * smooth(p / 0.3) : 1 - 0.82 * smooth((p - 0.3) / 0.7));

const waveY = (x, amp, t, layer) => {
  const k = ((2 * Math.PI) / W) * (1.25 + layer * 0.35);
  const mid = H * (0.56 + layer * 0.07);
  return mid - amp * H * 0.3 * (0.72 * Math.sin(k * x - t * (1.1 + layer * 0.3) + layer * 1.7) + 0.28 * Math.sin(2.4 * k * x - t * 1.7 + layer));
};

const wavePath = (amp, t, layer) => {
  let d = '';
  for (let x = 0; x <= W; x += 6) d += `${x ? 'L' : 'M'}${x} ${waveY(x, amp, t, layer).toFixed(1)} `;
  return `${d}L${W} ${H} L0 ${H} Z`;
};

const intensityLabel = (n) => (n <= 3 ? 'légère' : n <= 6 ? 'forte' : n <= 8 ? 'très forte' : 'écrasante');
const fmtTime = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export default function SosWave({ pillars, why, plans, alternatives, urges, onFinish, onClose }) {
  const [phase, setPhase] = useState('start');
  const [pillarId, setPillarId] = useState(pillars[0]?.id ?? null);
  const [before, setBefore] = useState(6);
  const [after, setAfter] = useState(3);
  const [minutes, setMinutes] = useState(10);
  const [elapsed, setElapsed] = useState(0);
  const [outcome, setOutcome] = useState(null);

  const waveRefs = useRef([]);
  const surferRef = useRef(null);
  const breathRef = useRef(null);
  const breathTextRef = useRef(null);
  const timerRef = useRef(null);
  const stageRef = useRef(null);
  const elapsedRef = useRef(0);

  const pillar = pillars.find((p) => p.id === pillarId) ?? pillars[0];
  const isAlcohol = pillar?.preset === 'alcohol';
  const myPlans = plans.filter((p) => p.if && p.then && (!p.preset || p.preset === pillar?.preset));

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Animation de la vague, de la respiration et du minuteur, sans re-rendu React
  useEffect(() => {
    if (phase !== 'surf') return undefined;
    let raf;
    let wake = null;
    navigator.wakeLock?.request?.('screen').then((w) => {
      wake = w;
    }).catch(() => {});
    const total = minutes * 60 * 1000;
    const t0 = performance.now();
    const tick = (now) => {
      const el = now - t0;
      elapsedRef.current = el;
      const p = Math.min(1, el / total);
      const amp = envelope(p);
      const t = el / 1000;
      waveRefs.current.forEach((path, layer) => path?.setAttribute('d', wavePath(amp * (1 - layer * 0.22), t, layer)));
      if (surferRef.current) {
        const y = waveY(W * 0.5, amp, t, 0);
        surferRef.current.setAttribute('transform', `translate(${W * 0.5} ${y.toFixed(1)})`);
      }
      const cycle = el % 10000;
      const scale = cycle < 4000 ? 1 + 0.45 * smooth(cycle / 4000) : 1.45 - 0.45 * smooth((cycle - 4000) / 6000);
      if (breathRef.current) breathRef.current.style.transform = `scale(${scale.toFixed(3)})`;
      if (breathTextRef.current) breathTextRef.current.textContent = cycle < 4000 ? 'Inspire' : 'Expire';
      if (timerRef.current) timerRef.current.textContent = fmtTime(total - el);
      if (stageRef.current) {
        stageRef.current.textContent =
          p < 0.22 ? 'La vague monte. C’est normal, laisse-la venir.' : p < 0.4 ? 'Elle culmine. Tu n’as rien à faire, juste respirer.' : p < 0.85 ? 'Elle redescend déjà. Continue de respirer.' : 'Presque à plat. Tu l’as surfée.';
      }
      if (p >= 1) {
        setElapsed(el);
        setPhase('end');
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      wake?.release?.().catch?.(() => {});
    };
  }, [phase, minutes]);

  const stop = () => {
    setElapsed(elapsedRef.current);
    setPhase('end');
  };

  const finish = (result) => {
    setOutcome(result);
    onFinish({ pillarId: pillar.id, before, after, outcome: result, minutes: Math.max(1, Math.round(elapsed / 60000)) });
    setPhase('done');
  };

  const surfedSoFar = surfedCount(urges) + (outcome === 'surfed' ? 1 : 0);

  return (
    <div className={`pc-full sos phase-${phase}`} role="dialog" aria-modal="true" aria-label="Surfer la vague">
      <div className="pc-full-inner">
        <header className="pc-full-head">
          <span className="pc-eyebrow">
            <Waves size={14} /> Surfer la vague
          </span>
          <button type="button" className="pc-icon-btn ghost" onClick={onClose} aria-label="Fermer">
            <X size={20} />
          </button>
        </header>

        {phase === 'start' && (
          <div className="pc-step">
            <h2 className="pc-display">Une envie monte ?</h2>
            <p className="pc-soft-text">
              Une envie monte, culmine, puis retombe, en général en une vingtaine de minutes. Tu n’as pas à lutter : observe-la, respire, et laisse-la passer.
            </p>
            {pillars.length > 1 && (
              <div className="pc-choice-row">
                {pillars.map((p) => (
                  <button key={p.id} type="button" className={`pc-choice${p.id === pillar.id ? ' on' : ''}`} style={{ '--c': p.color }} onClick={() => setPillarId(p.id)}>
                    <PillarIcon preset={p.preset} size={15} /> {p.label}
                  </button>
                ))}
              </div>
            )}
            <label className="pc-label" htmlFor="pc-before">
              Intensité de l’envie : <strong>{before}/10</strong> · {intensityLabel(before)}
            </label>
            <input id="pc-before" type="range" min="1" max="10" value={before} onChange={(e) => setBefore(Number(e.target.value))} className="pc-range" />
            <p className="pc-label">Durée</p>
            <div className="pc-choice-row">
              {[5, 10, 15].map((m) => (
                <button key={m} type="button" className={`pc-choice${minutes === m ? ' on' : ''}`} onClick={() => setMinutes(m)}>
                  {m} min
                </button>
              ))}
            </div>
            <button
              type="button"
              className="pc-btn wave big"
              onClick={() => {
                setAfter(Math.max(1, before - 3));
                setPhase('surf');
              }}
            >
              <Waves size={18} /> Surfer la vague
            </button>
          </div>
        )}

        {phase === 'surf' && (
          <div className="pc-step pc-surf">
            <p className="pc-surf-stage" ref={stageRef}>
              La vague monte. C’est normal, laisse-la venir.
            </p>
            <div className="pc-wave-box">
              <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="pc-wave-a" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#5AC8FA" stopOpacity="0.9" />
                    <stop offset="1" stopColor="#0A84FF" stopOpacity="0.15" />
                  </linearGradient>
                  <linearGradient id="pc-wave-b" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#64D2FF" stopOpacity="0.55" />
                    <stop offset="1" stopColor="#5E5CE6" stopOpacity="0.1" />
                  </linearGradient>
                  <linearGradient id="pc-wave-c" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
                    <stop offset="1" stopColor="#64D2FF" stopOpacity="0.05" />
                  </linearGradient>
                </defs>
                {['c', 'b', 'a'].map((g, i) => (
                  <path
                    key={g}
                    ref={(el) => {
                      waveRefs.current[2 - i] = el;
                    }}
                    fill={`url(#pc-wave-${g})`}
                    d={wavePath(0.35, 0, 2 - i)}
                  />
                ))}
                <g ref={surferRef} transform={`translate(${W / 2} ${H / 2})`}>
                  <circle r="7" className="pc-surfer-glow" />
                  <circle r="4" className="pc-surfer" />
                </g>
              </svg>
            </div>
            <div className="pc-breath">
              <span className="pc-breath-ring" ref={breathRef} aria-hidden="true" />
              <span className="pc-breath-text" ref={breathTextRef}>
                Inspire
              </span>
            </div>
            <p className="pc-timer" ref={timerRef} aria-live="off">
              {fmtTime(minutes * 60000)}
            </p>

            <div className="pc-anchors">
              {why && (
                <div className="pc-anchor">
                  <span className="pc-anchor-kicker">
                    <Heart size={13} /> Ton pourquoi
                  </span>
                  <p className="pc-quote">« {why} »</p>
                </div>
              )}
              {myPlans.slice(0, 2).map((pl, i) => (
                <div key={i} className="pc-anchor">
                  <span className="pc-anchor-kicker">
                    <ScrollText size={13} /> Ton plan
                  </span>
                  <p>
                    <em>Si</em> {pl.if.charAt(0).toLowerCase() + pl.if.slice(1)}, <em>alors</em> {pl.then.charAt(0).toLowerCase() + pl.then.slice(1)}.
                  </p>
                </div>
              ))}
              {alternatives.length > 0 && (
                <div className="pc-anchor">
                  <span className="pc-anchor-kicker">
                    <Sparkle size={13} /> En attendant
                  </span>
                  <ul className="pc-alts">
                    {alternatives.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <button type="button" className="pc-btn wave big" onClick={stop}>
              La vague est passée
            </button>
          </div>
        )}

        {phase === 'end' && (
          <div className="pc-step">
            <h2 className="pc-display">Et maintenant ?</h2>
            <label className="pc-label" htmlFor="pc-after">
              Intensité de l’envie : <strong>{after}/10</strong> · {intensityLabel(after)}
            </label>
            <input id="pc-after" type="range" min="1" max="10" value={after} onChange={(e) => setAfter(Number(e.target.value))} className="pc-range" />
            <p className="pc-soft-text">Au départ : {before}/10.</p>
            <button type="button" className="pc-btn wave big" onClick={() => finish('surfed')}>
              <Waves size={18} /> Vague surfée
            </button>
            <button type="button" className="pc-link muted" onClick={() => finish('slip')}>
              J’ai craqué
            </button>
          </div>
        )}

        {phase === 'done' && (
          <div className="pc-step center">
            {outcome === 'surfed' ? (
              <>
                <div className="pc-done-badge wave">
                  <Waves size={34} />
                </div>
                <h2 className="pc-display">Vague surfée.</h2>
                <p className="pc-soft-text big">
                  De {before} à {after} sur 10. C’est ta {surfedSoFar === 1 ? '1re' : `${surfedSoFar}e`} vague domptée.
                </p>
                <p className="pc-soft-text">La prochaine sera un peu moins haute : chaque envie surfée sans céder affaiblit les suivantes.</p>
              </>
            ) : (
              <>
                <div className="pc-done-badge slip">
                  <Heart size={32} />
                </div>
                <h2 className="pc-display">Ce n’est pas grave.</h2>
                <p className="pc-soft-text big">L’écart est noté, sans procès. Tes jours tenus restent dans ta tapisserie.</p>
                <p className="pc-soft-text">La fissure se changera en or après 3 jours tenus. Ça commence demain matin.</p>
              </>
            )}
            <button type="button" className="pc-btn primary big" onClick={onClose}>
              Fermer
            </button>
          </div>
        )}

        {isAlcohol && phase !== 'done' && (
          <p className="pc-help">
            Envie d’en parler à quelqu’un ? {ALCOHOL_HELPLINE.label} :{' '}
            <a href={`tel:${ALCOHOL_HELPLINE.tel}`}>
              <Phone size={12} /> {ALCOHOL_HELPLINE.phone}
            </a>{' '}
            ({ALCOHOL_HELPLINE.hours}).
          </p>
        )}
      </div>
    </div>
  );
}
