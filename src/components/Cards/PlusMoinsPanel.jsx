import { ArrowBigDown, ArrowBigUp, ArrowUpDown, Check, X } from 'lucide-react';
import { PM_GOOD, PM_LENGTH, PM_MIN_CARDS, PM_PERFECT, PM_STEP, pmRun } from '../../data/wikiPlusMoins';

const fmt = (n) => n.toLocaleString('fr-FR');

// seq : plusMoinsOf(today) ; answers : réponses du jour [true, false…] ; lives : erreurs
// permises (2 avec « Seconde chance ») ; onAnswer(up)
export default function PlusMoinsPanel({ seq, answers, lives = 1, board, xpMult, onAnswer }) {
  if (seq.length === 0) {
    return (
      <section className="pm">
        <h3 className="pm-title">
          <ArrowUpDown size={16} aria-hidden="true" /> Plus ou moins
        </h3>
        <p className="pm-hint">Le jeu commence dès {PM_MIN_CARDS} cartes capturées avant aujourd’hui.</p>
      </section>
    );
  }
  const run = pmRun(answers, lives);
  const i = answers.length;
  const from = seq[Math.min(i, PM_LENGTH - 1)];
  const to = seq[Math.min(i, PM_LENGTH - 1) + 1];
  // Dernière manche jouée, révélée
  const last = i > 0 ? { a: seq[i - 1], b: seq[i], ok: answers[i - 1] } : null;

  return (
    <section className={`pm${run.over ? ' over' : ''}`}>
      <div className="pm-head">
        <h3 className="pm-title">
          <ArrowUpDown size={16} aria-hidden="true" /> Plus ou moins
        </h3>
        <span className="pm-score">
          {run.score}/{PM_LENGTH}
          {board.best > 0 && ` · record ${board.best}`}
        </span>
      </div>

      {last && (
        <p className={`pm-last${last.ok ? ' ok' : ' ko'}`} role="status">
          {last.ok ? <Check size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}
          <span>
            <strong>{last.b.title}</strong> : {fmt(last.b.views)} vues, contre {fmt(last.a.views)}
            {!last.ok && !run.over && ' · Seconde chance utilisée, la partie continue'}
          </span>
        </p>
      )}

      {run.over ? (
        <p className="pm-end">
          {run.perfect
            ? `Partie parfaite ! +${Math.round((PM_LENGTH * PM_STEP.xp + PM_PERFECT.xp) * xpMult)} XP et +${PM_PERFECT.points} pts`
            : `Fin de partie : ${run.score} bonne${run.score > 1 ? 's' : ''} réponse${run.score > 1 ? 's' : ''}${run.score ? ` · +${Math.round(run.score * PM_STEP.xp * xpMult)} XP` : ''}${run.score >= PM_GOOD.at ? ` et +${PM_GOOD.points} pt` : ''}. Nouvelle partie demain.`}
        </p>
      ) : (
        <>
          <p className="pm-hint">
            La carte de droite a-t-elle plus ou moins de vues (30 jours) ? +{Math.round(PM_STEP.xp * xpMult)} XP par bonne réponse,{' '}
            {run.livesLeft > 1 ? 'une erreur pardonnée (Seconde chance), fin à la suivante.' : 'fin à la prochaine erreur.'}
          </p>
          <div className="pm-duel">
            <div className="pm-card">
              {from.thumb && <img src={from.thumb} alt="" loading="lazy" />}
              <strong>{from.title}</strong>
              {from.description && <span className="pm-desc">{from.description}</span>}
              <span className="pm-views">{fmt(from.views)} vues</span>
            </div>
            <div className="pm-card mystery">
              {to.thumb && <img src={to.thumb} alt="" loading="lazy" />}
              <strong>{to.title}</strong>
              {to.description && <span className="pm-desc">{to.description}</span>}
              <span className="pm-views">? vues</span>
            </div>
          </div>
          <div className="pm-actions">
            <button className="pm-btn up" onClick={() => onAnswer(true)}>
              <ArrowBigUp size={18} aria-hidden="true" /> Plus
            </button>
            <button className="pm-btn down" onClick={() => onAnswer(false)}>
              <ArrowBigDown size={18} aria-hidden="true" /> Moins
            </button>
          </div>
        </>
      )}
      <p className="pm-total">
        {board.correct} bonne{board.correct > 1 ? 's' : ''} réponse{board.correct > 1 ? 's' : ''} en {board.played} partie
        {board.played > 1 ? 's' : ''}
      </p>
    </section>
  );
}
