import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Pause, Play, X } from 'lucide-react';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import {
  BLINDTEST_KEY,
  FOUND,
  MAX_ROUNDS,
  POPULAR,
  bestSession,
  drawTracks,
  emptyBlindtest,
  finishSession,
  isClientId,
  isNewRecord,
  newGame,
  normalizeBlindtest,
  percent,
  playedTracks,
  scoreLine,
  spokenTitle,
  tally,
  withRecent,
  withSession,
} from '../../data/blindtest';
import {
  AUTH_EVENT,
  AUTH_KEY,
  DASHBOARD_URL,
  SpotifyError,
  createLoginRequest,
  describeError,
  fetchPool,
  findDevice,
  getMe,
  getMyPlaylists,
  logout,
  openLogin,
  readAuth,
  readPendingLogin,
  redirectUri,
  watchLoginRelay,
} from '../../data/spotify';
import { createRunner, keepScreenOn, releaseScreen, speak, speechIdle } from '../../data/blindRunner';
import './BlindTestBoard.css';

const LIKED = { type: 'liked' };
const sourceValue = (s) => (s?.type === 'playlist' ? `pl:${s.id}` : s?.type === 'liked' ? 'liked' : 'popular');
const dateLabel = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const userError = (message) => Object.assign(new Error(message), { userMessage: message });
const errorText = (e) => e?.userMessage ?? describeError(e);
// Trop peu de titres : combien Spotify en a annoncé, et combien sont jouables
function tooFewMessage(source, pool) {
  const total = pool.total ?? pool.length;
  if (total >= 5) return `Spotify annonce ${total} titres, mais seulement ${pool.length} jouables : il en faut au moins 5.`;
  const what = source.type === 'liked' ? 'Ce compte Spotify n’a' : 'Cette playlist n’a';
  return `${what} que ${total} titre${total > 1 ? 's' : ''}${source.type === 'liked' ? ` liké${total > 1 ? 's' : ''}` : ''} : il en faut au moins 5.`;
}

const NO_DEVICE =
  'Spotify n’est ouvert sur aucun appareil. Ouvre-le sur ton téléphone, reviens ici et touche Reprendre.';

