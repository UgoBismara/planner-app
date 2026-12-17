import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useLocalStorage, writeStoredValue } from "../../hooks/useLocalStorage";
import {
  PSG_UCL_FIXTURES,
  PSG_UCL_COLOR,
  PSG_UCL_TIME,
  PSG_UCL_END_TIME,
  PSG_UCL_SEED_KEY,
} from "../../data/psgChampionsLeague";
import ActivityForm from "./ActivityForm";
import EventSearchModal from "./EventSearchModal";
import { IDEAS_KEY } from "../../data/ideas";
import {
  QUESTS_KEY,
  QUEST_LOG_KEY,
  WEEK_LOG_KEY,
  MAX_WEEK_GOALS,
  dateKey as questDateKey,
  weekKeyOf,
  emptyWeek,
  weeklyQuestsOn,
  computeWeekProgress,
  adjustSuggestion,
  dailyQuestsOn,
  installedDays,
  isInstalling,
  computeProgress,
  typeOf as questTypeOf,
  isDailyQuest,
} from "../../data/quests";
import EventTypeLegend from "./EventTypeLegend";
import { eventColor, eventLabel, eventTypeId, DEFAULT_EVENT_COLOR } from "../../data/eventTypes";
import { planSubjectFor } from "../../data/questsPlan";
import {
  occurrenceKey,
  seriesChanges,
  editSeries,
  editSeriesFrom,
  clearOverrideFields,
  isPastPart,
} from "../../data/recurringSeries";
import WeekQuests from "../Quests/WeekQuests";
import RescheduleModal from "./RescheduleModal";
import {
  CalendarArrowDown,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Pin,
  Search,
  TriangleAlert,
} from "lucide-react";
import { QuestTypeIcon } from "../Icons";
import "./WeekPlanner.css";

function getWeekKeyForDate(date) {
  const dow = (date.getDay() + 6) % 7;
  const monday = new Date(date);
  monday.setDate(date.getDate() - dow);
  monday.setHours(0, 0, 0, 0);
  return `planner_week_${monday.getFullYear()}_${String(getWeekNumber(monday)).padStart(2, "0")}`;
}

function getWeekKey(weekOffset) {
  const now = new Date();
  const dayOfWeek = now.getDay() === 0 ? 6 : now.getDay() - 1;
  const monday = new Date(now);
  monday.setDate(now.getDate() - dayOfWeek + weekOffset * 7);
  const year = monday.getFullYear();
  const week = getWeekNumber(monday);
  return `planner_week_${year}_${String(week).padStart(2, "0")}`;
}

function getWeekNumber(date) {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

// Inverse de getWeekNumber : (annee ISO, semaine, jour 0=lundi) -> date locale.
// Le garde-fou recale d un cran si l arrondi ISO tombe sur la semaine voisine.
function dateFromIsoWeek(year, week, dayIndex) {
  const jan4 = new Date(year, 0, 4);
  const monday = new Date(jan4);
  monday.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (week - 1) * 7);
  monday.setHours(0, 0, 0, 0);
  const d = new Date(monday);
  d.setDate(monday.getDate() + dayIndex);
  const got = getWeekNumber(d);
  if (got !== week) d.setDate(d.getDate() + (got > week ? -7 : 7));
  return d;
}

