import { useState } from 'react';
import { Bell, Minus, PenLine, Plus, Trash2 } from 'lucide-react';
import { PillarIcon } from './icons';
import { Sheet } from './Sheets';
import { MAX_PILLARS, PRESETS, makePillar } from '../../data/pacte';

// Modifier le pacte : piliers, pourquoi, plans, rappels. Rien n'est écrit avant
// « Enregistrer ».
export default function PacteSettings({ state, todayKey, onSave, onReset, onClose }) {
  const [pillars, setPillars] = useState(() => state.pillars.map((p) => ({ ...p })));
  const [why, setWhy] = useState(state.why);
  const [plans, setPlans] = useState(() => state.plans.map((p) => ({ ...p })));
  const [alts, setAlts] = useState(() => state.alternatives.join('\n'));
  const [words, setWords] = useState(() => state.riskWords.join(', '));
  const [drinks, setDrinks] = useState(Number(state.baseline.drinksPerWeek) || 0);
  const [settings, setSettings] = useState({ ...state.settings });
  const [resetStep, setResetStep] = useState(0);

  const active = pillars.filter((p) => !p.archivedAt || p.archivedAt > todayKey);
  const patch = (id, change) => setPillars((prev) => prev.map((p) => (p.id === id ? { ...p, ...change } : p)));

  const remove = (p) => {
    // Ajouté aujourd'hui : on l'efface ; sinon on l'archive pour garder son histoire
    if (p.since >= todayKey) setPillars((prev) => prev.filter((x) => x.id !== p.id));
    else patch(p.id, { archivedAt: todayKey });
  };

  const add = (preset) => {
    if (active.length >= MAX_PILLARS) return;
    setPillars((prev) => [...prev, makePillar(preset, { since: todayKey })]);
  };

  const save = () => {
    onSave({
      pillars: pillars.map((p) => ({ ...p, label: p.label.trim() || PRESETS.find((x) => x.preset === p.preset)?.label || 'Pilier' })),
      why: why.trim(),
      plans: plans.filter((p) => p.if.trim() && p.then.trim()),
      alternatives: alts
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      riskWords: words
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      baseline: { ...state.baseline, drinksPerWeek: drinks },
      settings,
    });
    onClose();
  };

  const available = PRESETS.filter((p) => p.preset === 'custom' || !active.some((a) => a.preset === p.preset));

  return (
    <Sheet title="Mon pacte" icon={<PenLine size={18} />} onClose={onClose} className="wide">
      <section className="pc-set">
        <h4>Piliers · {active.length}/{MAX_PILLARS}</h4>
        {active.map((p) => (
          <div key={p.id} className="pc-set-pillar" style={{ '--c': p.color }}>
            <div className="pc-set-pillar-head">
              <span className="pc-preset-icon">
                <PillarIcon preset={p.preset} size={16} />
              </span>
              <input className="pc-input small" value={p.label} onChange={(e) => patch(p.id, { label: e.target.value })} aria-label="Nom du pilier" />
              <button type="button" className="pc-icon-btn ghost" onClick={() => remove(p)} aria-label={`Retirer ${p.label}`}>
                <Trash2 size={15} />
              </button>
            </div>
            <label className="pc-set-field">
              <span>{p.kind === 'meals' ? 'Sain, c’est…' : p.kind === 'avoid' ? 'Règle' : p.kind === 'count' ? 'Objectif' : 'Version mini'}</span>
              <input className="pc-input small" value={p.minimum ?? ''} onChange={(e) => patch(p.id, { minimum: e.target.value })} />
            </label>
            {p.kind === 'check' && (
              <label className="pc-set-field">
                <span>Version complète</span>
                <input className="pc-input small" value={p.full ?? ''} onChange={(e) => patch(p.id, { full: e.target.value })} />
              </label>
            )}
            {(p.kind === 'meals' || p.kind === 'count') && (
              <div className="pc-set-field">
                <span>{p.kind === 'meals' ? 'Repas sains pour tenir' : `${p.unit ?? 'fois'} pour tenir`}</span>
                <div className="pc-stepper" style={{ '--c': p.color }}>
                  <button type="button" onClick={() => patch(p.id, { target: Math.max(1, (p.target ?? 1) - 1) })} aria-label="Moins">
                    <Minus size={15} />
                  </button>
                  <span>
                    <strong>{p.target}</strong>
                    {p.kind === 'meals' ? ' sur 3' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => patch(p.id, { target: Math.min(p.kind === 'meals' ? 3 : 30, (p.target ?? 1) + 1) })}
                    aria-label="Plus"
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </div>
            )}
            {p.kind === 'check' && (
              <label className="pc-toggle">
                <input type="checkbox" checked={p.auto === 'sport'} onChange={(e) => patch(p.id, { auto: e.target.checked ? 'sport' : null })} />
                Se coche tout seul avec une séance de sport cochée ✓ dans la Semaine
              </label>
            )}
          </div>
        ))}
        {active.length < MAX_PILLARS && (
          <div className="pc-add-row">
            {available.map((p) => (
              <button key={p.preset} type="button" className="pc-choice" style={{ '--c': p.color }} onClick={() => add(p.preset)}>
                <Plus size={13} /> <PillarIcon preset={p.preset} size={14} /> {p.preset === 'custom' ? 'Pilier à moi' : p.label}
              </button>
            ))}
          </div>
        )}
        {pillars.some((p) => p.archivedAt && p.archivedAt <= todayKey) && (
          <p className="pc-soft-text small">Les piliers retirés restent visibles dans la tapisserie des jours où ils comptaient.</p>
        )}
      </section>

      <section className="pc-set">
        <h4>Mon pourquoi</h4>
        <textarea className="pc-input area" rows={3} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={400} />
      </section>

      <section className="pc-set">
        <h4>Mes plans si… alors…</h4>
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
      </section>

      <section className="pc-set">
        <h4>Pendant une vague, je peux…</h4>
        <textarea className="pc-input area" rows={4} value={alts} onChange={(e) => setAlts(e.target.value)} aria-label="Une idée par ligne" />
        <p className="pc-soft-text small">Une idée par ligne.</p>
      </section>

      {active.some((p) => p.kind === 'avoid') && (
        <section className="pc-set">
          <h4>Soirées à risque</h4>
          <p className="pc-soft-text small">
            Repérées dans la Semaine : apéros, anniversaires, restos, soirées, événements « Social »… Ajoute tes propres mots (ex. ultimate, si l’après-match finit au bar).
          </p>
          <input className="pc-input small" value={words} onChange={(e) => setWords(e.target.value)} placeholder="ultimate, poker, …" />
          {active.some((p) => p.preset === 'alcohol') && (
            <div className="pc-set-field">
              <span>Verres par semaine, avant</span>
              <div className="pc-stepper" style={{ '--c': '#BF5AF2' }}>
                <button type="button" onClick={() => setDrinks((d) => Math.max(0, d - 1))} aria-label="Moins">
                  <Minus size={15} />
                </button>
                <span>
                  <strong>{drinks}</strong>
                </span>
                <button type="button" onClick={() => setDrinks((d) => d + 1)} aria-label="Plus">
                  <Plus size={15} />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="pc-set">
        <h4>
          <Bell size={14} /> Rappels sur le téléphone
        </h4>
        <label className="pc-toggle">
          <input type="checkbox" checked={settings.notifySeal !== false} onChange={(e) => setSettings((s) => ({ ...s, notifySeal: e.target.checked }))} />
          Me rappeler de sceller ma journée à
          <select className="pc-select" value={settings.sealHour} onChange={(e) => setSettings((s) => ({ ...s, sealHour: Number(e.target.value) }))}>
            {[18, 19, 20, 21, 22, 23].map((h) => (
              <option key={h} value={h}>
                {h} h
              </option>
            ))}
          </select>
        </label>
        <label className="pc-toggle">
          <input type="checkbox" checked={settings.notifyRisk !== false} onChange={(e) => setSettings((s) => ({ ...s, notifyRisk: e.target.checked }))} />
          Le matin d’une soirée à risque, me rappeler mon plan
        </label>
        <p className="pc-soft-text small">Les notifications s’activent sur ce téléphone depuis les réglages de l’onglet Aujourd’hui.</p>
      </section>

      <div className="pc-sheet-foot">
        <button type="button" className="pc-btn ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="button" className="pc-btn primary" onClick={save}>
          Enregistrer
        </button>
      </div>

      <section className="pc-set danger">
        {resetStep === 0 && (
          <button type="button" className="pc-link muted" onClick={() => setResetStep(1)}>
            Effacer le pacte et tout recommencer
          </button>
        )}
        {resetStep === 1 && (
          <>
            <p className="pc-soft-text small">Tout sera effacé : piliers, tapisserie, vagues, trophées. Impossible de revenir en arrière.</p>
            <div className="pc-sheet-actions">
              <button type="button" className="pc-btn danger-soft" onClick={onReset}>
                Oui, tout effacer
              </button>
              <button type="button" className="pc-btn ghost" onClick={() => setResetStep(0)}>
                Garder mon pacte
              </button>
            </div>
          </>
        )}
      </section>
    </Sheet>
  );
}