// Jetons Spotify de cet appareil, relus quand ils changent (ici, dans un autre onglet, ou
// dans la fenêtre de connexion qui partage le stockage)
function useSpotifyAuth() {
  const [auth, setAuth] = useState(readAuth);
  useEffect(() => {
    const sync = () => setAuth(readAuth());
    const onStorage = (e) => {
      if (!e.key || e.key === AUTH_KEY) sync();
    };
    window.addEventListener(AUTH_EVENT, sync);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener(AUTH_EVENT, sync);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return auth;
}

// Onglet « Blind test » : des extraits de 10 à 15 s joués dans Spotify, la réponse annoncée
// à voix haute après chacun, puis le score corrigé au retour (voir data/blindtest.js et
// data/blindRunner.js).
export default function BlindTestBoard() {
  const [raw, setRaw] = useLocalStorage(BLINDTEST_KEY, emptyBlindtest());
  const data = normalizeBlindtest(raw);
  const update = (fn) => setRaw((prev) => fn(normalizeBlindtest(prev)));
  const auth = useSpotifyAuth();
  const connected = Boolean(auth && data.clientId && auth.clientId === data.clientId);
  const [result, setResult] = useState(null);
  // La partie vient d'être lancée ici : elle démarre seule (pas après un rechargement,
  // ni quand un autre appareil en lance une)
  const [autostart, setAutostart] = useState(false);

  let body;
  if (!data.clientId) {
    body = <Setup onSave={(clientId) => update((d) => ({ ...d, clientId }))} />;
  } else if (!connected) {
    body = <Connect clientId={data.clientId} />;
  } else if (data.game?.finished) {
    body = <Review game={data.game} sessions={data.sessions} update={update} onSaved={setResult} />;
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
    <div className="bt-board">
      <h2 className="bt-title">Blind test de course</h2>
      {body}
      {data.sessions.length > 0 && !data.game && <History sessions={data.sessions} />}
      {data.clientId && !data.game && (
        <details className="bt-fold">
          <summary>Réglages Spotify</summary>
          {connected ? <LinkedAccount /> : <p>Spotify n’est pas encore relié sur cet appareil.</p>}
          <div className="bt-actions">
            {connected && (
              <button type="button" className="bt-btn" onClick={logout}>
                Déconnecter Spotify
              </button>
            )}
            <button
              type="button"
              className="bt-btn"
              onClick={() => {
                logout();
                update((d) => ({ ...d, clientId: '' }));
              }}
            >
              Changer de Client ID
            </button>
          </div>
        </details>
      )}
    </div>
  );
}

// Le compte Spotify relié sur cet appareil (pour vérifier que c'est le bon)
function LinkedAccount() {
  const [me, setMe] = useState(null);
  const [failed, setFailed] = useState(null);
  useEffect(() => {
    let alive = true;
    getMe().then(
      (m) => alive && setMe(m),
      (e) => alive && setFailed(errorText(e)),
    );
    return () => {
      alive = false;
    };
  }, []);
  if (failed) return <p>Spotify est relié sur cet appareil. Compte non lu : {failed}</p>;
  if (!me) return <p>Spotify est relié sur cet appareil.</p>;
  return (
    <p>
      Relié au compte Spotify « {me.name} » (identifiant {me.id}) sur cet appareil.
    </p>
  );
}

// ── Première fois : l'appli Spotify d'Ugo ────────────────────────
function Setup({ onSave }) {
  const [value, setValue] = useState('');
  const [copied, setCopied] = useState(false);
  const uri = redirectUri();
  const valid = isClientId(value);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopied(true);
    } catch {
      // presse-papiers refusé : l'adresse reste sélectionnable à la main
    }
  };

  return (
    <>
      <p className="bt-lead">
        Un blind test à écouter en courant : des extraits de ta musique Spotify, puis une voix te donne la réponse.
      </p>
      <p className="bt-hint">Pour relier ton Spotify, crée une fois ta propre appli Spotify (5 minutes) :</p>
      <ol className="bt-steps">
        <li>
          Ouvre{' '}
          <a href={DASHBOARD_URL} target="_blank" rel="noreferrer">
            le tableau de bord Spotify
          </a>
          , connecte-toi et touche « Create app ».
        </li>
        <li>
          Donne-lui un nom et une description (par exemple « Planner » et « Blind test »). Dans « Redirect URIs »,
          ajoute cette adresse :
          <span className="bt-uri">
            <code>{uri}</code>
            <button type="button" className="bt-icon-btn" onClick={copy} aria-label="Copier l’adresse">
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </button>
          </span>
        </li>
        <li>Coche « Web API », accepte les conditions, puis « Save ».</li>
        <li>Copie le « Client ID » de l’appli et colle-le ici :</li>
      </ol>
      <form
        className="bt-client"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave(value.trim());
        }}
      >
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Client ID"
          aria-label="Client ID Spotify"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <button type="submit" className="bt-btn primary" disabled={!valid}>
          Enregistrer
        </button>
      </form>
      {value.trim() && !valid && (
        <p className="bt-msg error">Un Client ID fait 32 caractères, des chiffres et des lettres de a à f.</p>
      )}
    </>
  );
}

