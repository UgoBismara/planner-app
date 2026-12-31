import { useState } from 'react';
import { ArrowRight, Dumbbell } from 'lucide-react';
import { weekStart, weekIndexOf } from '../../data/sportPlan';
import { SessionRow } from './SportSession';
import { useSportWeek } from './useSport';
import { WeatherChip, WeatherHours } from './WeatherPanel';
import { useSportWeather } from './weatherClient';
import { weatherHints } from '../../data/sportWeather';
import { dateKey } from '../../data/today';
import './SportBoard.css';

// Carte « Sport » d'Aujourd'hui : les séances du jour affiché (programme et ultimate du
// calendrier), à cocher ici comme dans l'onglet Sport. Rien les jours de repos.
export default function SportToday({ dayKey, isTomorrow = false, onOpenTab }) {
  const { days, weekKeys, toggle, move } = useSportWeek(weekStart(weekIndexOf(dayKey)));
  const day = days.find((d) => d.key === dayKey);
  const items = (day?.items ?? []).filter((it) => it.checkable);
  const weather = useSportWeather();
  const [hours, setHours] = useState(false);
  if (items.length === 0) return null;
  const now = new Date();
  const todayKey = dateKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const hints = weatherHints(days, weather.days, { todayKey, nowMin });
  const w = dayKey >= todayKey ? weather.days[dayKey] : null;
  return (
    <section className="sp-today" aria-label={isTomorrow ? 'Sport de demain' : 'Sport du jour'}>
      <div className="sp-today-head">
        <h3>
          <Dumbbell size={15} aria-hidden="true" /> {isTomorrow ? 'Sport de demain' : 'Sport du jour'}
          <WeatherChip w={w} open={hours} onToggle={() => setHours((o) => !o)} />
        </h3>
        {onOpenTab && (
          <button type="button" className="sp-today-link" onClick={() => onOpenTab('sport')}>
            Programme <ArrowRight size={13} aria-hidden="true" />
          </button>
        )}
      </div>
      {hours && <WeatherHours w={w} busy={day?.busy} nowMin={dayKey === todayKey ? nowMin : null} />}
      {items.map((item) => (
        <SessionRow
          key={item.id}
          item={item}
          onToggle={() => toggle(item)}
          weekKeys={weekKeys}
          onMove={move}
          hint={hints[item.id]}
        />
      ))}
    </section>
  );
}
