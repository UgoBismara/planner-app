// Vérifie les règles de Wikichasse avant de les livrer : identifiants uniques,
// série à une capture par jour, défi, atouts, albums, saisons, économie complète.
// Usage : npm run check:wiki
//         npm run check:wiki -- sauvegarde.json   (rejoue aussi une vraie sauvegarde :
//         { cards, bonus, commune, caught, research, chests, atouts, quiz, avent, reliques, plusmoins, potions, ascension }, lecture seule)
import { readFileSync } from 'node:fs';
import { REPAIR_CAPTURES, addDays, captureCounts, captureDays, isDrawCard, streakHistory, streakOf, streakRescue } from '../src/data/wikimasters.js';
import { ACHIEVEMENTS, buildContext } from '../src/data/wikiAchievements.js';
import { ATOUTS, loadoutOn, slotsOf } from '../src/data/wikiAtouts.js';
import { defiResults, modifierOf } from '../src/data/wikiDefi.js';
import { ACH_POINTS, ACH_POINTS_HIDDEN, computeEconomy, previewCard } from '../src/data/wikiEconomy.js';
import { DIG_RELIC, RESEARCH, dayEffects, effectsOf, fondLevel, pointsSpent, researchById, researchCount } from '../src/data/wikiResearch.js';
import { DIVISIONS, divisionIndex } from '../src/data/wikiSeason.js';
import { ALBUM_PAGE, albumBoard } from '../src/data/wikiThemes.js';
import { levelOf, weekOf } from '../src/data/wikimasters.js';
import { ASC_AHEAD, ascHp, bossOf } from '../src/data/wikiBoss.js';
import { POTION_START, POTION_TTL, POTIONS, potionBoard, potionOf } from '../src/data/wikiPotions.js';
import { QUIZ_SIZE, clueOf, quizOf } from '../src/data/wikiQuiz.js';
import { aventBoard } from '../src/data/wikiAvent.js';
import { RELICS, relicBoard, relicOffer, relicsOn } from '../src/data/wikiRelics.js';
import { PM_LENGTH, plusMoinsBoard, plusMoinsOf, pmRun } from '../src/data/wikiPlusMoins.js';

const errors = [];
const check = (cond, msg) => cond || errors.push(msg);
const unique = (list, what) => {
  const seen = new Set();
  for (const id of list) {
    check(!seen.has(id), `${what} : identifiant en double « ${id} »`);
    seen.add(id);
  }
};

unique(ACHIEVEMENTS.map((a) => a.id), 'Succès');
unique(ATOUTS.map((a) => a.id), 'Atouts');
unique(RESEARCH.map((r) => r.id), 'Recherches');
unique(RELICS.map((r) => r.id), 'Reliques');
for (const r of RESEARCH) check(!r.requires || RESEARCH.some((x) => x.id === r.requires), `Recherche ${r.id} : prérequis inconnu`);

// ── Données factices : 20 jours, 5 cartes par jour + une carte commune ──
const T0 = '2026-11-01';
const card = (id, date, extra = {}) => ({
  id,
  title: `Article ${id}${id % 7 === 0 ? ' (1984)' : ''}`,
  description: ['commune française', 'footballeur brésilien', 'espèce de plante', 'film américain', 'bataille', 'joueur de tennis'][id % 6],
  extract: '',
  thumb: id % 3 ? 'x.jpg' : '',
  views: [3, 40, 200, 900, 6000][id % 5],
  date,
  ...extra,
});
const cards = [];
let n = 1;
for (let d = 0; d < 20; d++) {
  const date = addDays(T0, d);
  for (let k = 0; k < 5; k++) cards.push(card(n++, date));
  cards.push(card(n++, date, { commune: true }));
}
const today = addDays(T0, 19);

