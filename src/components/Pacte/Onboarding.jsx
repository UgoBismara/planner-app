import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Eraser, Minus, Plus, Sparkles, Trash2 } from 'lucide-react';
import { PillarIcon } from './icons';
import {
  PRESETS,
  DEFAULT_PRESETS,
  DEFAULT_PLANS,
  MAX_PILLARS,
  WHY_SUGGESTIONS,
  ALCOHOL_HELPLINE,
  addDays,
} from '../../data/pacte';
import { longDate } from './format';

// ── Signature au doigt ───────────────────────────────────────────
export const SIGN_W = 320;
export const SIGN_H = 130;

const strokesToPath = (strokes) =>
  strokes
    .map((pts) => {
      if (!pts.length) return '';
      const f = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
      if (pts.length < 3) return `M${f(pts[0])} L${f(pts[pts.length - 1])}`;
      let d = `M${f(pts[0])}`;
      for (let i = 1; i < pts.length - 1; i += 1) {
        const mid = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
        d += ` Q${f(pts[i])} ${f(mid)}`;
      }
      return `${d} L${f(pts[pts.length - 1])}`;
    })
    .join(' ');

export function SignaturePad({ onChange }) {
  const canvasRef = useRef(null);
  const strokes = useRef([]);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  const redraw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.scale(width / SIGN_W, height / SIGN_H);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#F3D9A0';
    ctx.stroke(new Path2D(strokesToPath(strokes.current) || 'M0 0'));
    ctx.restore();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      redraw();
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const pos = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SIGN_W, ((e.clientY - r.top) / r.height) * SIGN_H];
  };

  const down = (e) => {
    e.preventDefault();
    canvasRef.current.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    strokes.current.push([pos(e)]);
    redraw();
  };
  const move = (e) => {
    if (!drawing.current) return;
    const pts = strokes.current[strokes.current.length - 1];
    const p = pos(e);
    const last = pts[pts.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.6) return;
    pts.push(p);
    redraw();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    // Une signature reste légère : au-delà, on espace les points
    const total = strokes.current.reduce((n, s) => n + s.length, 0);
    if (total > 700) strokes.current = strokes.current.map((s) => s.filter((_, i) => i % 2 === 0 || i === s.length - 1));
    setEmpty(false);
    onChange(strokesToPath(strokes.current));
  };
  const clear = () => {
    strokes.current = [];
    setEmpty(true);
    redraw();
    onChange(null);
  };

  return (
    <div className="pc-sign">
      <canvas
        ref={canvasRef}
        className="pc-sign-canvas"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={up}
        aria-label="Zone de signature"
      />
      <span className="pc-sign-line" aria-hidden="true" />
      {empty && <span className="pc-sign-hint">Signe ici, avec ton doigt</span>}
      {!empty && (
        <button type="button" className="pc-sign-clear" onClick={clear}>
          <Eraser size={14} /> Effacer
        </button>
      )}
    </div>
  );
}

export function SignatureView({ path, className = '' }) {
  if (!path) return null;
  return (
    <svg className={`pc-signature ${className}`} viewBox={`0 0 ${SIGN_W} ${SIGN_H}`} aria-label="Ta signature">
      <path d={path} />
    </svg>
  );
}

// ── Écrire et signer son pacte ───────────────────────────────────
const lc = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

