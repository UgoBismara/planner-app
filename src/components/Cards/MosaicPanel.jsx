import { useEffect, useRef, useState } from 'react';
import { Eraser, Grid3x3, Lightbulb, Square, X } from 'lucide-react';
import { MOSAIC_DRAFT_KEY, cluesOf, mosaicOf, mosaicReward, mosaicSize, mosaicSolved, nextHint } from '../../data/wikiMosaic';
import { addDays } from '../../data/wikimasters';

// Brouillon de la grille du jour, gardé sur l'appareil seulement (jamais envoyé)
function readDraft(date, n) {
  try {
    const d = JSON.parse(window.localStorage.getItem(MOSAIC_DRAFT_KEY) ?? 'null');
    if (d?.date === date && typeof d.cells === 'string' && d.cells.length === n * n) {
      return { cells: d.cells.split(''), hints: Array.isArray(d.hints) ? d.hints : [], start: d.start ?? null };
    }
  } catch {
    // brouillon illisible : grille vierge
  }
  return { cells: Array(n * n).fill('0'), hints: [], start: null };
}

// Heure courante, hors du rendu (appelée seulement depuis les gestes)
const nowMs = () => Date.now();

const fmtTime = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`);

// today : date du jour ; record : grille du jour déjà résolue ({ s, h }) ou null ;
// board : econ.mosaic ; hintsMax : indices du jour (une capture = un indice, plus
// freeHints offerts par la « Loupe de verrier ») ; lab : recherches de la Verrerie ;
// onSolved({ s, h })
export default function MosaicPanel({ today, record, board, hintsMax, freeHints = 0, lab = {}, xpMult, onSolved }) {
  const m = mosaicOf(today);
  const n = m.size;
  const [draft, setDraft] = useState(() => readDraft(today, n));
  const [mode, setMode] = useState('fill'); // fill | cross
  const drag = useRef(null);
  const gridRef = useRef(null);
  const reward = mosaicReward(n, lab);

  // Nouveau jour, onglet resté ouvert : nouvelle grille
  const [draftDay, setDraftDay] = useState(today);
  if (draftDay !== today) {
    setDraftDay(today);
    setDraft(readDraft(today, n));
  }

  useEffect(() => {
    if (record) return;
    try {
      window.localStorage.setItem(MOSAIC_DRAFT_KEY, JSON.stringify({ date: today, cells: draft.cells.join(''), hints: draft.hints, start: draft.start }));
    } catch {
      // stockage plein ou interdit : le brouillon n'est simplement pas gardé
    }
  }, [draft, today, record]);

  const locked = new Set(draft.hints);
  const filled = draft.cells.map((v) => v === '1');

  const finish = (cells, hints, start) => {
    if (!mosaicSolved(m, cells.map((v) => v === '1'))) return;
    const s = start ? Math.max(1, Math.round((nowMs() - start) / 1000)) : 0;
    onSolved({ s, h: hints.length });
    try {
      window.localStorage.removeItem(MOSAIC_DRAFT_KEY);
    } catch {
      // rien à nettoyer
    }
  };

  const cellAt = (x, y) => {
    const el = document.elementFromPoint(x, y)?.closest?.('[data-cell]');
    if (!el || !gridRef.current?.contains(el)) return null;
    return Number(el.dataset.cell);
  };

  // Glisser : la case de départ décide (remplir ou vider), puis le trait suit une
  // ligne ou une colonne, recalculé depuis l'état d'avant le geste
  const paintTo = (i) => {
    const g = drag.current;
    if (!g || i === null) return;
    const r0 = Math.floor(g.start / n);
    const c0 = g.start % n;
    let r = Math.floor(i / n);
    let c = i % n;
    if (!g.axis && i !== g.start) g.axis = Math.abs(r - r0) > Math.abs(c - c0) ? 'col' : 'row';
    if (g.axis === 'row') r = r0;
    if (g.axis === 'col') c = c0;
    const cells = [...g.base];
    const [a, b] = g.axis === 'col' ? [Math.min(r, r0), Math.max(r, r0)] : [Math.min(c, c0), Math.max(c, c0)];
    for (let k = a; k <= b; k++) {
      const idx = g.axis === 'col' ? k * n + c0 : r0 * n + k;
      if (locked.has(idx)) continue;
      // On remplit les cases vides ; on ne vide que les cases du même genre que la première
      if (g.paint === '0' ? g.base[idx] === g.from : g.base[idx] === '0' || idx === g.start) cells[idx] = g.paint;
    }
    g.cells = cells;
    setDraft((d) => ({ ...d, cells }));
  };

  const onPointerDown = (e) => {
    if (record) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i === null || locked.has(i)) return;
    e.preventDefault();
    const from = draft.cells[i];
    const target = mode === 'fill' ? '1' : 'x';
    const startedAt = draft.start ?? nowMs();
    drag.current = { start: i, base: draft.cells, cells: draft.cells, from, paint: from === target ? '0' : target, axis: null, startedAt };
    if (!draft.start) setDraft((d) => ({ ...d, start: startedAt }));
    paintTo(i);
  };
  const onPointerMove = (e) => {
    if (drag.current) paintTo(cellAt(e.clientX, e.clientY));
  };
  // Les cases et l'heure de départ viennent du geste (le dernier rendu peut être en retard)
  const endDrag = () => {
    const g = drag.current;
    if (!g) return;
    drag.current = null;
    finish(g.cells, draft.hints, g.startedAt);
  };

  const takeHint = () => {
    const i = nextHint(m, draft.cells);
    if (i < 0 || draft.hints.length >= hintsMax) return;
    const cells = [...draft.cells];
    cells[i] = m.solution[Math.floor(i / n)][i % n] ? '1' : 'x';
    const hints = [...draft.hints, i];
    const start = draft.start ?? nowMs();
    setDraft({ cells, hints, start });
    finish(cells, hints, start);
  };

  const clear = () => setDraft((d) => ({ ...d, cells: d.cells.map((v, i) => (locked.has(i) ? v : '0')) }));

  // Indices respectés (grisés) : ligne ou colonne qui correspond déjà
  const rowDone = (r) => cluesOf(filled.slice(r * n, r * n + n)).join(',') === m.rows[r].join(',');
  const colDone = (c) => cluesOf(Array.from({ length: n }, (_, r) => filled[r * n + c])).join(',') === m.cols[c].join(',');
  const solvedView = Boolean(record);
  const tomorrow = mosaicSize(addDays(today, 1));

  return (
    <section className={`mosaic${solvedView ? ' solved' : ''}`} style={{ '--n': n, '--mosaic': m.color }}>
      <div className="mosaic-head">
        <h3 className="mosaic-title">
          <Grid3x3 size={16} aria-hidden="true" /> Mosaïque du jour
          <small>
            {n}×{n}
          </small>
        </h3>
        <span className="mosaic-reward">
          +{Math.round((solvedView ? mosaicReward(n, lab, record.h).xp : reward.xp) * xpMult)} XP · +{reward.points} pts
          {!solvedView && lab.mosaicNoHintXp > 0 && <small> · +{Math.round(lab.mosaicNoHintXp * xpMult)} sans indice</small>}
        </span>
      </div>

      {!solvedView && (
        <p className="mosaic-hint">
          Les nombres donnent les suites de cases pleines de chaque ligne et colonne, dans l’ordre. Tout se déduit, sans deviner.
        </p>
      )}

      <div
        ref={gridRef}
        className="mosaic-grid"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={(e) => e.pointerType === 'mouse' && endDrag()}
        aria-label={`Mosaïque ${n} par ${n}`}
      >
        <span className="mosaic-corner" aria-hidden="true" />
        {m.cols.map((clue, c) => (
          <span key={`c${c}`} className={`mosaic-clue col${!solvedView && colDone(c) ? ' ok' : ''}`}>
            {(clue.length ? clue : [0]).map((v, k) => (
              <span key={k}>{v}</span>
            ))}
          </span>
        ))}
        {Array.from({ length: n }, (_, r) => [
          <span key={`r${r}`} className={`mosaic-clue row${!solvedView && rowDone(r) ? ' ok' : ''}`}>
            {(m.rows[r].length ? m.rows[r] : [0]).join(' ')}
          </span>,
          ...Array.from({ length: n }, (_, c) => {
            const i = r * n + c;
            const v = solvedView ? (m.solution[r][c] ? '1' : '0') : draft.cells[i];
            return (
              <span
                key={i}
                data-cell={i}
                className={`mosaic-cell${v === '1' ? ' on' : v === 'x' ? ' cross' : ''}${locked.has(i) && !solvedView ? ' hint' : ''}`}
                style={solvedView ? { animationDelay: `${(r + c) * 40}ms` } : undefined}
              >
                {v === 'x' && <X size={12} aria-hidden="true" />}
              </span>
            );
          }),
        ])}
      </div>

      {solvedView ? (
        <p className="mosaic-end">
          Résolue{record.s ? ` en ${fmtTime(record.s)}` : ''}
          {record.h ? ` avec ${record.h} indice${record.h > 1 ? 's' : ''}` : ', sans indice'}. Demain : {tomorrow}×{tomorrow}.
        </p>
      ) : (
        <div className="mosaic-tools">
          <div className="mosaic-modes" role="radiogroup" aria-label="Outil">
            <button className={mode === 'fill' ? 'on' : ''} role="radio" aria-checked={mode === 'fill'} onClick={() => setMode('fill')}>
              <Square size={13} aria-hidden="true" fill="currentColor" /> Remplir
            </button>
            <button className={mode === 'cross' ? 'on' : ''} role="radio" aria-checked={mode === 'cross'} onClick={() => setMode('cross')}>
              <X size={13} aria-hidden="true" /> Barrer
            </button>
          </div>
          <button
            className="mosaic-tool"
            onClick={takeHint}
            disabled={draft.hints.length >= hintsMax}
            title="Un indice par capture du jour"
          >
            <Lightbulb size={13} aria-hidden="true" /> Indice
            {hintsMax > 0 ? ` (${hintsMax - draft.hints.length})` : ''}
          </button>
          <button className="mosaic-tool" onClick={clear} aria-label="Effacer la grille">
            <Eraser size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      <p className="mosaic-total">
        {!solvedView && hintsMax === freeHints && 'Chaque capture du jour donne un indice. '}
        {board.solved} mosaïque{board.solved > 1 ? 's' : ''} résolue{board.solved > 1 ? 's' : ''}
        {board.bestRun > 1 ? ` · ${board.bestRun} jours d’affilée au mieux` : ''}
      </p>
    </section>
  );
}
