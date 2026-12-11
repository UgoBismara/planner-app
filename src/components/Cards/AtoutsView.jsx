import { useState } from 'react';
import { Layers, Lock, LockOpen, Plus, Spade, Wand2, X } from 'lucide-react';
import { ATOUTS, SLOT_STEPS, atoutById, editionOf, editionsWith, nextEdition } from '../../data/wikiAtouts';
import { RelicShelf } from './RelicsPanel';

// Édition d'un atout : celle en vigueur aujourd'hui (déclenchements des jours d'avant,
// Écrin compris) et, si un palier vient d'être franchi aujourd'hui, celle de demain
function EditionTag({ atouts, id }) {
  const opts = atouts.editionOpts;
  const now = atouts.boosts?.get(id) ?? editionOf(atouts.firesBefore?.[id], opts);
  const all = editionOf(atouts.fires?.[id], opts);
  const ed = all.tier > now.tier ? all : now;
  if (ed.tier === 0) return null;
  return (
    <span className="atout-edition" style={{ '--ed': ed.color }}>
      {ed.name}
      {ed !== now && ' dès demain'}
    </span>
  );
}

// Progression vers l'édition suivante (barre fine, détail au survol)
function EditionBar({ fires = 0, opts }) {
  const next = nextEdition(fires, opts);
  if (!next) return null;
  const prev = editionOf(fires, opts);
  const pct = ((fires - prev.at) / (next.at - prev.at)) * 100;
  return (
    <span className="atout-progress" title={`${fires} déclenchement${fires > 1 ? 's' : ''} · ${next.name} à ${next.at}`} aria-hidden="true">
      <span style={{ width: `${pct}%`, '--ed': next.color }} />
    </span>
  );
}

// atouts : econ.atouts ({ unlocked, slots, today, stats }) ; locked : une capture a
// déjà eu lieu aujourd'hui, l'équipement est figé jusqu'à demain ; relics : econ.relics
export default function AtoutsView({ atouts, relics, modifier, locked, onSave }) {
  const [draft, setDraft] = useState(null); // équipement en cours de modification
  const equipped = draft ?? atouts.today.filter((id) => atouts.unlocked.includes(id)).slice(0, atouts.slots);
  const dirty = draft !== null;

  const toggle = (id) => {
    if (locked) return;
    const cur = equipped;
    if (cur.includes(id)) setDraft(cur.filter((x) => x !== id));
    else if (cur.length < atouts.slots) setDraft([...cur, id]);
  };

  const save = () => {
    onSave(equipped);
    setDraft(null);
  };

  const nextSlot = SLOT_STEPS.find((n) => atouts.stats.total < n);

  return (
    <div className="atouts">
      <section className="atouts-hand">
        <div className="atouts-hand-head">
          <span className="atouts-hand-title">
            <Spade size={16} aria-hidden="true" /> Ta main du jour
          </span>
          <span className={`atouts-lock${locked ? ' on' : ''}`}>
            {locked ? <Lock size={13} aria-hidden="true" /> : <LockOpen size={13} aria-hidden="true" />}
            {locked ? 'Figée jusqu’à demain' : 'Modifiable jusqu’à ta première capture'}
          </span>
        </div>
        <ul className="atouts-slots">
          {Array.from({ length: atouts.slots }, (_, i) => {
            const a = atoutById(equipped[i]);
            return (
              <li key={i} className={`atouts-slot${a ? ' filled' : ''}`}>
                {a ? (
                  <>
                    <strong>
                      {a.name} <EditionTag atouts={atouts} id={a.id} />
                    </strong>
                    <span>{a.desc}</span>
                    {!locked && (
                      <button onClick={() => toggle(a.id)} aria-label={`Retirer ${a.name}`}>
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </>
                ) : (
                  <span className="atouts-slot-empty">
                    <Plus size={14} aria-hidden="true" /> Emplacement libre
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="atouts-hint">
          <Wand2 size={13} aria-hidden="true" /> Aujourd’hui : <strong>{modifier.name}</strong> — {modifier.desc}. Choisis des atouts
          qui vont avec.
          {nextSlot && ` Prochain emplacement à ${nextSlot} captures (${atouts.stats.total}/${nextSlot}).`}
        </p>
        {dirty && (
          <div className="atouts-actions">
            <button className="atouts-cancel" onClick={() => setDraft(null)}>
              Annuler
            </button>
            <button className="atouts-save" onClick={save}>
              Équiper
            </button>
          </div>
        )}
      </section>

      <h3 className="ach-group-title">
        Collection
        <small>
          {atouts.unlocked.length}/{ATOUTS.length} débloqués
        </small>
      </h3>
      <p className="atouts-editions">
        <Layers size={13} aria-hidden="true" /> Un atout s’améliore à force de servir :{' '}
        {editionsWith(atouts.editionOpts)
          .filter((e) => e.boost)
          .map((e, i) => `${e.name} à ${e.at}${i === 0 ? ' déclenchements' : ''} (${e.boost >= 1 ? `effet ×${String(1 + e.boost).replace('.', ',')}` : `+${Math.round(e.boost * 100)} %`})`)
          .join(', ')}
        .
      </p>
      <ul className="atouts-grid">
        {ATOUTS.map((a) => {
          const owned = atouts.unlocked.includes(a.id);
          const on = equipped.includes(a.id);
          const full = !on && equipped.length >= atouts.slots;
          return (
            <li key={a.id}>
              <button
                className={`atout${owned ? '' : ' locked'}${on ? ' on' : ''}`}
                onClick={() => toggle(a.id)}
                disabled={!owned || locked || full}
                aria-pressed={on}
              >
                <span className="atout-name">
                  {a.name} {owned && <EditionTag atouts={atouts} id={a.id} />}
                </span>
                <span className="atout-desc">{a.desc}</span>
                {!owned && (
                  <span className="atout-unlock">
                    <Lock size={11} aria-hidden="true" /> {a.unlock}
                  </span>
                )}
                {owned && <EditionBar fires={atouts.fires?.[a.id]} opts={atouts.editionOpts} />}
              </button>
            </li>
          );
        })}
      </ul>

      <RelicShelf relics={relics} />
    </div>
  );
}
