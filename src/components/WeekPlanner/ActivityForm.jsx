import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { EVENT_TYPES, guessEventType, DEFAULT_EVENT_COLOR } from '../../data/eventTypes';

// Couleurs système iOS (mode sombre), bien distinctes ; même ordre de préférence qu'avant
const COLORS = ['#FF453A', '#0A84FF', '#30D158', '#FF9F0A', '#BF5AF2', '#40C8E0', '#FF375F', '#FFD60A', '#64D2FF', '#63E6E2', '#5E5CE6', '#AC8E68'];
const DAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function addWeeks(date, weeks) {
  const d = new Date(date);
  d.setDate(d.getDate() + weeks * 7);
  return d;
}

function shortDate(d) {
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function longDate(d) {
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function toMin(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function hasTimeOverlap(time, endTime, existing) {
  if (!time || !existing?.length) return false;
  const start = toMin(time);
  const end = endTime ? toMin(endTime) : start + 30;
  return existing.some((a) => {
    if (!a.time) return false;
    const aStart = toMin(a.time);
    const aEnd = a.endTime ? toMin(a.endTime) : aStart + 30;
    return start < aEnd && end > aStart;
  });
}

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const MINUTE_OPTIONS = ['00', '15', '30', '45'];

// Mouse-driven devices get a typed field (numpad-friendly); touch devices keep the selects.
const FINE_POINTER =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

// "7" → 07:00, "730" → 07:30, "0730" / "7h30" / "19.45" → HH:MM.
// Returns '' for an empty field and null while the input is incomplete or invalid.
function parseTypedTime(raw) {
  const s = raw.trim();
  if (!s) return '';
  let h;
  let m;
  const withSep = /^(\d{1,2})\s*[:hH.,]\s*(\d{0,2})$/.exec(s);
  if (withSep) {
    if (withSep[2].length === 1) return null;
    h = Number(withSep[1]);
    m = withSep[2] ? Number(withSep[2]) : 0;
  } else if (/^\d{1,4}$/.test(s)) {
    if (s.length <= 2) [h, m] = [Number(s), 0];
    else if (s.length === 3) [h, m] = [Number(s[0]), Number(s.slice(1))];
    else [h, m] = [Number(s.slice(0, 2)), Number(s.slice(2))];
  } else {
    return null;
  }
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Commits on every keystroke that parses, so pressing Enter submits the latest value;
// the draft is tidied to HH:MM on blur.
function TimeTextInput({ value, onChange, disabled }) {
  const [draft, setDraft] = useState(value);
  const [syncedValue, setSyncedValue] = useState(value);
  // External change (all-day toggled, start cleared…): follow it unless the draft already says the same
  if (value !== syncedValue) {
    setSyncedValue(value);
    if (parseTypedTime(draft) !== value) setDraft(value);
  }

  return (
    <span className={`time-picker${disabled ? ' disabled' : ''}`}>
      <input
        type="text"
        className="time-text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="--:--"
        maxLength={5}
        value={draft}
        disabled={disabled}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d:hH.,]/g, '');
          setDraft(raw);
          const parsed = parseTypedTime(raw);
          if (parsed !== null && parsed !== value) onChange(parsed);
        }}
        onBlur={() => setDraft(value)}
        aria-label="Heure"
      />
    </span>
  );
}

function TimePicker(props) {
  return FINE_POINTER ? <TimeTextInput {...props} /> : <TimeSelects {...props} />;
}

