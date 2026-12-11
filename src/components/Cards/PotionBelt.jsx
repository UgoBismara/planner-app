import { useState } from 'react';
import { FlaskRound } from 'lucide-react';
import { daysBetween } from '../../data/wikimasters';

const expiry = (last, today) => {
  const n = daysBetween(today, last);
  return n <= 0 ? 's’évente ce soir' : `s’évente dans ${n} j`;
};

// Potions en main (une par quiz parfait) et potions bues aujourd'hui.
// potions : econ.potions ; onDrink(date du quiz parfait qui l'a donnée)
export default function PotionBelt({ potions, today, onDrink }) {
  const [open, setOpen] = useState(null);
  if (potions.owned.length === 0 && potions.today.length === 0) return null;
  const sel = potions.owned.find((p) => p.date === open);

  return (
    <section className="potions">
      <div className="potions-head">
        <FlaskRound size={15} aria-hidden="true" />
        <span className="potions-title">Potions</span>
        {potions.today.length > 0 && (
          <span className="potions-active">Bue{potions.today.length > 1 ? 's' : ''} aujourd’hui : {potions.today.map((p) => p.name).join(', ')}</span>
        )}
      </div>
      {potions.owned.length > 0 && (
        <ul className="potions-list">
          {potions.owned.map(({ date, potion }) => (
            <li key={date}>
              <button
                className={`potion${open === date ? ' sel' : ''}`}
                style={{ '--potion': potion.color }}
                aria-expanded={open === date}
                onClick={() => setOpen(open === date ? null : date)}
              >
                <FlaskRound size={15} aria-hidden="true" />
                <span>{potion.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sel && (
        <div className="potion-detail" style={{ '--potion': sel.potion.color }}>
          <p>
            {sel.potion.desc}
            <small> · {expiry(sel.last, today)}</small>
          </p>
          <button
            className="potion-drink"
            onClick={() => {
              onDrink(sel.date);
              setOpen(null);
            }}
          >
            Boire
          </button>
        </div>
      )}
    </section>
  );
}
