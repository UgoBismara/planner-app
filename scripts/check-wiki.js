// Vérifie les règles de Wikichasse avant de les livrer : identifiants uniques,
// série à une capture par jour, défi, atouts, albums, saisons, économie complète.
// Usage : npm run check:wiki
//         npm run check:wiki -- sauvegarde.json   (rejoue aussi une vraie sauvegarde :
//         { cards, bonus, commune, caught, research, chests, atouts, quiz, avent, reliques, plusmoins, potions, ascension,
//           mosaique, evenements }, lecture seule)
import { readFileSync } from 'node:fs';
import { REPAIR_CAPTURES, addDays, captureCounts, captureDays, isDrawCard, streakHistory, streakOf, streakRescue } from '../src/data/wikimasters.js';
import { ACHIEVEMENTS, buildContext } from '../src/data/wikiAchievements.js';
import { ATOUTS, EDITION_START, EDITIONS, boostEffect, editionOf, editionUp, loadoutOn, slotsOf } from '../src/data/wikiAtouts.js';
import { defiResults, modifierOf } from '../src/data/wikiDefi.js';
import { ACH_POINTS, ACH_POINTS_HIDDEN, computeEconomy, previewCard } from '../src/data/wikiEconomy.js';
import { BRANCHES, DIG_RELIC, RESEARCH, dayEffects, effectsOf, fondLevel, pointsSpent, researchById, researchCount } from '../src/data/wikiResearch.js';
import { DIVISIONS, divisionIndex } from '../src/data/wikiSeason.js';
import { ALBUM_PAGE, albumBoard } from '../src/data/wikiThemes.js';
import { levelOf, weekOf } from '../src/data/wikimasters.js';
import { ASC_AHEAD, ascHp, bossOf } from '../src/data/wikiBoss.js';
import { POTION_START, POTION_TTL, POTIONS, potionBoard, potionOf } from '../src/data/wikiPotions.js';
import { QUIZ_SIZE, clueOf, quizOf } from '../src/data/wikiQuiz.js';
import { aventBoard } from '../src/data/wikiAvent.js';
import { RELICS, relicBoard, relicOffer, relicsOn } from '../src/data/wikiRelics.js';
import { PM_LENGTH, plusMoinsBoard, plusMoinsOf, pmRun } from '../src/data/wikiPlusMoins.js';
import { FAST_SECONDS, MOSAIC_START, cluesOf, lineSolvable, mosaicBoard, mosaicOf, mosaicReward, mosaicSize, mosaicSolved, nextHint } from '../src/data/wikiMosaic.js';
import { EVENTS, EVENT_START, eventBoard, eventOf, flipWon } from '../src/data/wikiEvents.js';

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
// Plumes de phénix : 2 captures suffisent, à partir du jour de la recherche
const day11two = cards.filter((c) => c.date === addDays(T0, 11)).slice(0, REPAIR_CAPTURES - 1);
const twoCaught = { ...hole, ...Object.fromEntries(day11two.map((c) => [c.id, addDays(T0, 11)])) };
const needAt = (u) => (d) => dayEffects({ rebirth: u }, d).repairNeed;
check(streakOf(cards, twoCaught, today) === 8, 'Rattrapage à 2 captures sans Plumes de phénix');
check(streakOf(cards, twoCaught, today, false, needAt(T0)) === 18, `Plumes de phénix : série ${streakOf(cards, twoCaught, today, false, needAt(T0))}`);
check(streakOf(cards, twoCaught, today, false, needAt(addDays(T0, 12))) === 8, 'Plumes de phénix : réécrit un retour d’avant la recherche');
check(streakHistory(captureDays(cards, twoCaught), false, captureCounts(cards, twoCaught), needAt(T0)).repaired === 1, 'Plumes de phénix : rattrapage non compté');
check(streakRescue(cards, missYesterday, today, false, needAt(T0))?.need === REPAIR_CAPTURES - 1, 'Plumes de phénix : série en danger');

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