export default function Onboarding({ todayKey, onSign }) {
  const [step, setStep] = useState('intro');
  const [chosen, setChosen] = useState(() =>
    DEFAULT_PRESETS.map((id) => {
      const p = PRESETS.find((x) => x.preset === id);
      return { preset: id, label: p.label, minimum: p.minimum };
    }),
  );
  const [since, setSince] = useState('today');
  const [sinceDate, setSinceDate] = useState(addDays(todayKey, -3));
  const [drinks, setDrinks] = useState(6);
  const [why, setWhy] = useState('');
  const [plans, setPlans] = useState(() => DEFAULT_PLANS.filter((p) => DEFAULT_PRESETS.includes(p.preset)).map((p) => ({ ...p })));
  const [signature, setSignature] = useState(null);
  const [sealing, setSealing] = useState(false);

  const hasAlcohol = chosen.some((c) => c.preset === 'alcohol');
  const steps = ['pillars', ...(hasAlcohol ? ['alcohol'] : []), 'why', 'plans', 'sign'];
  const index = steps.indexOf(step);
  const go = (delta) => setStep(steps[Math.max(0, Math.min(steps.length - 1, index + delta))]);

  const toggle = (preset) => {
    if (chosen.some((c) => c.preset === preset)) {
      setChosen((prev) => prev.filter((c) => c.preset !== preset));
      setPlans((pl) => pl.filter((x) => x.preset !== preset));
      return;
    }
    if (chosen.length >= MAX_PILLARS) return;
    const p = PRESETS.find((x) => x.preset === preset);
    setChosen((prev) => [...prev, { preset, label: preset === 'custom' ? '' : p.label, minimum: p.minimum }]);
    setPlans((pl) => [...pl, ...DEFAULT_PLANS.filter((x) => x.preset === preset && !pl.some((y) => y.if === x.if))]);
  };

  const patchChosen = (preset, patch) => setChosen((prev) => prev.map((c) => (c.preset === preset ? { ...c, ...patch } : c)));

  const alcoholSince = since === 'today' ? todayKey : since === 'yesterday' ? addDays(todayKey, -1) : sinceDate;

  const sign = () => {
    setSealing(true);
    setTimeout(() => {
      onSign({
        pillars: chosen.map((c) => ({ ...c, label: c.label.trim() || PRESETS.find((p) => p.preset === c.preset).label })),
        alcoholSince: alcoholSince > todayKey ? todayKey : alcoholSince,
        drinksPerWeek: drinks,
        why: why.trim(),
        plans: plans.filter((p) => p.if.trim() && p.then.trim()),
        signature,
      });
    }, 1500);
  };

  if (step === 'intro') {
    return (
      <div className="pc-onboard intro">
        <div className="pc-intro-rings" aria-hidden="true">
          {['#BF5AF2', '#30D158', '#FF7043', '#7D7AFF'].map((c, i) => (
            <span key={c} style={{ '--c': c, '--i': i }} />
          ))}
          <b>✦</b>
        </div>
        <p className="pc-eyebrow">Nouveau</p>
        <h1 className="pc-hero-title">Le Pacte</h1>
        <p className="pc-lead">Quelques engagements envers toi-même, tenus chaque jour. Pas besoin d’être parfait : il suffit de ne jamais rater deux fois.</p>
        <ul className="pc-promises">
          <li>
            <strong>Un rituel de 20 secondes</strong> chaque soir pour sceller ta journée.
          </li>
          <li>
            <strong>Le sport se coche tout seul</strong> quand tu valides ta séance dans la Semaine.
          </li>
          <li>
            <strong>Une alerte avant les soirées</strong> à risque, avec ton plan.
          </li>
          <li>
            <strong>Un écart n’efface rien</strong> : la fissure se répare en or.
          </li>
        </ul>
        <button type="button" className="pc-btn gold big" onClick={() => setStep('pillars')}>
          Écrire mon pacte <ArrowRight size={17} />
        </button>
      </div>
    );
  }

  return (
    <div className="pc-onboard">
      <div className="pc-progress" aria-label={`Étape ${index + 1} sur ${steps.length}`}>
        {steps.map((s, i) => (
          <i key={s} className={i <= index ? 'on' : ''} />
        ))}
      </div>

      {step === 'pillars' && (
        <div className="pc-step" key="pillars">
          <p className="pc-eyebrow">Étape 1 · Tes piliers</p>
          <h2 className="pc-display">À quoi t’engages-tu chaque jour ?</h2>
          <p className="pc-soft-text">
            {chosen.length}/{MAX_PILLARS} au plus. Peu de piliers bien tenus valent mieux que beaucoup à moitié. Écris la version mini : celle que tu tiens même un jour sans énergie.
          </p>
          <div className="pc-preset-grid">
            {PRESETS.map((p) => {
              const c = chosen.find((x) => x.preset === p.preset);
              const full = !c && chosen.length >= MAX_PILLARS;
              return (
                <div key={p.preset} className={`pc-preset${c ? ' on' : ''}${full ? ' full' : ''}`} style={{ '--c': p.color }}>
                  <button type="button" className="pc-preset-main" onClick={() => toggle(p.preset)} disabled={full} aria-pressed={Boolean(c)}>
                    <span className="pc-preset-icon">
                      <PillarIcon preset={p.preset} size={18} />
                    </span>
                    <span className="pc-preset-label">{p.preset === 'custom' ? 'Un pilier à moi' : p.label}</span>
                    <span className="pc-preset-check">{c && <Check size={14} />}</span>
                  </button>
                  {c && (
                    <div className="pc-preset-edit">
                      {p.preset === 'custom' && (
                        <input className="pc-input small" value={c.label} placeholder="Nom (ex. Lire 10 pages)" onChange={(e) => patchChosen(p.preset, { label: e.target.value })} />
                      )}
                      <input
                        className="pc-input small"
                        value={c.minimum}
                        aria-label={`Version mini de ${p.label}`}
                        onChange={(e) => patchChosen(p.preset, { minimum: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {step === 'alcohol' && (
        <div className="pc-step" key="alcohol">
          <p className="pc-eyebrow">Étape 2 · Zéro alcool</p>
          <h2 className="pc-display">Depuis quand ?</h2>
          <div className="pc-choice-row">
            {[
              ['today', 'À partir d’aujourd’hui'],
              ['yesterday', 'Depuis hier'],
              ['date', 'Depuis une date…'],
            ].map(([id, label]) => (
              <button key={id} type="button" className={`pc-choice${since === id ? ' on' : ''}`} style={{ '--c': '#BF5AF2' }} onClick={() => setSince(id)}>
                {label}
              </button>
            ))}
          </div>
          {since === 'date' && (
            <input type="date" className="pc-input" value={sinceDate} max={todayKey} onChange={(e) => setSinceDate(e.target.value || todayKey)} />
          )}
          <p className="pc-soft-text">Ton compteur part du {longDate(alcoholSince > todayKey ? todayKey : alcoholSince)}.</p>

          <p className="pc-label">Avant, combien de verres par semaine, environ ?</p>
          <div className="pc-stepper big" style={{ '--c': '#BF5AF2' }}>
            <button type="button" onClick={() => setDrinks((d) => Math.max(0, d - 1))} aria-label="Moins">
              <Minus size={18} />
            </button>
            <span>
              <strong>{drinks}</strong> verre{drinks > 1 ? 's' : ''}
            </span>
            <button type="button" onClick={() => setDrinks((d) => d + 1)} aria-label="Plus">
              <Plus size={18} />
            </button>
          </div>
          <p className="pc-soft-text small">Ça sert à compter les verres évités. Rien d’autre.</p>
          <p className="pc-help">
            Si tu buvais beaucoup chaque jour, l’arrêt brutal peut provoquer un sevrage dangereux : parles-en d’abord à un médecin. {ALCOHOL_HELPLINE.label} : {ALCOHOL_HELPLINE.phone} ({ALCOHOL_HELPLINE.hours}).
          </p>
        </div>
      )}

      {step === 'why' && (
        <div className="pc-step" key="why">
          <p className="pc-eyebrow">Ton pourquoi</p>
          <h2 className="pc-display">Pourquoi tu fais ce pacte ?</h2>
          <p className="pc-soft-text">Il réapparaîtra quand une envie montera. Écris-le avec tes mots.</p>
          <textarea className="pc-input area" rows={4} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Parce que je veux…" maxLength={400} />
          <div className="pc-suggest">
            {WHY_SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => setWhy((w) => (w.trim() ? `${w.trim().replace(/[.,]$/, '')}, ${lc(s)}` : s))}>
                + {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 'plans' && (
        <div className="pc-step" key="plans">
          <p className="pc-eyebrow">Tes plans</p>
          <h2 className="pc-display">Si… alors…</h2>
          <p className="pc-soft-text">Décider à l’avance quoi faire dans les moments difficiles double les chances de tenir. Ajuste-les à ta vie.</p>
          <div className="pc-plans-edit">
            {plans.map((p, i) => (
              <div key={i} className="pc-plan-edit">
                <label>
                  <span>Si</span>
                  <input className="pc-input small" value={p.if} onChange={(e) => setPlans((pl) => pl.map((x, j) => (j === i ? { ...x, if: e.target.value } : x)))} />
                </label>
                <label>
                  <span>alors</span>
                  <input className="pc-input small" value={p.then} onChange={(e) => setPlans((pl) => pl.map((x, j) => (j === i ? { ...x, then: e.target.value } : x)))} />
                </label>
                <button type="button" className="pc-icon-btn ghost" onClick={() => setPlans((pl) => pl.filter((_, j) => j !== i))} aria-label="Retirer ce plan">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            <button type="button" className="pc-link" onClick={() => setPlans((pl) => [...pl, { preset: null, if: '', then: '' }])}>
              <Plus size={14} /> Ajouter un plan
            </button>
          </div>
        </div>
      )}

      {step === 'sign' && (
        <div className={`pc-step pc-sign-step${sealing ? ' sealing' : ''}`} key="sign">
          <div className="pc-charter">
            <p className="pc-charter-title">Le Pacte</p>
            <p className="pc-charter-lead">À partir du {longDate(todayKey)}, je m’engage, chaque jour, à :</p>
            <ul>
              {chosen.map((c) => {
                const p = PRESETS.find((x) => x.preset === c.preset);
                return (
                  <li key={c.preset} style={{ '--c': p.color }}>
                    <PillarIcon preset={c.preset} size={15} />
                    <span>
                      <strong>{c.label || p.label}</strong> · {lc(c.minimum)}
                    </span>
                  </li>
                );
              })}
            </ul>
            {why.trim() && <p className="pc-charter-why">Parce que : « {why.trim()} »</p>}
            <p className="pc-charter-rule">Et si je rate un jour, je ne rate pas deux fois.</p>
            <SignaturePad onChange={setSignature} />
          </div>
          {sealing && (
            <div className="pc-wax" aria-hidden="true">
              <span>✦</span>
            </div>
          )}
          <button type="button" className="pc-btn gold big" onClick={sign} disabled={sealing || !signature}>
            <Sparkles size={17} /> Je m’engage
          </button>
          {!signature && !sealing && (
            <button type="button" className="pc-link muted" onClick={sign}>
              Signer sans dessiner
            </button>
          )}
        </div>
      )}

      {!sealing && (
        <div className="pc-onboard-nav">
          <button type="button" className="pc-btn ghost" onClick={() => (index === 0 ? setStep('intro') : go(-1))}>
            <ArrowLeft size={16} /> Retour
          </button>
          {step !== 'sign' && (
            <button type="button" className="pc-btn primary" onClick={() => go(1)} disabled={step === 'pillars' && chosen.length === 0}>
              Suivant <ArrowRight size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
