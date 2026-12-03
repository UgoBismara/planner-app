import { useEffect, useState } from 'react';
import { Lock, Mail, X } from 'lucide-react';
import { Sheet } from './Sheets';
import { longDate } from './format';
import { addDays } from '../../data/pacte';

// Lettre au futur toi : écrite aujourd'hui, scellée, elle s'ouvre toute seule à la date
// choisie. Une récompense qui ne coûte rien.

export function CapsuleWrite({ todayKey, onSave, onClose }) {
  const [text, setText] = useState('');
  const [days, setDays] = useState(30);
  return (
    <Sheet title="Lettre au futur toi" icon={<Mail size={18} />} onClose={onClose} tone="#E9B44C">
      <p className="pc-soft-text">
        Écris au toi qui aura tenu son pacte. Ce que tu ressens ce soir, ce que tu espères, ce que tu voudrais qu’il se rappelle. Personne d’autre ne la lira.
      </p>
      <textarea
        className="pc-input area letter"
        rows={7}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Salut toi de dans un mois,"
        maxLength={2000}
      />
      <p className="pc-label">S’ouvre dans</p>
      <div className="pc-choice-row">
        {[30, 60, 100].map((d) => (
          <button key={d} type="button" className={`pc-choice${days === d ? ' on' : ''}`} style={{ '--c': '#E9B44C' }} onClick={() => setDays(d)}>
            {d} jours
          </button>
        ))}
      </div>
      <p className="pc-soft-text small">Le {longDate(addDays(todayKey, days))}.</p>
      <button
        type="button"
        className="pc-btn gold big"
        disabled={!text.trim()}
        onClick={() => onSave({ text: text.trim(), writtenOn: todayKey, openOn: addDays(todayKey, days), openedAt: null })}
      >
        <Lock size={16} /> Sceller la lettre
      </button>
    </Sheet>
  );
}

export function CapsuleReveal({ capsule, onOpened, onClose }) {
  // 0 : enveloppe fermée, 1 : elle s'ouvre, 2 : la lettre se lit en entier
  const [stage, setStage] = useState(0);
  const open = stage >= 1;
  useEffect(() => {
    const a = setTimeout(() => setStage(1), 800);
    const b = setTimeout(() => setStage(2), 2500);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  useEffect(() => {
    if (open) onOpened();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <div className="pc-full capsule" role="dialog" aria-modal="true" aria-label="Ta lettre">
      <div className="pc-full-inner">
        <header className="pc-full-head">
          <span className="pc-eyebrow">
            <Mail size={14} /> Une lettre de toi
          </span>
          <button type="button" className="pc-icon-btn ghost" onClick={onClose} aria-label="Fermer">
            <X size={20} />
          </button>
        </header>
        {stage < 2 ? (
          <div className={`pc-envelope${open ? ' open' : ''}`}>
            <div className="pc-env-back" />
            <div className="pc-letter">
              <p className="pc-letter-date">Écrite le {longDate(capsule.writtenOn)}</p>
              <p className="pc-letter-text">{capsule.text}</p>
            </div>
            <div className="pc-env-front" />
            <div className="pc-env-flap" />
            <span className="pc-env-wax">✦</span>
          </div>
        ) : (
          <div className="pc-letter-card">
            <p className="pc-letter-date">Écrite le {longDate(capsule.writtenOn)}</p>
            <p className="pc-letter-text">{capsule.text}</p>
          </div>
        )}
        {stage === 2 && (
          <button type="button" className="pc-btn primary big" onClick={onClose}>
            Merci, moi
          </button>
        )}
      </div>
    </div>
  );
}
