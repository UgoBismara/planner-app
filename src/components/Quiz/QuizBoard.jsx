import { useEffect, useRef, useState } from 'react';
import { Check, Moon, Pause, Play, RotateCcw, X } from 'lucide-react';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import PocketScreen from '../PocketScreen';
import {
  COUNTS,
  ENDLESS,
  ENDLESS_MAX,
  MODES,
  PACES,
  QUIZ_KEY,
  emptyQuiz,
  estimateMinutes,
  extendGame,
  finishQuiz,
  isMarked,
  itemView,
  newGame,
  normalizeQuiz,
  resultLine,
  scoreLine,
  segmentEnd,
  summaryLine,
  tallyQuiz,
  toggleMark,
  withLog,
} from '../../data/quiz';
import { BANK_BY_ID, THEMES } from '../../data/quizBank';
import { CALC_LEVELS, showNumber } from '../../data/quizCalc';
import { buildTrack, getQuizPlayer } from '../../data/quizPlayer';
import { keepScreenOn, releaseScreen } from '../../data/blindVoice';
import './QuizBoard.css';

const dateLabel = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const errorText = (e) => e?.userMessage ?? 'La préparation a échoué. Vérifie la connexion, puis réessaie.';
// Espaces insécables de la typographie française, pour l'écran seulement (la voix garde le
// texte tel quel) : « ? » ou « : » ne partent pas seuls à la ligne
const fr = (text) => String(text).replace(/ ([?!:;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const POCKET_HINT = fr('Le quiz continue. Pour revenir, touche l’écran, puis « Sortir ».');
const NEXT_RETRY_MS = 15000; // tranche suivante refusée : nouvel essai, 3 fois au plus
const NEXT_TRIES = 3;

// Onglet « Quiz » : des questions à l'oreille en courant, culture générale et calcul mental.
// Toute la partie est une seule piste audio (data/quizPlayer.js) : elle continue écran
// verrouillé. Logique du jeu dans data/quiz.js, questions dans data/quizBank.
export default function QuizBoard() {
  const [raw, setRaw] = useLocalStorage(QUIZ_KEY, emptyQuiz());
  const data = normalizeQuiz(raw);
  const update = (fn) => setRaw((prev) => fn(normalizeQuiz(prev)));
  const [result, setResult] = useState(null);
  // La partie vient d'être lancée ici : elle démarre seule (pas après un rechargement)
  const [autostart, setAutostart] = useState(false);

  let body;
  if (data.game?.finished) {
    body = <Review game={data.game} update={update} onSaved={setResult} />;
  } else if (data.game) {
    body = (
      <GameScreen
        key={data.game.at}
        game={data.game}
        update={update}
        autostart={autostart}
        onAutostarted={() => setAutostart(false)}
      />
    );
  } else {
    body = (
      <Prepare
        data={data}
        update={update}
        result={result}
        onDismissResult={() => setResult(null)}
        onStart={() => setAutostart(true)}
      />
    );
  }

  return (
    <div className="qz-board">
      <h2 className="qz-title">Quiz de course</h2>
      {body}
      {!data.game && data.sessions.length > 0 && <History sessions={data.sessions} />}
      {!data.game && <Settings settings={data.settings} update={update} />}
    </div>
  );
}

// ── Avant la course ──────────────────────────────────────────────
function Segmented({ label, value, options, onChange }) {
  return (
    <div className="qz-field">
      <span>{label}</span>
      <div className="qz-seg" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Prepare({ data, update, result, onDismissResult, onStart }) {
  const { settings } = data;
  const summary = summaryLine(data);
  const minutes = estimateMinutes(settings);
  const set = (patch) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));

  const start = () => {
    getQuizPlayer().prime(); // dans le toucher : l'iPhone ne joue un son qu'après un geste
    onDismissResult();
    update((d) => (d.game ? d : { ...d, game: newGame(d) }));
    onStart();
  };

  return (
    <>
      {result && (
        <div className="qz-notice" role="status">
          <span>{fr(resultLine(result))}</span>
          <button type="button" onClick={onDismissResult} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>
      )}
      <p className="qz-lead">{fr(summary ?? 'Des questions à l’oreille pendant que tu cours : culture générale et calcul mental.')}</p>
      <Segmented
        label="Questions"
        value={settings.mode}
        options={Object.entries(MODES).map(([v, text]) => [v, text])}
        onChange={(mode) => set({ mode })}
      />
      <Segmented
        label={minutes === null ? 'Nombre · tu t’arrêtes quand tu veux' : `Nombre · environ ${minutes} min`}
        value={settings.count}
        options={COUNTS.map((n) => [n, n === ENDLESS ? 'Illimité' : String(n)])}
        onChange={(count) => set({ count })}
      />
      <div className="qz-actions">
        <button type="button" className="qz-btn primary big" onClick={start}>
          <Play size={18} aria-hidden="true" />
          Démarrer le quiz
        </button>
      </div>
      <p className="qz-hint small">
        {fr(
          'Toute la partie est une seule piste audio : tu peux verrouiller l’écran, elle continue. Quand tu as trouvé, ' +
            'appuie deux fois sur ton écouteur ; trois fois pour réécouter la question.',
        )}
      </p>
    </>
  );
}

function Settings({ settings, update }) {
  const set = (patch) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const toggleTheme = (id) =>
    update((d) => {
      const off = d.settings.off.includes(id) ? d.settings.off.filter((t) => t !== id) : [...d.settings.off, id];
      if (off.length >= THEMES.length) return d; // au moins un thème
      return { ...d, settings: { ...d.settings, off } };
    });

  return (
    <details className="qz-fold">
      <summary>Réglages</summary>
      <Segmented
        label="Temps de réflexion"
        value={settings.pace}
        options={Object.entries(PACES).map(([v, p]) => [v, p.label])}
        onChange={(pace) => set({ pace })}
      />
      <label className="qz-field">
        <span>Niveau de calcul mental (il évolue tout seul selon tes réponses)</span>
        <select value={settings.level} onChange={(e) => set({ level: Number(e.target.value) })}>
          {CALC_LEVELS.map((l, k) => (
            <option key={l.label} value={k + 1}>
              {k + 1} · {l.label}
            </option>
          ))}
        </select>
      </label>
      <div className="qz-field">
        <span>Thèmes de culture générale</span>
        <div className="qz-themes">
          {THEMES.map((t) => (
            <label key={t.id} className="qz-check">
              <input type="checkbox" checked={!settings.off.includes(t.id)} onChange={() => toggleTheme(t.id)} />
              {t.label}
            </label>
          ))}
        </div>
      </div>
    </details>
  );
}

// ── Pendant la course ────────────────────────────────────────────
const samePos = (a, b) => a?.i === b?.i && a?.phase === b?.phase && a?.answered === b?.answered && a?.ended === b?.ended;

// Où en est la piste, réduit à ce que l'écran affiche
function snapshot(player) {
  const pos = player.position();
  if (!pos) return null;
  const c = pos.current;
  return {
    i: c ? c.i : null,
    phase: pos.phase,
    answered: pos.answered ? pos.answered.i : null,
    ended: pos.ended,
    thinkS: c && c.think !== null ? c.answer - c.think : 0,
    thinkElapsedS: c && c.think !== null ? Math.max(0, player.time - c.think) : 0,
  };
}

function GameScreen({ game, update, autostart, onAutostarted }) {
  // idle : à lancer ; building : voix en préparation ; ready : piste prête, un toucher la lance ;
  // playing ; paused ; error
  const [status, setStatus] = useState(() => {
    if (getQuizPlayer().track?.gameAt === game.at) return 'paused';
    return autostart ? 'building' : 'idle';
  });
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [pos, setPos] = useState(() => (getQuizPlayer().track?.gameAt === game.at ? snapshot(getQuizPlayer()) : null));
  const [message, setMessage] = useState(null);
  const [pocket, setPocket] = useState(false);
  const gameRef = useRef(game);
  const aliveRef = useRef(true);
  const ourPauseRef = useRef(false); // la prochaine pause vient de nous (bouton, écouteurs)
  const abortRef = useRef(null);
  const describedRef = useRef(null);
  // Partie illimitée : la tranche suivante, préparée pendant que la piste passe
  // { from, ctrl, settled, track, failed, end, waiting, wake }
  const nextRef = useRef(null);

  useEffect(() => {
    gameRef.current = game;
  });

  const log = (ev, extra = {}) => {
    const p = getQuizPlayer();
    const entry = { ev, at: new Date().toISOString(), t: Math.round(p.time), vis: document.visibilityState, ...extra };
    update((d) => (d.game?.at === game.at ? { ...d, game: withLog(d.game, entry) } : d));
  };

  // L'écran verrouillé affiche la question en cours et le score
  const describe = (i) => {
    const g = gameRef.current;
    const { found } = tallyQuiz(g);
    getQuizPlayer().describe({
      title: i === null ? 'Quiz de course' : g.endless ? `Question ${i + 1}` : `Question ${i + 1} sur ${g.items.length}`,
      artist: `Quiz de course · ${found} bonne${found > 1 ? 's' : ''} réponse${found > 1 ? 's' : ''}`,
    });
  };

  // Marque (ou démarque) la dernière question dont la réponse a été donnée
  const mark = (on, { beep = false } = {}) => {
    const p = getQuizPlayer();
    const i = p.position()?.answered?.i;
    if (i === undefined || i === null) return;
    const g = gameRef.current;
    const value = on ?? !isMarked(g, i);
    update((d) => (d.game?.at === game.at ? { ...d, game: toggleMark(d.game, i, value) } : d));
    if (beep) p.beep(value);
  };

  const finish = () => {
    const p = getQuizPlayer();
    const answered = p.position()?.answered?.i ?? -1;
    ourPauseRef.current = true;
    p.pause();
    update((d) => {
      if (d.game?.at !== game.at) return d;
      const reached = Math.max(d.game.reached, answered + 1);
      if (reached === 0) return { ...d, game: null }; // rien d'entendu : rien à noter
      return { ...d, game: { ...d.game, reached, finished: true } };
    });
  };

  // Partie illimitée : tire les questions jusqu'à to s'il en manque ; renvoie la partie à jour
  // (update applique tout de suite la modification, voir useLocalStorage)
  const ensureItems = (to) => {
    let g = gameRef.current;
    if (!g.endless || g.items.length >= to) return g;
    update((d) => {
      if (d.game?.at !== game.at) return d;
      g = extendGame(d, d.game, to - d.game.items.length);
      return { ...d, game: g };
    });
    gameRef.current = g;
    return g;
  };

  const dropNext = () => {
    const next = nextRef.current;
    nextRef.current = null;
    if (!next) return;
    next.ctrl?.abort();
    next.wake?.();
    if (next.track) URL.revokeObjectURL(next.track.url);
  };

  // Partie illimitée : prépare la tranche qui commence à la question from, avec de nouveaux
  // essais espacés ; next.settled se résout quand c'est prêt ou abandonné
  const prepareNext = (from) => {
    dropNext();
    if (!gameRef.current.endless || !aliveRef.current) return;
    if (from >= ENDLESS_MAX) {
      nextRef.current = { from, end: true };
      return;
    }
    const g = ensureItems(segmentEnd(gameRef.current, from, { first: false }));
    if (g.items.length <= from) {
      nextRef.current = { from, end: true }; // plus rien à tirer
      return;
    }
    const ctrl = new AbortController();
    const next = { from, ctrl, settled: null, track: null, failed: false, end: false, waiting: false, wake: null };
    nextRef.current = next;
    const gone = () => ctrl.signal.aborted || nextRef.current !== next;
    // Attente entre deux essais, écourtée si la piste est déjà au bout
    const rest = () =>
      new Promise((resolve) => {
        if (next.waiting) return resolve();
        const t = setTimeout(resolve, NEXT_RETRY_MS);
        next.wake = () => {
          clearTimeout(t);
          resolve();
        };
      });
    next.settled = (async () => {
      for (let tries = 1; ; tries++) {
        try {
          const track = await buildTrack(g, from, {
            to: segmentEnd(g, from, { first: false }),
            opening: 'none',
            signal: ctrl.signal,
            onProgress: (done, total) => next.waiting && aliveRef.current && setProgress({ done, total }),
          });
          if (gone()) URL.revokeObjectURL(track.url);
          else next.track = track;
          return;
        } catch (e) {
          if (gone()) return;
          if (tries >= NEXT_TRIES) {
            next.failed = true;
            log('next-error', { from, msg: String(e?.userMessage ?? e?.message ?? e).slice(0, 160) });
            return;
          }
        }
        await rest();
        next.wake = null;
        if (gone()) return;
      }
    })();
  };

  // La piste est au bout mais la suite n'est pas prête : on l'attend (essais sans délai)
  const awaitNext = (next) => {
    next.waiting = true;
    next.wake?.();
    setStatus('building');
    setProgress({ done: 0, total: 0 });
    next.settled.then(() => {
      if (nextRef.current !== next) return;
      if (next.track) chain(next);
      else stall();
    });
  };

  // Fin d'une tranche : la suivante prend le relais sur le même lecteur
  const chain = (next) => {
    const p = getQuizPlayer();
    nextRef.current = null;
    ourPauseRef.current = true;
    p.load(next.track);
    p.play().then(
      () => {
        ourPauseRef.current = false;
        log('next', { from: next.track.from });
        prepareNext(next.track.to);
      },
      () => {
        // Lecture refusée sans toucher : « Lancer », ou lecture depuis les écouteurs
        ourPauseRef.current = false;
        if (aliveRef.current) setStatus('ready');
        log('next-blocked', { from: next.track.from });
        prepareNext(next.track.to);
      },
    );
  };

  // La suite n'est pas prête : Reprendre la refera
  const stall = () => {
    getQuizPlayer().unload();
    dropNext();
    setPocket(false);
    releaseScreen();
    setStatus('error');
    setMessage(fr('La suite du quiz n’a pas pu être préparée. Touche Reprendre pour continuer.'));
    log('stall');
  };

  // Prépare la piste à partir de la question from (une tranche en illimitée), puis la lance
  const prepareAndPlay = async (from) => {
    abortRef.current?.abort();
    dropNext();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const g = ensureItems(segmentEnd(gameRef.current, from));
      if (from >= g.items.length) {
        // Partie illimitée arrivée au bout de ce qu'on peut tirer
        update((d) => (d.game?.at === game.at ? { ...d, game: { ...d.game, reached: d.game.items.length, finished: true } } : d));
        return;
      }
      const track = await buildTrack(g, from, {
        to: segmentEnd(g, from),
        signal: ctrl.signal,
        onProgress: (done, total) => aliveRef.current && setProgress({ done, total }),
      });
      if (!aliveRef.current || ctrl.signal.aborted) {
        URL.revokeObjectURL(track.url);
        return;
      }
      const p = getQuizPlayer();
      ourPauseRef.current = true; // changer de piste peut signaler une pause : ce n'est pas un arrêt
      p.load(track);
      setPos(snapshot(p));
      describe(null);
      prepareNext(track.to);
      try {
        await p.play();
        log('start', { from, kb: Math.round(track.bytes / 1024), s: Math.round(track.seconds) });
      } catch {
        if (aliveRef.current) setStatus('ready'); // le navigateur attend un toucher
      }
      ourPauseRef.current = false;
    } catch (e) {
      if (ctrl.signal.aborted || !aliveRef.current) return;
      setStatus('error');
      setMessage(fr(errorText(e)));
      log('error', { msg: String(e?.userMessage ?? e?.message ?? e).slice(0, 160) });
    }
  };

  const play = () => {
    const p = getQuizPlayer();
    p.prime(); // dans le toucher (iPhone)
    setMessage(null);
    if (p.track?.gameAt === game.at && !p.audio.ended) {
      p.play().then(
        () => log('resume'),
        () => setStatus('ready'),
      );
      return;
    }
    setStatus('building');
    setProgress({ done: 0, total: 0 });
    prepareAndPlay(gameRef.current.reached);
  };

  const pause = () => {
    ourPauseRef.current = true;
    getQuizPlayer().pause();
  };

  // Lecteur : événements de la piste, boutons des écouteurs et de l'écran verrouillé
  useEffect(() => {
    aliveRef.current = true;
    const p = getQuizPlayer();
    const a = p.audio;
    const mine = () => p.track?.gameAt === game.at;

    const onTime = () => {
      if (!mine()) return;
      const snap = snapshot(p);
      setPos((prev) => (samePos(prev, snap) ? prev : snap));
      if (snap && snap.i !== describedRef.current) {
        describedRef.current = snap.i;
        describe(snap.i);
      }
      // Réponses entendues : gardées pour la correction, même si la page se ferme
      const heard = snap?.answered === null || snap?.answered === undefined ? 0 : snap.answered + 1;
      if (heard > gameRef.current.reached) {
        update((d) => (d.game?.at === game.at && d.game.reached < heard ? { ...d, game: { ...d.game, reached: heard } } : d));
      }
    };
    const onPlaying = () => {
      if (!mine()) return;
      setStatus('playing');
      setMessage(null);
    };
    const onPause = () => {
      if (!mine() || a.ended) return;
      setStatus('paused');
      if (!ourPauseRef.current) {
        // Arrêt venu d'ailleurs (appel, autre appli, écran verrouillé qui coupe le son…)
        setPocket(false);
        releaseScreen();
        setMessage(fr('La lecture s’est arrêtée. Touche Reprendre ; si ça recommence écran verrouillé, utilise l’écran de poche.'));
        log('auto-pause');
      }
      ourPauseRef.current = false;
    };
    const onEnded = () => {
      if (!mine()) return;
      const next = nextRef.current;
      if (gameRef.current.endless && next && !next.end && next.from === p.track.to) {
        if (next.track) chain(next);
        else if (next.failed) stall();
        else awaitNext(next);
        return;
      }
      log('end');
      setPocket(false);
      releaseScreen();
      update((d) =>
        d.game?.at === game.at ? { ...d, game: { ...d.game, reached: d.game.items.length, finished: true } } : d,
      );
    };
    const onError = () => {
      if (!mine()) return;
      setStatus('error');
      setMessage('La piste n’a pas pu être lue. Touche Reprendre pour la préparer à nouveau.');
      log('media-error', { code: a.error?.code ?? null });
      p.unload();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && mine()) setPos(snapshot(p));
    };

    a.addEventListener('timeupdate', onTime);
    a.addEventListener('playing', onPlaying);
    a.addEventListener('pause', onPause);
    a.addEventListener('ended', onEnded);
    a.addEventListener('error', onError);
    document.addEventListener('visibilitychange', onVisible);
    p.bindControls({
      onPlay: () => {
        p.play().catch(() => {});
      },
      onPause: () => {
        ourPauseRef.current = true;
        p.pause();
      },
      onMark: () => mark(true, { beep: true }),
      onReplay: () => p.replay(),
    });

    return () => {
      aliveRef.current = false;
      abortRef.current?.abort();
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('playing', onPlaying);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('ended', onEnded);
      a.removeEventListener('error', onError);
      document.removeEventListener('visibilitychange', onVisible);
      dropNext();
      releaseScreen();
      // Onglet quitté en pleine partie : pause, la piste reste prête pour reprendre
      if (mine() && !a.paused) {
        ourPauseRef.current = true;
        p.pause();
      }
      p.release();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Partie tout juste lancée : préparation immédiate. Le nettoyage l'abandonne ; un nouveau
  // montage (StrictMode en développement) la relance, les phrases déjà là sont gardées.
  useEffect(() => {
    if (!autostart) return undefined;
    onAutostarted();
    prepareAndPlay(game.reached);
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toPocket = () => {
    keepScreenOn();
    setPocket(true);
  };
  const leavePocket = () => {
    releaseScreen();
    setPocket(false);
  };

  const total = game.items.length;
  const endless = Boolean(game.endless);
  const current = pos?.i ?? null;
  const view = current !== null ? itemView(game.items[current], game.pace) : null;
  const answered = pos?.answered ?? null;
  const answeredOn = answered !== null && isMarked(game, answered);
  const { found } = tallyQuiz(game);
  const heard = game.reached;
  const active = status === 'playing' || status === 'paused';

  let stage;
  if (status === 'building') {
    const pct = progress.total ? Math.round((100 * progress.done) / progress.total) : 0;
    stage = (
      <>
        <p className="qz-phase small">Préparation de la voix…</p>
        <div className="qz-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <span className="static" style={{ width: `${pct}%` }} />
        </div>
        <p className="qz-sub">{progress.total ? `${progress.done} phrases sur ${progress.total}` : 'Un instant…'}</p>
      </>
    );
  } else if (view && active) {
    stage = (
      <>
        <p className="qz-round">{endless ? `Question ${current + 1}` : `Question ${current + 1} sur ${total}`}</p>
        <p className="qz-theme">
          {view.label}
          {view.recall ? ' · rattrapage' : ''}
        </p>
        <p className={`qz-question${pos.phase === 'answer' ? ' dim' : ''}`}>{fr(view.q)}</p>
        {pos.phase === 'think' && (
          <div className="qz-progress">
            <span
              key={`${current}-${status}`}
              className={status === 'paused' ? 'held' : ''}
              style={{ animationDuration: `${pos.thinkS}s`, animationDelay: `-${pos.thinkElapsedS}s` }}
            />
          </div>
        )}
        {pos.phase === 'answer' && <p className="qz-answer">{fr(view.a)}</p>}
      </>
    );
  } else {
    stage = (
      <>
        <p className="qz-round">
          {endless
            ? heard
              ? `Question ${heard + 1}`
              : 'Quiz sans fin'
            : heard
              ? `Question ${Math.min(heard + 1, total)} sur ${total}`
              : `${total} questions`}
        </p>
        <p className="qz-phase">
          {status === 'playing'
            ? pos?.ended
              ? 'Fin du quiz !'
              : 'C’est parti !'
            : status === 'ready'
              ? 'Prêt'
              : heard
                ? 'En pause'
                : 'Prêt à partir'}
        </p>
      </>
    );
  }

  return (
    <>
      <div className={`qz-stage ${status} ${pos?.phase ?? ''}`} aria-live="polite">
        {stage}
      </div>

      {active && (
        <button
          type="button"
          className={`qz-found${answeredOn ? ' on' : ''}`}
          aria-pressed={answeredOn}
          disabled={answered === null}
          onClick={() => mark(null)}
        >
          <Check size={28} aria-hidden="true" />
          <span>
            {answeredOn ? 'Trouvé !' : 'Trouvé'}
            {answered !== null && <small>question {answered + 1}</small>}
          </span>
        </button>
      )}

      <p className="qz-score">{heard ? scoreLine({ found, asked: heard }) : 'Aucune réponse donnée pour l’instant.'}</p>

      <div className="qz-actions">
        {status === 'playing' ? (
          <button type="button" className="qz-btn" onClick={pause}>
            <Pause size={16} aria-hidden="true" />
            Pause
          </button>
        ) : (
          <button type="button" className="qz-btn primary" onClick={play} disabled={status === 'building'}>
            <Play size={16} aria-hidden="true" />
            {status === 'ready' ? 'Lancer' : heard || status === 'paused' ? 'Reprendre' : 'Démarrer'}
          </button>
        )}
        {active && (
          <button type="button" className="qz-btn" onClick={() => getQuizPlayer().replay()}>
            <RotateCcw size={16} aria-hidden="true" />
            Réécouter
          </button>
        )}
        {status === 'playing' && (
          <button type="button" className="qz-btn" onClick={toPocket}>
            <Moon size={16} aria-hidden="true" />
            Écran de poche
          </button>
        )}
        <button type="button" className="qz-btn" onClick={finish}>
          Terminer
        </button>
      </div>
      {message && <p className="qz-msg error">{message}</p>}
      {active && (
        <p className="qz-hint small">
          {fr('Écouteurs : deux appuis = trouvé, trois appuis = réécouter la question. Tu peux verrouiller l’écran.')}
        </p>
      )}
      {pocket && status === 'playing' && <PocketScreen hint={POCKET_HINT} onExit={leavePocket} />}
    </>
  );
}

// ── Au retour : corriger et enregistrer ──────────────────────────
function Review({ game, update, onSaved }) {
  const tally = tallyQuiz(game);
  const heard = game.items.slice(0, game.reached);

  useEffect(() => {
    // Partie terminée : la piste n'a plus d'usage
    getQuizPlayer().unload();
  }, []);

  const toggle = (i) => update((d) => (d.game ? { ...d, game: toggleMark(d.game, i) } : d));

  const save = () => {
    let saved = null;
    update((d) => {
      const out = finishQuiz(d);
      saved = out.result;
      return out.data;
    });
    onSaved(saved);
  };

  return (
    <>
      <p className="qz-lead">{scoreLine(tally)}</p>
      <p className="qz-hint">{fr('Corrige si besoin : touche ✓ pour les réponses que tu avais trouvées, puis enregistre.')}</p>
      <ol className="qz-list">
        {heard.map((item, i) => {
          const v = itemView(item, game.pace);
          if (!v) return null;
          const on = isMarked(game, i);
          return (
            <li key={i} className={`qz-item${on ? ' found' : ''}`}>
              <span className="qz-num">{i + 1}</span>
              <span className="qz-item-text">
                <span className="qz-item-q">
                  {v.recall ? 'Rattrapage · ' : ''}
                  {fr(v.q)}
                </span>
                <strong>{fr(v.a)}</strong>
              </span>
              <button
                type="button"
                className="qz-mark"
                aria-pressed={on}
                aria-label={`Trouvé : question ${i + 1}`}
                onClick={() => toggle(i)}
              >
                <Check size={18} />
              </button>
            </li>
          );
        })}
      </ol>
      <div className="qz-actions">
        <button type="button" className="qz-btn primary" onClick={save}>
          Enregistrer
        </button>
        <button type="button" className="qz-link" onClick={() => update((d) => ({ ...d, game: null }))}>
          Ne pas enregistrer
        </button>
      </div>
    </>
  );
}

// ── Historique ───────────────────────────────────────────────────
function itemLine(it) {
  if (it.id) {
    const q = BANK_BY_ID.get(it.id);
    return q ? `${q.q} → ${q.a}` : null;
  }
  return `${it.q} = ${showNumber(it.a)}`;
}

function History({ sessions }) {
  return (
    <details className="qz-fold">
      <summary>Parties précédentes ({sessions.length})</summary>
      <ul className="qz-history">
        {sessions.map((s) => (
          <li key={s.id ?? s.at}>
            <details>
              <summary>
                <span>
                  {dateLabel(s.at)} · {MODES[s.mode] ?? ''}
                  {s.endless ? ' · sans fin' : ''}
                  {s.calcAsked ? ` · niveau ${s.level}` : ''}
                </span>
                <strong>
                  {s.found}/{s.asked}
                </strong>
              </summary>
              <ul className="qz-history-items">
                {(s.items ?? []).map((it, k) => {
                  const line = itemLine(it);
                  if (!line) return null;
                  return (
                    <li key={k} className={it.ok ? 'found' : 'missed'}>
                      {it.ok ? <Check size={14} aria-label="Trouvé" /> : <X size={14} aria-label="Raté" />}
                      <span>{fr(line)}</span>
                    </li>
                  );
                })}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}
