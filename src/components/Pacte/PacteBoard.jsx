import { useEffect, useMemo, useState } from 'react';
import {
  ChartNoAxesColumn,
  Check,
  Ellipsis,
  Flame,
  HeartPulse,
  Lock,
  Mail,
  PenLine,
  ScrollText,
  Sparkles,
  Grid3x3,
} from 'lucide-react';
import { useLocalStorage, writeStoredValue } from '../../hooks/useLocalStorage';
import {
  PACTE_KEY,
  BODY_MILESTONES,
  KCAL_PER_DRINK,
  normalizePacte,
  dateKey,
  addDays,
  parseDateKey,
  currentPillars,
  activePillarsOn,
  daySummary,
  pillarRuns,
  pillarState,
  missedYesterday,
  perfectRuns,
  ritualRuns,
  neverTwiceRuns,
  alcoholPillar,
  avoidPillars,
  bodyProgress,
  drinksAvoided,
  dayActivities,
  activityLabel,
  doneSport,
  plannedSport,
  applyAutoSport,
  crackIndex,
  insights,
  makePillar,
  makeUrge,
  pickLine,
  sealKind,
} from '../../data/pacte';
import { weekPlannerDayKey } from '../../data/today';
import { plannerWeekKey } from '../../data/eventReminders';
import Seal from './Seal';
import { PillarIcon } from './icons';
import { AvoidSheet, PillarSheet, DaySheet } from './Sheets';
import { pillarHistory, longDate, shortDate, dayMonth, cap, hour } from './format';
import Ritual from './Ritual';
import SosWave from './SosWave';
import PartyMode from './PartyMode';
import Tapestry from './Tapestry';
import Onboarding, { SignatureView } from './Onboarding';
import PacteSettings from './PacteSettings';
import { CapsuleWrite, CapsuleReveal } from './Capsule';
import './Pacte.css';

