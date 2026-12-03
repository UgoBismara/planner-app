import { useEffect, useState } from 'react';
import { CupSoda, Minus, MoonStar, PartyPopper, Plus, ScrollText, Waves, X } from 'lucide-react';
import { REFUSALS } from '../../data/pacte';
import { hour } from './format';

// Mode soirée : ton plan, des phrases prêtes pour refuser un verre, un compteur de
// softs, et un bouton pour dire en rentrant que la soirée est tenue.
export default function PartyMode({ event, plans, softs, held, onSofts, onHeld, onSos, onClose }) {
  const [big, setBig] = useState(null);
  const [celebrate, setCelebrate] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (big) setBig(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [big, onClose]);

  const plan = plans.find((p) => p.preset === 'alcohol' && p.if && p.then);

  return (
    <div className="pc-full party" role="dialog" aria-modal="true" aria-label="Mode soirée">
      <div className="pc-party-lights" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="pc-full-inner">
        <header className="pc-full-head">
          <span className="pc-eyebrow">
            <PartyPopper size={14} /> Mode soirée
          </span>
          <button type="button" className="pc-icon-btn ghost" onClick={onClose} aria-label="Fermer">
            <X size={20} />
          </button>
        </header>

        {celebrate || held ? (
          <div className="pc-step center">
            <div className="pc-done-badge party">
              <MoonStar size={34} />
            </div>
            <h2 className="pc-display">Soirée tenue.</h2>
            <p className="pc-soft-text big">
              {softs > 0 ? `${softs} soft${softs > 1 ? 's' : ''}, zéro alcool. ` : ''}Tu t’es amusé sans rien sacrifier. Demain matin, tu le sentiras.
            </p>
            <button type="button" className="pc-btn primary big" onClick={onClose}>
              Bonne nuit
            </button>
          </div>
        ) : (
          <div className="pc-step">
            <h2 className="pc-display">{event?.title ?? 'Ce soir, tu sors'}</h2>
            {event?.time && <p className="pc-soft-text">À {hour(event.time)}</p>}

            <div className="pc-softs">
              <CupSoda size={26} />
              <div>
                <strong>{softs}</strong>
                <span>soft{softs > 1 ? 's' : ''} ce soir</span>
              </div>
              <div className="pc-softs-btns">
                <button type="button" onClick={() => onSofts(Math.max(0, softs - 1))} disabled={!softs} aria-label="Un soft de moins">
                  <Minus size={18} />
                </button>
                <button type="button" className="add" onClick={() => onSofts(softs + 1)} aria-label="Un soft de plus">
                  <Plus size={20} />
                </button>
              </div>
            </div>

            {plan && (
              <div className="pc-anchor">
                <span className="pc-anchor-kicker">
                  <ScrollText size={13} /> Ton plan
                </span>
                <p>
                  <em>Si</em> {plan.if.charAt(0).toLowerCase() + plan.if.slice(1)}, <em>alors</em> {plan.then.charAt(0).toLowerCase() + plan.then.slice(1)}.
                </p>
              </div>
            )}

            <p className="pc-label">Phrases prêtes (touche pour agrandir)</p>
            <div className="pc-refusals">
              {REFUSALS.map((r) => (
                <button key={r} type="button" className="pc-refusal" onClick={() => setBig(r)}>
                  {r}
                </button>
              ))}
            </div>

            <button type="button" className="pc-btn soft" onClick={onSos}>
              <Waves size={16} /> Une envie ? Surfe la vague
            </button>
            <button
              type="button"
              className="pc-btn gold big"
              onClick={() => {
                onHeld();
                setCelebrate(true);
              }}
            >
              <MoonStar size={17} /> Je rentre : soirée tenue
            </button>
          </div>
        )}
      </div>
      {big && (
        <button type="button" className="pc-big-phrase" onClick={() => setBig(null)}>
          <span>{big}</span>
          <small>Touche pour fermer</small>
        </button>
      )}
    </div>
  );
}
