// Petits formats de dates et de textes partagés par les écrans du Pacte
import { addDays, parseDateKey, pillarState } from '../../data/pacte';

export const longDate = (key) =>
  parseDateKey(key).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

export const shortDate = (key) => parseDateKey(key).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

export const dayMonth = (key) => parseDateKey(key).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

// « 19:00 » → « 19 h », « 7:30 » → « 7 h 30 »
export const hour = (t) =>
  (t ?? '').replace(/^(\d{1,2}):(\d{2})$/, (_, h, m) => (m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`));

export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

// 14 derniers jours d'un pilier, pour la frise du détail
export function pillarHistory(state, pillar, todayKey, days = 14) {
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = addDays(todayKey, -i);
    if (key < pillar.since || (state.signedOn && key < state.signedOn)) {
      out.push({ key, state: 'off', progress: 0 });
      continue;
    }
    const st = pillarState(pillar, state.days[key], { today: key === todayKey });
    out.push({ key, state: st.state, progress: st.progress });
  }
  return out;
}