// Série : une capture par jour suffit, un jour vide la casse, aujourd'hui ne la casse pas
const one = {};
for (let d = 0; d < 19; d++) one[cards.find((c) => c.date === addDays(T0, d)).id] = addDays(T0, d);
check(streakOf(cards, one, today) === 19, `Série à 1 capture/jour : ${streakOf(cards, one, today)} au lieu de 19`);
const hole = { ...one };
delete hole[cards.find((c) => c.date === addDays(T0, 10)).id];
check(streakOf(cards, hole, today) === 8, `Série trouée : ${streakOf(cards, hole, today)} au lieu de 8`);
check(streakOf(cards, hole, today, true) === 18, `Série avec gel : ${streakOf(cards, hole, today, true)} au lieu de 18`);
// Le record suit les mêmes règles que la série affichée (gel compris)
const holeDays = captureDays(cards, hole);
check(streakHistory(holeDays, true).best === 18, `Record avec gel : ${streakHistory(holeDays, true).best} au lieu de 18`);
check(streakHistory(holeDays).best === 10, `Record sans gel : ${streakHistory(holeDays).best} au lieu de 10`);
// « Jamais deux fois » : 3 captures le jour du retour rattrapent un seul jour manqué
const day11 = cards.filter((c) => c.date === addDays(T0, 11)).slice(0, REPAIR_CAPTURES);
const repairedCaught = { ...hole, ...Object.fromEntries(day11.map((c) => [c.id, addDays(T0, 11)])) };
check(streakOf(cards, repairedCaught, today) === 18, `Rattrapage : série ${streakOf(cards, repairedCaught, today)} au lieu de 18`);
const rh = streakHistory(captureDays(cards, repairedCaught), false, captureCounts(cards, repairedCaught));
check(rh.best === 18 && rh.repaired === 1, `Rattrapage : record ${rh.best}, ${rh.repaired} rattrapage(s)`);
const twoHoles = { ...repairedCaught };
delete twoHoles[cards.find((c) => c.date === addDays(T0, 9)).id];
check(streakOf(cards, twoHoles, today) === 8, `Deux jours manqués d’affilée : série ${streakOf(cards, twoHoles, today)} au lieu de 8`);
check(streakOf(cards, twoHoles, today, true) === 17, `Deux jours manqués, gel + rattrapage : ${streakOf(cards, twoHoles, today, true)} au lieu de 17`);
// Série en danger : hier manqué, rien encore aujourd'hui
const missYesterday = {};
for (let d = 0; d < 18; d++) missYesterday[cards.find((c) => c.date === addDays(T0, d)).id] = addDays(T0, d);
const rs = streakRescue(cards, missYesterday, today);
check(rs && rs.streak === 19 && rs.have === 0, `Série en danger : ${JSON.stringify(rs)}`);
check(streakRescue(cards, missYesterday, today, true) === null, 'Série en danger alors que le gel couvre hier');
check(streakRescue(cards, one, today) === null, 'Série en danger sans jour manqué');

// Défi : la carte commune compte le jour même seulement
const communes = cards.filter((c) => c.commune);
const defiCaught = { [communes[0].id]: communes[0].date, [communes[1].id]: addDays(communes[1].date, 1) };
check(defiResults(cards, defiCaught).count === 1, 'Défi : une carte commune capturée en retard ne doit pas compter');
check(modifierOf(today).name === modifierOf(today).name, 'Modificateur non déterministe');
const mods = new Set();
for (let d = 0; d < 60; d++) mods.add(modifierOf(addDays(T0, d)).id);
check(mods.size >= 5, `Seulement ${mods.size} modificateurs différents sur 60 jours`);
check(!isDrawCard(communes[0]), 'La carte commune ne doit pas compter dans le tirage du jour');

// Atouts : équipement par date, emplacements
const loadouts = { [addDays(T0, 5)]: ['chrono'], [addDays(T0, 12)]: ['chrono', 'humble'] };
check(loadoutOn(loadouts, addDays(T0, 4)).length === 0, 'Équipement avant la première date');
check(loadoutOn(loadouts, addDays(T0, 13)).length === 2, 'Équipement du 13e jour');
check(slotsOf({ total: 0 }, effectsOf({})) === 1 && slotsOf({ total: 60 }, effectsOf({ pocket: 'x' })) === 4, 'Emplacements');

// Albums
const all = Object.fromEntries(cards.map((c) => [c.id, c.date]));
const albums = albumBoard(cards, all);
check(albums.albums.every((a) => a.page.length < ALBUM_PAGE), 'Une page d’album dépasse sa taille');