// ── Connexion de cet appareil ────────────────────────────────────
function Connect({ clientId }) {
  const [request, setRequest] = useState(null);
  // Numéro de la tentative en cours (null : aucune) ; une tentative laissée en route
  // reprend si l'appli s'est rechargée pendant la connexion
  const [attempt, setAttempt] = useState(() => (readPendingLogin() ? 1 : null));
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    createLoginRequest(clientId).then((r) => alive && setRequest(r));
    return () => {
      alive = false;
    };
  }, [clientId, attempt]);

  useEffect(() => {
    if (attempt === null) return undefined;
    const stop = watchLoginRelay((e) => {
      setAttempt(null);
      if (!e) return;
      setError(
        e instanceof SpotifyError && e.status !== 0
          ? `La connexion a échoué (${e.message}). Relance-la.`
          : errorText(e),
      );
    });
    // Si la fenêtre de connexion partage le stockage de l'appli, elle a fini toute seule
    const timer = setInterval(() => {
      if (readAuth()) window.dispatchEvent(new Event(AUTH_EVENT));
    }, 2000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [attempt]);

  const connect = () => {
    if (!request) return;
    setError(null);
    openLogin(request);
    setAttempt((n) => (n ?? 0) + 1);
  };

  return (
    <>
      <p className="bt-lead">Dernière étape : relie ton compte Spotify sur cet appareil.</p>
      <div className="bt-actions">
        <button type="button" className="bt-btn primary" disabled={!request} onClick={connect}>
          Relier Spotify
        </button>
      </div>
      {attempt !== null && (
        <p className="bt-hint">
          En attente de Spotify… Une fois l’accès accepté, ferme la fenêtre de Spotify pour revenir ici.
        </p>
      )}
      {error && <p className="bt-msg error">{error}</p>}
      {attempt !== null && (
        <p className="bt-hint small">
          Spotify affiche « Invalid redirect URI » ? L’adresse ajoutée dans ton appli Spotify doit être exactement{' '}
          <code>{redirectUri()}</code>.
        </p>
      )}
    </>
  );
}

// ── Avant la course : choisir la musique ─────────────────────────
function Prepare({ data, update, result, onDismissResult, onStart }) {
  const [playlists, setPlaylists] = useState(null); // null : en cours de chargement
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const best = bestSession(data.sessions);
  const source = data.source ?? POPULAR;

  useEffect(() => {
    let alive = true;
    getMyPlaylists().then(
      (list) => alive && setPlaylists(list),
      (e) => {
        if (!alive) return;
        setPlaylists([]);
        setError(errorText(e));
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  const choices = playlists ?? [];
  const sourceMissing = source.type === 'playlist' && playlists && !choices.some((p) => p.id === source.id);

  const pickSource = (value) => {
    const p = choices.find((c) => `pl:${c.id}` === value);
    const fixed = value === 'liked' ? LIKED : POPULAR;
    update((d) => ({ ...d, source: p ? { type: 'playlist', id: p.id, name: p.name } : fixed }));
  };

  const start = async () => {
    // Dans le toucher : sur l'iPhone, la voix ne parle qu'après un geste
    speak('C’est parti !');
    keepScreenOn();
    setBusy(true);
    setError(null);
    onDismissResult();
    try {
      const pool = await fetchPool(sourceMissing ? POPULAR : source);
      if (pool.length < 5) throw userError(tooFewMessage(source, pool));
      const tracks = drawTracks(pool, MAX_ROUNDS, data.recent);
      update((d) => ({ ...d, game: newGame(sourceMissing ? POPULAR : source, tracks) }));
      onStart();
    } catch (e) {
      window.speechSynthesis?.cancel();
      releaseScreen();
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <>
      {result && (
        <div className="bt-notice" role="status">
          <span>
            {scoreLine(result.session)}.{result.record ? ' Nouveau record\u00a0!' : ''}
          </span>
          <button type="button" onClick={onDismissResult} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>
      )}
      <p className="bt-lead">
        {best
          ? `Ton record : ${best.found} sur ${best.heard} (${percent(best)} %).`
          : 'Des extraits de 10 à 15 secondes, puis une voix te donne la réponse.'}
      </p>

      <label className="bt-field">
        <span>Musique</span>
        <select value={sourceMissing ? 'popular' : sourceValue(source)} onChange={(e) => pickSource(e.target.value)} disabled={busy}>
          <option value="popular">Playlists les plus écoutées</option>
          <option value="liked">Titres likés</option>
          {choices.map((p) => (
            <option key={p.id} value={`pl:${p.id}`}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {playlists === null && <p className="bt-hint small">Chargement de tes playlists…</p>}

      <div className="bt-actions">
        <button type="button" className="bt-btn primary big" onClick={start} disabled={busy}>
          <Play size={18} aria-hidden="true" />
          {busy ? 'Préparation…' : 'Démarrer le blind test'}
        </button>
      </div>
      {error && <p className="bt-msg error">{error}</p>}
      <p className="bt-hint small">
        Ouvre d’abord Spotify sur ton téléphone. Pendant la partie, garde le planner affiché : l’écran reste allumé.
      </p>
    </>
  );
}

// ── Pendant la course ────────────────────────────────────────────
function GameScreen({ game, update, autostart, onAutostarted }) {
  const [phase, setPhase] = useState(autostart ? 'starting' : 'paused'); // starting, listen, answer, paused
  const [step, setStep] = useState({ index: game.played, lengthMs: null, startedAt: null });
  const [message, setMessage] = useState(null); // { kind: 'error' | 'nodevice', text }
  const [device, setDevice] = useState(null);
  const runnerRef = useRef(null);
  const aliveRef = useRef(true);
  const startedRef = useRef(false);

  const stopRunner = (opts) => {
    runnerRef.current?.stop(opts);
    runnerRef.current = null;
    releaseScreen();
  };

  const finish = () =>
    update((d) => {
      if (!d.game) return d;
      if (d.game.played === 0) return { ...d, game: null }; // rien d'entendu : rien à noter
      return { ...d, game: { ...d.game, finished: true } };
    });

  // Lance les extraits à partir de fromIndex sur l'appareil où Spotify est ouvert
  const begin = async (fromIndex) => {
    await speechIdle();
    try {
      const target = await findDevice();
      if (!aliveRef.current) return;
      if (!target) {
        releaseScreen();
        setPhase('paused');
        setMessage({ kind: 'nodevice', text: NO_DEVICE });
        return;
      }
      setDevice(target.name);
      const runner = createRunner({
        tracks: game.tracks,
        start: fromIndex,
        deviceId: target.id,
        onChange: (s) => {
          if (!aliveRef.current) return;
          setPhase(s.phase);
          setStep(s);
        },
        onPlayed: (i) =>
          update((d) => (d.game ? { ...d, game: { ...d.game, played: Math.max(d.game.played, i + 1) } } : d)),
        onEnd: () => {
          runnerRef.current = null;
          releaseScreen();
          speak('Fin du blind test. Bravo !');
          finish();
        },
        onError: (e) => {
          runnerRef.current = null;
          releaseScreen();
          if (!aliveRef.current) return;
          setPhase('paused');
          // 404 : le téléphone a quitté Spotify Connect (appli fermée)
          const lost = e instanceof SpotifyError && e.status === 404;
          setMessage(lost ? { kind: 'nodevice', text: NO_DEVICE } : { kind: 'error', text: errorText(e) });
        },
      });
      runnerRef.current = runner;
      runner.start();
    } catch (e) {
      if (!aliveRef.current) return;
      releaseScreen();
      setPhase('paused');
      setMessage({ kind: 'error', text: errorText(e) });
    }
  };

  // Quitter l'onglet arrête la partie (la musique se met en pause)
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      runnerRef.current?.stop();
      runnerRef.current = null;
      releaseScreen();
    };
  }, []);

  useEffect(() => {
    if (!autostart || startedRef.current) return;
    startedRef.current = true;
    onAutostarted();
    begin(game.played);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Écran éteint ou autre appli : sans la page, plus personne ne donne le tempo
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden' || !runnerRef.current) return;
      runnerRef.current.stop({ keepalive: true });
      runnerRef.current = null;
      setPhase('paused');
      setMessage({
        kind: 'error',
        text: 'Partie en pause : l’écran s’est éteint ou tu as quitté le planner. Il doit rester affiché pendant la partie.',
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const resume = () => {
    speak(game.played ? 'On reprend.' : 'C’est parti !'); // dans le toucher (iPhone)
    keepScreenOn();
    setMessage(null);
    setPhase('starting');
    begin(game.played);
  };

  const pause = () => {
    stopRunner();
    setPhase('paused');
    setMessage(null);
  };

  const end = () => {
    stopRunner();
    finish();
  };

  const toggleFound = (id) =>
    update((d) => {
      if (!d.game) return d;
      const results = { ...d.game.results };
      if (results[id] === FOUND) delete results[id];
      else results[id] = FOUND;
      return { ...d, game: { ...d.game, results } };
    });

  const playing = phase === 'listen' || phase === 'answer';
  const index = phase === 'paused' ? game.played : step.index;
  const track = game.tracks[step.index];
  const isFound = Boolean(track && game.results[track.id] === FOUND);
  const { heard, found } = tally(game);

  return (
    <>
      <div className={`bt-stage ${phase}`} aria-live="polite">
        <p className="bt-round">Extrait {Math.min(index + 1, game.tracks.length)}</p>
        {phase === 'starting' && <p className="bt-phase">Connexion à Spotify…</p>}
        {phase === 'listen' && (
          <>
            <p className="bt-phase">Écoute…</p>
            <div className="bt-progress">
              {step.startedAt && <span key={step.startedAt} style={{ animationDuration: `${step.lengthMs}ms` }} />}
            </div>
          </>
        )}
        {phase === 'answer' && track && (
          <p className="bt-answer">
            <strong>{spokenTitle(track.name)}</strong>
            <span>{track.artists.join(', ')}</span>
          </p>
        )}
        {phase === 'paused' && <p className="bt-phase">En pause</p>}
      </div>

      {playing && track && (
        <button
          type="button"
          className={`bt-found${isFound ? ' on' : ''}`}
          aria-pressed={isFound}
          onClick={() => toggleFound(track.id)}
        >
          <Check size={28} aria-hidden="true" />
          {isFound ? 'Trouvé !' : 'Trouvé'}
        </button>
      )}

      <p className="bt-score">
        {heard ? scoreLine({ found, heard }) : 'Aucun extrait joué pour l’instant.'}
        {device ? ` · ${device}` : ''}
      </p>
      <div className="bt-actions">
        {phase === 'paused' ? (
          <button type="button" className="bt-btn primary" onClick={resume}>
            <Play size={16} aria-hidden="true" />
            {game.played ? 'Reprendre' : 'Démarrer'}
          </button>
        ) : (
          <button type="button" className="bt-btn" onClick={pause} disabled={phase === 'starting'}>
            <Pause size={16} aria-hidden="true" />
            Pause
          </button>
        )}
        <button type="button" className="bt-btn" onClick={end}>
          Terminer
        </button>
      </div>
      {message && (
        <p className="bt-msg error">
          {message.text}
          {message.kind === 'nodevice' && (
            <>
              {' '}
              <a href="spotify:">Ouvrir Spotify</a>
            </>
          )}
        </p>
      )}
    </>
  );
}

// ── Au retour : corriger et enregistrer ──────────────────────────
function Review({ game, sessions, update, onSaved }) {
  const played = playedTracks(game);
  const { heard, found } = tally(game);

  const toggle = (id) =>
    update((d) => {
      if (!d.game) return d;
      const results = { ...d.game.results };
      if (results[id] === FOUND) delete results[id];
      else results[id] = FOUND;
      return { ...d, game: { ...d.game, results } };
    });

  const close = (save) => {
    if (save) {
      const session = finishSession(game);
      onSaved({ session, record: isNewRecord(session, sessions) });
    }
    update((d) => {
      if (!d.game) return d;
      const ids = playedTracks(d.game).map((t) => t.id);
      return {
        ...d,
        game: null,
        recent: withRecent(d.recent, ids),
        sessions: save ? withSession(d.sessions, finishSession(d.game)) : d.sessions,
      };
    });
  };

  return (
    <>
      <p className="bt-lead">{scoreLine({ found, heard })}</p>
      <p className="bt-hint">Corrige si besoin : touche les titres que tu avais trouvés.</p>
      <ol className="bt-tracks">
        {played.map((t, i) => {
          const on = game.results[t.id] === FOUND;
          return (
            <li key={t.id} className={`bt-track${on ? ' found' : ''}`}>
              <span className="bt-num">{i + 1}</span>
              {t.image ? (
                <img className="bt-cover" src={t.image} alt="" width="44" height="44" loading="lazy" />
              ) : (
                <span className="bt-cover" />
              )}
              <span className="bt-track-text">
                <strong>{t.name}</strong>
                <span>
                  {t.artists.join(', ')}
                  {t.year ? ` · ${t.year}` : ''}
                </span>
              </span>
              <button
                type="button"
                className="bt-mark found"
                aria-pressed={on}
                aria-label={`Trouvé : ${t.name}`}
                onClick={() => toggle(t.id)}
              >
                <Check size={18} />
              </button>
            </li>
          );
        })}
      </ol>
      <div className="bt-actions">
        <button type="button" className="bt-btn primary" onClick={() => close(true)}>
          Enregistrer
        </button>
        <button type="button" className="bt-link" onClick={() => close(false)}>
          Ne pas enregistrer
        </button>
      </div>
    </>
  );
}

// ── Historique ───────────────────────────────────────────────────
function History({ sessions }) {
  return (
    <details className="bt-fold">
      <summary>Parties précédentes ({sessions.length})</summary>
      <ul className="bt-history">
        {sessions.map((s) => {
          const head = (
            <>
              <span>
                {dateLabel(s.at)} · {s.sourceName}
              </span>
              <strong>
                {s.found}/{s.heard}
              </strong>
            </>
          );
          return (
            <li key={s.at}>
              {s.tracks?.length ? (
                <details>
                  <summary>{head}</summary>
                  <ul className="bt-history-tracks">
                    {s.tracks.map((t) => (
                      <li key={t.id} className={t.result}>
                        {t.result === FOUND ? <Check size={14} aria-label="Trouvé" /> : <X size={14} aria-label="Raté" />}
                        <span>
                          {t.name} · {t.artists.join(', ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <div className="bt-history-row">{head}</div>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
