import { useState } from 'react';
import { ChevronDown, MessageCircleQuestion } from 'lucide-react';
import { optionParts } from '../../data/wikiEvents';

// Événement « ? » du jour : une ligne repliée, les deux choix une fois dépliée.
// today : econ.events.today ({ event, pick, option, won }) ; points : points de
// recherche disponibles (un choix qui coûte plus est grisé) ; onPick(index)
export default function EventCard({ today, points, xpMult, onPick }) {
  const [open, setOpen] = useState(false);
  const { event, option, won } = today;

  if (option) {
    const result = option.flip
      ? won
        ? `Pile ! +${Math.round(option.flip.xp * xpMult)} XP`
        : 'Face… le copiste garde sa mise'
      : optionParts(option, xpMult).join(' · ');
    return (
      <p className="event-done">
        <MessageCircleQuestion size={14} aria-hidden="true" />
        <span>
          <strong>{event.name}</strong> · {option.label} — {result}
        </span>
      </p>
    );
  }

  return (
    <section className={`event${open ? ' open' : ''}`}>
      <button className="event-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <MessageCircleQuestion size={16} aria-hidden="true" />
        <span className="event-title">
          Événement : <strong>{event.name}</strong>
        </span>
        <ChevronDown size={16} aria-hidden="true" className="event-chevron" />
      </button>
      {open && (
        <div className="event-body">
          <p className="event-text">{event.text}</p>
          <div className="event-options">
            {event.options.map((opt, i) => {
              const short = opt.points < 0 && points < -opt.points;
              return (
                <button key={opt.label} className="event-option" onClick={() => onPick(i)} disabled={short}>
                  <strong>{opt.label}</strong>
                  <span>{short ? `Il te faut ${-opt.points} pts` : optionParts(opt, xpMult).join(' · ')}</span>
                </button>
              );
            })}
          </div>
          <p className="event-hint">Choix définitif, valable aujourd’hui seulement.</p>
        </div>
      )}
    </section>
  );
}