// Éditions dans l'économie : Couronne équipée dès le début, déclenchée à chaque capture ;
// renforcée seulement à partir d'EDITION_START, d'après les jours d'avant
{
  const crown = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, loadouts: { [dec[0].date]: ['crown'] } });
  check(crown.atouts.fires.crown === dec.length, `Éditions : déclenchements ${crown.atouts.fires.crown}/${dec.length}`);
  const before = dec.find((c) => c.date < EDITION_START);
  const after = dec.filter((c) => c.date >= EDITION_START).at(-1);
  const fBefore = crown.perCard[before.id].fired.find((f) => f.id === 'crown');
  const fAfter = crown.perCard[after.id].fired.find((f) => f.id === 'crown');
  check(fBefore.mult === 1.25 && !fBefore.edition, 'Éditions : une capture d’avant le lancement est renforcée');
  const firesBefore = dec.filter((c) => c.date < after.date).length;
  check(fAfter.edition === editionOf(firesBefore).id && fAfter.mult === boostEffect({ mult: 1.25 }, editionOf(firesBefore).boost).mult, `Éditions : renfort ${fAfter.mult} (${fAfter.edition})`);
  check(crown.atouts.firesBefore.crown === dec.filter((c) => c.date < decToday).length, 'Éditions : déclenchements avant aujourd’hui');
  // Écrin : l'atout du premier emplacement monte d'un rang, dès le jour de la recherche
  const first = dec.find((c) => c.date === EDITION_START);
  const plainEd = crown.perCard[first.id].fired.find((f) => f.id === 'crown').edition;
  const withCase = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx: effectsOf({ ecrin: EDITION_START }), today: decToday, loadouts: { [dec[0].date]: ['crown'] } });
  const caseEd = withCase.perCard[first.id].fired.find((f) => f.id === 'crown').edition;
  check(EDITIONS.findIndex((e) => e.id === caseEd) === Math.min(3, EDITIONS.findIndex((e) => e.id === plainEd) + 1), `Écrin : ${plainEd} → ${caseEd}`);
  check(withCase.xp > crown.xp, 'Écrin : pas d’XP en plus');
  const prev = previewCard({ ...dec[0], id: 99999, date: decToday }, crown, fx, decToday).fired.find((f) => f.id === 'crown');
  check(prev?.edition === editionOf(crown.atouts.firesBefore.crown).id, 'Éditions : aperçu sans l’édition du jour');
}

// Mosaïque et événements dans l'économie
{
  const withMosaic = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, mosaic: { [decToday]: { s: 100, h: 1 } } });
  check(withMosaic.xp === decBase.xp + mosaicReward(mosaicSize(decToday)).xp && withMosaic.points === decBase.points + mosaicReward(mosaicSize(decToday)).points, 'Mosaïque : récompense absente de l’économie');
  const decDays = [...new Set(dec.map((c) => c.date))].filter((d) => d >= EVENT_START && d <= decToday);
  const multDay = decDays.find((d) => eventOf(d).options.some((o) => o.effect));
  if (multDay) {
    const idx = eventOf(multDay).options.findIndex((o) => o.effect);
    const ev = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, events: { [multDay]: idx } });
    const pts = eventOf(multDay).options[idx].points ?? 0;
    check(ev.xp > decBase.xp && ev.points === decBase.points + pts, `Événement ${eventOf(multDay).id} : effet sur les captures absent`);
    check(dec.some((c) => c.date === multDay && ev.perCard[c.id].fired.some((f) => f.event)), 'Événement : effet non affiché sur les cartes');
  } else errors.push('Test des événements : aucun effet sur les captures en décembre');
  const ptsDay = decDays.find((d) => eventOf(d).options.some((o) => o.points > 0 && !o.effect));
  if (ptsDay) {
    const idx = eventOf(ptsDay).options.findIndex((o) => o.points > 0 && !o.effect);
    const ev = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, events: { [ptsDay]: idx } });
    check(ev.points === decBase.points + eventOf(ptsDay).options[idx].points && ev.xp === decBase.xp, 'Événement : points');
  }
  const future = computeEconomy({ cards: dec, caught: decAll, opened: {}, fx, today: decToday, events: { [addDays(decToday, 1)]: 0 } });
  check(future.xp === decBase.xp && future.points === decBase.points, 'Événement du futur compté');
  check(decBase.events.today.event.id === eventOf(decToday).id && decBase.events.today.option === null, 'Événement du jour');
  // Corde de rappel : 5 niveaux au-dessus du record
  const rope = computeEconomy({ cards: dec, caught: {}, opened: {}, fx: effectsOf({ rope: T0 }), today: decToday }).boss;
  check(rope.current.maxLevel === ASC_AHEAD + 1, `Corde de rappel : niveau max ${rope.current.maxLevel}`);
}