function getMondayOfWeek(weekOffset) {
  const now = new Date();
  const dayOfWeek = now.getDay() === 0 ? 6 : now.getDay() - 1;
  const monday = new Date(now);
  monday.setDate(now.getDate() - dayOfWeek + weekOffset * 7);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

// Same key convention as days[i].toISOString().split("T")[0]: the date is first
// normalised to local midnight so the UTC shift is identical for every day key.
function toDayKey(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.toISOString().split("T")[0];
}

// « mardi 4 novembre » : annonce ou un element deplace a atterri
function formatDayLong(date) {
  return date.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

// Retire les champs calcules a l'affichage (prefixe _) avant de stocker un evenement :
// ils sont recalcules a la lecture, et seraient faux dans une autre semaine.
function stripComputed(activity) {
  const clean = {};
  Object.entries(activity).forEach(([k, v]) => {
    if (!k.startsWith("_")) clean[k] = v;
  });
  return clean;
}

function getDaysOfWeek(weekOffset) {
  const monday = getMondayOfWeek(weekOffset);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

function getMobileMonthLabel(weekOffset) {
  const monday = getMondayOfWeek(weekOffset);
  const label = monday.toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatMonthYear(date) {
  const label = date.toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Titre de la semaine (relatif quand c'est parlant) et ses dates en sous-titre
function formatWeekLabel(weekOffset) {
  const days = getDaysOfWeek(weekOffset);
  const fmt = (d) =>
    d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  const range = `${fmt(days[0])} – ${fmt(days[6])}`;
  const relative = {
    0: "Cette semaine",
    [-1]: "Semaine dernière",
    1: "Semaine prochaine",
  }[weekOffset];
  return { title: relative ?? range, range: relative ? range : null };
}

function getDefaultRecurring() {
  return [];
}

function roundUpTo30(min) {
  return Math.ceil(min / 30) * 30;
}

function findFreeSlots(
  weekData,
  recurring,
  durationMin,
  days = null,
  searchEnd = 22 * 60,
) {
  const now = new Date();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const slots = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
    // Skip past days
    if (days) {
      const d = new Date(days[dayIndex]);
      d.setHours(0, 0, 0, 0);
      if (d < today) continue;
    }

    // For today: start after current time; for future days: start at 8:00
    const isToday = days
      ? days[dayIndex].toDateString() === now.toDateString()
      : false;
    const searchStart = isToday ? Math.max(8 * 60, currentMinutes + 5) : 8 * 60;

    const recurringForDay = recurring.filter((r) => r.days.includes(dayIndex));
    const weekActivities = (weekData[dayIndex] || []).filter(
      (a) => !String(a.id).startsWith("default_"),
    );
    const busy = [];
    for (const a of [...recurringForDay, ...weekActivities]) {
      if (!a.time) continue;
      const start = timeToMinutes(a.time);
      const end = a.endTime ? timeToMinutes(a.endTime) : start + 30;
      if (end > searchStart && start < searchEnd) {
        busy.push([Math.max(start, searchStart), Math.min(end, searchEnd)]);
      }
    }
    busy.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [s, e] of busy) {
      if (merged.length === 0 || s > merged[merged.length - 1][1]) {
        merged.push([s, e]);
      } else {
        merged[merged.length - 1][1] = Math.max(
          merged[merged.length - 1][1],
          e,
        );
      }
    }
    let cursor = roundUpTo30(searchStart);
    for (const [busyStart, busyEnd] of merged) {
      if (busyStart - cursor >= durationMin) {
        slots.push({ dayIndex, start: cursor, end: cursor + durationMin });
      }
      cursor = Math.max(cursor, roundUpTo30(busyEnd));
    }
    if (searchEnd - cursor >= durationMin) {
      slots.push({ dayIndex, start: cursor, end: cursor + durationMin });
    }
  }
  return slots;
}

const DAY_NAMES = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const DEFAULT_START_HOUR = 7;
const END_HOUR = 26;
const MULTIDAY_DISPLAY_END = `${String(END_HOUR % 24).padStart(2, "0")}:00`;
// Hours 00:xx … (END_HOUR%24 - 1):xx belong to the next calendar day
const POST_MIDNIGHT_MAX_HOUR = END_HOUR % 24; // = 2
// Times before this belong to the previous visual day; it is also the earliest
// hour the grid can start at, so [DAY_WRAP_MIN, END_HOUR] covers a full 24h.
const DAY_WRAP_MIN = POST_MIDNIGHT_MAX_HOUR * 60;

function isPostMidnight(time) {
  if (!time) return false;
  return parseInt(time.split(":")[0], 10) < POST_MIDNIGHT_MAX_HOUR;
}

function timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

// Handles post-midnight times: "00:30" → 1470 instead of 30, so they position correctly after 24h
function timeToCalMin(timeStr) {
  const min = timeToMinutes(timeStr);
  return min < DAY_WRAP_MIN ? min + 24 * 60 : min;
}

// An end time never precedes its start: "02:00" closing a block that opened at
// 07:00 (multi-day carryover) or at 01:00 (post-midnight) means the next morning.
function timeToCalEnd(startStr, endStr) {
  const start = timeToCalMin(startStr);
  const end = timeToCalMin(endStr);
  return end <= start ? end + 24 * 60 : end;
}

// The grid opens at 07:00 but stretches upward when the week holds earlier events,
// so a 06:00 workout is visible instead of falling outside the rendered window.
function computeGridStartHour(days, weekKey, weekData, recurring, exceptions, recurringOverrides) {
  let earliest = DEFAULT_START_HOUR;
  const consider = (time) => {
    if (!time || isPostMidnight(time)) return;
    const h = Math.floor(timeToMinutes(time) / 60);
    if (h < earliest) earliest = h;
  };
  for (let i = 0; i < 7; i++) {
    const dateStr = days[i].toISOString().split("T")[0];
    for (const r of recurring) {
      if (!r.days?.includes(i)) continue;
      if (r.startDate && dateStr < r.startDate) continue;
      if (r.endDate && dateStr > r.endDate) continue;
      const key = occurrenceKey(r, weekKey, i);
      if (exceptions.includes(key)) continue;
      consider(recurringOverrides[key]?.time ?? r.time);
    }
    for (const a of weekData[i] || []) {
      if (!a.allDay) consider(a.time);
    }
  }
  return Math.max(POST_MIDNIGHT_MAX_HOUR, earliest);
}

// Événement qui occupe la colonne entière : plusieurs jours, ou toute la journée.
// Il ne concourt pas pour la largeur, sinon il écraserait de moitié les activités qui
// ont lieu pendant lui ; il passe en fond et leur laisse toute la place.
function isSpanBlock(a) {
  return Boolean(a.allDay || (a.endDayOffset ?? 0) > 0 || a._isContinuation);
}

// Liseré laissé à gauche à chaque bandeau, pour qu'il reste visible et cliquable
// sous les activités posées par-dessus.
const SPAN_RIBBON_PX = 10;

// Assigns each timed event a column index so that overlapping events share space side by side.
function computeLayout(timedEvents) {
  if (timedEvents.length === 0) return [];
  const getStart = (e) => timeToCalMin(e._displayTime ?? e.time);
  const getEnd = (e) => {
    const end = e._displayEndTime ?? e.endTime;
    const start = e._displayTime ?? e.time;
    return end ? timeToCalEnd(start, end) : timeToCalMin(start) + 30;
  };
  const overlaps = (a, b) => getStart(a) < getEnd(b) && getEnd(a) > getStart(b);

  const sorted = [...timedEvents].sort((a, b) => getStart(a) - getStart(b));

  // Greedy column assignment: place each event in the first column where no overlap exists
  const colEnds = []; // colEnds[c] = end time of the last event placed in column c
  const colOf = new Map();
  for (const ev of sorted) {
    let placed = false;
    for (let c = 0; c < colEnds.length; c++) {
      if (colEnds[c] <= getStart(ev)) {
        colEnds[c] = getEnd(ev);
        colOf.set(ev.id, c);
        placed = true;
        break;
      }
    }
    if (!placed) {
      colOf.set(ev.id, colEnds.length);
      colEnds.push(getEnd(ev));
    }
  }

  // For each event, totalCols = highest column index among all events overlapping with it, + 1
  return sorted.map((ev) => {
    const colIndex = colOf.get(ev.id);
    let maxCol = colIndex;
    for (const other of sorted) {
      if (other.id !== ev.id && overlaps(ev, other)) {
        const c = colOf.get(other.id);
        if (c > maxCol) maxCol = c;
      }
    }
    return { ...ev, _colIndex: colIndex, _totalCols: maxCol + 1 };
  });
}

const MIN_WEEK_MONDAY = new Date("2026-03-16T00:00:00");
const MIN_WEEK_STR = MIN_WEEK_MONDAY.toISOString().split("T")[0];

function MobileMonthView({
  year,
  month,
  recurring,
  exceptions,
  recurringOverrides,
  recurringDone,
  selectedMonthDay,
  onDayTap,
  onGoToDay,
  onAddEvent,
  onToggleDone,
}) {
  const todayStr = new Date().toISOString().split("T")[0];
  const DOW_LABELS = ["L", "M", "M", "J", "V", "S", "D"];

  const firstDay = new Date(year, month, 1);
  const startDow = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < startDow; i++) {
    cells.push(new Date(year, month, 1 - startDow + i));
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(new Date(year, month, d));
  }
  while (cells.length % 7 !== 0) {
    const last = cells[cells.length - 1];
    const next = new Date(last);
    next.setDate(last.getDate() + 1);
    cells.push(next);
  }

  const getEventsForDate = (date) => {
    const dayIndex = (date.getDay() + 6) % 7;
    const dayDateStr = date.toISOString().split("T")[0];
    const wk = getWeekKeyForDate(date);

    const recurEvents = recurring
      .filter((r) => r.days.includes(dayIndex))
      .filter((r) => !r.startDate || dayDateStr >= r.startDate)
      .filter((r) => !r.endDate || dayDateStr <= r.endDate)
      .filter((r) => !exceptions.includes(occurrenceKey(r, wk, dayIndex)))
      // Titre ou horaire modifié pour cette occurrence (ex. la séance du jour d'un plan)
      .map((r) => ({ ...r, ...(recurringOverrides?.[occurrenceKey(r, wk, dayIndex)] || {}) }));

    let oneTimeEvents = [];
    try {
      const stored = localStorage.getItem(wk);
      if (stored) {
        const data = JSON.parse(stored);
        oneTimeEvents = data[dayIndex] || [];
        // Inclure les événements multi-jours démarrés avant ce jour dans la même semaine
        for (let j = 0; j < dayIndex; j++) {
          (data[j] || []).forEach((a) => {
            if ((a.endDayOffset ?? 0) >= dayIndex - j) {
              oneTimeEvents = [...oneTimeEvents, a];
            }
          });
        }
      }
    } catch {
      // ignore localStorage read errors
    }

    const isEventDone = (event) => {
      if (event.days !== undefined) {
        return recurringDone.includes(occurrenceKey(event, wk, dayIndex));
      }
      return !!event.done;
    };

    return [...recurEvents, ...oneTimeEvents]
      .sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"))
      .filter((e) => !isEventDone(e));
  };

  const getDots = (date) => {
    return getEventsForDate(date)
      .map((e) => eventColor(e))
      .filter((c, i, arr) => arr.indexOf(c) === i)
      .slice(0, 3);
  };

  const previewEvents = selectedMonthDay
    ? getEventsForDate(selectedMonthDay)
    : [];
  const previewLabel = selectedMonthDay
    ? selectedMonthDay.toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      })
    : "";

  return (
    <div className="mobile-month-view">
      <div className="mobile-month-dow-header">
        {DOW_LABELS.map((d, i) => (
          <span key={i} className="mobile-month-dow">
            {d}
          </span>
        ))}
      </div>
      <div className="mobile-month-grid">
        {cells.map((date, idx) => {
          const dateStr = date.toISOString().split("T")[0];
          const inMonth = date.getMonth() === month;
          const isToday = dateStr === todayStr;
          const isSelected =
            selectedMonthDay &&
            date.toDateString() === selectedMonthDay.toDateString();
          const dots = inMonth ? getDots(date) : [];
          return (
            <button
              key={idx}
              className={`mobile-month-day${!inMonth ? " out-month" : ""}${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
              onClick={() => inMonth && onDayTap(date)}
            >
              <span className="mobile-month-num">{date.getDate()}</span>
              {dots.length > 0 && (
                <div className="mobile-month-dots">
                  {dots.map((c, i) => (
                    <span
                      key={i}
                      className="mobile-month-dot"
                      style={{ background: c }}
                    />
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Aperçu rapide du jour sélectionné */}
      {selectedMonthDay && (
        <div className="mobile-day-preview">
          <div className="mobile-day-preview-header">
            <span className="mobile-day-preview-title">
              {previewLabel.charAt(0).toUpperCase() + previewLabel.slice(1)}
            </span>
            <button
              className="mobile-day-preview-add"
              onClick={() => onAddEvent(selectedMonthDay)}
            >
              + Ajouter
            </button>
            <button
              className="mobile-day-preview-goto"
              onClick={() => onGoToDay(selectedMonthDay)}
            >
              Voir →
            </button>
          </div>
          {previewEvents.length === 0 ? (
            <p className="mobile-day-preview-empty">Aucun événement</p>
          ) : (
            <ul className="mobile-day-preview-list">
              {previewEvents.map((event, i) => (
                <li key={i} className="mobile-day-preview-item">
                  <span
                    className="mobile-day-preview-dot"
                    style={{ background: eventColor(event) }}
                  />
                  <span className="mobile-day-preview-name">{eventLabel(event)}</span>
                  {event.time && (
                    <span className="mobile-day-preview-time">
                      {event.time}
                      {event.endTime ? ` – ${event.endTime}` : ""}
                    </span>
                  )}
                  <button
                    className="mobile-day-preview-check"
                    onClick={() => onToggleDone(event, selectedMonthDay)}
                    title="Valider"
                  >
                    ✓
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function MiniCalendar({ weekOffset, onSelectWeek, onClose }) {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });
  const year = month.getFullYear();
  const m = month.getMonth();
  const firstDay = new Date(year, m, 1);
  const startDow = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
  const daysInMonth = new Date(year, m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, m, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const currentMonday = getMondayOfWeek(weekOffset);

  return (
    <div className="mini-cal" onClick={(e) => e.stopPropagation()}>
      <div className="mini-cal-header">
        <button onClick={() => setMonth(new Date(year, m - 1, 1))}>‹</button>
        <span>
          {firstDay.toLocaleDateString("fr-FR", {
            month: "long",
            year: "numeric",
          })}
        </span>
        <button onClick={() => setMonth(new Date(year, m + 1, 1))}>›</button>
      </div>
      <div className="mini-cal-grid">
        {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
          <span key={i} className="mini-cal-dow">
            {d}
          </span>
        ))}
        {cells.map((date, idx) => {
          if (!date) return <span key={idx} />;
          const cellMonday = new Date(date);
          const dow = cellMonday.getDay() === 0 ? 6 : cellMonday.getDay() - 1;
          cellMonday.setDate(cellMonday.getDate() - dow);
          const isCurrentWeek =
            cellMonday.getTime() === currentMonday.getTime();
          const isToday_ = date.getTime() === today.getTime();
          const dateStr = date.toISOString().split("T")[0];
          const isPast = dateStr < MIN_WEEK_STR;
          return (
            <button
              key={idx}
              className={`mini-cal-day${isToday_ ? " mini-today" : ""}${isCurrentWeek ? " mini-current-week" : ""}${isPast ? " mini-disabled" : ""}`}
              disabled={isPast}
              onClick={() => {
                const offset = Math.round(
                  (cellMonday - getMondayOfWeek(0)) / (7 * 86400000),
                );
                onSelectWeek(offset);
                onClose();
              }}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function WeekPlanner({ weekOffset, setWeekOffset }) {
  const minWeekOffset = Math.round(
    (MIN_WEEK_MONDAY - getMondayOfWeek(0)) / (7 * 86400000),
  );
  const weekKey = getWeekKey(weekOffset);
  const prevWeekKey = getWeekKey(weekOffset - 1);
  const prevPrevWeekKey = getWeekKey(weekOffset - 2);
  const prevPrevPrevWeekKey = getWeekKey(weekOffset - 3);
  const [weekData, setWeekData] = useLocalStorage(
    weekKey,
    Array.from({ length: 7 }, () => []),
  );
  const [prevWeekData, setPrevWeekData] = useLocalStorage(
    prevWeekKey,
    Array.from({ length: 7 }, () => []),
  );
  const [prevPrevWeekData, setPrevPrevWeekData] = useLocalStorage(
    prevPrevWeekKey,
    Array.from({ length: 7 }, () => []),
  );
  const [prevPrevPrevWeekData, setPrevPrevPrevWeekData] = useLocalStorage(
    prevPrevPrevWeekKey,
    Array.from({ length: 7 }, () => []),
  );
  const [recurring, setRecurring] = useLocalStorage(
    "planner_recurring",
    getDefaultRecurring(),
  );
  const [exceptions, setExceptions] = useLocalStorage(
    "planner_recurring_exceptions",
    [],
  );
  const [recurringDone, setRecurringDone] = useLocalStorage(
    "planner_recurring_done",
    [],
  );
  const [recurringOverrides, setRecurringOverrides] = useLocalStorage(
    "planner_recurring_overrides",
    {},
  );
  const [pendingRecurringEdit, setPendingRecurringEdit] = useState(null); // { original, updated, storedDay }
  const days = getDaysOfWeek(weekOffset);

  // ── Écriture dans une semaine quelconque ───────────────────────
  // Par l'état React quand la semaine visée est déjà montée (sinon son affichage
  // resterait périmé), sinon droit dans le stockage et Firestore.
  const liveWeekSetters = {
    [weekKey]: setWeekData,
    [prevWeekKey]: setPrevWeekData,
    [prevPrevWeekKey]: setPrevPrevWeekData,
    [prevPrevPrevWeekKey]: setPrevPrevPrevWeekData,
  };
  // La semaine visée peut n'avoir jamais été ouverte (absente) ou être incomplète
  const normalizeWeek = (base) => {
    const next = Array.from({ length: 7 }, () => []);
    if (Array.isArray(base))
      base.forEach((day, i) => {
        if (i < 7 && Array.isArray(day)) next[i] = day;
      });
    return next;
  };
  const writeWeek = (key, updater) => {
    const live = liveWeekSetters[key];
    if (live) {
      live((prev) => updater(prev));
      return;
    }
    // Semaine non montée : le stockage local est mis à jour tout de suite, pour qu'elle
    // soit juste dès qu'on l'ouvre, writeStoredValue n'étant pas immédiat (il lit
    // d'abord Firestore). L'écriture est répétable sans doublon, les deux passages
    // peuvent donc s'appliquer dans n'importe quel ordre.
    try {
      const item = window.localStorage.getItem(key);
      window.localStorage.setItem(
        key,
        JSON.stringify(updater(item !== null ? JSON.parse(item) : null)),
      );
    } catch {
      // Stockage indisponible : writeStoredValue reste la seule écriture
    }
    writeStoredValue(key, updater);
  };

  // ── Fenêtre horaire affichée (07:00 par défaut, étendue vers le haut si besoin) ──
  const START_HOUR = computeGridStartHour(
    days,
    weekKey,
    weekData,
    recurring,
    exceptions,
    recurringOverrides,
  );
  const START_MIN = START_HOUR * 60;
  const HOURS = Array.from(
    { length: END_HOUR - START_HOUR },
    (_, i) => START_HOUR + i,
  );
  const MULTIDAY_DISPLAY_START = `${String(START_HOUR).padStart(2, "0")}:00`;

  // Fin d'un événement de plusieurs jours, telle qu'elle s'affiche sur son dernier jour.
  // Sans heure de fin, le bloc va jusqu'au bas de la journée. Une fin antérieure à
  // l'ouverture de la grille (ou pile dessus) n'a pas de hauteur : timeToCalEnd la
  // renverrait au lendemain et le bloc remplirait tout le dernier jour, d'où le filet.
  const multidayEnd = (endTime) => {
    if (!endTime) return MULTIDAY_DISPLAY_END;
    return timeToCalMin(endTime) > timeToCalMin(MULTIDAY_DISPLAY_START)
      ? endTime
      : `${String(START_HOUR).padStart(2, "0")}:30`;
  };

  const minutesToTime = (min) => {
    const clamped = Math.max(START_MIN, Math.min(END_HOUR * 60 - 1, min));
    const h = Math.floor(clamped / 60) % 24;
    const m = clamped % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };
  // Clamped to the window so a block spanning past its edges (multi-day carryover
  // ending before START_HOUR, say) stays visible instead of rendering off-grid.
  const clampToWindow = (calMin) =>
    Math.max(START_MIN, Math.min(END_HOUR * 60, calMin));
  // minToFrac / fracToMin : échelle non linéaire, définie plus bas (heures vides compressées)
  const toTopPct = (timeStr) => `${minToFrac(timeToCalMin(timeStr)) * 100}%`;
  const toHeightPct = (startStr, endStr) => {
    const height =
      minToFrac(timeToCalEnd(startStr, endStr)) - minToFrac(timeToCalMin(startStr));
    return `${Math.max(height, 0) * 100}%`;
  };
  const [dailyGoals, setDailyGoals] = useLocalStorage(
    "planner_daily_goals",
    {},
  );
  // Sert a proposer les idees d objectif dans le formulaire du jour, et a cocher
  // l idee quand l objectif qui en decoule est valide.
  const [ideas, setIdeas] = useLocalStorage(IDEAS_KEY, []);
  // Quêtes : définies dans l'onglet Quêtes, cochées ici jour par jour
  const [quests, setQuests] = useLocalStorage(QUESTS_KEY, []);
  const [questLog, setQuestLog] = useLocalStorage(QUEST_LOG_KEY, {});
  const [weekQuestLog, setWeekQuestLog] = useLocalStorage(WEEK_LOG_KEY, {});
  const [editingGoal, setEditingGoal] = useState(null); // { dayIndex, goalId, text }
  const [activeFormDay, setActiveFormDay] = useState(null);
  const [editingActivity, setEditingActivity] = useState(null);
  const [showMiniCal, setShowMiniCal] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  // Confirme ou un element deplace a atterri, avec un raccourci pour y aller
  const [moveNotice, setMoveNotice] = useState(null); // { text, weekOffset }
  // Objectif dont la rangee de jours est ouverte, pour changer de jour en un clic
  const [dayPickerGoal, setDayPickerGoal] = useState(null); // { dayIndex, goalId }
  // Objectif (ou groupe) en train d'être glissé par sa poignée ; les positions sont
  // appliquées directement au DOM pendant le geste, l'ordre n'est enregistré qu'au lâcher
  const goalDragRef = useRef(null);
  const [reportingActivity, setReportingActivity] = useState(null);
  const [mobileDay, setMobileDay] = useState(() => {
    const d = getDaysOfWeek(0);
    const todayIdx = d.findIndex(
      (day) => day.toDateString() === new Date().toDateString(),
    );
    return todayIdx >= 0 ? todayIdx : 0;
  });
  const [deletingRecurring, setDeletingRecurring] = useState(null); // { activity, dayIndex }
  const [mobileView, setMobileView] = useState("day");
  const [mobileMonthDate, setMobileMonthDate] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedMonthDay, setSelectedMonthDay] = useState(() => new Date());
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);

  // ── Drag state ──────────────────────────────────────────────────
  const [isDragging, setIsDragging] = useState(false);
  const [preview, setPreview] = useState(null); // { targetDayIndex, newTime, newEndTime }
  const dragRef = useRef(null); // { activity, dayIndex, offsetY, startX, startY, isDragging, currentPreview }
  const longPressTimerRef = useRef(null); // arme le drag tactile sur mobile après un appui long
  const dayColRefs = useRef([]); // refs to each .cal-day-col element
  const applyDropRef = useRef(null);
  const computePreviewRef = useRef(null);
  const swipeWeekRef = useRef(null);
  const calWrapperRef = useRef(null);
  const calBodyRef = useRef(null);
  const plannerRef = useRef(null);
  const weekNavRef = useRef(null);
  const mobileHeaderRef = useRef(null);
  const dayTabsRef = useRef(null);

  // Swipe sur la barre des onglets → changer de semaine
  const handleTabsSwipeStart = (e) => {
    swipeWeekRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const handleTabsSwipeEnd = (e) => {
    if (!swipeWeekRef.current) return;
    const dx = e.changedTouches[0].clientX - swipeWeekRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeWeekRef.current.y;
    swipeWeekRef.current = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) {
      // Swipe gauche = semaine précédente, atterrir sur dimanche
      if (mobileView === "day" && weekOffset > minWeekOffset) {
        swipeWeekChangeRef.current = true;
        setWeekOffset((o) => o - 1);
        setMobileDay(6);
      } else if (mobileView === "month")
        setMobileMonthDate(
          (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1),
        );
    } else {
      // Swipe droit = semaine suivante, atterrir sur lundi
      if (mobileView === "day") {
        swipeWeekChangeRef.current = true;
        setWeekOffset((o) => o + 1);
        setMobileDay(0);
      } else
        setMobileMonthDate(
          (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
        );
    }
  };

  // Swipe dans le calendrier via listeners natifs (contourne le scroll vertical)
  // Le bandeau de confirmation s'efface de lui-meme
  useEffect(() => {
    if (!moveNotice) return;
    const t = setTimeout(() => setMoveNotice(null), 8000);
    return () => clearTimeout(t);
  }, [moveNotice]);

  const mobileDayRef = useRef(mobileDay);
  const weekOffsetRef = useRef(weekOffset);
  const minWeekOffsetRef = useRef(minWeekOffset);
  const psgSeedStartedRef = useRef(false); // le drapeau n'est posé qu'en fin de seeding, ce ref couvre l'intervalle
  const swipeWeekChangeRef = useRef(false); // empêche le reset de mobileDay après un swipe ou « Voir » depuis le mois
  useEffect(() => {
    mobileDayRef.current = mobileDay;
  }, [mobileDay]);
  useEffect(() => {
    weekOffsetRef.current = weekOffset;
  }, [weekOffset]);
  useEffect(() => {
    minWeekOffsetRef.current = minWeekOffset;
  }, [minWeekOffset]);

  // La grille occupe AU MOINS la hauteur restante de l'écran, quelle que soit la taille
  // du bandeau et de la légende au-dessus (recalculé à chaque rendu et redimensionnement).
  // Une semaine chargée l'allonge au-delà : c'est la page qui défile, pas la grille.
  // Style posé directement : pas d'état, donc pas de rendu supplémentaire.
  useLayoutEffect(() => {
    const fit = () => {
      const el = calBodyRef.current;
      if (!el) return;
      // Haut mesuré par rapport au document : la valeur ne bouge pas avec le défilement
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.minHeight = `${Math.max(360, Math.round(window.innerHeight - top - 12))}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  });

  // Barres de navigation collantes : chacune se cale sous la precedente, donc il faut
  // leur hauteur reelle. L en-tete de l application est colle sur ordinateur mais
  // masque sur telephone, et les barres mobiles sont masquees sur ordinateur : les
  // elements caches mesurent 0, la meme somme marche donc dans les deux cas.
  useLayoutEffect(() => {
    const root = plannerRef.current;
    if (!root) return;
    const measure = () => {
      const h = (el) => (el ? Math.round(el.getBoundingClientRect().height) : 0);
      root.style.setProperty(
        "--sticky-top",
        `${h(document.querySelector(".app-header"))}px`,
      );
      root.style.setProperty(
        "--sticky-nav-h",
        `${h(weekNavRef.current) + h(mobileHeaderRef.current)}px`,
      );
      root.style.setProperty("--sticky-tabs-h", `${h(dayTabsRef.current)}px`);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  });

  useEffect(() => {
    const el = calWrapperRef.current;
    if (!el) return;
    let startX = 0,
      startY = 0;
    const onStart = (e) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    };
    const onEnd = (e) => {
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
      const d = mobileDayRef.current;
      const wo = weekOffsetRef.current;
      const minWo = minWeekOffsetRef.current;
      if (dx < 0) {
        // Swipe gauche = jour précédent
        if (d > 0) {
          setMobileDay(d - 1);
        } else if (wo > minWo) {
          swipeWeekChangeRef.current = true;
          setWeekOffset(wo - 1);
          setMobileDay(6);
        }
      } else {
        // Swipe droit = jour suivant
        if (d < 6) {
          setMobileDay(d + 1);
        } else {
          swipeWeekChangeRef.current = true;
          setWeekOffset(wo + 1);
          setMobileDay(0);
        }
      }
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchend", onEnd);
    };
  }, [setMobileDay, setWeekOffset]);

  useEffect(() => {
    if (!showMiniCal) return;
    const close = () => setShowMiniCal(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [showMiniCal]);

  // Reset mobileDay to today (or 0) when the week changes (sauf si c'est un swipe)
  useEffect(() => {
    if (swipeWeekChangeRef.current) {
      swipeWeekChangeRef.current = false;
      return;
    }
    const d = getDaysOfWeek(weekOffset);
    const todayIdx = d.findIndex(
      (day) => day.toDateString() === new Date().toDateString(),
    );
    setMobileDay(todayIdx >= 0 ? todayIdx : 0);
  }, [weekOffset]);

  // Migration: add missing default recurring entries — runs only once ever (flag in localStorage)
  useEffect(() => {
    if (localStorage.getItem("planner_migration_v1")) return;
    const defaults = getDefaultRecurring();
    const existingIds = new Set(recurring.map((r) => r.id));
    const missing = defaults.filter((d) => !existingIds.has(d.id));
    if (missing.length > 0) {
      setRecurring((prev) => [...prev, ...missing]);
    }
    localStorage.setItem("planner_migration_v1", "1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Migration: recurring entries created before startDate existed (or whose startDate
  // was dropped by an "edit all") spilled onto every past week. Backfill it from the
  // creation timestamp encoded in the id so earlier dates are left alone.
  useEffect(() => {
    if (localStorage.getItem("planner_migration_recur_start")) return;
    let changed = false;
    const patched = recurring.map((r) => {
      if (r.startDate) return r;
      const m = /^recur_(\d{10,})$/.exec(String(r.id));
      if (!m) return r;
      const created = new Date(Number(m[1]));
      if (Number.isNaN(created.getTime())) return r;
      changed = true;
      return { ...r, startDate: toDayKey(created) };
    });
    if (changed) setRecurring(patched);
    localStorage.setItem("planner_migration_recur_start", "1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Matchs du PSG en Ligue des champions, ajoutés une seule fois. Ensuite ce sont des
  // événements ordinaires : déplaçables, modifiables, supprimables — et le drapeau les
  // empêche de revenir après suppression. L'id stable évite tout doublon si le seeding
  // est interrompu (hors ligne) et reprend au lancement suivant.
  useEffect(() => {
    if (localStorage.getItem(PSG_UCL_SEED_KEY) || psgSeedStartedRef.current) return;
    psgSeedStartedRef.current = true;
    let cancelled = false;

    (async () => {
      for (const fixture of PSG_UCL_FIXTURES) {
        const [y, m, d] = fixture.date.split("-").map(Number);
        const date = new Date(y, m - 1, d);
        const dayIndex = (date.getDay() + 6) % 7;

        const addFixture = (week) => {
          const next = Array.isArray(week)
            ? [...week]
            : Array.from({ length: 7 }, () => []);
          const day = next[dayIndex] || [];
          if (day.some((e) => e.id === fixture.id)) return null; // déjà présent
          next[dayIndex] = [
            ...day,
            {
              id: fixture.id,
              title: fixture.title,
              time: PSG_UCL_TIME,
              endTime: PSG_UCL_END_TIME,
              color: PSG_UCL_COLOR,
            },
          ];
          return next;
        };

        const fixtureWeekKey = getWeekKeyForDate(date);
        if (fixtureWeekKey === weekKey) {
          // Semaine affichée : passer par l'état React pour que le match apparaisse tout de suite
          setWeekData((prev) => addFixture(prev) ?? prev);
        } else {
          await writeStoredValue(fixtureWeekKey, addFixture);
        }
        if (cancelled) return;
      }
      localStorage.setItem(PSG_UCL_SEED_KEY, "1");
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cursor style during drag
  useEffect(() => {
    if (isDragging) document.body.classList.add("dragging-activity");
    else document.body.classList.remove("dragging-activity");
    return () => document.body.classList.remove("dragging-activity");
  }, [isDragging]);

  const getActivitiesForDay = (dayIndex) => {
    // Current day: exclude post-midnight events (they show in next day's column)
    const dayDateStr = days[dayIndex].toISOString().split("T")[0];
    const recurringForDay = recurring
      .filter((r) => r.days.includes(dayIndex))
      .filter((r) => !r.startDate || dayDateStr >= r.startDate)
      .filter((r) => !r.endDate || dayDateStr <= r.endDate)
      .filter((r) => !exceptions.includes(occurrenceKey(r, weekKey, dayIndex)))
      .map((r) => {
        const key = occurrenceKey(r, weekKey, dayIndex);
        const ov = recurringOverrides[key];
        return {
          ...r,
          ...(ov || {}),
          _recurring: true,
          _storedDayIndex: dayIndex,
        };
      })
      .filter((r) => !isPostMidnight(r.time));
    const weekActivities = (weekData[dayIndex] || [])
      .filter((a) => !String(a.id).startsWith("default_"))
      .filter((a) => !isPostMidnight(a.time))
      .map((a) => {
        const offset = a.endDayOffset ?? 0;
        if (a.allDay)
          return {
            ...a,
            _storedDayIndex: dayIndex,
            _displayTime: MULTIDAY_DISPLAY_START,
            _displayEndTime: MULTIDAY_DISPLAY_END,
          };
        if (offset > 0)
          return {
            ...a,
            _storedDayIndex: dayIndex,
            _displayEndTime: MULTIDAY_DISPLAY_END,
          };
        return { ...a, _storedDayIndex: dayIndex };
      });

    // Next day: its post-midnight events (00:xx–01:xx) appear at the bottom of this column
    // e.g. Wednesday 01:00 is the tail of Tuesday's column
    const nextIdx = dayIndex + 1;
    const nextDateStr =
      nextIdx < 7 ? days[nextIdx].toISOString().split("T")[0] : "";
    const nextMidnight =
      nextIdx < 7
        ? [
            ...recurring
              .filter((r) => r.days.includes(nextIdx))
              .filter((r) => !r.startDate || nextDateStr >= r.startDate)
              .filter((r) => !r.endDate || nextDateStr <= r.endDate)
              .filter(
                (r) => !exceptions.includes(occurrenceKey(r, weekKey, nextIdx)),
              )
              .filter((r) => isPostMidnight(r.time))
              .map((r) => ({
                ...r,
                _recurring: true,
                _storedDayIndex: nextIdx,
              })),
            ...(weekData[nextIdx] || [])
              .filter((a) => !String(a.id).startsWith("default_"))
              .filter((a) => isPostMidnight(a.time))
              .map((a) => ({ ...a, _storedDayIndex: nextIdx })),
          ]
        : [];

    // Carryover blocks from multi-day events starting on earlier days of the same week
    const carryover = [];
    for (let j = 0; j < dayIndex; j++) {
      for (const a of weekData[j] || []) {
        const offset = a.endDayOffset ?? 0;
        if (!offset || j + offset < dayIndex) continue;
        const isLastDay = j + offset === dayIndex;
        carryover.push({
          ...a,
          _storedDayIndex: j,
          _isContinuation: true,
          _isLastDay: isLastDay,
          _displayTime: MULTIDAY_DISPLAY_START,
          _displayEndTime: isLastDay
            ? multidayEnd(a.endTime)
            : MULTIDAY_DISPLAY_END,
        });
      }
    }

    // Carryover from past weeks (up to 3 weeks back covers ~28-day events)
    const pastWeeks = [
      { data: prevWeekData, setter: setPrevWeekData, weeksBack: 1 },
      { data: prevPrevWeekData, setter: setPrevPrevWeekData, weeksBack: 2 },
      {
        data: prevPrevPrevWeekData,
        setter: setPrevPrevPrevWeekData,
        weeksBack: 3,
      },
    ];
    for (const { data, setter, weeksBack } of pastWeeks) {
      for (let j = 0; j <= 6; j++) {
        for (const a of data[j] || []) {
          const offset = a.endDayOffset ?? 0;
          if (!offset) continue;
          const daysIntoCurrentWeek = j + offset - weeksBack * 7;
          if (daysIntoCurrentWeek < 0 || daysIntoCurrentWeek < dayIndex)
            continue;
          const isLastDay = daysIntoCurrentWeek === dayIndex;
          carryover.push({
            ...a,
            _storedDayIndex: j,
            _fromPastWeekSetter: setter,
            _weeksBack: weeksBack,
            _isContinuation: true,
            _isLastDay: isLastDay,
            _displayTime: MULTIDAY_DISPLAY_START,
            _displayEndTime: isLastDay
              ? multidayEnd(a.endTime)
              : MULTIDAY_DISPLAY_END,
          });
        }
      }
    }

    return [
      ...recurringForDay,
      ...weekActivities,
      ...nextMidnight,
      ...carryover,
    ];
  };

  // ── Drag: compute preview from mouse position ──────────────────
  const computePreview = (clientX, clientY) => {
    const ds = dragRef.current;
    if (!ds) return null;
    let targetDayIndex = ds.visualDayIndex;
    let colRect = null;
    for (let i = 0; i < dayColRefs.current.length; i++) {
      const r = dayColRefs.current[i]?.getBoundingClientRect();
      if (r && clientX >= r.left && clientX <= r.right) {
        targetDayIndex = i;
        colRect = r;
        break;
      }
    }
    if (!colRect)
      colRect = dayColRefs.current[targetDayIndex]?.getBoundingClientRect();
    if (!colRect) return null;

    const relY = clientY - colRect.top - ds.offsetY;
    const ratio = Math.max(0, Math.min(1, relY / colRect.height));
    const snappedMin = Math.round((fracToMin(ratio) - START_MIN) / 15) * 15;
    const absoluteStartMin = Math.max(
      START_MIN,
      Math.min(END_HOUR * 60 - 15, START_MIN + snappedMin),
    );
    const newTime = minutesToTime(absoluteStartMin);

    let newEndTime = ds.activity.endTime || "";
    if (ds.activity.time && ds.activity.endTime) {
      const duration =
        timeToCalEnd(ds.activity.time, ds.activity.endTime) -
        timeToCalMin(ds.activity.time);
      newEndTime = minutesToTime(
        Math.min(END_HOUR * 60 - 1, absoluteStartMin + duration),
      );
    }
    return { targetDayIndex, newTime, newEndTime };
  };

  // ── Drag: apply drop ──────────────────────────────────────────
  const applyDrop = (ds, p) => {
    if (!p) return;
    const { newTime, newEndTime, targetDayIndex } = p;
    const { activity, dayIndex: sourceDayIndex } = ds;
    // Post-midnight drops belong to the next day's storage
    // (dropping to Tuesday 01:00 stores in Wednesday, since that slot is Wednesday early morning)
    const actualTargetDay =
      isPostMidnight(newTime) && targetDayIndex < 6
        ? targetDayIndex + 1
        : targetDayIndex;

    if (activity._recurring) {
      // Move only this week's occurrence: suppress the original and add a one-time copy
      const sourceKey = occurrenceKey(activity, weekKey, sourceDayIndex);
      setExceptions((prev) => [
        ...prev.filter((k) => k !== sourceKey),
        sourceKey,
      ]);
      const moved = {
        ...activity,
        id: Date.now(),
        time: newTime,
        endTime: newEndTime,
      };
      delete moved._recurring;
      delete moved._storedDayIndex;
      setWeekData((prev) => {
        const updated = [...prev];
        updated[actualTargetDay] = [...(updated[actualTargetDay] || []), moved];
        return updated;
      });
    } else if (actualTargetDay !== sourceDayIndex) {
      setWeekData((prev) => {
        const updated = [...prev];
        updated[sourceDayIndex] = updated[sourceDayIndex].filter(
          (a) => a.id !== activity.id,
        );
        const moved = { ...activity, time: newTime, endTime: newEndTime };
        delete moved._recurring;
        delete moved._storedDayIndex;
        updated[actualTargetDay] = [...(updated[actualTargetDay] || []), moved];
        return updated;
      });
    } else {
      setWeekData((prev) => {
        const updated = [...prev];
        updated[sourceDayIndex] = updated[sourceDayIndex].map((a) =>
          a.id === activity.id
            ? { ...a, time: newTime, endTime: newEndTime }
            : a,
        );
        return updated;
      });
    }
  };

  applyDropRef.current = applyDrop;
  computePreviewRef.current = computePreview;

  // ── Global mouse events ────────────────────────────────────────
  useEffect(() => {
    const onMouseMove = (e) => {
      const ds = dragRef.current;
      if (!ds) return;
      if (!ds.isDragging) {
        if (
          Math.abs(e.clientX - ds.startX) > 4 ||
          Math.abs(e.clientY - ds.startY) > 4
        ) {
          ds.isDragging = true;
          setIsDragging(true);
        } else return;
      }
      const p = computePreviewRef.current(e.clientX, e.clientY);
      ds.currentPreview = p;
      setPreview(p);
    };

    const onMouseUp = () => {
      const ds = dragRef.current;
      if (ds) {
        if (ds.isDragging) {
          applyDropRef.current(ds, ds.currentPreview);
          setIsDragging(false);
          setPreview(null);
        } else {
          // Short click → open edit
          setEditingActivity({ activity: ds.activity, dayIndex: ds.dayIndex });
        }
      }
      dragRef.current = null;
    };

    const onTouchMove = (e) => {
      const ds = dragRef.current;
      if (!ds) return;
      const touch = e.touches[0];
      if (!ds.isDragging) {
        const dx = Math.abs(touch.clientX - ds.startX);
        const dy = Math.abs(touch.clientY - ds.startY);
        if (!ds.longPressArmed) {
          // Mobile : tant que l'appui long n'a pas armé le drag, un vrai
          // mouvement de doigt = scroll normal (on n'annule que le drag,
          // sans preventDefault, pour laisser le défilement natif agir).
          if (dx > 8 || dy > 8) {
            clearTimeout(longPressTimerRef.current);
            dragRef.current = null;
          }
          return;
        }
        if (dx < 6 && dy < 6) return;
        if (window.innerWidth > 640 && dx > dy) {
          dragRef.current = null;
          return;
        } // horizontal → scroll (heuristique desktop uniquement)
        ds.isDragging = true;
        setIsDragging(true);
        navigator.vibrate?.(10);
      }
      e.preventDefault();
      const p = computePreviewRef.current(touch.clientX, touch.clientY);
      ds.currentPreview = p;
      setPreview(p);
    };

    const onTouchEnd = () => {
      clearTimeout(longPressTimerRef.current);
      const ds = dragRef.current;
      if (ds) {
        if (ds.isDragging) {
          applyDropRef.current(ds, ds.currentPreview);
          setIsDragging(false);
          setPreview(null);
          navigator.vibrate?.(15);
        } else {
          setEditingActivity({ activity: ds.activity, dayIndex: ds.dayIndex });
        }
      }
      dragRef.current = null;
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const handleBlockMouseDown = (activity, visualDayIndex, e) => {
    if (e.button !== 0) return;
    if ((activity.endDayOffset ?? 0) > 0 || activity._isContinuation) {
      setEditingActivity({
        activity: activity._isContinuation
          ? { ...activity, _storedDayIndex: activity._storedDayIndex }
          : activity,
        dayIndex: visualDayIndex,
      });
      return;
    }
    e.preventDefault();
    const blockRect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      activity,
      dayIndex: activity._storedDayIndex,
      visualDayIndex,
      startX: e.clientX,
      startY: e.clientY,
      offsetY: e.clientY - blockRect.top,
      isDragging: false,
      currentPreview: null,
    };
  };

  const handleBlockTouchStart = (activity, visualDayIndex, e) => {
    if ((activity.endDayOffset ?? 0) > 0 || activity._isContinuation) return;
    const touch = e.touches[0];
    const blockRect = e.currentTarget.getBoundingClientRect();
    const isMobile = window.innerWidth <= 640;
    clearTimeout(longPressTimerRef.current);
    const ds = {
      activity,
      dayIndex: activity._storedDayIndex,
      visualDayIndex,
      startX: touch.clientX,
      startY: touch.clientY,
      offsetY: touch.clientY - blockRect.top,
      isDragging: false,
      currentPreview: null,
      // Sur desktop/tablette, le drag démarre dès qu'on bouge (pas de conflit
      // avec le scroll de page). Sur mobile, un appui long l'arme d'abord pour
      // laisser le défilement vertical normal se produire sur un tap/swipe rapide.
      longPressArmed: !isMobile,
    };
    dragRef.current = ds;
    if (isMobile) {
      longPressTimerRef.current = setTimeout(() => {
        if (dragRef.current === ds && !ds.isDragging) {
          ds.longPressArmed = true;
          navigator.vibrate?.(10);
        }
      }, 220);
    }
  };

  // ── CRUD handlers ──────────────────────────────────────────────
  const handleAdd = (visualDayIndex, activity) => {
    const storedDay =
      isPostMidnight(activity.time) && visualDayIndex < 6
        ? visualDayIndex + 1
        : visualDayIndex;
    const safeActivity = {
      ...activity,
      endDayOffset: activity.endDayOffset || undefined,
    };
    setWeekData((prev) => {
      const updated = [...prev];
      updated[storedDay] = [...(updated[storedDay] || []), safeActivity];
      return updated;
    });
  };

  const handleAddRecurring = (activity) => {
    const { days: recurDays, ...activityData } = activity;
    const startDate =
      activeFormDay !== null
        ? days[activeFormDay].toISOString().split("T")[0]
        : undefined;
    setRecurring((prev) => [
      ...prev,
      {
        ...activityData,
        id: `recur_${Date.now()}`,
        days: recurDays,
        startDate,
      },
    ]);
  };

  const handleEdit = (updatedActivity) => {
    const { activity } = editingActivity;
    if (activity._recurring) {
      const day = activity._storedDayIndex;
      setPendingRecurringEdit({
        original: activity,
        updated: updatedActivity,
        // Jour de l'occurrence, au format de startDate et endDate
        from: days[day].toISOString().split("T")[0],
        key: occurrenceKey(activity, weekKey, day),
      });
      setEditingActivity(null);
    } else {
      // targetDay et targetWeekShift pilotent le déplacement : ils ne sont pas stockés
      const { targetDay, targetWeekShift = 0, ...fields } = updatedActivity;
      const oldStoredDay = activity._storedDayIndex;
      let newStoredDay;
      if (targetDay !== undefined) {
        // Explicit day change from the day picker
        const visualDay = targetDay;
        newStoredDay = isPostMidnight(fields.time) && visualDay < 6
          ? visualDay + 1
          : visualDay;
      } else {
        // Derive from post-midnight logic only
        const visualDay = isPostMidnight(activity.time) && oldStoredDay > 0
          ? oldStoredDay - 1
          : oldStoredDay;
        newStoredDay = isPostMidnight(fields.time) && visualDay < 6
          ? visualDay + 1
          : visualDay;
      }
      // Un événement de plusieurs jours commencé une semaine plus tôt est stocké
      // là-bas : sans cela la modification visait la semaine affichée, où il n'existe
      // pas — elle ne faisait rien, ou le dupliquait en changeant de jour.
      const writeTo = activity._fromPastWeekSetter ?? setWeekData;
      if (targetWeekShift !== 0) {
        // Autre semaine : l'événement quitte celle-ci et va dans la semaine visée,
        // dont la clé de stockage est différente.
        const targetDate = new Date(days[newStoredDay]);
        targetDate.setDate(targetDate.getDate() + targetWeekShift * 7);
        const moved = stripComputed({ ...activity, ...fields });
        writeTo((prev) => {
          const next = [...prev];
          next[oldStoredDay] = (next[oldStoredDay] || []).filter(
            (a) => a.id !== activity.id,
          );
          return next;
        });
        writeWeek(getWeekKeyForDate(targetDate), (base) => {
          const next = normalizeWeek(base);
          next[newStoredDay] = [
            ...next[newStoredDay].filter((a) => a.id !== moved.id),
            moved,
          ];
          return next;
        });
        setMoveNotice({
          text: `« ${eventLabel(moved)} » déplacé au ${formatDayLong(targetDate)}.`,
          weekOffset: weekOffset + targetWeekShift,
        });
      } else {
        writeTo((prev) => {
          const next = [...prev];
          if (newStoredDay !== oldStoredDay) {
            next[oldStoredDay] = next[oldStoredDay].filter(
              (a) => a.id !== activity.id,
            );
            next[newStoredDay] = [
              ...(next[newStoredDay] || []),
              { ...activity, ...fields },
            ];
          } else {
            next[oldStoredDay] = next[oldStoredDay].map((a) =>
              a.id === activity.id ? { ...a, ...fields } : a,
            );
          }
          return next;
        });
      }
      setEditingActivity(null);
    }
  };

  // Toute la série, ou « à partir de cette date » : la série est alors coupée en deux.
  // Seuls les champs changés dans le formulaire passent à la série, et l'occurrence
  // modifiée montre aussitôt les nouvelles valeurs.
  const applyRecurringEdit = (scope) => {
    const { original, updated, from, key } = pendingRecurringEdit;
    // Sans couleur, la série s'affiche avec la couleur par défaut : la garder n'est pas un changement
    const patch = seriesChanges(
      { ...original, color: original.color ?? DEFAULT_EVENT_COLOR },
      updated,
    );
    if (Object.keys(patch).length) {
      setRecurring((prev) =>
        scope === "from"
          ? editSeriesFrom(prev, original.id, from, patch, `recur_${Date.now()}`)
          : editSeries(prev, original.id, patch),
      );
      if (recurringOverrides[key]) {
        setRecurringOverrides((prev) => clearOverrideFields(prev, key, patch));
      }
    }
    setPendingRecurringEdit(null);
  };

  const applyRecurringEditOne = () => {
    const { updated, key } = pendingRecurringEdit;
    setRecurringOverrides((prev) => ({
      ...prev,
      [key]: {
        title: updated.title,
        time: updated.time,
        endTime: updated.endTime,
        color: updated.color,
        category: updated.category,
      },
    }));
    setPendingRecurringEdit(null);
  };

  const handleDelete = (activity, e) => {
    e.stopPropagation();
    const storedDay = activity._storedDayIndex;
    const setter = activity._fromPastWeekSetter ?? setWeekData;
    setter((prev) => {
      const updated = [...prev];
      updated[storedDay] = updated[storedDay].filter(
        (a) => a.id !== activity.id,
      );
      return updated;
    });
  };

  const handleDeleteRecurringOne = (activity, dayIndex) => {
    setExceptions((prev) => [...prev, occurrenceKey(activity, weekKey, dayIndex)]);
  };

  const handleDeleteRecurringAll = (recurringId) => {
    setRecurring((prev) => prev.filter((r) => r.id !== recurringId));
  };

  const handleDeleteRecurringFrom = (activity, dayIndex) => {
    const d = new Date(days[dayIndex]);
    d.setDate(d.getDate() - 1);
    const endDate = d.toISOString().split("T")[0];
    setRecurring((prev) =>
      prev.map((r) => (r.id === activity.id ? { ...r, endDate } : r)),
    );
  };

  const isToday = (date) =>
    date && new Date().toDateString() === date.toDateString();
  const formatDate = (d) =>
    d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const hasUnscheduled = days.some((_, i) =>
    getActivitiesForDay(i).some((a) => !a.time && !a.allDay),
  );

  // Precompute layouts for all days (used in both header and body)
  const dayLayouts = days.map((_, i) => {
    const timedAll = getActivitiesForDay(i).filter((a) => a.time || a.allDay);
    // Bandeaux d'abord : rendus avant, donc peints sous les activités du jour
    const spans = timedAll.filter(isSpanBlock).map((a, k) => ({
      ...a,
      _span: true,
      _ribbon: k,
      _colIndex: 0,
      _totalCols: 1,
    }));
    return [...spans, ...computeLayout(timedAll.filter((a) => !isSpanBlock(a)))];
  });

  // ── Échelle du temps ───────────────────────────────────────────
  // Chaque heure a un poids : 1 si elle est vide, plus si un événement y commence, d'autant
  // plus qu'il est court (un bloc de 30 min a besoin de place pour être lu, un bloc de 3 h
  // non). Toute la journée tient ainsi à l'écran, et les événements restent lisibles.
  // Sur mobile, seul le jour affiché compte.
  const isNarrowScreen = window.matchMedia?.("(max-width: 640px)").matches ?? false;
  const weightedEvents = (isNarrowScreen ? dayLayouts[mobileDay] ?? [] : dayLayouts.flat())
    .filter((a) => a.time && !a.allDay && !a._span);
  const hourWeights = HOURS.map(() => 1);
  weightedEvents.forEach((a) => {
    const start = clampToWindow(timeToCalMin(a.time));
    const end = clampToWindow(a.endTime ? timeToCalEnd(a.time, a.endTime) : start + 30);
    const duration = Math.max(15, end - start);
    const first = Math.min(HOURS.length - 1, Math.floor((start - START_MIN) / 60));
    const last = Math.min(HOURS.length - 1, Math.max(first, Math.ceil((end - START_MIN) / 60) - 1));
    // 30 min → 3, 45 min → 2, 1 h et plus → 1,5 ; les heures seulement traversées → 1,25
    hourWeights[first] = Math.max(hourWeights[first], Math.min(3, Math.max(1.5, 90 / duration)));
    for (let idx = first + 1; idx <= last; idx++) {
      hourWeights[idx] = Math.max(hourWeights[idx], 1.25);
    }
  });
  const hourOffsets = [];
  let totalHourWeight = 0;
  hourWeights.forEach((w) => {
    hourOffsets.push(totalHourWeight);
    totalHourWeight += w;
  });

  // Minutes du calendrier → fraction de la hauteur de la grille, et inversement
  function minToFrac(calMin) {
    const m = clampToWindow(calMin) - START_MIN;
    const idx = Math.min(HOURS.length - 1, Math.floor(m / 60));
    return (hourOffsets[idx] + hourWeights[idx] * ((m - idx * 60) / 60)) / totalHourWeight;
  }
  function fracToMin(frac) {
    const target = frac * totalHourWeight;
    let idx = HOURS.length - 1;
    while (idx > 0 && hourOffsets[idx] > target) idx--;
    return START_MIN + idx * 60 + ((target - hourOffsets[idx]) / hourWeights[idx]) * 60;
  }

  // ── Done / past helpers ─────────────────────────────────────────
  // Un événement relié à des quêtes (questIds) les compte quand on le coche ✓, et les
  // décompte quand on le décoche. date = jour de l'occurrence.
  const applyEventQuests = (questIds, date, done) => {
    (questIds ?? []).forEach((questId) => {
      const quest = quests.find((q) => q.id === questId);
      if (!quest) return;
      if (questTypeOf(quest) === "weekly") {
        const wk = weekKeyOf(date);
        setWeekQuestLog((prev) => {
          const week = { ...emptyWeek(), ...prev[wk] };
          const count = Math.max(0, (week.counts[questId] ?? 0) + (done ? 1 : -1));
          return {
            ...prev,
            [wk]: {
              ...week,
              counts: { ...week.counts, [questId]: count },
              targets: { ...week.targets, [questId]: week.targets[questId] ?? quest.perWeek },
            },
          };
        });
      } else if (isDailyQuest(quest)) {
        const key = questDateKey(date);
        setQuestLog((prev) => {
          const day = prev[key] ?? { energy: null, done: {} };
          const doneMap = { ...day.done };
          if (done) doneMap[questId] = doneMap[questId] ?? "normal";
          else delete doneMap[questId];
          return { ...prev, [key]: { ...day, done: doneMap } };
        });
      }
    });
  };

  const linkableQuests = quests.filter(
    (q) => questTypeOf(q) === "weekly" || isDailyQuest(q),
  );

  const linkedQuestLabels = (activity) =>
    (activity.questIds ?? [])
      .map((id) => quests.find((q) => q.id === id)?.label)
      .filter(Boolean);

  const isDoneActivity = (activity) => {
    const storedDay = activity._storedDayIndex;
    if (activity._recurring)
      return recurringDone.includes(occurrenceKey(activity, weekKey, storedDay));
    return !!activity.done;
  };

  const handleToggleDone = (activity, visualDayIndex, e) => {
    e.stopPropagation();
    const storedDay = activity._storedDayIndex;
    const newDone = !isDoneActivity(activity);
    // Un événement de plusieurs jours commencé une semaine plus tôt est stocké là-bas,
    // et c'est son jour de début qui compte pour les quêtes.
    const startDate = new Date(days[storedDay]);
    startDate.setDate(startDate.getDate() - (activity._weeksBack ?? 0) * 7);
    applyEventQuests(activity.questIds, startDate, newDone);
    if (activity._recurring) {
      const key = occurrenceKey(activity, weekKey, storedDay);
      setRecurringDone((prev) =>
        newDone ? [...prev, key] : prev.filter((k) => k !== key),
      );
    } else {
      (activity._fromPastWeekSetter ?? setWeekData)((prev) => {
        const updated = [...prev];
        updated[storedDay] = updated[storedDay].map((a) =>
          a.id === activity.id ? { ...a, done: newDone } : a,
        );
        return updated;
      });
    }
  };

  const isPastEvent = (date, endTime, time) => {
    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);

    // endTime is on the next calendar day if it's before the start time (crosses midnight)
    const endCrossesMidnight =
      endTime &&
      time &&
      (() => {
        const [sh, sm] = time.split(":").map(Number);
        const [eh, em] = endTime.split(":").map(Number);
        return eh * 60 + em <= sh * 60 + sm;
      })();

    // Event was yesterday but endTime crosses midnight (still ongoing today)
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (d.getTime() === yesterday.getTime() && endCrossesMidnight) {
      const [h, m] = endTime.split(":").map(Number);
      const eventEnd = new Date(now);
      eventEnd.setHours(h, m, 0, 0);
      return eventEnd < now;
    }

    if (d < today) return true;
    if (d.getTime() === today.getTime()) {
      const t = endTime || time;
      if (t) {
        const [h, m] = t.split(":").map(Number);
        const eventEnd = new Date(now);
        eventEnd.setHours(h, m, 0, 0);
        if (endCrossesMidnight) {
          eventEnd.setDate(eventEnd.getDate() + 1);
        }
        return eventEnd < now;
      }
    }
    return false;
  };

  // ── Daily goals helpers ─────────────────────────────────────────
  const dayKey = (i) => days[i].toISOString().split("T")[0];

  // Goals are stored as an array per day; handle legacy single-object format
  const getGoalsForDay = (i) => {
    const g = dailyGoals[dayKey(i)];
    if (!g) return [];
    if (Array.isArray(g)) return g;
    return g.text
      ? [
          {
            id: "legacy",
            text: g.text,
            done: g.done ?? false,
          },
        ]
      : [];
  };

  // changes = { [index du jour]: objectifs }. Un groupe d objectifs relies qui devient
  // complet (ou ne l est plus) fait avancer (ou reculer) le bandeau de la semaine.
  const updateDayGoals = (changes) => {
    const before = days.map((_, d) => getGoalsForDay(d));
    const after = before.map((goals, d) => changes[d] ?? goals);
    setDailyGoals((prev) => {
      const next = { ...prev };
      Object.entries(changes).forEach(([d, goals]) => {
        next[dayKey(Number(d))] = goals;
      });
      return next;
    });
    applyLinkGroups(completeLinkGroups(before), completeLinkGroups(after));
  };

  const setGoalsForDay = (i, goals) => updateDayGoals({ [i]: goals });

  const saveGoal = (i, goalId, text, ideaId = null) => {
    // Liens vers le bandeau de la semaine, choisis dans le formulaire
    const links = {
      questIds: editingGoal?.questIds ?? [],
      weekGoalIds: editingGoal?.weekGoalIds ?? [],
    };
    if (!text.trim()) {
      setGoalsForDay(
        i,
        getGoalsForDay(i).filter((g) => g.id !== goalId),
      );
    } else if (goalId) {
      setGoalsForDay(
        i,
        getGoalsForDay(i).map((g) =>
          g.id === goalId
            ? {
                ...g,
                text: text.trim(),
                ideaId: ideaId ?? g.ideaId ?? null,
                ...links,
              }
            : g,
        ),
      );
    } else {
      setGoalsForDay(i, [
        ...getGoalsForDay(i),
        {
          id: Date.now() + 1,
          text: text.trim(),
          done: false,
          ideaId,
          ...links,
        },
      ]);
    }
    setEditingGoal(null);
  };

  const toggleGoalDone = (i, goalId) => {
    const goals = getGoalsForDay(i);
    const goal = goals.find((g) => g.id === goalId);
    if (!goal) return;
    const newDone = !goal.done;
    const updatedGoals = goals.map((g) =>
      g.id === goalId ? { ...g, done: newDone } : g,
    );
    setGoalsForDay(i, updatedGoals);

    // Objectif issu d une idee : le valider valide aussi l idee. Sens unique,
    // decocher l objectif ne ressuscite pas l idee.
    if (newDone && goal.ideaId) {
      setIdeas((prev) =>
        prev.map((idea) =>
          idea.id === goal.ideaId ? { ...idea, done: true } : idea,
        ),
      );
    }
  };

  // Idees de type Objectif encore en attente : proposees au moment de creer ou de
  // modifier un objectif du jour, pour le remplir en un clic.
  const goalIdeas = ideas.filter((idea) => !idea.done && idea.type === "goal");

  const renderGoalIdeaPicker = () =>
    goalIdeas.length === 0 ? null : (
      <div className="goal-idea-picker">
        <span className="goal-idea-picker-label">Mes idées</span>
        {goalIdeas.map((idea) => (
          <button
            key={idea.id}
            type="button"
            className="goal-idea-chip"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              saveGoal(
                editingGoal.dayIndex,
                editingGoal.goalId,
                idea.text,
                idea.id,
              )
            }
            title="Créer cet objectif"
          >
            {idea.text}
          </button>
        ))}
      </div>
    );

  const deleteGoal = (i, goalId) =>
    setGoalsForDay(
      i,
      getGoalsForDay(i).filter((g) => g.id !== goalId),
    );

  const moveGoalToDay = (fromDay, goalId, toDay) => {
    const goal = getGoalsForDay(fromDay).find((g) => g.id === goalId);
    if (!goal) return;
    updateDayGoals({
      [fromDay]: getGoalsForDay(fromDay).filter((g) => g.id !== goalId),
      [toDay]: [...getGoalsForDay(toDay), goal],
    });
  };

  const moveGoalToNextWeek = (fromDayIndex, goalId) => {
    const goal = getGoalsForDay(fromDayIndex).find((g) => g.id === goalId);
    if (!goal) return;
    const nextWeekDate = new Date(days[fromDayIndex]);
    nextWeekDate.setDate(nextWeekDate.getDate() + 7);
    const nextWeekKey = nextWeekDate.toISOString().split("T")[0];
    setGoalsForDay(
      fromDayIndex,
      getGoalsForDay(fromDayIndex).filter((g) => g.id !== goalId),
    );
    setDailyGoals((prev) => {
      const existing = Array.isArray(prev[nextWeekKey])
        ? prev[nextWeekKey]
        : [];
      return {
        ...prev,
        [nextWeekKey]: [...existing, { ...goal, done: false }],
      };
    });
  };

  // Ramene un objectif sur la semaine en cours, au meme jour de la semaine — ou
  // aujourd'hui si ce jour est deja passe, pour ne pas le remettre dans le passe.
  const moveGoalToCurrentWeek = (fromDayIndex, goalId) => {
    const goal = getGoalsForDay(fromDayIndex).find((g) => g.id === goalId);
    if (!goal) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sameWeekday = getDaysOfWeek(0)[fromDayIndex];
    const target = sameWeekday < today ? today : sameWeekday;
    const targetKey = toDayKey(target);
    if (targetKey === dayKey(fromDayIndex)) return;
    setGoalsForDay(
      fromDayIndex,
      getGoalsForDay(fromDayIndex).filter((g) => g.id !== goalId),
    );
    setDailyGoals((prev) => {
      const existing = Array.isArray(prev[targetKey]) ? prev[targetKey] : [];
      return { ...prev, [targetKey]: [...existing, { ...goal, done: false }] };
    });
    setMoveNotice({
      text: `Objectif « ${goal.text} » déplacé au ${formatDayLong(target)}.`,
      weekOffset: 0,
    });
  };

  const moveGoalForward = (fromDayIndex, goalId) => {
    if (fromDayIndex < 6) {
      moveGoalToDay(fromDayIndex, goalId, fromDayIndex + 1);
    } else {
      // Dimanche → lundi de la semaine suivante
      const goal = getGoalsForDay(fromDayIndex).find((g) => g.id === goalId);
      if (!goal) return;
      const nextMonday = new Date(days[fromDayIndex]);
      nextMonday.setDate(nextMonday.getDate() + 1);
      const nextMondayKey = nextMonday.toISOString().split("T")[0];
      setGoalsForDay(
        fromDayIndex,
        getGoalsForDay(fromDayIndex).filter((g) => g.id !== goalId),
      );
      setDailyGoals((prev) => {
        const existing = Array.isArray(prev[nextMondayKey])
          ? prev[nextMondayKey]
          : [];
        return { ...prev, [nextMondayKey]: [...existing, { ...goal }] };
      });
    }
  };

  // ── Réordonner les objectifs par glisser-déposer ──────────────
  // keys : clés des éléments déplaçables de la zone, dans l'ordre affiché ; apply reçoit
  // les clés dans le nouvel ordre. Les éléments de la zone sont les frères de l'élément
  // glissé qui portent le même data-goal-zone.
  const moveKey = (keys, from, to) => {
    const next = [...keys];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
  };

  const resetGoalDrag = () => {
    const drag = goalDragRef.current;
    if (!drag) return;
    drag.items.forEach((el) => {
      el.style.transform = "";
      el.classList.remove("goal-dragging", "goal-drag-shift");
    });
    goalDragRef.current = null;
  };

  const startGoalDrag = (e, keys, key, apply) => {
    if (e.button !== undefined && e.button !== 0) return;
    const item = e.currentTarget.closest("[data-goal-zone]");
    if (!item) return;
    const zone = item.dataset.goalZone;
    const items = [...item.parentElement.children].filter(
      (el) => el.dataset.goalZone === zone,
    );
    const from = items.indexOf(item);
    if (from < 0 || items.length !== keys.length || keys[from] !== key) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rects = items.map((el) => el.getBoundingClientRect());
    item.classList.add("goal-dragging");
    items.forEach((el) => el !== item && el.classList.add("goal-drag-shift"));
    goalDragRef.current = { items, rects, from, to: from, startY: e.clientY, keys, apply };
  };

  const moveGoalDrag = (e) => {
    const drag = goalDragRef.current;
    if (!drag) return;
    const { items, rects, from } = drag;
    const dy = e.clientY - drag.startY;
    const fromRect = rects[from];
    // Bord avant de l'élément glissé (le haut quand il monte, le bas quand il descend) :
    // un groupe attrapé par son en-tête se place là où est le doigt
    const probe = dy < 0 ? fromRect.top + dy : fromRect.bottom + dy;
    const to = rects.filter(
      (r, i) => i !== from && r.top + r.height / 2 < probe,
    ).length;
    // Écart entre deux éléments, pour que les voisins se décalent d'une place exacte
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
    const step = fromRect.height + gap;
    items.forEach((el, i) => {
      if (i === from) el.style.transform = `translateY(${dy}px)`;
      else if (from < to && i > from && i <= to) el.style.transform = `translateY(${-step}px)`;
      else if (from > to && i >= to && i < from) el.style.transform = `translateY(${step}px)`;
      else el.style.transform = "";
    });
    drag.to = to;
  };

  const endGoalDrag = (e, cancelled = false) => {
    const drag = goalDragRef.current;
    if (!drag) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const { from, to, keys, apply } = drag;
    resetGoalDrag();
    if (!cancelled && from !== to) apply(moveKey(keys, from, to));
  };

  // Au clavier : flèches haut et bas sur la poignée
  const keyGoalDrag = (e, keys, key, apply) => {
    const dir = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    const from = keys.indexOf(key);
    const to = from + dir;
    if (to < 0 || to >= keys.length) return;
    apply(moveKey(keys, from, to));
  };

  const renderGoalGrip = (keys, key, apply, label) => (
    <button
      type="button"
      className="goal-grip"
      onPointerDown={(e) => startGoalDrag(e, keys, key, apply)}
      onPointerMove={moveGoalDrag}
      onPointerUp={(e) => endGoalDrag(e)}
      onPointerCancel={(e) => endGoalDrag(e, true)}
      onKeyDown={(e) => keyGoalDrag(e, keys, key, apply)}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      title="Glisser pour réordonner"
      aria-label={`Déplacer ${label} (glisser, ou flèches haut et bas)`}
    >
      <GripVertical size={12} aria-hidden="true" />
    </button>
  );

  // ── Quêtes du jour ─────────────────────────────────────────────
  // Clé en date locale (convention de l'onglet Quêtes), pas la clé UTC des objectifs.
  const todayQuestKey = questDateKey(new Date());
  const questStreak = computeProgress(quests, questLog).streak;
  const questInstalling = Object.fromEntries(
    quests
      .filter((q) => isInstalling(q, questLog))
      .map((q) => [q.id, installedDays(q, questLog)]),
  );

  const questDayKeys = days.map(questDateKey);
  const questDays = questDayKeys.map(
    (key) => questLog[key] ?? { energy: null, done: {} },
  );
  // Quêtes quotidiennes actives au moins un jour passé de la semaine : rien pour une
  // semaine entièrement future. Les cases avant création ou après aujourd'hui restent grisées.
  const weekDailyQuests =
    questDayKeys[0] > todayQuestKey
      ? []
      : dailyQuestsOn(
          quests,
          questDayKeys[6] < todayQuestKey ? questDayKeys[6] : todayQuestKey,
        );

  const updateQuestDay = (key, fn) =>
    setQuestLog((prev) => ({
      ...prev,
      [key]: fn(prev[key] ?? { energy: null, done: {} }),
    }));

  // level null décoche
  const setQuestLevel = (i, questId, level) =>
    updateQuestDay(questDayKeys[i], (day) => {
      const done = { ...day.done };
      if (level) done[questId] = level;
      else delete done[questId];
      return { ...day, done };
    });

  const setTodayEnergy = (energy) =>
    updateQuestDay(todayQuestKey, (day) => ({ ...day, energy }));

  // ── Types d'événements ─────────────────────────────────────────
  const [highlightType, setHighlightType] = useState(null); // id de type, "none" ou null
  const isDimmed = (activity) =>
    highlightType !== null && (eventTypeId(activity) ?? "none") !== highlightType;

  // Les événements sur plusieurs jours ne sont pas comptés (rares, et à cheval sur la semaine)
  const typeMinutes = {};
  days.forEach((_, i) =>
    getActivitiesForDay(i).forEach((a) => {
      if (!a.time || !a.endTime || a._isContinuation || (a.endDayOffset ?? 0) > 0) return;
      const minutes = timeToCalEnd(a.time, a.endTime) - timeToCalMin(a.time);
      if (minutes <= 0) return;
      const type = eventTypeId(a) ?? "none";
      typeMinutes[type] = (typeMinutes[type] ?? 0) + minutes;
    }),
  );

  // ── Objectifs de la semaine ────────────────────────────────────
  const questWeekKey = questDateKey(days[0]);
  const currentQuestWeekKey = weekKeyOf(new Date());
  const questWeek = weekQuestLog[questWeekKey] ?? emptyWeek();
  const weeklyQuests = weeklyQuestsOn(quests, questWeekKey);
  // Ajustements proposés seulement sur la semaine en cours
  const weekSuggestions =
    questWeekKey === currentQuestWeekKey
      ? Object.fromEntries(
          weeklyQuests
            .map((q) => [q.id, adjustSuggestion(q, weekQuestLog)])
            .filter(([, sug]) => sug),
        )
      : {};

  const updateQuestWeek = (fn) =>
    setWeekQuestLog((prev) => ({
      ...prev,
      [questWeekKey]: fn({ ...emptyWeek(), ...prev[questWeekKey] }),
    }));

  const setWeekCount = (questId, count) => {
    const quest = quests.find((q) => q.id === questId);
    updateQuestWeek((week) => ({
      ...week,
      counts: { ...week.counts, [questId]: count },
      targets: { ...week.targets, [questId]: week.targets[questId] ?? quest.perWeek },
    }));
  };

  const addWeekGoal = (label) =>
    updateQuestWeek((week) =>
      week.goals.length >= MAX_WEEK_GOALS
        ? week
        : { ...week, goals: [...week.goals, { id: `wgoal_${Date.now()}`, label, done: false }] },
    );

  const toggleWeekGoal = (goalId) =>
    updateQuestWeek((week) => ({
      ...week,
      goals: week.goals.map((g) => (g.id === goalId ? { ...g, done: !g.done } : g)),
    }));

  const deleteWeekGoal = (goalId) =>
    updateQuestWeek((week) => ({
      ...week,
      goals: week.goals.filter((g) => g.id !== goalId),
    }));

  // ── Objectifs du jour reliés au bandeau ────────────────────────
  // Ce qu un objectif du jour peut faire avancer : quêtes du jour et de la semaine
  // (questIds, comptées comme par un événement) et objectifs précis (weekGoalIds).
  // kind choisit l'icône : case du jour, quête hebdo ou objectif précis.
  const goalLinkOptions = (i) => [
    ...dailyQuestsOn(quests, questDayKeys[i]).map((q) => ({
      id: q.id,
      field: "questIds",
      kind: "daily",
      label: q.label,
    })),
    ...weeklyQuests.map((q) => ({
      id: q.id,
      field: "questIds",
      kind: "weekly",
      label: q.label,
    })),
    ...questWeek.goals.map((g) => ({
      id: g.id,
      field: "weekGoalIds",
      kind: "goal",
      label: g.label,
    })),
  ];

  const renderLinkIcon = (kind) =>
    kind === "goal" ? (
      <Pin size={12} style={{ color: "var(--warning)" }} aria-hidden="true" />
    ) : (
      <QuestTypeIcon id={kind} size={12} />
    );

  const goalLinks = (goal) => [
    ...(goal.questIds ?? []),
    ...(goal.weekGoalIds ?? []),
  ];

  // "jour|cible" pour chaque cible dont tous les objectifs reliés ce jour-là sont cochés
  const completeLinkGroups = (goalsByDay) => {
    const complete = new Set();
    goalsByDay.forEach((goals, d) => {
      new Set(goals.flatMap(goalLinks)).forEach((id) => {
        if (goals.filter((g) => goalLinks(g).includes(id)).every((g) => g.done)) {
          complete.add(`${d}|${id}`);
        }
      });
    });
    return complete;
  };

  // Groupe devenu complet : la quête compte une fois pour ce jour-là (comme un
  // événement), l objectif précis est coché. Groupe qui ne l est plus : on annule,
  // sauf pour un objectif précis encore complet un autre jour.
  const applyLinkGroups = (before, after) => {
    const changes = [
      ...[...after].filter((k) => !before.has(k)).map((k) => [k, true]),
      ...[...before].filter((k) => !after.has(k)).map((k) => [k, false]),
    ];
    changes.forEach(([k, done]) => {
      const sep = k.indexOf("|");
      const d = Number(k.slice(0, sep));
      const id = k.slice(sep + 1);
      if (quests.some((q) => q.id === id)) {
        applyEventQuests([id], days[d], done);
      } else if (done || ![...after].some((x) => x.endsWith(`|${id}`))) {
        updateQuestWeek((week) => ({
          ...week,
          goals: week.goals.map((g) => (g.id === id ? { ...g, done } : g)),
        }));
      }
    });
  };

  // Un seul lien par objectif, pour qu il appartienne à un seul groupe
  const renderGoalLinkPicker = () => {
    const options = goalLinkOptions(editingGoal.dayIndex);
    if (options.length === 0) return null;
    const toggle = ({ id, field }) =>
      setEditingGoal((g) => ({
        ...g,
        questIds: [],
        weekGoalIds: [],
        ...(g[field].includes(id) ? {} : { [field]: [id] }),
      }));
    return (
      <div className="goal-idea-picker">
        <span className="goal-idea-picker-label">Compte pour</span>
        {options.map((o) => {
          const active = editingGoal[o.field].includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              className={`goal-idea-chip goal-link-chip${active ? " active" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggle(o)}
              aria-pressed={active}
            >
              {renderLinkIcon(o.kind)}
              {o.label}
            </button>
          );
        })}
      </div>
    );
  };

  // Le nouveau réglage vaut dès la semaine en cours et remet le compteur d'historique à zéro
  const acceptWeekAdjust = (questId, perWeek) => {
    setQuests((prev) =>
      prev.map((q) =>
        q.id === questId
          ? { ...q, perWeek, perWeekSince: currentQuestWeekKey, adjustDismissed: currentQuestWeekKey }
          : q,
      ),
    );
    updateQuestWeek((week) => ({
      ...week,
      targets: { ...week.targets, [questId]: perWeek },
    }));
  };

  const dismissWeekAdjust = (questId) =>
    setQuests((prev) =>
      prev.map((q) =>
        q.id === questId ? { ...q, adjustDismissed: currentQuestWeekKey } : q,
      ),
    );

  // ── À confirmer ────────────────────────────────────────────────
  const isPastDay = (date) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d < today;
  };

  const reportEvent = (activity) => {
    setReportingActivity(activity);
  };

  const handleReschedule = (dayIndex, newTime, newEndTime) => {
    const activity = reportingActivity;
    const storedDay = activity._storedDayIndex;
    if (activity._recurring) {
      const key = occurrenceKey(activity, weekKey, storedDay);
      setRecurringOverrides((prev) => ({
        ...prev,
        [key]: { ...(prev[key] || {}), time: newTime, endTime: newEndTime },
      }));
    } else {
      setWeekData((prev) => {
        const updated = [...prev];
        // Remove from original day
        updated[storedDay] = updated[storedDay].filter(
          (a) => a.id !== activity.id,
        );
        // Add to new day (strip computed fields)
        const {
          _storedDayIndex,
          _recurring,
          _colIndex,
          _totalCols,
          _isContinuation,
          _isLastDay,
          _displayTime,
          _displayEndTime,
          ...clean
        } = activity;
        updated[dayIndex] = [
          ...updated[dayIndex],
          { ...clean, time: newTime, endTime: newEndTime },
        ];
        return updated;
      });
    }
    setReportingActivity(null);
  };

  const reportGoal = (fromDayIdx, goal) => {
    moveGoalForward(fromDayIdx, goal.id);
  };

  // Tous les objectifs en retard d'un coup, à aujourd'hui : reportés d'un seul jour, ceux
  // du début de semaine resteraient en retard. Une seule écriture pour tous les jours.
  const reportAllGoals = (items) => {
    const moving = items.filter((item) => item.type === "goal");
    if (moving.length === 0) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const targetKey = toDayKey(today);
    const ids = new Set(moving.map((item) => item.goal.id));
    const sourceKeys = new Set(moving.map((item) => dayKey(item.dayIndex)));
    setDailyGoals((prev) => {
      const next = { ...prev };
      sourceKeys.forEach((key) => {
        // Ancien format (un objet par jour) : son unique objectif fait partie du report
        const goals = Array.isArray(next[key]) ? next[key] : [];
        next[key] = goals.filter((g) => !ids.has(g.id));
      });
      const existing = Array.isArray(next[targetKey]) ? next[targetKey] : [];
      next[targetKey] = [
        ...existing,
        ...moving.map((item) => ({ ...item.goal, done: false })),
      ];
      return next;
    });
    setMoveNotice({
      text:
        moving.length === 1
          ? `Objectif « ${moving[0].goal.text} » reporté à aujourd’hui.`
          : `${moving.length} objectifs reportés à aujourd’hui.`,
      weekOffset: 0,
    });
  };

  const confirmItems = [];
  days.forEach((date, i) => {
    getActivitiesForDay(i)
      .filter((a) => a.time && !isDoneActivity(a) && !a._isContinuation)
      .forEach((a) => {
        const offset = a.endDayOffset ?? 0;
        const endDate =
          offset > 0
            ? (days[a._storedDayIndex + offset] ?? date)
            : (days[a._storedDayIndex] ?? date);
        if (isPastEvent(endDate, a.endTime, offset > 0 ? null : a.time))
          confirmItems.push({ type: "event", activity: a, dayIndex: i });
      });
    if (isPastDay(date)) {
      getGoalsForDay(i)
        .filter((g) => !g.done)
        .forEach((g) =>
          confirmItems.push({ type: "goal", goal: g, dayIndex: i }),
        );
    }
  });

  // ── Render helpers ─────────────────────────────────────────────
  const renderDoneBtn = (activity, i) => {
    const done = isDoneActivity(activity);
    return (
      <button
        className={`done-toggle-btn${done ? " done-active" : ""}`}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={(e) => handleToggleDone(activity, i, e)}
        title={
          (done ? "Marquer comme non effectué" : "Marquer comme effectué") +
          (linkedQuestLabels(activity).length > 0
            ? ` — compte pour ${linkedQuestLabels(activity).join(", ")}`
            : "")
        }
      >
        ✓
      </button>
    );
  };

  const renderDeleteBtn = (activity) => (
    <button
      className="activity-delete"
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (activity._recurring) {
          setDeletingRecurring({
            activity,
            dayIndex: activity._storedDayIndex,
          });
        } else {
          handleDelete(activity, e);
        }
      }}
      title="Supprimer"
    >
      ×
    </button>
  );

  const handlePreviewToggleDone = (event, date) => {
    const dayIndex = (date.getDay() + 6) % 7;
    const wk = getWeekKeyForDate(date);
    if (event.days !== undefined) {
      const key = occurrenceKey(event, wk, dayIndex);
      applyEventQuests(event.questIds, date, !recurringDone.includes(key));
      setRecurringDone((prev) =>
        prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
      );
    } else {
      try {
        const stored = localStorage.getItem(wk);
        if (stored) {
          const data = JSON.parse(stored);
          const current = (data[dayIndex] || []).find((e) => e.id === event.id);
          if (current) applyEventQuests(current.questIds, date, !current.done);
          data[dayIndex] = (data[dayIndex] || []).map((e) =>
            e.id === event.id ? { ...e, done: !e.done } : e,
          );
          localStorage.setItem(wk, JSON.stringify(data));
          setPreviewRefreshKey((k) => k + 1);
        }
      } catch {
        // ignore localStorage errors
      }
    }
  };

  // Recherche par titre dans toutes les semaines stockees, plus les recurrences.
  const searchAllEvents = (query) => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const results = [];

    for (let k = 0; k < localStorage.length; k++) {
      const key = localStorage.key(k);
      const m = /^planner_week_(\d{4})_(\d{2})$/.exec(key || "");
      if (!m) continue;
      let week;
      try {
        week = JSON.parse(localStorage.getItem(key));
      } catch {
        continue;
      }
      if (!Array.isArray(week)) continue;
      const year = Number(m[1]);
      const weekNo = Number(m[2]);
      week.forEach((dayEvents, dayIndex) => {
        for (const ev of dayEvents || []) {
          if (!ev || typeof ev.title !== "string") continue;
          if (!ev.title.toLowerCase().includes(q)) continue;
          results.push({
            ...ev,
            _key: `${key}|${dayIndex}|${ev.id}`,
            _date: dateFromIsoWeek(year, weekNo, dayIndex),
          });
        }
      });
    }

    for (const r of recurring) {
      if (typeof r.title !== "string") continue;
      if (!r.title.toLowerCase().includes(q)) continue;
      if (isPastPart(r, recurring)) continue;
      results.push({ ...r, _key: `recur|${r.id}`, _date: null });
    }

    // Les recurrences, sans date propre, ferment la liste
    results.sort((a, b) => {
      if (!a._date) return 1;
      if (!b._date) return -1;
      return a._date - b._date;
    });
    return results.slice(0, 60);
  };

  // Ajout depuis la vue Mois : on aligne la semaine sur la date choisie puis on
  // ouvre le formulaire d ajout sur le bon jour.
  const handleAddFromMonth = (date) => {
    const targetMonday = new Date(date);
    targetMonday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    targetMonday.setHours(0, 0, 0, 0);
    const diffWeeks = Math.round(
      (targetMonday - getMondayOfWeek(0)) / (7 * 86400000),
    );
    const dayIndex = (date.getDay() + 6) % 7;
    if (diffWeeks !== weekOffset) {
      // Sans ce drapeau, le changement de semaine ramenerait le jour sur aujourd hui
      swipeWeekChangeRef.current = true;
      setWeekOffset(diffWeeks);
    }
    setMobileDay(dayIndex);
    setActiveFormDay(dayIndex);
  };

  const handleGoToDayView = (date) => {
    const targetMonday = new Date(date);
    targetMonday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    targetMonday.setHours(0, 0, 0, 0);
    const todayMonday = getMondayOfWeek(0);
    const diffWeeks = Math.round((targetMonday - todayMonday) / (7 * 86400000));
    // Keep the chosen day: without the flag the week-change effect resets it to today.
    // Only armed when the week really changes, otherwise the effect never consumes it.
    if (diffWeeks !== weekOffset) swipeWeekChangeRef.current = true;
    setWeekOffset(diffWeeks);
    setMobileDay((date.getDay() + 6) % 7);
    setMobileView("day");
  };

  const weekLabel = formatWeekLabel(weekOffset);

  return (
    <div
      ref={plannerRef}
      className={`week-planner${mobileView === "month" ? " month-view" : ""}`}
    >
      <div className="week-nav" ref={weekNavRef}>
        <h2 className="week-label">
          {weekLabel.title}
          {weekLabel.range && (
            <span className="week-label-range">{weekLabel.range}</span>
          )}
        </h2>
        <div className="week-nav-controls">
          {weekOffset !== 0 && (
            <button
              className="week-nav-btn week-nav-today"
              onClick={() => setWeekOffset(0)}
            >
              Aujourd'hui
            </button>
          )}
          <div className="week-nav-stepper">
            <button
              className="week-nav-btn"
              onClick={() => setWeekOffset((o) => o - 1)}
              disabled={weekOffset <= minWeekOffset}
              title="Semaine précédente"
              aria-label="Semaine précédente"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="week-nav-btn"
              onClick={() => setWeekOffset((o) => o + 1)}
              title="Semaine suivante"
              aria-label="Semaine suivante"
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="mini-cal-wrapper">
            <button
              className="week-nav-btn mini-cal-toggle"
              onClick={(e) => {
                e.stopPropagation();
                setShowMiniCal((v) => !v);
              }}
              title="Aller à une date"
              aria-label="Aller à une date"
            >
              <CalendarDays size={17} />
            </button>
            {showMiniCal && (
              <MiniCalendar
                weekOffset={weekOffset}
                onSelectWeek={setWeekOffset}
                onClose={() => setShowMiniCal(false)}
              />
            )}
          </div>
          <button
            className="week-nav-btn week-nav-search"
            onClick={() => setShowSearch(true)}
            title="Rechercher un événement"
            aria-label="Rechercher un événement"
          >
            <Search size={17} />
          </button>
        </div>
      </div>

      {/* Header iOS mobile */}
      <div className="mobile-week-header" ref={mobileHeaderRef}>
        <span className="mobile-month-label">
          {mobileView === "day"
            ? getMobileMonthLabel(weekOffset)
            : formatMonthYear(mobileMonthDate)}
        </span>
        <div className="mobile-header-actions">
          <div className="mobile-view-toggle">
            <button
              className={`mobile-view-btn${mobileView === "day" ? " active" : ""}`}
              onClick={() => setMobileView("day")}
            >
              Jour
            </button>
            <button
              className={`mobile-view-btn${mobileView === "month" ? " active" : ""}`}
              onClick={() => {
                const monday = getMondayOfWeek(weekOffset);
                setMobileMonthDate(
                  new Date(monday.getFullYear(), monday.getMonth(), 1),
                );
                setMobileView("month");
              }}
            >
              Mois
            </button>
          </div>
          <button
            className="week-nav-btn mobile-header-search"
            onClick={() => setShowSearch(true)}
            title="Rechercher un événement"
            aria-label="Rechercher un événement"
          >
            <Search size={17} />
          </button>
          <div className="week-nav-stepper">
            <button
              className="week-nav-btn"
              onClick={() =>
                mobileView === "day"
                  ? setWeekOffset((o) => o - 1)
                  : setMobileMonthDate(
                      (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1),
                    )
              }
              disabled={mobileView === "day" && weekOffset <= minWeekOffset}
              aria-label={mobileView === "day" ? "Semaine précédente" : "Mois précédent"}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="week-nav-btn"
              onClick={() =>
                mobileView === "day"
                  ? setWeekOffset((o) => o + 1)
                  : setMobileMonthDate(
                      (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
                    )
              }
              aria-label={mobileView === "day" ? "Semaine suivante" : "Mois suivant"}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </div>

      {moveNotice && (
        <div className="move-notice">
          <span className="move-notice-text">{moveNotice.text}</span>
          {moveNotice.weekOffset !== weekOffset && (
            <button
              className="move-notice-btn"
              onClick={() => {
                setWeekOffset(moveNotice.weekOffset);
                setMoveNotice(null);
              }}
            >
              Voir
            </button>
          )}
          <button
            className="move-notice-close"
            onClick={() => setMoveNotice(null)}
            title="Fermer"
            aria-label="Fermer"
          >
            ×
          </button>
        </div>
      )}

      <WeekQuests
        daily={weekDailyQuests}
        dayKeys={questDayKeys}
        subjectFor={(questId, key) => {
          const subject = planSubjectFor(questId, key);
          return subject ? eventLabel({ title: subject }) : null;
        }}
        dayLog={questDays}
        todayKey={todayQuestKey}
        dayStreak={questStreak}
        installing={questInstalling}
        onSetLevel={setQuestLevel}
        onSetEnergy={setTodayEnergy}
        recurring={weeklyQuests}
        week={questWeek}
        canCount={questWeekKey <= currentQuestWeekKey}
        weekStreak={computeWeekProgress(quests, weekQuestLog).weekStreak}
        suggestions={weekSuggestions}
        onSetCount={setWeekCount}
        onAddGoal={addWeekGoal}
        onToggleGoal={toggleWeekGoal}
        onDeleteGoal={deleteWeekGoal}
        onAcceptAdjust={acceptWeekAdjust}
        onDismissAdjust={dismissWeekAdjust}
      />

      <EventTypeLegend
        minutesByType={typeMinutes}
        highlighted={highlightType}
        onHighlight={setHighlightType}
      />

      {/* Vue mois iOS — mobile uniquement */}
      <MobileMonthView
        year={mobileMonthDate.getFullYear()}
        month={mobileMonthDate.getMonth()}
        recurring={recurring}
        exceptions={exceptions}
        recurringOverrides={recurringOverrides}
        selectedMonthDay={selectedMonthDay}
        onDayTap={setSelectedMonthDay}
        onGoToDay={handleGoToDayView}
        onAddEvent={handleAddFromMonth}
        recurringDone={recurringDone}
        onToggleDone={handlePreviewToggleDone}
        refreshKey={previewRefreshKey}
      />

      {/* Onglets de navigation jour — mobile uniquement */}
      <div
        className="mobile-day-tabs"
        ref={dayTabsRef}
        onTouchStart={handleTabsSwipeStart}
        onTouchEnd={handleTabsSwipeEnd}
      >
        {days.map((date, i) => (
          <button
            key={i}
            className={`mobile-day-tab${mobileDay === i ? " active" : ""}${isToday(date) ? " today" : ""}`}
            onClick={() => setMobileDay(i)}
          >
            <span className="tab-day-name">{DAY_NAMES[i].charAt(0)}</span>
            <span className="tab-day-num">{date.getDate()}</span>
          </button>
        ))}
      </div>

      <div className="calendar-wrapper" ref={calWrapperRef}>
        <div className="calendar-header">
          <div className="time-gutter-header" />
          {days.map((date, i) => {
            const hasOverlap = dayLayouts[i].some((a) => a._totalCols > 1);
            return (
              <div
                key={i}
                className={`cal-day-header${isToday(date) ? " today" : ""}${mobileDay === i ? " mobile-active" : ""}`}
              >
                <span className="day-name">{DAY_NAMES[i]}</span>
                <span className="day-date">{formatDate(date)}</span>
                {hasOverlap && (
                  <span
                    className="overlap-badge"
                    title="Des événements se superposent sur ce jour"
                  >
                    <TriangleAlert size={13} aria-hidden="true" />
                  </span>
                )}
                <button
                  className="add-activity-btn"
                  onClick={() => setActiveFormDay(i)}
                >
                  + Ajouter
                </button>
              </div>
            );
          })}
        </div>

        <div
          className="calendar-body"
          ref={calBodyRef}
          style={{ "--hour-weight": totalHourWeight }}
        >
          <div className="time-gutter">
            {HOURS.map((h, idx) => (
              <div key={h} className="hour-slot" style={{ flex: hourWeights[idx] }}>
                <span className="hour-label">
                  {String(h % 24).padStart(2, "0")}:00
                </span>
              </div>
            ))}
          </div>

          {days.map((date, i) => {
            const timedWithLayout = dayLayouts[i];
            const timedFull = timedWithLayout.filter(
              (a) =>
                a.endTime ||
                a._isContinuation ||
                (a.endDayOffset ?? 0) > 0 ||
                a.allDay,
            );
            const timedStart = timedWithLayout.filter(
              (a) =>
                !a.endTime &&
                !a._isContinuation &&
                !(a.endDayOffset ?? 0) &&
                !a.allDay,
            );
            const isGhostCol = isDragging && preview?.targetDayIndex === i;

            // Place réservée aux liserés des bandeaux de la journée
            const inset =
              timedWithLayout.filter((a) => a._span).length * SPAN_RIBBON_PX;
            const overlapStyle = (a) => {
              if (a._span)
                return {
                  left: `${a._ribbon * SPAN_RIBBON_PX}px`,
                  right: "3px",
                  width: "auto",
                  zIndex: 0,
                };
              // Colonnes jointives : chaque evenement garde sa part, sans recouvrement
              const cols = Math.max(1, a._totalCols);
              return {
                left: `calc(${inset}px + (100% - ${inset}px) * ${(a._colIndex ?? 0) / cols} + 2px)`,
                width: `calc((100% - ${inset}px) / ${cols} - 4px)`,
                right: "auto",
                zIndex: (a._colIndex ?? 0) + 1,
              };
            };

            return (
              <div
                key={i}
                ref={(el) => (dayColRefs.current[i] = el)}
                className={`cal-day-col${isToday(date) ? " today" : ""}${mobileDay === i ? " mobile-active" : ""}`}
              >
                {HOURS.map((h, idx) => (
                  <div
                    key={h}
                    className="hour-line"
                    style={{ top: `${(hourOffsets[idx] / totalHourWeight) * 100}%` }}
                  />
                ))}

                {/* Ghost block dans la colonne cible */}
                {isGhostCol && preview.newTime && (
                  <div
                    className="cal-activity-block drag-ghost"
                    style={{
                      top: toTopPct(preview.newTime),
                      height: preview.newEndTime
                        ? toHeightPct(preview.newTime, preview.newEndTime)
                        : toHeightPct(
                            preview.newTime,
                            minutesToTime(timeToCalMin(preview.newTime) + 30),
                          ),
                      borderLeftColor: dragRef.current
                        ? eventColor(dragRef.current.activity)
                        : "#4f8ef7",
                      backgroundColor:
                        (dragRef.current
                          ? eventColor(dragRef.current.activity)
                          : "#4f8ef7") + "30",
                      pointerEvents: "none",
                    }}
                  >
                    <span className="cal-activity-time">
                      {preview.newTime}
                      {preview.newEndTime ? ` – ${preview.newEndTime}` : ""}
                    </span>
                    <span className="cal-activity-title">
                      {dragRef.current?.activity.title}
                    </span>
                  </div>
                )}

                {timedFull.map((activity) => {
                  const displayTime = activity._displayTime ?? activity.time;
                  const displayEndTime =
                    activity._displayEndTime ?? activity.endTime;
                  const beingDragged =
                    isDragging && dragRef.current?.activity.id === activity.id;
                  const durationMin =
                    timeToCalEnd(displayTime, displayEndTime) -
                    timeToCalMin(displayTime);
                  const isCompact = durationMin < 110;
                  const done = isDoneActivity(activity);
                  const isMultiDayStart =
                    (activity.endDayOffset ?? 0) > 0 &&
                    !activity._isContinuation;
                  const missed =
                    !done &&
                    !activity._isContinuation &&
                    (() => {
                      const offset = activity.endDayOffset ?? 0;
                      const endDate =
                        offset > 0
                          ? (days[activity._storedDayIndex + offset] ?? date)
                          : (days[activity._storedDayIndex] ?? date);
                      return isPastEvent(
                        endDate,
                        activity.endTime,
                        activity.time,
                      );
                    })();
                  const multidayClass = isMultiDayStart
                    ? " block-multiday-start"
                    : activity._isContinuation && !activity._isLastDay
                      ? " block-multiday-cont"
                      : activity._isContinuation && activity._isLastDay
                        ? " block-multiday-end"
                        : "";
                  return (
                    <div
                      key={
                        activity._isContinuation
                          ? `${activity.id}_cont_${i}`
                          : activity.id
                      }
                      className={`cal-activity-block${isCompact ? " block-compact" : ""}${beingDragged ? " is-dragging" : ""}${done ? " is-done" : ""}${missed ? " is-missed" : ""}${multidayClass}${activity._span ? " block-span" : ""}${isDimmed(activity) ? " type-dimmed" : ""}`}
                      style={{
                        top: toTopPct(displayTime),
                        height: toHeightPct(displayTime, displayEndTime),
                        backgroundColor: eventColor(activity) + "25",
                        borderLeftColor: eventColor(activity),
                        ...overlapStyle(activity),
                      }}
                      onMouseDown={(e) => handleBlockMouseDown(activity, i, e)}
                      onTouchStart={(e) =>
                        handleBlockTouchStart(activity, i, e)
                      }
                      title={`${activity.title}${activity.time ? ` · ${activity.time} – ${activity.endTime}` : ""}`}
                    >
                      {isCompact ? (
                        <div className="cal-compact-row">
                          {activity._recurring && (
                            <span className="recur-icon">↻ </span>
                          )}
                          <span className="cal-activity-title">
                            {eventLabel(activity)}
                          </span>
                          {missed && (
                            <span className="missed-badge" title="Non effectué">
                              !
                            </span>
                          )}
                          <span className="cal-compact-time">
                            {activity._isContinuation
                              ? activity._isLastDay
                                ? `→${activity.endTime}`
                                : "↕"
                              : activity.time}
                          </span>
                          {(activity._isLastDay ||
                            (!(activity.endDayOffset ?? 0) &&
                              !activity._isContinuation)) &&
                            renderDoneBtn(activity, i)}
                          {renderDeleteBtn(activity, i)}
                        </div>
                      ) : (
                        <>
                          <div className="cal-block-header">
                            <span className="cal-activity-time">
                              {activity._recurring && (
                                <span className="recur-icon">↻ </span>
                              )}
                              {activity._isContinuation ? (
                                activity._isLastDay ? (
                                  <span className="multiday-cont-label">
                                    ← jusqu'à {activity.endTime}
                                  </span>
                                ) : (
                                  <span className="multiday-cont-label">
                                    ↕ suite
                                  </span>
                                )
                              ) : isMultiDayStart ? (
                                <>
                                  {activity.time} – {activity.endTime}{" "}
                                  <span className="multiday-cont-label">→</span>
                                </>
                              ) : (
                                <>
                                  {activity.time} – {activity.endTime}
                                </>
                              )}
                            </span>
                            <div className="cal-block-actions">
                              {missed && (
                                <span
                                  className="missed-badge"
                                  title="Non effectué"
                                >
                                  !
                                </span>
                              )}
                              {(activity._isLastDay ||
                                (!(activity.endDayOffset ?? 0) &&
                                  !activity._isContinuation)) &&
                                renderDoneBtn(activity, i)}
                              {renderDeleteBtn(activity, i)}
                            </div>
                          </div>
                          <span
                            className="cal-activity-title"
                            style={
                              activity._totalCols > 1
                                ? {
                                    whiteSpace: "nowrap",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                  }
                                : {}
                            }
                            title={
                              activity._totalCols > 1
                                ? activity.title
                                : undefined
                            }
                          >
                            {eventLabel(activity)}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })}

                {timedStart.map((activity) => {
                  const beingDragged =
                    isDragging && dragRef.current?.activity.id === activity.id;
                  const done = isDoneActivity(activity);
                  const actualDate = days[activity._storedDayIndex] ?? date;
                  const missed =
                    !done && isPastEvent(actualDate, null, activity.time);
                  return (
                    <div
                      key={activity.id}
                      className={`cal-activity-pill${beingDragged ? " is-dragging" : ""}${done ? " is-done" : ""}${missed ? " is-missed" : ""}${isDimmed(activity) ? " type-dimmed" : ""}`}
                      style={{
                        top: toTopPct(activity.time),
                        backgroundColor: eventColor(activity) + "25",
                        borderLeftColor: eventColor(activity),
                        ...overlapStyle(activity),
                      }}
                      onMouseDown={(e) => handleBlockMouseDown(activity, i, e)}
                      onTouchStart={(e) =>
                        handleBlockTouchStart(activity, i, e)
                      }
                    >
                      <span className="cal-activity-time">
                        {activity._recurring && (
                          <span className="recur-icon">↻ </span>
                        )}
                        {activity.time}
                      </span>
                      <span className="cal-activity-title">
                        {eventLabel(activity)}
                      </span>
                      {renderDoneBtn(activity, i)}
                      {renderDeleteBtn(activity, i)}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {confirmItems.length > 0 && (
          <div className="confirm-row">
            <div className="confirm-row-label">
              À confirmer
              <button
                className="confirm-validate-all-btn"
                onClick={() => {
                  confirmItems.forEach((item) => {
                    if (item.type === "event")
                      handleToggleDone(item.activity, item.dayIndex, {
                        stopPropagation: () => {},
                      });
                    else toggleGoalDone(item.dayIndex, item.goal.id);
                  });
                }}
              >
                Tout valider
              </button>
              {confirmItems.some((item) => item.type === "goal") && (
                <button
                  className="confirm-validate-all-btn confirm-report-all-btn"
                  onClick={() => reportAllGoals(confirmItems)}
                  title="Reporter à aujourd’hui tous les objectifs non faits des jours passés"
                >
                  Reporter les objectifs
                </button>
              )}
            </div>
            <div className="confirm-items">
              {confirmItems.map((item, idx) =>
                item.type === "event" ? (
                  <div key={idx} className="confirm-item">
                    <span
                      className="confirm-dot"
                      style={{ backgroundColor: eventColor(item.activity) }}
                    />
                    <span className="confirm-day">
                      {DAY_NAMES[item.dayIndex]}
                    </span>
                    <span className="confirm-title">{eventLabel(item.activity)}</span>
                    {item.activity.time && (
                      <span className="confirm-time">{item.activity.time}</span>
                    )}
                    <button
                      className="confirm-validate-btn"
                      onClick={(e) =>
                        handleToggleDone(item.activity, item.dayIndex, e)
                      }
                    >
                      Valider
                    </button>
                    <button
                      className="confirm-report-btn"
                      onClick={() => reportEvent(item.activity)}
                    >
                      Reporter
                    </button>
                  </div>
                ) : (
                  <div key={idx} className="confirm-item">
                    <span
                      className="confirm-dot"
                      style={{ backgroundColor: "#9b59b6" }}
                    />
                    <span className="confirm-day">
                      {DAY_NAMES[item.dayIndex]}
                    </span>
                    <span className="confirm-title">{item.goal.text}</span>
                    <span className="confirm-badge">Objectif</span>
                    <button
                      className="confirm-validate-btn"
                      onClick={() =>
                        toggleGoalDone(item.dayIndex, item.goal.id)
                      }
                    >
                      Valider
                    </button>
                    <button
                      className="confirm-report-btn"
                      onClick={() => reportGoal(item.dayIndex, item.goal)}
                    >
                      Reporter
                    </button>
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {hasUnscheduled && (
          <div className="unscheduled-row">
            <div className="unscheduled-label">Sans horaire</div>
            {days.map((_, i) => (
              <div
                key={i}
                className={`unscheduled-day${mobileDay === i ? " mobile-active" : ""}`}
              >
                {getActivitiesForDay(i)
                  .filter((a) => !a.time && !a.allDay)
                  .map((activity) => {
                    const done = isDoneActivity(activity);
                    return (
                      <div
                        key={activity.id}
                        className={`activity-card${done ? " is-done" : ""}${isDimmed(activity) ? " type-dimmed" : ""}`}
                        style={{
                          borderLeftColor: eventColor(activity),
                          cursor: "pointer",
                        }}
                        onClick={() =>
                          setEditingActivity({ activity, dayIndex: i })
                        }
                      >
                        {activity._recurring && (
                          <span className="recur-icon">↻ </span>
                        )}
                        <span className="activity-title">{eventLabel(activity)}</span>
                        {renderDoneBtn(activity, i)}
                        {renderDeleteBtn(activity, i)}
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>
        )}

        {/* ── Objectifs ── */}
        <div className="goals-row">
          <div className="goals-gutter" />
          {days.map((_, i) => {
            const goals = getGoalsForDay(i);
            const sortedGoals = [
              ...goals.filter((g) => !g.done),
              ...goals.filter((g) => g.done),
            ];
            // Objectifs reliés à la même cible rassemblés là où apparaît le premier :
            // un groupe entièrement fait descend avec les objectifs faits
            const linkOptions = goalLinkOptions(i);
            const targetOf = (goal) =>
              linkOptions.find((o) => goal[o.field]?.includes(o.id));
            const goalBlocks = [];
            sortedGoals.forEach((goal) => {
              const target = targetOf(goal);
              if (!target) goalBlocks.push({ goal });
              else if (!goalBlocks.some((b) => b.target?.id === target.id)) {
                goalBlocks.push({
                  target,
                  goals: sortedGoals.filter((g) => targetOf(g)?.id === target.id),
                });
              }
            });
            // Zones de réordonnancement : les objectifs à faire et les groupes pas
            // terminés au premier niveau, puis les objectifs à faire de chaque groupe.
            // Faits, ils descendent d'eux-mêmes et n'ont pas de poignée.
            const blockKey = (b) => (b.target ? `group:${b.target.id}` : b.goal.id);
            const isBlockDraggable = (b) =>
              b.target ? b.goals.some((g) => !g.done) : !b.goal.done;
            const topKeys = goalBlocks.filter(isBlockDraggable).map(blockKey);
            const applyTopOrder = (keys) => {
              const moved = keys.map((k) => goalBlocks.find((b) => blockKey(b) === k));
              const rest = goalBlocks.filter((b) => !keys.includes(blockKey(b)));
              setGoalsForDay(
                i,
                [...moved, ...rest].flatMap((b) => (b.target ? b.goals : [b.goal])),
              );
            };
            const applyGroupOrder = (ids) => {
              // Les objectifs du groupe échangent leurs places entre eux
              const slots = goals
                .map((g, idx) => (ids.includes(g.id) ? idx : -1))
                .filter((idx) => idx >= 0);
              const updated = [...goals];
              slots.forEach((slot, n) => {
                updated[slot] = goals.find((g) => g.id === ids[n]);
              });
              setGoalsForDay(i, updated);
            };
            const renderGoal = (goal, group = null) => {
              const idx = goals.findIndex((g) => g.id === goal.id);
              const groupKeys = group
                ? group.goals.filter((g) => !g.done).map((g) => g.id)
                : null;
              const zone = goal.done ? null : group ? `group:${group.target.id}` : "top";
              const isEditing =
                editingGoal?.dayIndex === i &&
                editingGoal?.goalId === goal.id;
              if (isEditing) {
                return (
                  <form
                    key={goal.id}
                    className="goal-edit-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveGoal(i, goal.id, editingGoal.text);
                    }}
                  >
                    <div className="goal-edit-top">
                      <input
                        className="goal-input"
                        autoFocus
                        value={editingGoal.text}
                        enterKeyHint="done"
                        onChange={(e) =>
                          setEditingGoal((g) => ({
                            ...g,
                            text: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setEditingGoal(null);
                        }}
                        placeholder={goal.text}
                      />
                      <button type="submit" className="goal-save-btn">
                        ✓
                      </button>
                      <button
                        type="button"
                        className="goal-cancel-btn"
                        onMouseDown={() => setEditingGoal(null)}
                      >
                        ✕
                      </button>
                    </div>
                    {renderGoalLinkPicker()}
                    {renderGoalIdeaPicker()}
                  </form>
                );
              }
              const dayPickerOpen =
                dayPickerGoal?.goalId === goal.id &&
                dayPickerGoal?.dayIndex === i;
              return (
                <div
                  key={goal.id}
                  className={`goal-item${goal.done ? " goal-done" : ""}`}
                  data-goal-zone={zone ?? undefined}
                >
                  {zone ? (
                    renderGoalGrip(
                      group ? groupKeys : topKeys,
                      goal.id,
                      group ? applyGroupOrder : applyTopOrder,
                      `« ${goal.text} »`,
                    )
                  ) : (
                    <span className="goal-grip-spacer" aria-hidden="true" />
                  )}
                  <span className="goal-priority">{idx + 1}</span>
                  <input
                    type="checkbox"
                    className="goal-checkbox"
                    checked={goal.done}
                    onChange={() => toggleGoalDone(i, goal.id)}
                  />
                  <span
                    className="goal-text"
                    onClick={() => {
                      setDayPickerGoal(null);
                      setEditingGoal({
                        dayIndex: i,
                        goalId: goal.id,
                        text: goal.text,
                        questIds: goal.questIds ?? [],
                        weekGoalIds: goal.weekGoalIds ?? [],
                      });
                    }}
                    title="Cliquer pour modifier"
                  >
                    {goal.text}
                  </span>
                  <div className="goal-actions">
                    <button
                      className={`goal-move-btn goal-day-btn${dayPickerOpen ? " open" : ""}`}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() =>
                        setDayPickerGoal(
                          dayPickerOpen
                            ? null
                            : { dayIndex: i, goalId: goal.id },
                        )
                      }
                      title="Changer de jour"
                    >
                      ⇄
                    </button>
                    {!goal.done && (
                      <button
                        className="goal-move-btn goal-next-week-btn"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => moveGoalToNextWeek(i, goal.id)}
                        title="Reporter à la semaine prochaine"
                      >
                        ↗
                      </button>
                    )}
                    {!goal.done && weekOffset !== 0 && (
                      <button
                        className="goal-move-btn goal-this-week-btn"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => moveGoalToCurrentWeek(i, goal.id)}
                        title="Déplacer vers la semaine en cours"
                      >
                        <CalendarArrowDown />
                      </button>
                    )}
                    <button
                      className="goal-delete-btn"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => deleteGoal(i, goal.id)}
                      title="Supprimer"
                    >
                      ×
                    </button>
                  </div>
                  {/* Rangée posée sous l'objectif : un calque flottant serait rogné
                      par .calendar-wrapper (overflow: clip) */}
                  {dayPickerOpen && (
                    <div className="goal-day-picker">
                      {DAY_NAMES.map((name, d) => (
                        <button
                          key={d}
                          className={`goal-day-chip${d === i ? " current" : ""}`}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={() => {
                            if (d !== i) moveGoalToDay(i, goal.id, d);
                            setDayPickerGoal(null);
                          }}
                          title={`${name} ${days[d].getDate()}`}
                        >
                          {name.charAt(0)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            };
            return (
              <div
                key={i}
                className={`goals-cell${mobileDay === i ? " mobile-active" : ""}`}
              >
                <button
                  className="goal-add-btn"
                  onClick={() =>
                    setEditingGoal({
                      dayIndex: i,
                      goalId: null,
                      text: "",
                      questIds: [],
                      weekGoalIds: [],
                    })
                  }
                >
                  + Objectif
                </button>
                {editingGoal?.dayIndex === i &&
                  editingGoal?.goalId === null && (
                    <form
                      className="goal-edit-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveGoal(i, null, editingGoal.text);
                      }}
                    >
                      <div className="goal-edit-top">
                        <input
                          className="goal-input"
                          autoFocus
                          value={editingGoal.text}
                          enterKeyHint="done"
                          onChange={(e) =>
                            setEditingGoal((g) => ({
                              ...g,
                              text: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setEditingGoal(null);
                          }}
                          placeholder="Objectif…"
                        />
                        <button type="submit" className="goal-save-btn">
                          ✓
                        </button>
                        <button
                          type="button"
                          className="goal-cancel-btn"
                          onMouseDown={() => setEditingGoal(null)}
                        >
                          ✕
                        </button>
                      </div>
                      {renderGoalLinkPicker()}
                      {renderGoalIdeaPicker()}
                    </form>
                  )}
                {goalBlocks.map((block) => {
                  if (!block.target) return renderGoal(block.goal);
                  const doneCount = block.goals.filter((g) => g.done).length;
                  const complete = doneCount === block.goals.length;
                  return (
                    <div
                      key={block.target.id}
                      className={`goal-group${complete ? " complete" : ""}`}
                      data-goal-zone={complete ? undefined : "top"}
                    >
                      <div className="goal-group-head">
                        {!complete &&
                          renderGoalGrip(
                            topKeys,
                            blockKey(block),
                            applyTopOrder,
                            `le groupe « ${block.target.label} »`,
                          )}
                        <span className="goal-group-label">
                          {renderLinkIcon(block.target.kind)}
                          {block.target.label}
                        </span>
                        <span className="goal-group-count">
                          {doneCount}/{block.goals.length}
                          {complete && " ✓"}
                        </span>
                        <button
                          className="goal-group-add"
                          onClick={() =>
                            setEditingGoal({
                              dayIndex: i,
                              goalId: null,
                              text: "",
                              questIds: [],
                              weekGoalIds: [],
                              [block.target.field]: [block.target.id],
                            })
                          }
                          title="Ajouter un objectif à ce groupe"
                          aria-label="Ajouter un objectif à ce groupe"
                        >
                          +
                        </button>
                      </div>
                      {block.goals.map((g) => renderGoal(g, block))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {showSearch && (
        <EventSearchModal
          onSearch={searchAllEvents}
          onPick={(date) => {
            handleGoToDayView(date);
            setShowSearch(false);
          }}
          onClose={() => setShowSearch(false)}
        />
      )}

      {activeFormDay !== null && (
        <ActivityForm
          dayIndex={activeFormDay}
          days={days}
          existingActivities={getActivitiesForDay(activeFormDay).filter(
            (a) => a.time,
          )}
          onAdd={(activity) => {
            handleAdd(activeFormDay, activity);
            // force la vue Mois a relire le stockage
            setPreviewRefreshKey((k) => k + 1);
          }}
          onAddRecurring={handleAddRecurring}
          quests={linkableQuests}
          onClose={() => setActiveFormDay(null)}
        />
      )}

      {editingActivity !== null && (
        <ActivityForm
          dayIndex={
            editingActivity.activity._isContinuation
              ? editingActivity.activity._storedDayIndex
              : editingActivity.dayIndex
          }
          days={days}
          activity={editingActivity.activity}
          existingActivities={getActivitiesForDay(
            editingActivity.dayIndex,
          ).filter((a) => a.time && a.id !== editingActivity.activity.id)}
          onEdit={handleEdit}
          minWeekShift={minWeekOffset - weekOffset}
          canMoveDate={!editingActivity.activity._fromPastWeekSetter}
          quests={linkableQuests}
          onDelete={() => {
            const act = editingActivity.activity;
            if (act._recurring) {
              setDeletingRecurring({ activity: act, dayIndex: editingActivity.dayIndex });
            } else {
              handleDelete(act, { stopPropagation: () => {} });
            }
            setEditingActivity(null);
          }}
          onClose={() => setEditingActivity(null)}
        />
      )}

      {reportingActivity && (
        <RescheduleModal
          activity={reportingActivity}
          days={days}
          findSlots={(durationMin) =>
            findFreeSlots(weekData, recurring, durationMin, days)
          }
          onConfirm={handleReschedule}
          onClose={() => setReportingActivity(null)}
        />
      )}

      {pendingRecurringEdit !== null && (
        <div
          className="activity-form-overlay"
          onClick={() => setPendingRecurringEdit(null)}
        >
          <div
            className="confirm-recur-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="confirm-recur-title">
              Modifier <strong>"{pendingRecurringEdit.original.title}"</strong>
            </p>
            <p className="confirm-recur-sub">
              Modifier uniquement cette occurrence, à partir de cette date, ou
              toute la série ?
            </p>
            <div className="form-actions" style={{ flexWrap: "wrap" }}>
              <button
                className="btn-secondary"
                onClick={() => setPendingRecurringEdit(null)}
              >
                Annuler
              </button>
              <button className="btn-secondary" onClick={applyRecurringEditOne}>
                Cette occurrence
              </button>
              <button
                className="btn-secondary"
                onClick={() => applyRecurringEdit("from")}
              >
                À partir de cette date
              </button>
              <button
                className="btn-primary"
                onClick={() => applyRecurringEdit("all")}
              >
                Toute la série
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingRecurring !== null && (
        <div
          className="activity-form-overlay"
          onClick={() => setDeletingRecurring(null)}
        >
          <div
            className="confirm-recur-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="confirm-recur-title">
              Supprimer <strong>"{deletingRecurring.activity.title}"</strong>
            </p>
            <p className="confirm-recur-sub">
              Supprimer uniquement cette occurrence, à partir de cette date, ou
              toute la série ?
            </p>
            <div className="form-actions" style={{ flexWrap: "wrap" }}>
              <button
                className="btn-secondary"
                onClick={() => setDeletingRecurring(null)}
              >
                Annuler
              </button>
              <button
                className="btn-secondary"
                onClick={() => {
                  handleDeleteRecurringOne(
                    deletingRecurring.activity,
                    deletingRecurring.dayIndex,
                  );
                  setDeletingRecurring(null);
                }}
              >
                Cette occurrence
              </button>
              <button
                className="btn-secondary"
                onClick={() => {
                  handleDeleteRecurringFrom(
                    deletingRecurring.activity,
                    deletingRecurring.dayIndex,
                  );
                  setDeletingRecurring(null);
                }}
              >
                À partir de cette date
              </button>
              <button
                className="btn-danger"
                onClick={() => {
                  handleDeleteRecurringAll(deletingRecurring.activity.id);
                  setDeletingRecurring(null);
                }}
              >
                Toute la série
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
