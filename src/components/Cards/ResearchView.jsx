import { Atom, BookOpen, Check, ChevronDown, Coins, Dice5, FlaskConical, FlaskRound, Grid3x3, Hammer, Layers, Library, Lock, Swords, Telescope } from 'lucide-react';
import {
  BRANCHES,
  FOND,
  POINTS_BY_RARITY,
  POINTS_PER_DAY,
  POINTS_PER_PERFECT_DAY,
  RESEARCH,
  fondLevel,
  fondNode,
  researchById,
  researchCount,
  statusOf,
} from '../../data/wikiResearch';

const BRANCH_ICONS = {
  collect: Layers,
  flair: Telescope,
  lore: BookOpen,
  fortune: Coins,
  arena: Swords,
  archives: Library,
  alchemy: FlaskRound,
  glass: Grid3x3,
  atelier: Hammer,
  fate: Dice5,
};

function ResearchNode({ r, unlocked, points, onResearch, busy }) {
  const st = statusOf(r, unlocked, points);
  return (
    <li className={`lab-node ${st}`}>
      <span className="lab-node-icon">
        {st === 'done' ? <Check size={16} /> : st === 'locked' ? <Lock size={14} /> : <FlaskConical size={15} />}
      </span>
      <div className="lab-node-body">
        <span className="lab-node-name">{r.name}</span>
        <span className="lab-node-desc">{r.desc}</span>
        {st === 'locked' && <span className="lab-node-req">Après « {researchById(r.requires).name} »</span>}
      </div>
      {st === 'done' ? (
        <span className="lab-node-done">Acquise</span>
      ) : (
        <button
          className="lab-node-buy"
          disabled={st !== 'available' || busy}
          onClick={() => onResearch(r)}
          aria-label={`Rechercher ${r.name} pour ${r.cost} points`}
        >
          {r.cost} pts
        </button>
      )}
    </li>
  );
}

// points : points disponibles ; unlocked : { [id]: 'AAAA-MM-JJ' }
export default function ResearchView({ points, earned, unlocked, onResearch, busy }) {
  const doneCount = researchCount(unlocked);
  const level = fondLevel(unlocked);
  const nextFond = fondNode(level + 1);
  // Branches en cours d'abord, terminées (repliées) en bas
  const finished = (b) => RESEARCH.filter((r) => r.branch === b.id).every((r) => unlocked[r.id]);
  const branches = [...BRANCHES.filter((b) => !finished(b)), ...BRANCHES.filter(finished)];

  return (
    <div className="lab">
      <div className="lab-summary">
        <FlaskConical size={22} aria-hidden="true" />
        <div className="lab-summary-info">
          <div className="lab-summary-row">
            <span className="lab-points">
              {points} <small>point{points > 1 ? 's' : ''} de recherche</small>
            </span>
            <span className="lab-count">
              {doneCount}/{RESEARCH.length}
            </span>
          </div>
          <p className="lab-hint">
            Capture : {POINTS_BY_RARITY.common} pt (Commune) à {POINTS_BY_RARITY.legendary} pts (Légendaire) ·
            jour de capture : +{POINTS_PER_DAY} · journée parfaite : +{POINTS_PER_PERFECT_DAY} · quêtes, défis, albums, saisons, coffres et succès en rapportent aussi · {earned} gagnés au total
          </p>
        </div>
      </div>

      {branches.map((b) => {
        const Icon = BRANCH_ICONS[b.id];
        const nodes = RESEARCH.filter((r) => r.branch === b.id);
        const done = nodes.filter((r) => unlocked[r.id]).length;
        const list = (items) => (
          <ol className="lab-nodes">
            {items.map((r) => (
              <ResearchNode key={r.id} r={r} unlocked={unlocked} points={points} onResearch={onResearch} busy={busy} />
            ))}
          </ol>
        );
        // Branche terminée : repliée sur une ligne (affichage épuré)
        if (done === nodes.length) {
          return (
            <details key={b.id} className="lab-branch lab-branch-done">
              <summary className="lab-branch-title">
                <Icon size={16} aria-hidden="true" />
                {b.name}
                <small>
                  <Check size={12} aria-hidden="true" /> terminée · {done}/{nodes.length}
                </small>
                <ChevronDown size={14} className="lab-branch-chevron" aria-hidden="true" />
              </summary>
              {list(nodes)}
            </details>
          );
        }
        // Branche en cours : seule la prochaine recherche est visible, le reste replié
        const next = nodes.find((r) => !unlocked[r.id]);
        const others = nodes.filter((r) => r !== next);
        return (
          <section key={b.id} className="lab-branch">
            <h3 className="lab-branch-title">
              <Icon size={16} aria-hidden="true" />
              {b.name}
              {b.isNew && done === 0 && <span className="lab-new">Nouveau</span>}
              <small>
                {b.desc} · {done}/{nodes.length}
              </small>
            </h3>
            {list([next])}
            {others.length > 0 && (
              <details className="lab-more">
                <summary>
                  {[done > 0 && `${done} acquise${done > 1 ? 's' : ''}`, others.length > done && `${others.length - done} à suivre`]
                    .filter(Boolean)
                    .join(' · ')}
                  <ChevronDown size={13} className="lab-branch-chevron" aria-hidden="true" />
                </summary>
                {list(others)}
              </details>
            )}
          </section>
        );
      })}

      <section className="lab-branch lab-fond">
        <h3 className="lab-branch-title">
          <Atom size={16} aria-hidden="true" />
          {FOND.name}
          <small>
            Sans fin · niveau {level}
            {level > 0 && ` · +${Math.round(level * FOND.xpPerLevel * 100)} % d’XP`}
          </small>
        </h3>
        <ol className="lab-nodes">
          <ResearchNode r={nextFond} unlocked={unlocked} points={points} onResearch={onResearch} busy={busy} />
        </ol>
      </section>
    </div>
  );
}