// Boss, quiz, Avent
check(bossOf(weekOf(today)).name === bossOf(weekOf(today)).name, 'Boss non déterministe');
const qz = quizOf(today, cards, all);
check(qz.length === QUIZ_SIZE, `Quiz : ${qz.length} questions au lieu de ${QUIZ_SIZE}`);
for (const q of qz) {
  check(new Set(q.choices.map((c) => c.id)).size === 4 && q.choices.some((c) => c.id === q.card.id), 'Quiz : choix invalides');
}
check(JSON.stringify(quizOf(today, cards, all).map((q) => q.choices.map((c) => c.id))) === JSON.stringify(qz.map((q) => q.choices.map((c) => c.id))), 'Quiz non déterministe');
check(!clueOf({ title: 'Bataille de Hastings', description: 'bataille de Hastings en 1066', extract: '' }).description.includes('Hastings'), 'Quiz : titre non masqué');
const adv = aventBoard({ days: new Set(['2026-12-03']), opened: { '2026-12-03': '2026-12-04' }, today: '2026-12-10' });
check(adv.opened === 1 && adv.cases.length === 24 && adv.toOpen === 0, 'Avent');

// Divisions
check(divisionIndex(0) === 0 && divisionIndex(DIVISIONS.at(-1).min) === DIVISIONS.length - 1, 'Divisions');

// Reliques : trois choix déterministes, jamais une relique déjà possédée ; actives à partir du jour choisi
const w0 = weekOf(today);
const offer = relicOffer(w0, {});
check(offer.length === 3 && JSON.stringify(offer) === JSON.stringify(relicOffer(w0, {})), 'Reliques : offre non déterministe ou incomplète');
check(!relicOffer(w0, { x: { id: offer[0].id, on: today } }).some((r) => r.id === offer[0].id), 'Reliques : une relique possédée est reproposée');
check(relicsOn({ a: { id: 'plume', on: addDays(T0, 5) } }, addDays(T0, 4)).length === 0, 'Reliques : active avant le jour du choix');
check(relicsOn({ a: { id: 'plume', on: addDays(T0, 5) } }, addDays(T0, 5)).length === 1, 'Reliques : inactive le jour du choix');
const rb = relicBoard({ picks: { [w0]: { id: 'plume', on: today } }, killedWeeks: [w0, addDays(w0, -7)] });
check(rb.pending.length === 1 && rb.week === addDays(w0, -7), 'Reliques : boss vaincu sans relique non proposé');

// Plus ou moins : suite déterministe, cartes capturées avant le jour, vues différentes d'une carte à la suivante
const pmCaught = Object.fromEntries(cards.map((c) => [c.id, c.date]));
const pmSeq = plusMoinsOf(today, cards, pmCaught);
check(pmSeq.length === PM_LENGTH + 1, `Plus ou moins : ${pmSeq.length} cartes au lieu de ${PM_LENGTH + 1}`);
check(pmSeq.every((c) => pmCaught[c.id] < today), 'Plus ou moins : carte capturée aujourd’hui dans la suite');
check(pmSeq.every((c, i) => i === 0 || c.views !== pmSeq[i - 1].views), 'Plus ou moins : deux vues égales à la suite');
check(JSON.stringify(plusMoinsOf(today, cards, pmCaught).map((c) => c.id)) === JSON.stringify(pmSeq.map((c) => c.id)), 'Plus ou moins non déterministe');
check(plusMoinsOf(today, cards, {}).length === 0, 'Plus ou moins sans cartes capturées');
const r1 = pmRun([true, true, false]);
check(r1.score === 2 && r1.over && !r1.perfect, 'Plus ou moins : partie perdue');
check(pmRun(Array(PM_LENGTH).fill(true)).perfect, 'Plus ou moins : partie parfaite');
check(!pmRun([true]).over, 'Plus ou moins : partie en cours terminée');
const pmb = plusMoinsBoard({ [today]: [true, true, false], [addDays(today, -1)]: Array(PM_LENGTH).fill(true) }, today);
check(pmb.correct === 2 + PM_LENGTH && pmb.best === PM_LENGTH && pmb.perfect === 1, 'Plus ou moins : bilan');
// Seconde chance : une erreur pardonnée, fin à la deuxième (les réponses en trop ne comptent pas)
const l1 = pmRun([true, false, true], 2);
check(l1.score === 2 && !l1.over && l1.livesLeft === 1, 'Seconde chance : la partie doit continuer après une erreur');
const l2 = pmRun([true, false, true, false, true], 2);
check(l2.score === 2 && l2.over, 'Seconde chance : fin à la deuxième erreur');
check(pmRun(Array(PM_LENGTH + 2).fill(true), 2).score === PM_LENGTH, 'Seconde chance : plus de manches que la suite');
check(plusMoinsBoard({ [today]: [true, false, true] }, today, () => 2).correct === 2, 'Seconde chance : bilan');

