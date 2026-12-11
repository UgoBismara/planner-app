import { Amphora } from 'lucide-react';
import { RELICS, relicById } from '../../data/wikiRelics';
import { DIG_RELIC } from '../../data/wikiResearch';

const isWeek = (key) => /^\d{4}-\d{2}-\d{2}$/.test(key);
const weekLabel = (iso) =>
  `semaine du ${new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;

// Choix d'une relique après un boss vaincu (ou offerte par les « Fouilles » du
// Labo). relics : econ.relics ; onPick(week, id)
export function RelicChoice({ relics, onPick }) {
  if (!relics.week) return null;
  const dig = relics.week === DIG_RELIC;
  return (
    <section className="relic-choice">
      <h3 className="relic-choice-title">
        <Amphora size={16} aria-hidden="true" /> {dig ? 'Les fouilles du Labo ont payé' : 'Le boss a laissé un trésor'}
      </h3>
      <p className="relic-choice-sub">
        Choisis une relique{isWeek(relics.week) ? ` (${weekLabel(relics.week)})` : ''}. Elle reste active pour toujours, sans prendre d’emplacement d’atout.
        {relics.pending.length > 1 && ` Encore ${relics.pending.length - 1} autre${relics.pending.length > 2 ? 's' : ''} à choisir ensuite.`}
      </p>
      <ul className="relic-offer">
        {relics.offer.map((r) => (
          <li key={r.id}>
            <button className="relic" onClick={() => onPick(relics.week, r.id)}>
              <span className="relic-name">{r.name}</span>
              <span className="relic-desc">{r.desc}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Reliques possédées (vue Atouts)
export function RelicShelf({ relics }) {
  return (
    <>
      <h3 className="ach-group-title">
        Reliques
        <small>
          {relics.owned.length}/{RELICS.length} · une par boss vaincu, toujours actives
        </small>
      </h3>
      {relics.owned.length === 0 ? (
        <p className="relic-empty">Vaincs le boss de la semaine pour choisir ta première relique.</p>
      ) : (
        <ul className="relic-shelf">
          {relics.owned.map((p) => {
            const r = relicById(p.id);
            return (
              <li key={p.week} className="relic owned">
                <span className="relic-name">
                  <Amphora size={13} aria-hidden="true" /> {r.name}
                </span>
                <span className="relic-desc">{r.desc}</span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
