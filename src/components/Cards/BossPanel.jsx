import { Minus, Mountain, Plus, Skull, Swords, Trophy } from 'lucide-react';
import { ASC_HP, ASC_REWARD, BOSS_REWARD, ascReward } from '../../data/wikiBoss';

const fmt = (n) => n.toLocaleString('fr-FR');

// boss : econ.boss ; xpMult : multiplicateur global pour la récompense affichée ;
// rewardMult : récompense d'un boss vaincu aujourd'hui (« Butin de guerre ») ;
// onAscension(niveau) : choix de l'Ascension de la semaine, tant qu'aucun coup n'est porté
export default function BossPanel({ boss, xpMult, rewardMult = 1, onAscension }) {
  const { boss: b, hp, level, maxLevel, locked, dealt, killedOn, hits, reward } = boss.current;
  const m = rewardMult * ascReward(level);
  const gain = killedOn ? reward : { xp: Math.round(BOSS_REWARD.xp * m), points: Math.round(BOSS_REWARD.points * m) };
  const left = Math.max(0, hp - dealt);
  const pct = Math.max(0, (left / hp) * 100);
  const top = [...hits].sort((x, y) => y.dmg - x.dmg).slice(0, 3);

  return (
    <section className={`boss${killedOn ? ' dead' : ''}`}>
      <div className="boss-head">
        <span className="boss-icon" aria-hidden="true">
          {killedOn ? <Trophy size={22} /> : <Skull size={22} />}
        </span>
        <div className="boss-id">
          <span className="boss-kicker">
            Boss de la semaine
            {level > 0 && (
              <span className="boss-asc-tag">
                <Mountain size={11} aria-hidden="true" /> Ascension {level}
              </span>
            )}
          </span>
          <strong className="boss-name">{b.name}</strong>
        </div>
        <span className="boss-left">
          {killedOn ? 'Vaincu !' : `${boss.daysLeft} j restant${boss.daysLeft > 1 ? 's' : ''}`}
        </span>
      </div>
      <div className="boss-hp" role="meter" aria-valuemin={0} aria-valuemax={hp} aria-valuenow={left} aria-label="Points de vie du boss">
        <div style={{ width: `${pct}%` }} />
        <span>
          {fmt(left)} / {fmt(hp)} PV
        </span>
      </div>
      {!locked && onAscension && (
        <div className="boss-asc">
          <span className="boss-asc-label">
            <Mountain size={14} aria-hidden="true" /> Ascension
          </span>
          <button onClick={() => onAscension(level - 1)} disabled={level <= 0} aria-label="Baisser l’Ascension">
            <Minus size={14} />
          </button>
          <strong>{level}</strong>
          <button onClick={() => onAscension(level + 1)} disabled={level >= maxLevel} aria-label="Monter l’Ascension">
            <Plus size={14} />
          </button>
          <small>
            PV ×{fmt(1 + ASC_HP * level)} · récompense ×{fmt(1 + ASC_REWARD * level)} · jusqu’à {maxLevel} · figée au premier coup
          </small>
        </div>
      )}
      <p className="boss-rule">
        <Swords size={13} aria-hidden="true" /> {b.rule} · <em>Faiblesse : {b.weakness}</em>
      </p>
      <p className="boss-reward">
        {killedOn
          ? `+${Math.round(gain.xp * xpMult)} XP et +${gain.points} pts gagnés`
          : `Récompense : +${Math.round(gain.xp * xpMult)} XP et +${gain.points} pts · tes captures infligent leur XP en dégâts`}
        {boss.kills > 0 && ` · ${boss.kills} boss vaincu${boss.kills > 1 ? 's' : ''} au total`}
      </p>
      {top.length > 0 && (
        <ul className="boss-hits">
          {top.map((h) => (
            <li key={h.card.id}>
              <span>{h.card.title}</span>
              <strong>−{h.dmg}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
