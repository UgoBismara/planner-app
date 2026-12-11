// XP et points de recherche de Wikichasse, recalculés à partir de tout ce qui est
// enregistré (cartes, captures, coffres ouverts, recherches, équipements d'atouts).
// Fonction pure des données d'un joueur : appliquée aux données d'un ami, elle
// donnerait son score avec exactement les mêmes règles (multijoueur).
import { addDays, captureDays, isDrawCard, isShiny, rarityOf, streakHistory } from './wikimasters.js';
import { questBoard } from './wikiQuests.js';
import { chestProgress, chestsOf } from './wikiChests.js';
import { dayEffects, pointsEarned } from './wikiResearch.js';
import { albumBoard } from './wikiThemes.js';
import { DEFI_REWARD, cardInfo, defiResults, modifierOf } from './wikiDefi.js';
import { EDITION_START, applyEffects, atoutById, boostEffect, editionOf, editionUp, loadoutOn, slotsOf, unlockedAtouts } from './wikiAtouts.js';
import { seasonBoard } from './wikiSeason.js';
import { bossBoard, bossFactor } from './wikiBoss.js';
import { quizBoard } from './wikiQuiz.js';
import { aventBoard } from './wikiAvent.js';
import { relicBoard, relicById, relicProduct, relicSum, relicsOn } from './wikiRelics.js';
import { plusMoinsBoard } from './wikiPlusMoins.js';
import { potionBoard, potionProduct, potionSum } from './wikiPotions.js';
import { mosaicBoard } from './wikiMosaic.js';
import { eventBoard, eventOf, flipWon } from './wikiEvents.js';

// Mission du jour : au moins une capture (la série repose dessus)
export const MISSION_BONUS = 50;
// Journée parfaite : toutes les cartes du tirage d'un jour
export const PERFECT_BONUS = 50;

// Points de recherche par succès débloqué
export const ACH_POINTS = 5;
export const ACH_POINTS_HIDDEN = 10;

// Valeur d'une capture faite à `date`, avant le multiplicateur global (Savoir).
// env : { fx, ids (atouts équipés ce jour-là), boosts (Map atout → édition atteinte),
//        relics (reliques actives ce jour-là), potions (potions bues ce jour-là),
//        events (effets de l'événement du jour), sameDay (captures ce jour-là), streak,
//        quizPerfectDays (Set des jours de quiz parfait) }
// fired : ce qui s'est déclenché (modificateur du jour, atouts, reliques, potions,
// événement), pour l'affichage
export function scoreCard(card, date, env) {
  const info = {
    ...cardInfo(card, date, env.fx),
    sameDay: env.sameDay ?? 1,
    streak: env.streak ?? 0,
    bossHit: bossFactor(card, date) > 0,
    quizPerfect: Boolean(env.quizPerfectDays?.has(date)),
  };
  const mod = modifierOf(date);
  let base = rarityOf(card).xp * (info.shiny ? env.fx.shinyMult : 1);
  if (info.commune) base *= mod.communeMult;
  const effects = [];
  const fired = [];
  const m = mod.effect(card, info);
  if (m) {
    effects.push(m);
    fired.push({ id: 'modifier', name: mod.name, ...m });
  }
  for (const id of env.ids ?? []) {
    const a = atoutById(id);
    const ed = env.boosts?.get(id);
    const e = boostEffect(a?.effect(card, info), ed?.boost ?? 0);
    if (e) {
      effects.push(e);
      fired.push({ id, name: a.name, atout: true, ...(ed?.boost ? { edition: ed.id } : {}), ...e });
    }
  }
  for (const id of env.relics ?? []) {
    const r = relicById(id);
    const e = r?.effect?.(card, info);
    if (e) {
      effects.push(e);
      fired.push({ id: `relic-${id}`, name: r.name, relic: true, ...e });
    }
  }
  for (const [i, p] of (env.potions ?? []).entries()) {
    const e = p?.effect?.(card, info);
    if (e) {
      effects.push(e);
      fired.push({ id: `potion-${p.id}-${i}`, name: p.name, potion: true, ...e });
    }
  }
  for (const ev of env.events ?? []) {
    const e = ev.effect?.(card, info);
    if (e) {
      effects.push(e);
      fired.push({ id: `event-${ev.id}`, name: ev.name, event: true, ...e });
    }
  }
  return {
    xp: applyEffects(base, effects),
    fired,
    atouts: fired.filter((f) => f.atout).length,
    boss: bossFactor(card, date),
  };
}

