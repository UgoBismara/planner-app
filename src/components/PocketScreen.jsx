import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import './PocketScreen.css';

// Écran noir pour la poche (blind test, quiz de course) : la page reste affichée, donc le son
// continue, et les touchers sont ignorés. Pour sortir, un toucher fait apparaître « Sortir » à
// un endroit tiré au sort : un frottement dans la poche ne tombe presque jamais dessus.
const HINT_MS = 4000;
const EXIT_MS = 4000;

export default function PocketScreen({ hint, onExit }) {
  const [showHint, setShowHint] = useState(true);
  const [exitAt, setExitAt] = useState(null); // { x, y } en % de l'écran
  useEffect(() => {
    const t = setTimeout(() => setShowHint(false), HINT_MS);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!exitAt) return undefined;
    const t = setTimeout(() => setExitAt(null), EXIT_MS);
    return () => clearTimeout(t);
  }, [exitAt]);

  const reveal = (e) => {
    if (e.target.closest?.('.pocket-exit')) return;
    setShowHint(false);
    setExitAt({ x: 20 + Math.random() * 60, y: 15 + Math.random() * 70 });
  };

  return createPortal(
    <div className="pocket" onClick={reveal} role="dialog" aria-modal="true" aria-label="Écran de poche">
      {showHint && <p className="pocket-hint">{hint}</p>}
      {exitAt && (
        <button
          type="button"
          className="pocket-exit"
          style={{ left: `${exitAt.x}%`, top: `${exitAt.y}%` }}
          onClick={onExit}
        >
          Sortir
        </button>
      )}
    </div>,
    document.body,
  );
}