// Labo : recherche fondamentale sans fin, effets datés, reliques en plus
check(researchById('fond3')?.cost === 200 && researchById('fond3').requires === 'fond2' && !researchById('fond0'), 'Recherche fondamentale : coût ou prérequis');
const fondU = { fond1: T0, fond2: T0, xp1: T0 };
check(fondLevel(fondU) === 2 && fondLevel({ fond2: T0 }) === 0, 'Recherche fondamentale : niveau');
check(pointsSpent(fondU) === 100 + 150 + researchById('xp1').cost, 'Recherche fondamentale : points dépensés');
check(Math.abs(effectsOf(fondU).xpMult - 1.16) < 1e-9, `Recherche fondamentale : XP ×${effectsOf(fondU).xpMult}`);
check(researchCount(fondU) === 1, 'Recherche fondamentale comptée dans les recherches');
check(dayEffects({ blade1: addDays(T0, 5) }, addDays(T0, 4)).bossMult === 1, 'Labo : effet daté actif avant la recherche');
check(dayEffects({ blade1: addDays(T0, 5) }, addDays(T0, 5)).bossMult === 1.25, 'Labo : effet daté inactif le jour de la recherche');
check(dayEffects({ blade1: T0, blade2: T0 }, T0).bossMult === 1.6, 'Labo : Lame runique');
check(slotsOf({ total: 60 }, effectsOf({ pocket: 'x', pocket2: 'x' })) === 5, 'Double fond : emplacements');
const offer4 = relicOffer(w0, {}, 4);
check(offer4.length === 4 && JSON.stringify(offer4.slice(0, 3)) === JSON.stringify(relicOffer(w0, {})), 'Reliquaire : la 4e relique doit s’ajouter aux 3 habituelles');
const rbDig = relicBoard({ picks: {}, killedWeeks: [w0], extra: effectsOf({ dig: T0 }).extraRelics, choices: 4 });
check(rbDig.pending.length === 2 && rbDig.pending[1] === DIG_RELIC && rbDig.offer.length === 4, 'Fouilles : relique en plus');
check(relicBoard({ picks: { [DIG_RELIC]: { id: 'plume', on: T0 } }, extra: [DIG_RELIC] }).pending.length === 0, 'Fouilles : relique déjà choisie reproposée');

const fx = effectsOf({});

// Ascension et potions : mêmes données décalées en décembre (boss et potions actifs)
const dec = cards.map((c) => ({ ...c, id: c.id + 10000, date: addDays(c.date, 30) }));
const decAll = Object.fromEntries(dec.map((c) => [c.id, c.date]));
const decToday = addDays(today, 30);
const decBase = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday });
const wk = decBase.boss.current.week;
const firstWeek = computeEconomy({ cards: dec, caught: {}, opened: {}, fx, today: decToday }).boss;
check(firstWeek.current.maxLevel === ASC_AHEAD - 1, `Ascension : niveau max sans boss vaincu ${firstWeek.current.maxLevel}`);
const asc = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, ascension: { [wk]: 99 } });
check(asc.boss.current.level === asc.boss.current.maxLevel && asc.boss.current.level <= decBase.boss.bestAsc + ASC_AHEAD, 'Ascension : niveau au-delà du maximum accepté');
check(asc.boss.current.hp === ascHp(asc.boss.current.boss, asc.boss.current.level) && asc.boss.current.hp > decBase.boss.current.hp, 'Ascension : PV');
check(!asc.boss.current.killedOn || asc.boss.current.reward.xp > decBase.boss.current.reward.xp, 'Ascension : récompense');
const prevWeek = addDays(wk, -7);
const carry = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, ascension: { [prevWeek]: 1 } });
check(carry.boss.current.level === 1, `Ascension : niveau de la semaine d’avant non repris (${carry.boss.current.level})`);
check(decBase.boss.current.locked, 'Ascension : non figée après un coup porté');

