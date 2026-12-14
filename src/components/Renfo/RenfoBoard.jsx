import { useId, useState } from 'react';
import { Check, Play, X } from 'lucide-react';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { TODAY_KEY, dateKey, emptyState, repeatLabel } from '../../data/today';
import {
  EXERCISES,
  RED_FLAGS,
  RUNNING_STEPS,
  STAGES,
  currentStage,
  stageById,
  videoUrl,
  withRenfoStage,
} from '../../data/renfoPlan';
import { FIGURES, FLOOR, arrowPath, bodySegments, figureTop } from './renfoFigures';
import './RenfoBoard.css';

const stageName = (id) => (id === 4 ? 'l’entretien' : `l’étape ${id}`);
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// Onglet « Renfo » : les exercices de chaque étape (dessin, dosage, vidéo) et le passage
// d'une étape à l'autre. La séance elle-même se coche dans Aujourd'hui.
export default function RenfoBoard() {
  const todayKey = dateKey(new Date());
  const [raw, setRaw] = useLocalStorage(TODAY_KEY, emptyState());
  const current = currentStage(raw);
  const [picked, setPicked] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [notice, setNotice] = useState(null);

  const viewId = picked ?? current ?? 1;
  const stage = stageById(viewId);
  const nextStage = stageById(viewId + 1);

  const applyStage = (id) => {
    setRaw((prev) => withRenfoStage(prev, id, todayKey));
    setPicked(id);
    setConfirm(null);
    setNotice(`${stageName(id).replace(/^l/, 'L')} est dans Aujourd’hui.`);
  };

  const show = (id) => {
    setPicked(id);
    setConfirm(null);
    setNotice(null);
  };

  return (
    <div className="renfo-board">
      <h2 className="renfo-page-title">Renfo ischio et abdos</h2>
      {current ? (
        <p className="renfo-status">
          En cours : <strong>{stageById(current).short} · {stageById(current).title}</strong>. La séance se coche dans
          Aujourd’hui.
        </p>
      ) : (
        <div className="renfo-status">
          <p>Pas de séance dans Aujourd’hui pour l’instant.</p>
          <button type="button" className="renfo-btn primary" onClick={() => applyStage(viewId)}>
            Mettre {stageName(viewId)} dans Aujourd’hui
          </button>
        </div>
      )}
      {notice && (
        <div className="renfo-notice" role="status">
          <Check size={16} aria-hidden="true" />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer">
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="renfo-tabs" role="tablist" aria-label="Étapes">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={s.id === viewId}
            className={`renfo-tab${s.id === viewId ? ' active' : ''}`}
            onClick={() => show(s.id)}
          >
            {s.short}
            {s.id === current && <span className="renfo-dot" title="En cours" aria-label="en cours" />}
          </button>
        ))}
      </div>

      <section aria-label={stage.short}>
        <h3 className="renfo-stage-title">{stage.title}</h3>
        <p className="renfo-rhythm">{stage.rhythm}</p>
        {stage.intro && <p className="renfo-intro">{stage.intro}</p>}

        <ul className="renfo-list">
          {stage.exercises.map((id) => (
            <ExerciseCard key={id} id={id} />
          ))}
        </ul>
        {stage.note && <p className="renfo-note">{stage.note}</p>}

        {stage.running && (
          <details className="renfo-fold">
            <summary>Reprendre la course</summary>
            <p>Des accélérations sur 30 à 50 m, 4 à 6 par séance. Tu montes d’un palier tous les 2 à 3 jours si rien ne tire.</p>
            <div className="renfo-run">
              {RUNNING_STEPS.map((r) => (
                <div key={r.label} className="renfo-run-row">
                  <span>{r.label}</span>
                  <span className={`renfo-run-bar${r.base ? ' base' : ''}`} style={{ width: `${r.pct}%` }} />
                </div>
              ))}
            </div>
          </details>
        )}

        {stage.next && (
          <div className="renfo-next">
            <b>{stage.nextLabel ?? `Tu passes à l’étape ${viewId + 1} quand…`}</b>
            <ul>
              {stage.next.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            {viewId === current && nextStage && (
              <StageSwitch
                target={nextStage}
                label={nextStage.id === 4 ? 'J’ai repris l’ultimate' : `Je passe à l’étape ${nextStage.id}`}
                open={confirm === nextStage.id}
                onOpen={() => setConfirm(nextStage.id)}
                onCancel={() => setConfirm(null)}
                onConfirm={() => applyStage(nextStage.id)}
              />
            )}
          </div>
        )}
        {current && viewId !== current && (
          <StageSwitch
            target={stage}
            label={`Faire de ${stageName(viewId)} ma séance`}
            quiet
            open={confirm === viewId}
            onOpen={() => setConfirm(viewId)}
            onCancel={() => setConfirm(null)}
            onConfirm={() => applyStage(viewId)}
          />
        )}
      </section>

      <details className="renfo-fold">
        <summary>Le repère douleur</summary>
        <div className="renfo-gauge" aria-hidden="true">
          {Array.from({ length: 11 }, (_, i) => (
            <span key={i} className={i <= 3 ? 'ok' : 'ko'}>
              {i}
            </span>
          ))}
        </div>
        <p>
          Jusqu’à 3/10 pendant l’exercice, ça va, à condition que ce ne soit pas pire le lendemain matin. Au-delà, tu
          reviens à l’étape d’avant pendant quelques jours. Au début, pas d’étirement dans la douleur : ce sont les
          exercices qui te rendront la souplesse.
        </p>
      </details>
      <details className="renfo-fold">
        <summary>Quand consulter vite</summary>
        <p>
          Au ski, la blessure peut arracher le tendon en haut de l’ischio, et l’opération donne de meilleurs résultats
          faite tôt. Un médecin du sport ou un kiné rapidement si tu as eu :
        </p>
        <ul>
          {RED_FLAGS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

// Bouton qui change l'étape de la séance dans Aujourd'hui, après confirmation
function StageSwitch({ target, label, quiet = false, open, onOpen, onCancel, onConfirm }) {
  if (!open) {
    return (
      <button type="button" className={`renfo-btn${quiet ? ' quiet' : ' primary'}`} onClick={onOpen}>
        {label}
      </button>
    );
  }
  return (
    <div className="renfo-confirm">
      <p>Dans Aujourd’hui, la séance actuelle sera remplacée par :</p>
      <ul>
        {target.tasks.map((t) => (
          <li key={t.text}>
            <strong>{t.text}</strong>, {lowerFirst(repeatLabel(t.days))}
          </li>
        ))}
      </ul>
      <div className="renfo-confirm-actions">
        <button type="button" className="renfo-btn primary" onClick={onConfirm}>
          Confirmer
        </button>
        <button type="button" className="renfo-btn quiet" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  );
}

function ExerciseCard({ id }) {
  const ex = EXERCISES[id];
  return (
    <li className="renfo-ex">
      <Figure id={id} name={ex.name} />
      <div className="renfo-ex-body">
        <h4 className="renfo-ex-name">{ex.name}</h4>
        <span className="renfo-dose">{ex.dose}</span>
        <p className="renfo-how">{ex.how}</p>
        <p className="renfo-cue">{ex.cue}</p>
        <a className="renfo-video" href={videoUrl(ex)} target="_blank" rel="noopener noreferrer">
          <Play size={14} aria-hidden="true" />
          Vidéo · {ex.video.by}
          {ex.video.en && ' (en anglais)'}
        </a>
      </div>
    </li>
  );
}

// Le bonhomme : départ en transparence, mouvement en flèches, zone qui travaille en rouge
function Figure({ id, name }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const fig = FIGURES[id];
  const top = figureTop(fig);
  const marker = `renfo-ah-${uid}`;
  const body = (p, ghost) => {
    const segs = bodySegments(p);
    const line = (s, i) => (
      <line
        key={i}
        x1={s.a[0]}
        y1={s.a[1]}
        x2={s.b[0]}
        y2={s.b[1]}
        className={`rf-${s.kind}${s.hot && !ghost ? ' rf-hot' : ''}`}
      />
    );
    return (
      <g className={ghost ? 'rf-ghost' : undefined}>
        {segs.slice(0, 6).map(line)}
        <circle cx={p.hd[0]} cy={p.hd[1]} r="9" className="rf-head" />
        {segs.slice(6).map((s, i) => line(s, i + 6))}
      </g>
    );
  };
  return (
    <svg className="renfo-figure" viewBox={`0 ${top} 260 ${150 - top}`} role="img" aria-label={`Dessin : ${name}`}>
      <defs>
        <marker id={marker} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" className="rf-arrowhead" />
        </marker>
      </defs>
      <line x1="8" y1={FLOOR} x2="252" y2={FLOOR} className="rf-floor" />
      {(fig.props ?? []).map((pr, i) =>
        pr.type === 'rect' ? (
          <rect key={i} x={pr.x} y={pr.y} width={pr.w} height={pr.h} rx="6" className="rf-prop" />
        ) : pr.type === 'path' ? (
          <path key={i} d={pr.d} className="rf-prop-line" />
        ) : (
          <ellipse key={i} cx={pr.cx} cy={pr.cy} rx="9" ry="3.5" className="rf-sock" />
        ),
      )}
      {fig.g && body(fig.g, true)}
      {body(fig.p, false)}
      {(fig.ar ?? []).map((a, i) => {
        const { d, both } = arrowPath(a);
        return (
          <path
            key={i}
            d={d}
            className="rf-arrow"
            markerEnd={`url(#${marker})`}
            markerStart={both ? `url(#${marker})` : undefined}
          />
        );
      })}
    </svg>
  );
}