const countBy = (items, key) => {
  const m = new Map();
  for (const it of items) m.set(key(it), (m.get(key(it)) ?? 0) + 1);
  return m;
};

// relics : reliques choisies ({ [semaine]: { id, on } }) ; plusmoins : parties de « Plus ou moins » ;
// potions : potions bues ({ [jour gagné]: jour bu }) ; ascension : niveaux du boss ({ [lundi]: niveau }) ;
// mosaic : mosaïques résolues ({ [date]: { s, h } }) ; events : choix des événements ({ [date]: index })
export function computeEconomy({
  cards,
  caught,
  opened,
  fx,
  today,
  loadouts = {},
  quiz = {},
  avent = {},
  relics = {},
  plusmoins = {},
  potions = {},
  ascension = {},
  mosaic = {},
  events = {},
}) {
  const got = cards.filter((c) => caught[c.id]);
  const days = captureDays(cards, caught);
  const sameDay = countBy(got, (c) => caught[c.id]);
  // Recherches datées (Arène, Reliure dorée, nouvelles branches) : en vigueur à partir de leur jour
  const dayFx = fx.day ?? ((d) => dayEffects({}, d));
  const { at: streakAt, best: bestStreak, repaired: streakRepairs } = streakHistory(days, fx.freeze, sameDay, (d) => dayFx(d).repairNeed);

  const defis = defiResults(cards, caught);
  const albums = albumBoard(cards, caught, (d) => dayFx(d).pageMult);
  const season = seasonBoard({ cards, caught, defisWon: defis.won, today });
  const quests = questBoard({ cards, caught, today, fx });
  const chests = chestsOf({ cards, caught, opened, fx });
  // Événement du jour : gain immédiat ou effet sur sa journée
  const evts = eventBoard({ picks: events, today, fxDay: dayFx });
  const quizzes = quizBoard(quiz, today, (d) => dayFx(d).quizMult * potionProduct(evts.on(d), 'quizMult'));
  const advent = aventBoard({ days, opened: avent, today });
  const mosaics = mosaicBoard(mosaic, today, dayFx);
  // Potions : gagnées par les quiz parfaits, effet le jour où elles sont bues
  const pots = potionBoard({ perfectDays: quizzes.perfectDays, used: potions, today, fxDay: dayFx });
  // Effets de la journée hors cartes : potions bues et événement
  const boostsOn = (d) => [...pots.on(d), ...evts.on(d)];
  const pmLivesOn = (d) => dayFx(d).pmLives + potionSum(boostsOn(d), 'pmLives');
  const plusMoins = plusMoinsBoard(plusmoins, today, pmLivesOn);
  const relicsAt = (d) => relicsOn(relics, d);
  let defiXp = 0;
  let defiPoints = 0;
  for (const d of defis.won) {
    const m = dayFx(d).defiMult * potionProduct(evts.on(d), 'defiMult');
    defiXp += DEFI_REWARD.xp * m;
    defiPoints += DEFI_REWARD.points * m;
  }

  // Chaque capture avec l'équipement et le modificateur de son jour (les déblocages
  // d'atouts, eux, ne dépendent que des captures : pas de boucle). Dans l'ordre des
  // jours : l'édition d'un atout vient de ses déclenchements des jours d'avant.
  const perCard = {};
  let cardsXp = 0;
  const fires = {}; // atout → déclenchements
  let firesBeforeToday = null;
  let dayOf = null;
  let boosts = null;
  for (const c of [...got].sort((a, b) => caught[a.id].localeCompare(caught[b.id]))) {
    const d = caught[c.id];
    if (d !== dayOf) {
      dayOf = d;
      if (d >= today && !firesBeforeToday) firesBeforeToday = { ...fires };
      boosts = editionBoosts(fires, d, loadoutOn(loadouts, d), dayFx(d));
    }
    const s = scoreCard(c, d, {
      fx,
      ids: loadoutOn(loadouts, d),
      boosts,
      relics: relicsAt(d),
      potions: pots.on(d),
      events: evts.on(d),
      sameDay: sameDay.get(d),
      streak: streakAt.get(d),
      quizPerfectDays: quizzes.perfectDays,
    });
    for (const f of s.fired) if (f.atout) fires[f.id] = (fires[f.id] ?? 0) + 1;
    perCard[c.id] = s;
    cardsXp += s.xp;
  }
  firesBeforeToday ??= { ...fires };
  const boss = bossBoard({
    cards,
    caught,
    perCard,
    today,
    dmgMult: (d) => relicProduct(relicsAt(d), 'bossMult') * dayFx(d).bossMult * potionProduct(boostsOn(d), 'bossMult'),
    rewardMult: (d) => dayFx(d).bossRewardMult,
    ascension,
    // Corde de rappel : en vigueur pour la semaine si faite au plus tard le dimanche
    ahead: (w) => dayFx(addDays(w, 6)).ascAhead,
  });
  const relicsBoard = relicBoard({
    picks: relics,
    killedWeeks: boss.killedWeeks,
    extra: fx.extraRelics ?? [],
    choices: fx.relicChoices,
  });
  // Reliques hors cartes, à partir du jour où elles ont été choisies
  let relicQuizXp = 0;
  for (const [d, list] of Object.entries(quiz ?? {})) {
    if (d > today) continue;
    relicQuizXp += (list ?? []).filter((a) => a?.ok).length * relicSum(relicsAt(d), 'quizXp');
  }
  let relicDefiPoints = 0;
  for (const d of defis.won) relicDefiPoints += relicSum(relicsAt(d), 'defiPoints');

  // Atouts : déblocages (d'après les captures seulement) et emplacements
  const stats = {
    total: got.length,
    bestStreak,
    defis: defis.count,
    shiny: got.filter((c) => isShiny(c, fx.shinyRate)).length,
    pages: albums.pagesByTheme,
    peakDivision: season.peakDivision,
    bosses: boss.kills,
    avent: advent.opened,
    quizPerfect: quizzes.perfect,
  };
  const atouts = {
    stats,
    unlocked: unlockedAtouts(stats),
    slots: slotsOf(stats, fx),
    today: loadoutOn(loadouts, today),
    // Déclenchements (tous, et avant aujourd'hui : l'édition en vigueur aujourd'hui)
    fires,
    firesBefore: firesBeforeToday,
    boosts: editionBoosts(firesBeforeToday, today, loadoutOn(loadouts, today), dayFx(today)),
    // Paliers et renforts des éditions en vigueur aujourd'hui (Établi, Vernis)
    editionOpts: editionOptsOf(dayFx(today)),
  };


  // Journées parfaites (tirage du jour entièrement capturé)
  const draws = new Map();
  for (const c of cards) {
    if (!isDrawCard(c)) continue;
    const x = draws.get(c.date) ?? { total: 0, done: 0 };
    x.total++;
    if (caught[c.id]) x.done++;
    draws.set(c.date, x);
  }
  const perfectDays = [...draws.values()].filter((x) => x.done === x.total).length;

  const openedChests = chests.filter((c) => c.opened);
  const chestXp = openedChests.reduce((s, c) => s + c.loot.xp, 0);
  const chestPoints = openedChests.reduce((s, c) => s + c.loot.points, 0);

  const rawXp =
    cardsXp +
    days.size * MISSION_BONUS * fx.missionMult +
    perfectDays * PERFECT_BONUS +
    quests.xp +
    chestXp +
    albums.xp +
    defiXp +
    season.xp +
    boss.xp +
    quizzes.xp +
    relicQuizXp +
    plusMoins.xp +
    mosaics.xp +
    evts.xp +
    advent.xp;

  return {
    xp: Math.round(rawXp * fx.xpMult),
    // Sans les points des succès, ajoutés par l'appelant
    points:
      pointsEarned(cards, caught, fx) +
      quests.points +
      chestPoints +
      albums.points +
      defiPoints +
      season.rewardPoints +
      boss.points +
      quizzes.points +
      plusMoins.points +
      relicDefiPoints +
      mosaics.points +
      evts.points +
      advent.points,
    perCard,
    sameDay,
    streakAt,
    bestStreak,
    perfectDays,
    quests,
    chests,
    chestProgress: chestProgress({ cards, caught }),
    defis,
    albums,
    season,
    boss,
    quizzes,
    advent,
    atouts,
    plusMoins,
    relics: { ...relicsBoard, today: relicsAt(today), rerolls: relicSum(relicsAt(today), 'rerolls') },
    // Recherches datées en vigueur aujourd'hui (récompenses affichées, vies du Plus ou moins)
    lab: dayFx(today),
    pmLives: pmLivesOn(today),
    streakRepairs,
    potions: {
      owned: pots.owned,
      today: pots.on(today),
      drunk: pots.drunk,
      maxSameDay: pots.maxSameDay,
      extraCards: potionSum(pots.on(today), 'extraCards'),
      rerolls: potionSum(pots.on(today), 'rerolls'),
    },
    mosaic: mosaics,
    events: {
      ...evts,
      today: eventToday(events, today, dayFx(today)),
      effects: evts.on(today),
      extraCards: potionSum(evts.on(today), 'extraCards'),
      rerolls: potionSum(evts.on(today), 'rerolls'),
    },
  };
}