check(new Set(POTIONS.map((x) => x.id)).size === POTIONS.length, 'Potions : identifiant en double');
check(potionOf(decToday).id === potionOf(decToday).id, 'Potions : tirage non déterministe');
const pd = [addDays(POTION_START, 1), addDays(POTION_START, 2), addDays(POTION_START, 9)];
const pb = potionBoard({ perfectDays: new Set(pd), used: { [pd[0]]: pd[0], [pd[1]]: addDays(pd[1], -1) }, today: addDays(POTION_START, 9) });
check(pb.drunk === 1 && pb.on(pd[0]).length === 1, 'Potions : potion bue non comptée');
check(pb.owned.length === 1 && pb.owned[0].date === pd[2], `Potions : en main ${pb.owned.map((o) => o.date)} (éventée ou bue avant d’être gagnée)`);
check(potionBoard({ perfectDays: new Set([addDays(POTION_START, -1)]), today: POTION_START }).owned.length === 0, 'Potions : quiz parfait avant le lancement');
check(potionBoard({ perfectDays: new Set([POTION_START]), today: addDays(POTION_START, POTION_TTL) }).owned.length === 0, 'Potions : pas éventée après 7 jours');
// Élixir d'érudition bu le jour du quiz parfait : XP en plus ; jamais bu : rien ne change
const eruditionDay = Array.from({ length: 10 }, (_, i) => addDays(POTION_START, i)).find((d) => potionOf(d).id === 'erudition' && d <= decToday);
if (eruditionDay) {
  const perfectQuiz = { [eruditionDay]: [{ id: 1, ok: true }, { id: 2, ok: true }, { id: 3, ok: true }] };
  const noDrink = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, quiz: perfectQuiz });
  const drink = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, quiz: perfectQuiz, potions: { [eruditionDay]: eruditionDay } });
  check(drink.xp > noDrink.xp && drink.potions.drunk === 1, 'Élixir d’érudition : pas d’XP en plus');
  check(noDrink.potions.owned.length === (addDays(eruditionDay, POTION_TTL - 1) >= decToday ? 1 : 0), 'Potions : potion du quiz parfait absente');
} else errors.push('Test des potions : aucun Élixir d’érudition sur 10 jours');

// Économie complète : vide, tout capturé, avec atouts ; succès évaluables
for (const [label, caught, lo] of [
  ['vide', {}, {}],
  ['tout capturé', all, {}],
  ['avec atouts', all, loadouts],
]) {
  try {
    const econ = computeEconomy({ cards, caught, opened: {}, fx, today, loadouts: lo });
    const ctx = buildContext({ cards, caught, level: levelOf(econ.xp), fx, econ, research: {} });
    for (const a of ACHIEVEMENTS) a.check(ctx);
    check(Number.isFinite(econ.xp) && Number.isFinite(econ.points), `Économie « ${label} » : XP ou points non finis`);
    previewCard(cards[0], econ, fx, today);
    if (label === 'avec atouts') {
      const plain = computeEconomy({ cards, caught, opened: {}, fx, today });
      check(econ.xp > plain.xp, 'Les atouts équipés ne rapportent rien');
      // Une relique choisie au début rapporte ; choisie après toutes les captures, elle ne réécrit pas le passé
      const early = computeEconomy({ cards, caught, opened: {}, fx, today, relics: { [w0]: { id: 'plume', on: T0 } } });
      const late = computeEconomy({ cards, caught, opened: {}, fx, today: addDays(today, 1), relics: { [w0]: { id: 'plume', on: addDays(today, 1) } } });
      const lateRef = computeEconomy({ cards, caught, opened: {}, fx, today: addDays(today, 1) });
      check(early.xp > plain.xp, 'La relique Plume d’oie ne rapporte rien');
      check(late.xp === lateRef.xp, 'Une relique réécrit les captures d’avant son choix');
      const purse = computeEconomy({ cards, caught, opened: {}, fx, today, relics: { [w0]: { id: 'bourse', on: T0 } } });
      check(purse.points === plain.points + 2 * plain.defis.count, 'Bourse de cuir : points des défis');
      const withPm = computeEconomy({ cards, caught, opened: {}, fx, today, plusmoins: { [today]: [true, true, false] } });
      check(withPm.xp > plain.xp, 'Plus ou moins ne rapporte rien');
      // Recherches datées : faites au début, elles rapportent ; faites après coup, le passé ne bouge pas
      const quiz = { [addDays(T0, 10)]: [{ id: 1, ok: true }, { id: 2, ok: true }, { id: 3, ok: true }] };
      const arena = ['quiz1', 'defi1', 'album1'];
      const labAt = (d) => effectsOf(Object.fromEntries(arena.map((id) => [id, d])));
      const base = computeEconomy({ cards, caught, opened: {}, fx, today, quiz });
      const labEarly = computeEconomy({ cards, caught, opened: {}, fx: labAt(T0), today, quiz });
      const labLate = computeEconomy({ cards, caught, opened: {}, fx: labAt(addDays(today, 1)), today, quiz });
      check(labEarly.points > base.points && labEarly.xp > base.xp, 'Arène / Reliure dorée : rien de gagné');
      check(labLate.points === base.points && labLate.xp === base.xp, 'Une recherche datée réécrit le passé');
      check(labEarly.quizzes.points === 2 * base.quizzes.points, 'Mémoire d’éléphant : points du quiz');
      check(labEarly.albums.points === 2 * base.albums.points && base.albums.points > 0, 'Reliure dorée : pages');
    }
    console.log(`  ${label} : ${econ.xp} XP, niveau ${levelOf(econ.xp)}, ${econ.points} pts, division ${DIVISIONS[econ.season.division].name}`);
  } catch (e) {
    errors.push(`Économie « ${label} » : ${e.stack}`);
  }
}