// Two selects rather than <input type="time">: mobile pickers ignore `step`, so the
// native minute wheel kept offering all 60 values.
function TimeSelects({ value, onChange, disabled }) {
  const [hour, minute] = value ? value.split(':') : ['', ''];
  // A legacy off-grid minute stays selectable so editing an old event never moves it silently.
  const minutes =
    minute && !MINUTE_OPTIONS.includes(minute)
      ? [...MINUTE_OPTIONS, minute].sort()
      : MINUTE_OPTIONS;

  return (
    <span className={`time-picker${disabled ? ' disabled' : ''}`}>
      <select
        className="time-select"
        value={hour}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value ? `${e.target.value}:${minute || '00'}` : '')}
        aria-label="Heure"
      >
        <option value="">--</option>
        {HOUR_OPTIONS.map((h) => (
          <option key={h} value={h}>{h}</option>
        ))}
      </select>
      <span className="time-select-sep">:</span>
      <select
        className="time-select"
        value={minute}
        disabled={disabled || !hour}
        onChange={(e) => onChange(`${hour}:${e.target.value}`)}
        aria-label="Minutes"
      >
        {!hour && <option value="">--</option>}
        {minutes.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>
    </span>
  );
}

function pickDistinctColor(usedColors) {
  return COLORS.find((c) => !usedColors.includes(c)) ?? COLORS[0];
}

