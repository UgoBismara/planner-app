import {
  CalendarCheck,
  Eye,
  EyeOff,
  Flame,
  Landmark,
  Leaf,
  Library,
  Map as MapIcon,
  Palette,
  Shapes,
  Sparkle,
  UserRound,
  Volleyball,
} from 'lucide-react';
import { addDays, isShiny, rarityOf, weekOf } from '../../data/wikimasters';
import { ALBUM_PAGE, PAGE_REWARD, THEMES, themeIdOf, tierOf } from '../../data/wikiThemes';
import { initialOf } from '../../data/wikiAchievements';

const THEME_ICONS = {
  sport: Volleyball,
  people: UserRound,
  nature: Leaf,
  culture: Palette,
  history: Landmark,
  geo: MapIcon,
  misc: Shapes,
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

// Calendrier de chasse : les CAL_WEEKS dernières semaines, une case par jour,
// plus foncée selon le nombre de captures
const CAL_WEEKS = 15;
const calLevel = (n) => (n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4);
const fmtDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

function HuntCalendar({ sameDay, today }) {
  const start = addDays(weekOf(today), -7 * (CAL_WEEKS - 1));
  // Les jours d'avant la toute première capture ne comptent pas
  const first = [...sameDay.keys()].sort()[0] ?? today;
  const weeks = Array.from({ length: CAL_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(start, w * 7 + d);
      return { date, pre: date < first, n: date > today ? null : (sameDay.get(date) ?? 0) };
    }),
  );
  const past = weeks.flat().filter((c) => c.n !== null && !c.pre);
  const active = past.filter((c) => c.n > 0).length;
  const since = first < start ? `les ${past.length} derniers jours` : `${past.length} depuis ta première capture`;
  return (
    <section className="cal">
      <p className="cal-sum">
        <strong>{active}</strong> jour{active > 1 ? 's' : ''} de chasse sur {since}
      </p>
      <div className="cal-grid" role="img" aria-label={`${active} jours avec au moins une capture sur ${past.length}`}>
        {weeks.map((week) => (
          <div key={week[0].date} className="cal-week">
            {week.map((c) => (
              <span
                key={c.date}
                className={`cal-day l${c.n === null ? 'x' : c.pre ? 'pre' : calLevel(c.n)}${c.date === today ? ' today' : ''}`}
                title={c.n === null || c.pre ? undefined : `${fmtDay(c.date)} : ${c.n} capture${c.n > 1 ? 's' : ''}`}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="cal-legend" aria-hidden="true">
        Moins
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className={`cal-day l${l}`} />
        ))}
        Plus
      </p>
    </section>
  );
}

// ctx : contexte des succès (buildContext) pour les stats déjà calculées ;
// albums : econ.albums (mosaïques page par page) ; sameDay : captures par jour (econ)
export default function AlbumView({ ctx, fx, streak, albums, sameDay, today, pageMult = 1 }) {
  const got = ctx.got;
  const letters = new Set(got.map((c) => initialOf(c.title)).filter(Boolean));
  const shinies = got.filter((c) => isShiny(c, fx.shinyRate));
  const withViews = got.filter((c) => typeof c.views === 'number');
  const top = withViews.reduce((a, b) => (!a || b.views > a.views ? b : a), null);
  const low = withViews.reduce((a, b) => (!a || b.views < a.views ? b : a), null);
  const totalViews = withViews.reduce((s, c) => s + c.views, 0);

  const stats = [
    { icon: Library, label: 'Cartes capturées', value: ctx.total },
    { icon: Sparkle, label: 'Brillantes', value: ctx.shiny },
    { icon: Flame, label: 'Série actuelle', value: streak, sub: `record ${ctx.bestStreak}` },
    { icon: CalendarCheck, label: 'Journées parfaites', value: ctx.perfectDays },
    { icon: Eye, label: 'Vues cumulées (30 j)', value: totalViews.toLocaleString('fr-FR') },
  ];

  return (
    <div className="album">
      <ul className="album-stats">
        {stats.map((s) => (
          <li key={s.label}>
            <s.icon size={16} aria-hidden="true" />
            <strong>{s.value}</strong>
            <span>{s.label}</span>
            {s.sub && <small>{s.sub}</small>}
          </li>
        ))}
      </ul>

      <HuntCalendar sameDay={sameDay} today={today} />

      <h3 className="ach-group-title">
        Albums
        <small>
          {albums.pages} page{albums.pages > 1 ? 's' : ''} complète{albums.pages > 1 ? 's' : ''} · +{PAGE_REWARD.xp * pageMult} XP et +{PAGE_REWARD.points * pageMult} pts par page
        </small>
      </h3>
      <ul className="album-mosaics">
        {albums.albums.map(({ theme: t, total, pages, page }) => {
          const tier = tierOf(total);
          const Icon = THEME_ICONS[t.id];
          return (
            <li key={t.id} className="album-mosaic" style={{ '--t': t.color, '--tier': tier?.color ?? 'transparent' }}>
              <div className="album-mosaic-head">
                <span className="album-theme-icon">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className="album-theme-name">{t.name}</span>
                {tier && <span className="album-tier">{tier.label}</span>}
                <span className="album-mosaic-page">
                  Page {pages + 1} · {page.length}/{ALBUM_PAGE}
                </span>
              </div>
              <div className="album-cells" aria-label={`${page.length} cases sur ${ALBUM_PAGE}`}>
                {Array.from({ length: ALBUM_PAGE }, (_, i) => {
                  const c = page[i];
                  return c ? (
                    <a
                      key={c.id}
                      className={`album-cell on${isShiny(c, fx.shinyRate) ? ' shiny' : ''}`}
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ '--rarity': rarityOf(c).color }}
                      title={`${c.title} · ${rarityOf(c).label}`}
                      aria-label={c.title}
                    />
                  ) : (
                    <span key={i} className="album-cell" />
                  );
                })}
              </div>
              {pages > 0 && (
                <span className="album-mosaic-done">
                  {pages} page{pages > 1 ? 's' : ''} complète{pages > 1 ? 's' : ''} · {total} cartes au total
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <h3 className="ach-group-title">
        Abécédaire
        <small>{letters.size}/26 lettres</small>
      </h3>
      <div className="album-letters" aria-label={`${letters.size} lettres sur 26`}>
        {LETTERS.map((l) => (
          <span key={l} className={letters.has(l) ? 'on' : ''}>
            {l}
          </span>
        ))}
      </div>

      {(top || low) && (
        <>
          <h3 className="ach-group-title">Records</h3>
          <ul className="album-records">
            {top && (
              <li style={{ '--rarity': rarityOf(top).color }}>
                <Eye size={15} aria-hidden="true" />
                <span>La plus lue</span>
                <a href={top.url} target="_blank" rel="noreferrer">
                  {top.title}
                </a>
                <small>{top.views.toLocaleString('fr-FR')} vues</small>
              </li>
            )}
            {low && low !== top && (
              <li style={{ '--rarity': rarityOf(low).color }}>
                <EyeOff size={15} aria-hidden="true" />
                <span>La plus confidentielle</span>
                <a href={low.url} target="_blank" rel="noreferrer">
                  {low.title}
                </a>
                <small>{low.views.toLocaleString('fr-FR')} vues</small>
              </li>
            )}
          </ul>
        </>
      )}

      <h3 className="ach-group-title">
        Vitrine des brillantes
        <small>{shinies.length}</small>
      </h3>
      {shinies.length === 0 ? (
        <p className="qst-empty">
          <Sparkle size={16} aria-hidden="true" /> Environ une carte sur {Math.round(1 / fx.shinyRate)} brille. Ouvre l’œil !
        </p>
      ) : (
        <ul className="album-shinies">
          {shinies.map((c) => (
            <li key={c.id} style={{ '--rarity': rarityOf(c).color, '--t': THEMES.find((t) => t.id === themeIdOf(c)).color }}>
              <a href={c.url} target="_blank" rel="noreferrer">
                <Sparkle size={12} aria-hidden="true" />
                {c.title}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