// ── Vraie sauvegarde (facultatif) ──
const file = process.argv[2];
if (file) {
  const s = JSON.parse(readFileSync(file, 'utf8'));
  const commune = Object.values(s.commune ?? {}).map((c) => ({ ...c, commune: true }));
  const real = [...(s.cards ?? []), ...(s.bonus ?? []), ...commune];
  const rfx = effectsOf(s.research?.unlocked ?? {});
  const realToday = Object.values(s.caught ?? {}).sort().at(-1) ?? today;
  const econ = computeEconomy({
    cards: real,
    caught: s.caught ?? {},
    opened: s.chests ?? {},
    fx: rfx,
    today: realToday,
    loadouts: s.atouts ?? {},
    quiz: s.quiz ?? {},
    avent: s.avent ?? {},
    relics: s.reliques ?? {},
    plusmoins: s.plusmoins ?? {},
    potions: s.potions ?? {},
    ascension: s.ascension ?? {},
  });
  const ctx = buildContext({ cards: real, caught: s.caught ?? {}, level: levelOf(econ.xp), fx: rfx, econ, research: s.research?.unlocked ?? {} });
  const done = ACHIEVEMENTS.filter((a) => a.check(ctx).done);
  const earned = econ.points + done.reduce((t, a) => t + (a.hidden ? ACH_POINTS_HIDDEN : ACH_POINTS), 0);
  console.log(
    `  sauvegarde : ${econ.xp} XP (niveau ${levelOf(econ.xp)}), ${econ.points} pts, série ${streakOf(real, s.caught, realToday, rfx.freeze)} (record ${econ.bestStreak}),`,
    `division ${DIVISIONS[econ.season.division].name} (${econ.season.points} pts), ${econ.atouts.unlocked.length} atouts, ${econ.atouts.slots} emplacement(s),`,
    `${econ.albums.pages} pages d’album, ${econ.boss.kills} boss vaincus (${econ.relics.pending.length} relique(s) à choisir), ${done.length}/${ACHIEVEMENTS.length} succès`,
  );
  const unlocked = s.research?.unlocked ?? {};
  console.log(
    `  Labo : ${researchCount(unlocked)}/${RESEARCH.length} recherches, fondamentale niveau ${fondLevel(unlocked)},`,
    `${earned} points gagnés (succès compris), ${earned - pointsSpent(unlocked)} disponibles`,
  );
}

if (errors.length) {
  console.error(`\n${errors.length} erreur(s) :\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log('check:wiki OK');