// quests : quêtes quotidiennes et hebdomadaires auxquelles l'événement peut être relié
// (cocher ✓ l'événement les compte)
// minWeekShift : nombre de semaines que l'on peut reculer depuis la semaine affichee
// (l'application n'ouvre pas les semaines anterieures a sa date plancher).
export default function ActivityForm({ dayIndex, days, activity, existingActivities, quests = [], minWeekShift = 0, canMoveDate = true, onAdd, onAddRecurring, onEdit, onDelete, onClose }) {
  const isEditMode = !!activity;
  const effectiveDayIndex = activity?._isContinuation ? activity._storedDayIndex : (dayIndex ?? 0);

  const [title, setTitle] = useState(activity?.title ?? '');
  const [isAllDay, setIsAllDay] = useState(isEditMode && !activity.time);
  const [time, setTime] = useState(activity?.time ?? '');
  const [endTime, setEndTime] = useState(activity?.endTime ?? '');
  // Modification : la couleur affichée (sinon enregistrer donnait une couleur au hasard
  // à un événement qui n'en avait pas)
  const [color, setColor] = useState(
    activity?.color ??
      (isEditMode ? DEFAULT_EVENT_COLOR : pickDistinctColor((existingActivities || []).map((a) => a.color)))
  );
  const [isRecurring, setIsRecurring] = useState(activity?._recurring ?? false);
  const [recurDays, setRecurDays] = useState(activity?.days ?? [effectiveDayIndex]);
  const [endDayOffset, setEndDayOffset] = useState(activity?.endDayOffset ?? 0);
  const [targetDay, setTargetDay] = useState(effectiveDayIndex);
  // Decalage en semaines par rapport a la semaine affichee : deplace l'evenement
  // vers une autre semaine sans quitter le formulaire.
  const [weekShift, setWeekShift] = useState(0);
  const shiftedDays = days ? days.map((d) => addWeeks(d, weekShift)) : null;
  // Dernier jour d'un événement de plusieurs jours, d'après le jour de départ retenu
  const startDate = (shiftedDays ?? days)?.[isEditMode ? targetDay : effectiveDayIndex];
  const endDate =
    startDate && endDayOffset > 0
      ? (() => {
          const d = new Date(startDate);
          d.setDate(d.getDate() + endDayOffset);
          return d;
        })()
      : null;
  const [questIds, setQuestIds] = useState(activity?.questIds ?? []);
  // Type choisi ; null = deviné d'après le titre, 'none' = sans type (couleur libre)
  const [category, setCategory] = useState(activity?.category ?? null);
  const guessedType = guessEventType(title);
  const effectiveType = category === 'none' ? null : (category ?? guessedType);

  const toggleQuest = (id) =>
    setQuestIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleDay = (d) => {
    setRecurDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    const base = {
      title: title.trim(),
      time: isAllDay ? '' : time,
      endTime: isAllDay ? '' : endTime,
      color,
      id: activity?.id ?? Date.now(),
      // Toujours présents, pour qu'un lien ou un type retiré disparaisse aussi à la modification
      questIds,
      category,
      // Toujours transmis : une clé absente ne supprime rien, décocher « toute la
      // journée » ou revenir à un seul jour laissait donc l'ancienne valeur en place.
      allDay: isAllDay || undefined,
      endDayOffset:
        endDayOffset > 0 && !isRecurring && !isAllDay ? endDayOffset : undefined,
      // Sans sélecteur de date, on n'envoie pas de jour cible : handleEdit déduit
      // alors le jour stocké de l'événement lui-même, conversion d'après-minuit incluse.
      ...(isEditMode && !isRecurring && canMoveDate
        ? { targetDay, targetWeekShift: weekShift }
        : {}),
    };

    if (isEditMode) {
      onEdit({ ...base, days: isRecurring ? recurDays : undefined });
    } else if (isRecurring) {
      onAddRecurring({ ...base, days: recurDays.length > 0 ? recurDays : [effectiveDayIndex] });
    } else {
      onAdd(base);
    }
    onClose();
  };

  const maxOffset = 30;

  return (
    <div className="activity-form-overlay" onClick={onClose}>
      <div className="activity-form" onClick={(e) => e.stopPropagation()}>
        <h3>{isEditMode ? 'Modifier l\'activité' : 'Nouvelle activité'}</h3>
        <form onSubmit={handleSubmit}>

          <div className="form-group">
            <label>Titre *</label>
            <input
              autoFocus
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Réunion, Sport, Cours..."
            />
          </div>

          {/* Date modifiable depuis la semaine où l'événement est stocké : un report
              de plusieurs jours vu depuis une semaine ultérieure n'y est pas. */}
          {isEditMode && !isRecurring && !canMoveDate && (
            <p className="form-note">
              Événement commencé une semaine plus tôt : sa date se modifie depuis la
              semaine où il démarre.
            </p>
          )}
          {isEditMode && !isRecurring && canMoveDate && (
            <div className="form-group">
              <div className="day-picker-head">
                <label>Jour</label>
                {shiftedDays && (
                  <div className="week-shift-picker">
                    <button
                      type="button"
                      className="week-shift-btn"
                      onClick={() => setWeekShift((w) => w - 1)}
                      disabled={weekShift <= minWeekShift}
                      title="Semaine précédente"
                      aria-label="Semaine précédente"
                    >
                      &lsaquo;
                    </button>
                    <span className="week-shift-label">
                      {shortDate(shiftedDays[0])} – {shortDate(shiftedDays[6])}
                    </span>
                    <button
                      type="button"
                      className="week-shift-btn"
                      onClick={() => setWeekShift((w) => w + 1)}
                      title="Semaine suivante"
                      aria-label="Semaine suivante"
                    >
                      &rsaquo;
                    </button>
                  </div>
                )}
              </div>
              <div className="day-picker-row">
                {DAY_LABELS.map((name, idx) => {
                  const d = shiftedDays?.[idx];
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`day-picker-btn${targetDay === idx ? ' active' : ''}`}
                      onClick={() => setTargetDay(idx)}
                    >
                      <span className="dpb-name">{name}</span>
                      {d && <span className="dpb-date">{d.getDate()}</span>}
                    </button>
                  );
                })}
              </div>
              {weekShift !== 0 && (
                <p className="week-shift-note">
                  <span>Déplacé vers la semaine du {shortDate(shiftedDays[0])}.</span>
                  <button
                    type="button"
                    className="week-shift-reset"
                    onClick={() => setWeekShift(0)}
                  >
                    Revenir à la semaine affichée
                  </button>
                </p>
              )}
            </div>
          )}

          <div className="form-group recur-toggle">
            <label>
              <input
                type="checkbox"
                checked={isAllDay}
                onChange={(e) => {
                  setIsAllDay(e.target.checked);
                  if (e.target.checked) { setTime(''); setEndTime(''); setEndDayOffset(0); }
                }}
              />
              Toute la journée
            </label>
          </div>

          {!isAllDay && (
            <>
              <div className="form-group">
                <label>Horaire <span className="field-hint">(optionnel)</span></label>
                <div className="time-range-row">
                  <TimePicker
                    value={time}
                    onChange={(v) => { setTime(v); if (!v) { setEndTime(''); setEndDayOffset(0); } }}
                  />
                  <span className="time-range-sep">→</span>
                  <TimePicker
                    value={endTime}
                    onChange={setEndTime}
                    disabled={!time}
                  />
                </div>
              </div>
              {endDayOffset > 0 && endDate && (
                <p className="form-note">
                  L&rsquo;heure de fin est celle du dernier jour, le {longDate(endDate)}.
                </p>
              )}
              {endDayOffset === 0 && hasTimeOverlap(time, endTime, existingActivities) && (
                <p className="overlap-warning">
                  <TriangleAlert size={14} aria-hidden="true" />
                  Ce créneau se superpose à une activité existante.
                </p>
              )}
              {!isRecurring && maxOffset > 0 && (
                <div className="form-group">
                  <label>Durée (jours)</label>
                  <input
                    type="number"
                    min={1}
                    max={maxOffset + 1}
                    placeholder="1"
                    value={endDayOffset === 0 ? '' : endDayOffset + 1}
                    onChange={(e) => {
                      const v = e.target.value;
                      setEndDayOffset(v === '' ? 0 : Math.min(maxOffset, Math.max(0, Number(v) - 1)));
                    }}
                  />
                </div>
              )}
            </>
          )}

          <div className="form-group">
            <label>
              Type
              {category === null && guessedType && (
                <span className="field-hint"> (deviné d’après le titre)</span>
              )}
            </label>
            <div className="type-picker">
              {EVENT_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`type-chip ${effectiveType === t.id ? 'selected' : ''}`}
                  style={{ '--type-color': t.color }}
                  // Recliquer le type choisi revient au type deviné
                  onClick={() => setCategory(category === t.id ? null : t.id)}
                >
                  <span className="type-chip-dot" />
                  {t.label}
                </button>
              ))}
              <button
                type="button"
                className={`type-chip ${effectiveType === null ? 'selected' : ''}`}
                style={{ '--type-color': color }}
                onClick={() => setCategory(category === 'none' ? null : 'none')}
              >
                <span className="type-chip-dot" />
                Autre
              </button>
            </div>
            {/* Sans type, la couleur se choisit librement */}
            {effectiveType === null && (
              <div className="color-picker">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`color-dot ${c === color ? 'selected' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
            )}
          </div>

          {quests.length > 0 && (
            <div className="form-group">
              <label>Compte pour la quête <span className="field-hint">(cocher ✓ l’événement la compte)</span></label>
              <div className="recur-days-picker">
                {quests.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className={`recur-day-btn ${questIds.includes(q.id) ? 'active' : ''}`}
                    onClick={() => toggleQuest(q.id)}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="form-group recur-toggle">
            <label>
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                disabled={isEditMode}
              />
              Répéter chaque semaine
              {isEditMode && isRecurring && <span className="recur-edit-note"> (récurrence)</span>}
            </label>
          </div>

          {isRecurring && (
            <div className="form-group">
              <label>Jours</label>
              <div className="recur-days-picker">
                {DAY_LABELS.map((name, d) => (
                  <button
                    key={d}
                    type="button"
                    className={`recur-day-btn ${recurDays.includes(d) ? 'active' : ''}`}
                    onClick={() => toggleDay(d)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="form-actions">
            {isEditMode && onDelete && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => { onDelete(); onClose(); }}
              >
                Supprimer
              </button>
            )}
            <button type="button" className="btn-secondary" onClick={onClose}>Annuler</button>
            <button type="submit" className="btn-primary">
              {isEditMode ? 'Enregistrer' : 'Ajouter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