// ── Mosaïque du jour : taille, indices, solution unique par logique, bilan ──
for (let i = 0; i < 60; i++) {
  const d = addDays(MOSAIC_START, i);
  const m = mosaicOf(d);
  const n = mosaicSize(d);
  check(m.size === n && m.solution.length === n && m.solution.every((r) => r.length === n), `Mosaïque ${d} : taille`);
  check(n === [8, 5, 6, 6, 7, 7, 8][new Date(`${d}T12:00:00`).getDay()], `Mosaïque ${d} : taille du jour de la semaine (${n})`);
  check(m.rows.every((c, r) => c.join() === cluesOf(m.solution[r]).join()), `Mosaïque ${d} : indices des lignes`);
  check(lineSolvable(m.rows, m.cols), `Mosaïque ${d} : pas résoluble sans deviner`);
  check(mosaicSolved(m, m.solution.flat()), `Mosaïque ${d} : solution refusée`);
  check(!mosaicSolved(m, Array(n * n).fill(false)), `Mosaïque ${d} : grille vide acceptée`);
  const perfect = m.solution.flat().map((v) => (v ? '1' : 'x'));
  check(nextHint(m, perfect) === -1 && nextHint(m, Array(n * n).fill('0')) === m.order[0], `Mosaïque ${d} : indices`);
  check(new Set(m.order).size === n * n, `Mosaïque ${d} : ordre des indices`);
}
check(JSON.stringify(mosaicOf(MOSAIC_START)) === JSON.stringify(mosaicOf(MOSAIC_START)), 'Mosaïque : tirage non déterministe');
{
  const sat = Array.from({ length: 7 }, (_, i) => addDays(MOSAIC_START, i + 1)).find((d) => mosaicSize(d) === 8);
  const later = addDays(sat, 2);
  const mb = mosaicBoard({ [addDays(MOSAIC_START, -1)]: { s: 10, h: 0 }, [MOSAIC_START]: { s: 300, h: 2 }, [later]: { s: 90, h: 0 }, [sat]: { s: FAST_SECONDS - 1, h: 0 } }, later);
  const want = [MOSAIC_START, later, sat].reduce((t, d) => t + mosaicReward(mosaicSize(d)).xp, 0);
  check(mb.solved === 3 && mb.xp === want, `Mosaïque : bilan ${mb.solved} grilles, ${mb.xp} XP (avant le lancement compté ?)`);
  check(mb.fast === 1 && mb.noHint === 2, `Mosaïque : 8×8 rapide ${mb.fast}, sans indice ${mb.noHint}`);
  check(mosaicBoard({ [addDays(MOSAIC_START, 5)]: { s: 1, h: 0 } }, addDays(MOSAIC_START, 4)).solved === 0, 'Mosaïque : grille du futur comptée');
}

// ── Événements « ? » : choix, coûts, pari, effets ──
unique(EVENTS.map((e) => e.id), 'Événements');
for (const e of EVENTS) check(e.options.length === 2 && e.options.every((o) => o.label), `Événement ${e.id} : il faut 2 choix nommés`);
check(eventOf(EVENT_START).id === eventOf(EVENT_START).id, 'Événements : tirage non déterministe');
{
  const days = Array.from({ length: 40 }, (_, i) => addDays(EVENT_START, i));
  check(new Set(days.map((d) => eventOf(d).id)).size >= 6, 'Événements : trop peu de variété sur 40 jours');
  const flipDays = days.filter((d) => eventOf(d).options[0].flip);
  const wins = flipDays.filter(flipWon).length;
  const eb = eventBoard({ picks: Object.fromEntries([...flipDays.map((d) => [d, 0]), [addDays(EVENT_START, -1), 0], [days[0], 7]]), today: days.at(-1) });
  check(eb.chosen === flipDays.length && eb.flips === flipDays.length && eb.wins === wins, 'Événements : bilan des paris (ou choix invalide compté)');
  check(eb.xp === wins * 300, `Événements : XP des paris ${eb.xp}`);
}

// ── Éditions d'atouts ──
check(editionOf(0).id === 'base' && editionOf(9).id === 'base' && editionOf(10).id === 'foil' && editionOf(30).id === 'holo' && editionOf(500).id === 'poly', 'Éditions : paliers');
check(boostEffect({ add: 30 }, 0.5).add === 45 && boostEffect({ mult: 1.5 }, 1).mult === 2 && boostEffect({ mult: 2 }, 0.25).mult === 2.25, 'Éditions : renfort des effets');
check(boostEffect(null, 1) === null && boostEffect({ add: 10 }, 0).add === 10, 'Éditions : effet absent ou sans édition');
check(EDITIONS.every((e, i) => i === 0 || e.at > EDITIONS[i - 1].at), 'Éditions : paliers dans l’ordre');

