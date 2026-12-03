import { useEffect, useState } from 'react';
import { Check, Minus, PartyPopper, Phone, Plus, Waves, X } from 'lucide-react';
import { PillarIcon, MoodIcon } from './icons';
import { MEAL_SLOTS, MOODS, REPAIR_DAYS, ALCOHOL_HELPLINE, pillarState } from '../../data/pacte';
import { longDate, shortDate, dayMonth, cap } from './format';

// ── Panneau qui monte du bas (centré sur ordinateur) ─────────────
export function Sheet({ title, icon, onClose, children, className = '', tone }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="pc-overlay" onClick={onClose}>
      <div
        className={`pc-sheet ${className}`}
        style={tone ? { '--c': tone } : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="pc-sheet-grip" aria-hidden="true" />
        <header className="pc-sheet-head">
          <h3>
            {icon}
            {title}
          </h3>
          <button type="button" className="pc-icon-btn ghost" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

// ── Réponse pour un pilier, un jour donné ────────────────────────
export function PillarAnswer({ pillar, value, onChange, implicit = false }) {
  const style = { '--c': pillar.color };
  if (pillar.kind === 'avoid') {
    const held = value === 'ok' || (implicit && value !== 'slip');
    return (
      <div className="pc-seg" style={style}>
        <button type="button" className={held ? 'on' : ''} onClick={() => onChange('ok')} aria-pressed={held}>
          <Check size={15} /> Tenu
        </button>
        <button type="button" className={value === 'slip' ? 'on slip' : ''} onClick={() => onChange('slip')} aria-pressed={value === 'slip'}>
          {pillar.slipLabel ?? 'Écart'}
        </button>
      </div>
    );
  }
  if (pillar.kind === 'meals') {
    const slots = Array.isArray(value) ? value : [];
    return (
      <div className="pc-meal-row" style={style}>
        {MEAL_SLOTS.map((label, i) => (
          <button
            type="button"
            key={label}
            className={`pc-meal${slots[i] ? ' on' : ''}`}
            aria-pressed={Boolean(slots[i])}
            onClick={() => {
              const next = MEAL_SLOTS.map((_, j) => Boolean(slots[j]));
              next[i] = !next[i];
              onChange(next);
            }}
          >
            {slots[i] && <Check size={13} />} {label}
          </button>
        ))}
      </div>
    );
  }
  if (pillar.kind === 'count') {
    const n = Math.max(0, Number(value) || 0);
    return (
      <div className="pc-stepper" style={style}>
        <button type="button" onClick={() => onChange(Math.max(0, n - 1) || undefined)} aria-label="Moins" disabled={!n}>
          <Minus size={16} />
        </button>
        <span>
          <strong>{n}</strong> / {pillar.target} {pillar.unit ?? ''}
          {n > 1 ? 's' : ''}
        </span>
        <button type="button" onClick={() => onChange(n + 1)} aria-label="Plus">
          <Plus size={16} />
        </button>
      </div>
    );
  }
  return (
    <div className="pc-seg three" style={style}>
      <button type="button" className={value === 'full' ? 'on' : ''} aria-pressed={value === 'full'} onClick={() => onChange('full')}>
        Complet
      </button>
      <button type="button" className={value === 'min' ? 'on' : ''} aria-pressed={value === 'min'} onClick={() => onChange('min')}>
        Mini
      </button>
      <button type="button" className={value === 'no' ? 'on no' : ''} aria-pressed={value === 'no'} onClick={() => onChange('no')}>
        Non
      </button>
    </div>
  );
}

export function MoodPicker({ value, onChange }) {
  return (
    <div className="pc-moods" role="radiogroup" aria-label="Météo intérieure">
      {MOODS.map((m) => (
        <button
          type="button"
          key={m.value}
          role="radio"
          aria-checked={value === m.value}
          className={`pc-mood m${m.value}${value === m.value ? ' on' : ''}`}
          onClick={() => onChange(value === m.value ? null : m.value)}
          title={m.label}
        >
          <MoodIcon value={m.value} />
          <span>{m.label}</span>
        </button>
      ))}
    </div>
  );
}

// ── Pilier « zéro » : confirmer, déclarer un écart, surfer une envie ──
export function AvoidSheet({ pillar, value, days, best, onSet, onSos, onParty, onClose }) {
  const [confirmSlip, setConfirmSlip] = useState(false);
  const isAlcohol = pillar.preset === 'alcohol';
  const slip = value === 'slip';
  return (
    <Sheet title={pillar.label} icon={<PillarIcon preset={pillar.preset} size={18} style={{ color: pillar.color }} />} onClose={onClose} tone={pillar.color}>
      {!confirmSlip ? (
        <>
          <div className="pc-avoid-count">
            <strong>{slip ? 0 : days}</strong>
            <span>{slip ? 'Le compteur repart demain' : `${days > 1 ? 'jours' : 'jour'} d’affilée · record ${best} j`}</span>
          </div>
          {slip ? (
            <>
              <p className="pc-soft-text">
                Un écart aujourd’hui. Ta tapisserie garde tous tes jours tenus, et cette fissure se changera en or après {REPAIR_DAYS} jours tenus.
              </p>
              <button type="button" className="pc-btn ghost" onClick={() => onSet(undefined)}>
                Je me suis trompé, retirer l’écart
              </button>
            </>
          ) : (
            <>
              <button type="button" className={`pc-btn tone${value === 'ok' ? ' done' : ''}`} onClick={() => onSet(value === 'ok' ? undefined : 'ok')}>
                <Check size={17} />
                {value === 'ok' ? 'Confirmé pour aujourd’hui' : `Je confirme : ${pillar.label.toLowerCase()} aujourd’hui`}
              </button>
              <div className="pc-sheet-actions">
                <button type="button" className="pc-btn soft" onClick={onSos}>
                  <Waves size={16} /> Une envie ? Surfe la vague
                </button>
                {isAlcohol && (
                  <button type="button" className="pc-btn soft" onClick={onParty}>
                    <PartyPopper size={16} /> Je sors : mode soirée
                  </button>
                )}
              </div>
              <button type="button" className="pc-link muted" onClick={() => setConfirmSlip(true)}>
                Déclarer un écart
              </button>
            </>
          )}
          {isAlcohol && (
            <p className="pc-help">
              Besoin d’en parler ? {ALCOHOL_HELPLINE.label} :{' '}
              <a href={`tel:${ALCOHOL_HELPLINE.tel}`}>
                <Phone size={12} /> {ALCOHOL_HELPLINE.phone}
              </a>{' '}
              ({ALCOHOL_HELPLINE.hours}).
            </p>
          )}
        </>
      ) : (
        <>
          <p className="pc-soft-text big">Ça arrive. Ce n’est pas un échec, c’est une information.</p>
          <p className="pc-soft-text">
            Le compteur repart, mais tes jours tenus restent dans ta tapisserie. L’écart y laisse une fissure, que {REPAIR_DAYS} jours tenus transformeront en or.
          </p>
          <div className="pc-sheet-actions">
            <button type="button" className="pc-btn danger-soft" onClick={() => onSet('slip')}>
              Oui, déclarer l’écart
            </button>
            <button type="button" className="pc-btn ghost" onClick={() => setConfirmSlip(false)}>
              Annuler
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

// ── Détail d'un pilier (repas, sport, sommeil…) ──────────────────
export function PillarSheet({ pillar, state, value, runs, history, auto, planned, onSet, onClose }) {
  return (
    <Sheet title={pillar.label} icon={<PillarIcon preset={pillar.preset} size={18} style={{ color: pillar.color }} />} onClose={onClose} tone={pillar.color}>
      <dl className="pc-defs">
        {pillar.kind === 'meals' ? (
          <div>
            <dt>Sain, c’est…</dt>
            <dd>{pillar.minimum}</dd>
            <dt>Objectif</dt>
            <dd>
              {pillar.target} repas sains sur 3 · les 3 pour la version complète
            </dd>
          </div>
        ) : pillar.kind === 'count' ? (
          <div>
            <dt>Objectif</dt>
            <dd>{pillar.minimum}</dd>
          </div>
        ) : (
          <div>
            <dt>Version mini</dt>
            <dd>{pillar.minimum}</dd>
            {pillar.full && (
              <>
                <dt>Version complète</dt>
                <dd>{pillar.full}</dd>
              </>
            )}
          </div>
        )}
      </dl>
      {auto && <p className="pc-auto-note">Coché tout seul : {auto} est cochée ✓ dans la Semaine.</p>}
      {!auto && pillar.auto === 'sport' && planned.length > 0 && (
        <p className="pc-auto-note">
          Prévu aujourd’hui : {planned.map((a) => `${a.label}${a.time ? ` (${a.time})` : ''}`).join(', ')}. Coche la séance ✓ dans la Semaine ou la Natation, ce pilier suivra.
        </p>
      )}
      {!auto && pillar.auto === 'sport' && planned.length === 0 && (
        <p className="pc-auto-note">Pas de séance prévue aujourd’hui : la version mini suffit.</p>
      )}
      <PillarAnswer pillar={pillar} value={value} onChange={onSet} />
      <div className="pc-runs">
        <span>
          <strong>{runs.current}</strong> en cours
        </span>
        <span>
          <strong>{runs.best}</strong> record
        </span>
        <span>
          <strong>{runs.total}</strong> au total
        </span>
      </div>
      <div className="pc-history" aria-label="14 derniers jours">
        {history.map((h) => (
          <i key={h.key} className={h.state} style={{ '--c': pillar.color, '--p': h.progress }} title={shortDate(h.key)} />
        ))}
      </div>
      {state === 'met' && <p className="pc-soft-text center">Tenu aujourd’hui.</p>}
    </Sheet>
  );
}

// ── Modifier un jour (depuis la tapisserie) ──────────────────────
export function DaySheet({ dayKey, todayKey, pillars, day, crack, onSetValue, onPatchDay, onClose }) {
  const [win, setWin] = useState(day?.win ?? '');
  const isToday = dayKey === todayKey;
  return (
    <Sheet title={isToday ? 'Aujourd’hui' : cap(longDate(dayKey))} onClose={onClose} className="pc-day-sheet">
      {crack && (
        <p className={`pc-crack-note${crack.repaired ? ' gold' : ''}`}>
          {crack.repaired
            ? `Fissure réparée en or le ${dayMonth(crack.repairedOn)}.`
            : `Fissure en réparation : ${crack.progress}/${REPAIR_DAYS} jours tenus.`}
        </p>
      )}
      {pillars.length === 0 && <p className="pc-soft-text">Aucun pilier ce jour-là.</p>}
      {pillars.map((p) => {
        const st = pillarState(p, day, { today: isToday });
        return (
          <div key={p.id} className="pc-answer-row" style={{ '--c': p.color }}>
            <span className="pc-answer-label">
              <PillarIcon preset={p.preset} size={16} />
              {p.label}
            </span>
            <PillarAnswer pillar={p} value={day?.v?.[p.id]} implicit={st.implicit} onChange={(v) => onSetValue(dayKey, p.id, v)} />
          </div>
        );
      })}
      <p className="pc-label">Météo intérieure</p>
      <MoodPicker value={day?.mood ?? null} onChange={(mood) => onPatchDay(dayKey, { mood })} />
      <p className="pc-label">Une victoire</p>
      <input
        className="pc-input"
        value={win}
        placeholder="Facultatif"
        onChange={(e) => setWin(e.target.value)}
        onBlur={() => onPatchDay(dayKey, { win: win.trim() })}
      />
      <p className="pc-soft-text small">Les changements sont enregistrés tout de suite.</p>
    </Sheet>
  );
}