// Paliers et renforts des éditions d'après les recherches de l'Atelier d'un jour
const editionOptsOf = (lab) => ({ scale: lab.editionScale ?? 1, boosts: lab.editionBoosts ?? undefined });

// Édition de chaque atout un jour donné, d'après ses déclenchements des jours d'avant
// (rien avant EDITION_START). Écrin : l'atout du premier emplacement monte d'un rang.
function editionBoosts(fires, date, ids, lab) {
  if (date < EDITION_START) return null;
  const opts = editionOptsOf(lab);
  const map = new Map(Object.entries(fires).map(([id, n]) => [id, editionOf(n, opts)]));
  if (lab.ecrin && ids[0]) map.set(ids[0], editionUp(map.get(ids[0]) ?? editionOf(0, opts), opts));
  return map;
}

// Événement du jour : la scène, le choix fait (ou null) et l'issue du pari
function eventToday(picks, today, lab) {
  const event = eventOf(today);
  const pick = Number.isInteger(picks?.[today]) && event.options[picks[today]] ? picks[today] : null;
  const option = pick === null ? null : event.options[pick];
  return { event, pick, option, won: option?.flip ? flipWon(today, lab.flipOdds) : null };
}

// Ce que rapporterait la capture de `card` aujourd'hui, avec l'équipement du jour
export function previewCard(card, econ, fx, today) {
  const sameDay = (econ.sameDay.get(today) ?? 0) + 1;
  const streak = econ.streakAt.get(today) ?? (econ.streakAt.get(addDays(today, -1)) ?? 0) + 1;
  return scoreCard(card, today, {
    fx,
    ids: econ.atouts.today,
    boosts: econ.atouts.boosts,
    relics: econ.relics.today,
    potions: econ.potions.today,
    events: econ.events.effects,
    sameDay,
    streak,
    quizPerfectDays: econ.quizzes.perfectDays,
  });
}

// XP affichée d'une carte : sa valeur réelle si elle est capturée, sinon l'aperçu
export function cardXp(card, econ, fx, today) {
  const s = econ.perCard[card.id] ?? previewCard(card, econ, fx, today);
  return { xp: Math.round(s.xp * fx.xpMult), fired: s.fired, boss: s.boss };
}