// ── Nouvelles branches du Labo : chaque effet est daté (rien avant le jour de la recherche) ──
{
  const NEW = ['alchemy', 'glass', 'atelier', 'fate'];
  for (const b of NEW) check(BRANCHES.some((x) => x.id === b) && RESEARCH.some((r) => r.branch === b), `Branche ${b} vide ou absente`);
  for (const r of RESEARCH) check(BRANCHES.some((b) => b.id === r.branch), `Recherche ${r.id} : branche inconnue`);
  const ids = RESEARCH.filter((r) => NEW.includes(r.branch)).map((r) => r.id);
  const U = '2026-12-15';
  const all = Object.fromEntries(ids.map((id) => [id, U]));
  const plainFx = JSON.stringify(dayEffects({}, U));
  check(JSON.stringify(dayEffects(all, addDays(U, -1))) === plainFx, 'Nouvelles recherches actives avant leur jour');
  const after = dayEffects(all, U);
  const base = dayEffects({}, U);
  const changed = ['potionTtl', 'potionsPerQuiz', 'potionPotency', 'freePotion', 'mosaicHints', 'mosaicNoHintXp', 'mosaicMult', 'editionScale', 'editionBoosts', 'ecrin', 'foresight', 'flipOdds', 'eventPointsMult', 'repairNeed', 'ascAhead'];
  for (const k of changed) check(JSON.stringify(after[k]) !== JSON.stringify(base[k]), `Recherche sans effet sur ${k}`);
  check(slotsOf({ total: 60 }, effectsOf({ pocket: 'x', pocket2: 'x', pocket3: 'x' })) === 6, 'Troisième poche : emplacements');
}
// Alchimie
{
  const P0 = addDays(POTION_START, 2);
  const fxAt = (u) => (d) => dayEffects(u, d);
  const a1 = potionBoard({ perfectDays: new Set([P0]), today: addDays(P0, 10), fxDay: fxAt({ alembic: addDays(P0, 3) }) });
  check(a1.owned.length === 1 && a1.owned[0].last === addDays(P0, 2 * POTION_TTL - 1), `Alambic : durée ${a1.owned[0]?.last}`);
  const a2 = potionBoard({ perfectDays: new Set([P0]), today: addDays(P0, 10), fxDay: fxAt({ alembic: addDays(P0, POTION_TTL + 1) }) });
  check(a2.owned.length === 0, 'Alambic : une potion déjà éventée revient');
  const d2 = potionBoard({ perfectDays: new Set([P0, addDays(P0, 1)]), today: addDays(P0, 1), fxDay: fxAt({ distill: addDays(P0, 1) }) });
  check(d2.owned.length === 3 && d2.owned.some((o) => o.date === `${addDays(P0, 1)}~2` && o.earned === addDays(P0, 1)), 'Double distillation : seconde potion');
  const c1 = potionBoard({ perfectDays: new Set([P0]), used: { [P0]: P0 }, today: P0, fxDay: fxAt({ concentrate: P0 }) });
  const c0 = potionBoard({ perfectDays: new Set([P0]), used: { [P0]: P0 }, today: P0, fxDay: fxAt({ concentrate: addDays(P0, 1) }) });
  check(c1.on(P0)[0]?.concentrated && !c0.on(P0)[0]?.concentrated, 'Élixir concentré : potion bue non renforcée (ou renforcée avant la recherche)');
  check(c1.on(P0)[0].desc !== c0.on(P0)[0].desc, 'Élixir concentré : description inchangée');
  const fToday = addDays(P0, 20);
  const fb = potionBoard({ today: fToday, fxDay: fxAt({ fountain: P0 }) });
  const mondays = Array.from({ length: POTION_TTL }, (_, i) => addDays(fToday, -i)).filter((d) => d >= P0 && new Date(`${d}T12:00:00`).getDay() === 1);
  check(fb.owned.length === mondays.length && fb.owned.every((o) => o.date.endsWith('~lundi')), `Fontaine de jouvence : ${fb.owned.length} potion(s) au lieu de ${mondays.length}`);
  check(potionBoard({ today: fToday, fxDay: fxAt({}) }).owned.length === 0, 'Potion du lundi sans la Fontaine');
}
// Verrerie
{
  const d = addDays(MOSAIC_START, 3);
  const base = mosaicReward(mosaicSize(d));
  const at = (u) => (x) => dayEffects(u, x);
  check(mosaicBoard({ [d]: { s: 60, h: 0 } }, d, at({ lynx: d })).xp === base.xp + 60, 'Œil de lynx : bonus sans indice');
  check(mosaicBoard({ [d]: { s: 60, h: 1 } }, d, at({ lynx: d })).xp === base.xp, 'Œil de lynx : bonus avec indice');
  const st = mosaicBoard({ [d]: { s: 60, h: 1 } }, d, at({ stained: d }));
  check(st.xp === 2 * base.xp && st.points === 2 * base.points, 'Vitrail doré : récompense');
  check(mosaicBoard({ [d]: { s: 60, h: 0 } }, d, at({ stained: addDays(d, 1), lynx: addDays(d, 1) })).xp === base.xp, 'Verrerie : réécrit une mosaïque d’avant la recherche');
}
// Atelier
check(editionOf(8, { scale: 0.8 }).id === 'foil' && editionOf(7, { scale: 0.8 }).id === 'base' && editionOf(60, { scale: 0.8 }).id === 'poly', 'Établi : paliers');
check(editionOf(30, { boosts: [0, 0.4, 0.75, 1.5] }).boost === 0.75 && editionOf(100, { boosts: [0, 0.4, 0.75, 1.5] }).boost === 1.5, 'Vernis : renforts');
check(editionUp(editionOf(0)).id === 'foil' && editionUp(editionOf(500)).id === 'poly', 'Écrin : rang suivant');
// Destin
{
  const days = Array.from({ length: 300 }, (_, i) => addDays(EVENT_START, i));
  check(days.every((d) => !flipWon(d) || flipWon(d, 2 / 3)), 'Pièce truquée : un pari gagné devient perdu');
  const w = days.filter((d) => flipWon(d, 2 / 3)).length;
  check(w > 160 && w < 240, `Pièce truquée : ${w} paris gagnés sur 300`);
  const plusDay = days.find((d) => eventOf(d).options.some((o) => o.points > 0));
  const plusIdx = eventOf(plusDay).options.findIndex((o) => o.points > 0);
  const pts = eventOf(plusDay).options[plusIdx].points;
  const at = (u) => (x) => dayEffects(u, x);
  check(eventBoard({ picks: { [plusDay]: plusIdx }, today: plusDay, fxDay: at({ patron: plusDay }) }).points === 2 * pts, 'Mécénat : points');
  const costDay = days.find((d) => eventOf(d).options.some((o) => o.points < 0));
  const costIdx = eventOf(costDay).options.findIndex((o) => o.points < 0);
  check(eventBoard({ picks: { [costDay]: costIdx }, today: costDay, fxDay: at({ patron: costDay }) }).points === eventOf(costDay).options[costIdx].points, 'Mécénat : double aussi les coûts');
  const luckyDay = days.find((d) => eventOf(d).options[0].flip && !flipWon(d) && flipWon(d, 2 / 3));
  if (luckyDay) {
    check(eventBoard({ picks: { [luckyDay]: 0 }, today: luckyDay, fxDay: at({ loaded: luckyDay }) }).wins === 1, 'Pièce truquée : pari');
    check(eventBoard({ picks: { [luckyDay]: 0 }, today: luckyDay, fxDay: at({ loaded: addDays(luckyDay, 1) }) }).wins === 0, 'Pièce truquée : réécrit un pari d’avant la recherche');
  }
}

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
    mosaic: s.mosaique ?? {},
    events: s.evenements ?? {},
  });
  const ctx = buildContext({ cards: real, caught: s.caught ?? {}, level: levelOf(econ.xp), fx: rfx, econ, research: s.research?.unlocked ?? {} });
  const done = ACHIEVEMENTS.filter((a) => a.check(ctx).done);
  const earned = econ.points + done.reduce((t, a) => t + (a.hidden ? ACH_POINTS_HIDDEN : ACH_POINTS), 0);
  console.log(
    `  sauvegarde : ${econ.xp} XP (niveau ${levelOf(econ.xp)}), ${econ.points} pts, série ${streakOf(real, s.caught, realToday, rfx.freeze)} (record ${econ.bestStreak}),`,
    `division ${DIVISIONS[econ.season.division].name} (${econ.season.points} pts), ${econ.atouts.unlocked.length} atouts, ${econ.atouts.slots} emplacement(s),`,
    `${econ.albums.pages} pages d’album, ${econ.boss.kills} boss vaincus (${econ.relics.pending.length} relique(s) à choisir), ${done.length}/${ACHIEVEMENTS.length} succès`,
  );
  const eds = Object.entries(econ.atouts.fires)
    .sort((a, b) => b[1] - a[1])
    .map(([id, f]) => `${ATOUTS.find((a) => a.id === id)?.name ?? id} ${f}${editionOf(f).id !== 'base' ? ` (${editionOf(f).name})` : ''}`);
  console.log(`  Atouts déclenchés : ${eds.join(', ') || 'aucun'}`);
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
