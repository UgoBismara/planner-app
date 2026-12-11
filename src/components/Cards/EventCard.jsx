import { useState } from 'react';
import { ChevronDown, Eye, MessageCircleQuestion } from 'lucide-react';
import { optionParts } from '../../data/wikiEvents';

// Événement « ? » du jour : une ligne repliée, les deux choix une fois dépliée.
// today : econ.events.today ({ event, pick, option, won }) ; tomorrow : l'événement de
// demain (recherche « Clairvoyance ») ou null ; points : points de recherche
// disponibles (un choix qui coûte plus est grisé) ; lab : xpMult et recherches du
// Destin (flipOdds, eventPointsMult) ; onPick(index)
export default function EventCard({ today, tomorrow, points, lab, onPick }) {
  const [open, setOpen] = useState(false);
  const { event, option, won } = today;
  const next = tomorrow && (
    <span className="event-next">
      <Eye size={12} aria-hidden="true" /> Demain : {tomorrow.name}
    </span>
  );

  if (option) {
    const result = option.flip
      ? won
        ? `Pile ! +${Math.round(option.flip.xp * lab.xpMult)} XP`
        : 'Face… le copiste garde sa mise'
      : optionParts(option, lab).join(' · ');
    return (
      <p className="event-done">
        <MessageCircleQuestion size={14} aria-hidden="true" />
        <span>
          <strong>{event.name}</strong> · {option.label} — {result}
          {next}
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
                  <span>{short ? `Il te faut ${-opt.points} pts` : optionParts(opt, lab).join(' · ')}</span>
                </button>
              );
            })}
          </div>
          <p className="event-hint">
            Choix définitif, valable aujourd’hui seulement.
            {next}
          </p>
        </div>
      )}
    </section>
  );
}