const joinFr = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs[xs.length - 1]}`);
const lc = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const fmtInt = (n) => Math.round(n).toLocaleString('fr-FR');
const days = (n) => `jour${n > 1 ? 's' : ''}`;

// ── Carte d'un pilier ────────────────────────────────────────────
function PillarCard({ s, runs, warnTwice, auto, planned, onPrimary, onMini, onValue, onMore }) {
  const p = s.pillar;
  const met = s.state === 'met';
  const v = s.value;

  let sub;
  if (p.kind === 'avoid') {
    // La série s'affiche en bas, comme pour les autres piliers
    sub = s.state === 'slip' ? 'Écart aujourd’hui' : met ? 'Confirmé ✓' : 'Se confirme ce soir';
  } else if (p.kind === 'meals') {
    sub = `${s.count ?? 0}/${p.target} repas sains`;
  } else if (p.kind === 'count') {
    sub = `${s.count ?? 0}/${p.target} ${p.unit ?? ''}${(s.count ?? 0) > 1 ? 's' : ''}`;
  } else if (met) {
    sub = auto ? `${auto} ✓` : s.level === 'min' ? 'Version mini ✓' : 'Fait ✓';
  } else if (p.auto === 'sport' && planned.length) {
    sub = `Prévu : ${planned[0].label}${planned[0].time ? ` · ${planned[0].time}` : ''}`;
  } else {
    sub = p.minimum;
  }

  return (
    <div className={`pc-pillar ${s.state}${p.kind === 'avoid' ? ' avoid' : ''}`} style={{ '--c': p.color, '--p': s.progress ?? 0 }}>
      <button type="button" className="pc-pillar-main" onClick={onPrimary} aria-pressed={p.kind === 'check' ? met : undefined}>
        <span className="pc-pillar-top">
          <span className="pc-pillar-icon">
            <PillarIcon preset={p.preset} size={18} />
          </span>
          <span className="pc-pillar-check" aria-hidden="true">
            {met && <Check size={14} strokeWidth={3} />}
          </span>
        </span>
        <span className="pc-pillar-label">{p.label}</span>
        <span className="pc-pillar-sub">{sub}</span>
      </button>

      {p.kind === 'meals' && (
        <div className="pc-pillar-meals">
          {['Matin', 'Midi', 'Soir'].map((label, i) => {
            const on = Array.isArray(v) && v[i];
            return (
              <button
                type="button"
                key={label}
                className={on ? 'on' : ''}
                aria-pressed={Boolean(on)}
                aria-label={`${label} sain`}
                onClick={() => {
                  const next = [0, 1, 2].map((j) => Boolean(Array.isArray(v) && v[j]));
                  next[i] = !next[i];
                  onValue(next);
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {p.kind === 'count' && (
        <div className="pc-pillar-count">
          <i style={{ width: `${Math.min(100, (s.progress ?? 0) * 100)}%` }} />
        </div>
      )}

      <div className="pc-pillar-foot">
        {warnTwice ? (
          <span className="pc-twice">Ne rate pas deux fois</span>
        ) : runs.current >= 2 ? (
          <span className="pc-streak">
            <Flame size={12} /> {runs.current} j
          </span>
        ) : (
          <span />
        )}
        {p.kind === 'check' && !met && (
          <button type="button" className="pc-mini" onClick={onMini}>
            Mini
          </button>
        )}
        <button type="button" className="pc-more" onClick={onMore} aria-label={`Détails de ${p.label}`}>
          <Ellipsis size={15} />
        </button>
      </div>
    </div>
  );
}

// ── Section repliée ──────────────────────────────────────────────
function Fold({ icon, title, meta, children, className = '' }) {
  return (
    <details className={`pc-fold ${className}`}>
      <summary>
        <span className="pc-fold-icon">{icon}</span>
        <span className="pc-fold-title">{title}</span>
        {meta && <span className="pc-fold-meta">{meta}</span>}
      </summary>
      <div className="pc-fold-body">{children}</div>
    </details>
  );
}

// ── Zéro alcool, côté santé ──────────────────────────────────────
function BodyTimeline({ days, best, drinks, color }) {
  const prog = bodyProgress(days);
  return (
    <div className="pc-body" style={{ '--c': color }}>
      {drinks > 0 && (
        <div className="pc-body-stats">
          <span>
            <strong>≈ {fmtInt(drinks)}</strong> verre{drinks > 1 ? 's' : ''} évité{drinks > 1 ? 's' : ''}
          </span>
          <span>
            <strong>≈ {fmtInt(drinks * KCAL_PER_DRINK)}</strong> kcal en moins
          </span>
        </div>
      )}
      <ol className="pc-timeline">
        {BODY_MILESTONES.map((m) => {
          const reached = days >= m.days;
          const isNext = prog.next === m;
          const seen = !reached && best >= m.days;
          return (
            <li key={m.days} className={reached ? 'reached' : isNext ? 'next' : seen ? 'seen' : 'locked'}>
              <span className="pc-tl-dot" aria-hidden="true">
                {reached && <Check size={11} strokeWidth={3} />}
              </span>
              <div>
                <strong>{m.title}</strong>
                {reached || seen ? (
                  <p>{m.text}</p>
                ) : isNext ? (
                  <>
                    <span className="pc-tl-bar">
                      <i style={{ width: `${Math.round(prog.pct * 100)}%` }} />
                    </span>
                    <p className="muted">Se dévoile dans {prog.inDays} jour{prog.inDays > 1 ? 's' : ''}.</p>
                  </>
                ) : (
                  <p className="muted">
                    <Lock size={11} /> Se dévoile au jour {m.days}.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="pc-soft-text small">Des repères moyens et prudents : chaque corps va à son rythme.</p>
    </div>
  );
}

export default function PacteBoard() {
  // Horloge : le jour change à minuit, le rappel du soir s'allume à l'heure
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  const todayKey = dateKey(now);
  const yesterdayKey = addDays(todayKey, -1);
  const todayDate = parseDateKey(todayKey);
  const yDate = parseDateKey(yesterdayKey);

  const [raw, setRaw] = useLocalStorage(PACTE_KEY, null);
  const state = useMemo(() => normalizePacte(raw), [raw]);
  const update = (fn) => setRaw((prev) => fn(normalizePacte(prev)));

  // Semaine : séances de sport prévues et cochées
  const [weekData] = useLocalStorage(plannerWeekKey(todayDate), []);
  const [yWeekData] = useLocalStorage(plannerWeekKey(yDate), []);
  const [recurring] = useLocalStorage('planner_recurring', []);
  const [exceptions] = useLocalStorage('planner_recurring_exceptions', []);
  const [overrides] = useLocalStorage('planner_recurring_overrides', {});
  const [recurringDone] = useLocalStorage('planner_recurring_done', []);

  const planner = { recurring, exceptions, overrides, recurringDone };
  const todayActs = dayActivities(todayDate, weekPlannerDayKey(todayDate), { ...planner, weekData });
  const yActs = dayActivities(yDate, weekPlannerDayKey(yDate), { ...planner, weekData: yWeekData });
  const todaySport = doneSport(todayActs);
  const ySport = doneSport(yActs);

  // Report du sport fait (aujourd'hui, hier)
  const sync = (s) => {
    if (!s.signedOn) return s;
    let n = applyAutoSport(s, todayKey, todaySport);
    if (yesterdayKey >= s.signedOn) n = applyAutoSport(n, yesterdayKey, ySport);
    return n;
  };
  // Écriture automatique : calculée sur la version du serveur, jamais sur une copie
  // locale peut-être vieille de plusieurs jours (voir writeStoredValue)
  useEffect(() => {
    if (sync(state) === state) return;
    writeStoredValue(
      PACTE_KEY,
      (base) => {
        const s = normalizePacte(base);
        const n = sync(s);
        return n !== s ? n : null;
      },
      { fromServer: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, todaySport, ySport, state.signedOn]);

  // ── Panneaux ──
  const [sheet, setSheet] = useState(null); // { kind: 'avoid' | 'pillar' | 'day', id | key }
  const [ritualOpen, setRitualOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [party, setPartyOpen] = useState(null); // { id, title, time }
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [capsuleWrite, setCapsuleWrite] = useState(false);
  const [capsuleOpen, setCapsuleOpen] = useState(false);

  // ── Écritures ──
  const setDayValue = (key, pid, value) =>
    update((s) => {
      const day = s.days[key] ?? {};
      const v = { ...(day.v ?? {}) };
      if (value === undefined || value === null) delete v[pid];
      else v[pid] = value;
      return { ...s, days: { ...s.days, [key]: { ...day, v } } };
    });
  const patchDay = (key, patch) =>
    update((s) => ({ ...s, days: { ...s.days, [key]: { ...(s.days[key] ?? {}), ...patch } } }));
  // Mode soirée : softs comptés et soirée tenue, gardés au jour
  const setParty = (id, patch, base = {}) =>
    update((s) => {
      const day = s.risks[todayKey] ?? {};
      const current = day[id] ?? { title: base.title ?? 'Soirée', time: base.time ?? '', held: false, softs: 0 };
      return { ...s, risks: { ...s.risks, [todayKey]: { ...day, [id]: { ...current, ...patch } } } };
    });

  const sign = (payload) => {
    const pillars = payload.pillars.map((c) =>
      makePillar(c.preset, { since: c.preset === 'alcohol' ? payload.alcoholSince : todayKey, label: c.label, minimum: c.minimum }),
    );
    setRaw({
      ...normalizePacte(null),
      signedOn: todayKey,
      signedAt: new Date().toISOString(),
      signature: payload.signature,
      why: payload.why,
      plans: payload.plans.map((p) => ({ preset: p.preset ?? null, if: p.if.trim(), then: p.then.trim() })),
      baseline: { drinksPerWeek: payload.drinksPerWeek },
      pillars,
    });
  };

  if (!state.signedOn) {
    return (
      <div className="pc-board">
        <Onboarding todayKey={todayKey} onSign={sign} />
      </div>
    );
  }

  // ── Aujourd'hui ──
  const pillars = currentPillars(state, todayKey);
  const today = state.days[todayKey];
  const sum = daySummary(state, todayKey, todayKey);
  const states = sum.states.map((s) => ({ ...s, value: today?.v?.[s.pillar.id] }));
  const runs = Object.fromEntries(pillars.map((p) => [p.id, pillarRuns(state, p, todayKey)]));
  const alcohol = alcoholPillar(state, todayKey);
  const perfect = perfectRuns(state, todayKey);
  const sealed = sum.closed && sum.perfect;
  // Le grand compteur suit la règle du pacte, tous piliers confondus
  const counter = neverTwiceRuns(state, todayKey).current;
  const sealHour = Number(state.settings.sealHour) || 21;
  const evening = now.getHours() >= sealHour;
  const planned = plannedSport(todayActs).map((a) => ({ label: activityLabel(a), time: hour(a.time) }));

  const leftDo = states.filter((s) => s.state !== 'met' && s.pillar.kind !== 'avoid');
  const pendingAvoid = states.filter((s) => s.state === 'pending' && s.pillar.kind === 'avoid');
  let status;
  if (!sum.total) status = 'Ajoute un pilier pour commencer.';
  else if (sum.slips.length) status = 'Un écart aujourd’hui. Dès demain, on répare la fissure.';
  else if (sum.closed) status = sum.perfect ? 'Journée scellée. Parole tenue.' : `Journée scellée à ${sum.met}/${sum.total}. Le minimum compte.`;
  else if (!leftDo.length && !pendingAvoid.length) status = 'Tout est tenu. Scelle ta journée ce soir.';
  else if (!leftDo.length) status = 'Tout le reste est tenu. Plus qu’à sceller ce soir.';
  else if (sum.met === 0) status = 'Ta journée commence. Un pilier à la fois.';
  else if (leftDo.length <= 2) status = `Encore ${joinFr(leftDo.map((s) => s.pillar.label.toLowerCase()))} pour une journée parfaite.`;
  else status = `${sum.met} pilier${sum.met > 1 ? 's' : ''} tenu${sum.met > 1 ? 's' : ''} sur ${sum.total}. Un à la fois.`;

  // Halo derrière le sceau : chaque pilier tenu y ajoute sa couleur
  const lit = sum.total ? states.filter((s) => s.state === 'met' || (s.pillar.kind === 'avoid' && s.state === 'pending')).length / sum.total : 0;
  const aurora = states.length
    ? `conic-gradient(from 200deg, ${[...states, states[0]].map((s) => `${s.pillar.color}${s.state === 'met' ? 'ee' : '30'}`).join(', ')})`
    : 'none';
  const engraving = `LE PACTE · ${longDate(todayKey).toUpperCase()} · PAROLE TENUE · `;

  // Hier : des piliers restés sans réponse
  const yesterdayDay = state.days[yesterdayKey];
  const yesterdayOpen =
    yesterdayKey >= state.signedOn && !yesterdayDay?.closedAt
      ? activePillarsOn(state.pillars, yesterdayKey).filter((p) => p.kind !== 'avoid' && yesterdayDay?.v?.[p.id] === undefined)
      : [];

  const partyState = state.risks[todayKey] ?? {};

  const capsuleReady = state.capsule && !state.capsule.openedAt && todayKey >= state.capsule.openOn;

  const data = insights(state, todayKey);
  const alcoholRuns = alcohol ? runs[alcohol.id] : null;

  // ── Sceller ──
  const sealDay = ({ values, mood, win }) => {
    const before = state;
    const day = before.days[todayKey] ?? {};
    const next = { ...before, days: { ...before.days, [todayKey]: { ...day, v: values, mood, win, closedAt: new Date().toISOString() } } };
    update((s) => ({ ...s, days: { ...s.days, [todayKey]: { ...(s.days[todayKey] ?? {}), v: values, mood, win, closedAt: new Date().toISOString() } } }));

    const after = daySummary(next, todayKey, todayKey);
    const kind = sealKind(after);
    const nt = neverTwiceRuns(next, todayKey).current;
    const perfAfter = perfectRuns(next, todayKey);
    const chips = [
      nt >= 2 ? `${nt} jours sans rater deux fois` : null,
      perfAfter.current >= 2 ? `${perfAfter.current} journées parfaites d’affilée` : null,
      perfAfter.total >= 1 && kind === 'perfect' ? `${perfAfter.total} sceau${perfAfter.total > 1 ? 'x' : ''} d’or au total` : null,
    ].filter(Boolean);
    return {
      kind,
      met: after.met,
      total: after.total,
      line: pickLine(kind, todayKey),
      chips,
      // Trophées retirés à la demande d'Ugo (2026-12-03)
      unlocked: [],
      offerCapsule: !next.capsule,
      closedStreak: ritualRuns(next, todayKey).current,
    };
  };

  const finishUrge = ({ pillarId, before, after, outcome, minutes }) =>
    update((s) => {
      const urges = [...s.urges, makeUrge({ pillarId, before, after, outcome, minutes })].slice(-300);
      if (outcome !== 'slip') return { ...s, urges };
      const day = s.days[todayKey] ?? {};
      return { ...s, urges, days: { ...s.days, [todayKey]: { ...day, v: { ...(day.v ?? {}), [pillarId]: 'slip' } } } };
    });

  const sheetPillar = sheet?.id ? pillars.find((p) => p.id === sheet.id) : null;
  const sheetState = sheetPillar ? states.find((s) => s.pillar.id === sheetPillar.id) : null;

  return (
    <div className={`pc-board${sealed ? ' sealed' : ''}`}>
      <header className="pc-header">
        <div>
          <p className="pc-eyebrow">Le Pacte</p>
          <h2 className="pc-title">{cap(longDate(todayKey))}</h2>
        </div>
        <button type="button" className="pc-icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Modifier le pacte">
          <PenLine size={17} />
        </button>
      </header>

      {capsuleReady && (
        <button type="button" className="pc-capsule-card" onClick={() => setCapsuleOpen(true)}>
          <Mail size={20} />
          <span>
            <strong>Une lettre de toi t’attend</strong>
            <small>Écrite le {longDate(state.capsule.writtenOn)}</small>
          </span>
        </button>
      )}

      {yesterdayOpen.length > 0 && (
        <button type="button" className="pc-banner" onClick={() => setSheet({ kind: 'day', key: yesterdayKey })}>
          Hier : {joinFr(yesterdayOpen.map((p) => p.label.toLowerCase()))} sans réponse. <strong>Compléter</strong>
        </button>
      )}

      <section className={`pc-hero${sealed ? ' sealed' : ''}`} style={{ '--lit': lit }}>
        <div className="pc-aurora" style={{ backgroundImage: aurora }} aria-hidden="true" />
        <Seal states={states} sealed={sealed} engraving={`${engraving}${engraving.trim()}`} onClick={() => setRitualOpen(true)} label={sum.closed ? 'Revoir le rituel du soir' : 'Sceller la journée'}>
          <span className={`pc-seal-num${sealed ? ' gold' : ''}`}>{counter}</span>
          <span className="pc-seal-cap">{days(counter)} sans rater deux fois</span>
          {sealed && <span className="pc-seal-badge">✦ scellée</span>}
        </Seal>
        <p className="pc-status">{status}</p>
      </section>

      <div className={`pc-pillars n${states.length}`}>
        {states.map((s) => (
          <PillarCard
            key={s.pillar.id}
            s={s}
            runs={runs[s.pillar.id]}
            warnTwice={s.state === 'pending' && s.pillar.kind !== 'avoid' && missedYesterday(state, s.pillar, todayKey)}
            auto={today?.auto?.[s.pillar.id] && s.state === 'met' ? today.auto[s.pillar.id] : null}
            planned={planned}
            onPrimary={() => {
              const p = s.pillar;
              if (p.kind === 'avoid') setSheet({ kind: 'avoid', id: p.id });
              else if (p.kind === 'check') setDayValue(todayKey, p.id, s.state === 'met' ? undefined : 'full');
              else if (p.kind === 'count') setDayValue(todayKey, p.id, (Number(s.value) || 0) + 1);
              else setSheet({ kind: 'pillar', id: p.id });
            }}
            onMini={() => setDayValue(todayKey, s.pillar.id, 'min')}
            onValue={(v) => setDayValue(todayKey, s.pillar.id, v)}
            onMore={() => setSheet({ kind: s.pillar.kind === 'avoid' ? 'avoid' : 'pillar', id: s.pillar.id })}
          />
        ))}
      </div>

      <button type="button" className={`pc-seal-cta${evening || sum.perfect ? ' ready' : ''}${sum.closed ? ' done' : ''}`} onClick={() => setRitualOpen(true)}>
        {sum.closed ? (
          <>
            <Check size={16} /> Journée scellée · revoir
          </>
        ) : (
          <>
            <Sparkles size={16} /> Sceller la journée
            {!evening && <small>ce soir, en 20 secondes</small>}
          </>
        )}
      </button>

      {/* La tapisserie, toujours visible : chaque jour tenu y laisse sa trace */}
      <section className="pc-tapestry-card">
        <header className="pc-tapestry-top">
          <span className="pc-tapestry-icon">
            <Grid3x3 size={17} />
          </span>
          <h3>Ma tapisserie</h3>
          <span className="pc-tapestry-total">
            ✦ {perfect.total} journée{perfect.total > 1 ? 's' : ''} d’or
          </span>
        </header>
        <Tapestry state={state} todayKey={todayKey} pillars={pillars} onPick={(key) => setSheet({ kind: 'day', key })} />
      </section>

      <div className="pc-folds">

        {alcohol && alcoholRuns && (
          <Fold
            icon={<HeartPulse size={16} />}
            title="Zéro alcool, côté santé"
            meta={bodyProgress(alcoholRuns.current).next ? `palier dans ${bodyProgress(alcoholRuns.current).inDays} j` : 'tout dévoilé'}
          >
            <BodyTimeline days={alcoholRuns.current} best={alcoholRuns.best} drinks={drinksAvoided(state, alcohol, todayKey)} color={alcohol.color} />
          </Fold>
        )}

        <Fold icon={<ChartNoAxesColumn size={16} />} title="Ce que disent mes données" meta={data.ready ? `${data.items.length} constat${data.items.length > 1 ? 's' : ''}` : `${data.days}/${data.need} jours`}>
          {data.ready ? (
            data.items.length ? (
              <ul className="pc-insights">
                {data.items.map((it) => (
                  <li key={it.kind} style={it.color ? { '--c': it.color } : undefined}>
                    {it.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pc-soft-text">Rien de net pour l’instant : tes journées se ressemblent, et c’est plutôt bon signe.</p>
            )
          ) : (
            <div className="pc-insight-wait">
              <span className="pc-tl-bar">
                <i style={{ width: `${Math.round((data.days / data.need) * 100)}%` }} />
              </span>
              <p className="pc-soft-text">
                Encore {data.need - data.days} jour{data.need - data.days > 1 ? 's' : ''} et tes données commenceront à parler : ton pilier-clé, ton jour le plus fragile, ton repas faible…
              </p>
            </div>
          )}
        </Fold>

        <Fold icon={<ScrollText size={16} />} title="Mon pacte" meta={`signé le ${shortDate(state.signedOn)}`}>
          <div className="pc-charter small">
            <p className="pc-charter-lead">Je m’engage, chaque jour, à :</p>
            <ul>
              {pillars.map((p) => (
                <li key={p.id} style={{ '--c': p.color }}>
                  <PillarIcon preset={p.preset} size={15} />
                  <span>
                    <strong>{p.label}</strong> · {lc(p.minimum)}
                  </span>
                </li>
              ))}
            </ul>
            {state.why && <p className="pc-charter-why">Parce que : « {state.why} »</p>}
            {state.plans.length > 0 && (
              <ul className="pc-charter-plans">
                {state.plans.map((p, i) => (
                  <li key={i}>
                    <em>Si</em> {lc(p.if)}, <em>alors</em> {lc(p.then)}.
                  </li>
                ))}
              </ul>
            )}
            <p className="pc-charter-rule">Et si je rate un jour, je ne rate pas deux fois.</p>
            <SignatureView path={state.signature} />
            <p className="pc-charter-date">Signé le {longDate(state.signedOn)}</p>
          </div>
          <div className="pc-charter-actions">
            <button type="button" className="pc-btn soft" onClick={() => setSettingsOpen(true)}>
              <PenLine size={15} /> Modifier
            </button>
            {state.capsule && !state.capsule.openedAt ? (
              <span className="pc-capsule-lock">
                <Lock size={13} /> Lettre scellée jusqu’au {dayMonth(state.capsule.openOn)}
              </span>
            ) : (
              <button type="button" className="pc-btn soft" onClick={() => setCapsuleWrite(true)}>
                <Mail size={15} /> Écrire au futur moi
              </button>
            )}
            {state.capsule?.openedAt && (
              <button type="button" className="pc-link" onClick={() => setCapsuleOpen(true)}>
                Relire ma dernière lettre
              </button>
            )}
          </div>
        </Fold>
      </div>

      {/* ── Panneaux ── */}
      {sheet?.kind === 'avoid' && sheetPillar && (
        <AvoidSheet
          pillar={sheetPillar}
          value={today?.v?.[sheetPillar.id]}
          days={runs[sheetPillar.id].current}
          best={runs[sheetPillar.id].best}
          onSet={(v) => setDayValue(todayKey, sheetPillar.id, v)}
          onSos={() => {
            setSheet(null);
            setSosOpen(true);
          }}
          onParty={() => {
            setSheet(null);
            setPartyOpen({ id: 'manual', title: 'Ce soir, tu sors', time: '' });
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === 'pillar' && sheetPillar && (
        <PillarSheet
          pillar={sheetPillar}
          state={sheetState?.state}
          value={today?.v?.[sheetPillar.id]}
          runs={runs[sheetPillar.id]}
          history={pillarHistory(state, sheetPillar, todayKey)}
          auto={today?.auto?.[sheetPillar.id] && sheetState?.state === 'met' ? today.auto[sheetPillar.id] : null}
          planned={planned}
          onSet={(v) => setDayValue(todayKey, sheetPillar.id, v)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === 'day' && (
        <DaySheet
          key={sheet.key}
          dayKey={sheet.key}
          todayKey={todayKey}
          pillars={activePillarsOn(state.pillars, sheet.key)}
          day={state.days[sheet.key]}
          crack={crackIndex(state, todayKey)[sheet.key] ?? null}
          onSetValue={setDayValue}
          onPatchDay={patchDay}
          onClose={() => setSheet(null)}
        />
      )}
      {ritualOpen && (
        <Ritual
          dayKey={todayKey}
          pillars={pillars}
          day={today}
          implicitIds={pillars.filter((p) => pillarState(p, today, { today: true }).implicit).map((p) => p.id)}
          onSeal={sealDay}
          onClose={() => setRitualOpen(false)}
          onWriteCapsule={() => {
            setRitualOpen(false);
            setCapsuleWrite(true);
          }}
        />
      )}
      {sosOpen && (
        <SosWave
          pillars={avoidPillars(state, todayKey).filter((p) => p.preset !== 'alcohol')}
          why={state.why}
          plans={state.plans}
          alternatives={state.alternatives}
          urges={state.urges}
          onFinish={finishUrge}
          onClose={() => setSosOpen(false)}
        />
      )}
      {party && (
        <PartyMode
          event={party}
          plans={state.plans}
          softs={partyState[party.id]?.softs ?? 0}
          held={Boolean(partyState[party.id]?.held)}
          onSofts={(n) => setParty(party.id, { softs: n }, party)}
          onHeld={() => {
            setParty(party.id, { held: true }, party);
            if (alcohol && today?.v?.[alcohol.id] !== 'slip') setDayValue(todayKey, alcohol.id, 'ok');
          }}
          onClose={() => setPartyOpen(null)}
        />
      )}
      {settingsOpen && (
        <PacteSettings
          state={state}
          todayKey={todayKey}
          onSave={(changes) => update((s) => ({ ...s, ...changes }))}
          onReset={() => {
            setRaw(null);
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {capsuleWrite && (
        <CapsuleWrite
          todayKey={todayKey}
          onSave={(capsule) => {
            update((s) => ({ ...s, capsule }));
            setCapsuleWrite(false);
          }}
          onClose={() => setCapsuleWrite(false)}
        />
      )}
      {capsuleOpen && state.capsule && (
        <CapsuleReveal
          capsule={state.capsule}
          onOpened={() => {
            if (!state.capsule.openedAt) update((s) => ({ ...s, capsule: { ...s.capsule, openedAt: new Date().toISOString() } }));
          }}
          onClose={() => setCapsuleOpen(false)}
        />
      )}
    </div>
  );
}
