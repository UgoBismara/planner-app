import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Heart, Moon, Pause, Play, X } from 'lucide-react';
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
  spokenAnswer,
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
  canLike,
  createLoginRequest,
  describeError,
  fetchPool,
  findDevice,
  getMe,
  getMyPlaylists,
  likedStatus,
  listDevices,
  logout,
  openLogin,
  readAuth,
  pausePlayback,
  readPendingLogin,
  redirectUri,
  setLiked as saveLike,
  watchLoginRelay,
} from '../../data/spotify';
import { ACTIVE, liveView } from '../../data/blindConductor';
import { newRunId, reportIncident, reportVoice, requestStop, startRemote, watchLive } from '../../data/blindRemote';
import {
  keepScreenOn,
  preloadSpeech,
  primeVoice,
  releaseScreen,
  say,
  setVoiceEnabled,
  stopVoice,
  voiceEnabled,
} from '../../data/blindVoice';
import { currentEndpoint, pushSupport, subscribePush } from '../../data/pushClient';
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

// Aucun appareil pilotable : ce que Spotify voit sur le compte relié (un iPhone connecté à un
// autre compte Spotify n'y figure pas ; Spotify en pause à l'arrière-plan non plus)
function noDeviceText(devices, me) {
  const account = me?.name ? ` «\u00a0${me.name}\u00a0»` : '';
  const seen = devices.map((d) => `${d.name}${d.is_restricted ? ' (non pilotable)' : ''}`).join(', ');
  return (
    `Spotify ne voit ${seen ? `que ${seen}` : 'aucun appareil'} sur le compte${account}. ` +
    'Sur l’iPhone, ouvre Spotify et lance n’importe quel titre (il n’apparaît que s’il a joué il y a peu), ' +
    'puis reviens ici et réessaie. Vérifie aussi que Spotify sur le téléphone est connecté à ce compte.'
  );
}
const NO_DEVICE =
  'Spotify n’a pas trouvé ton téléphone au moment de jouer. Ouvre Spotify, lance n’importe quel titre, reviens ici et touche Reprendre.';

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

// Onglet « Blind test » : des extraits de 10 à 15 s joués dans Spotify, la réponse après
// chacun (à voix haute si le planner est affiché, en notification sinon), puis le score
// corrigé au retour. Le serveur mène la partie : elle continue écran verrouillé (voir
// data/blindtest.js, data/blindConductor.js et api/blindtest.js).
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
          <summary>Réglages : voix et Spotify</summary>
          <VoicePicker />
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

const VOICE_SAMPLE = { name: 'Alors on danse', artists: ['Stromae'] };

// La voix qui dit les réponses : un fichier son joué par-dessus la musique (blindVoice.js)
function VoicePicker() {
  const [status, setStatus] = useState(null); // loading, speaking, done, failed
  const [on, setOn] = useState(voiceEnabled);

  const listen = () => {
    primeVoice(); // dans le toucher : l'iPhone ne joue un son qu'après un geste
    setStatus('loading');
    say(spokenAnswer(VOICE_SAMPLE, 0), { onStart: () => setStatus('speaking') }).then((ok) =>
      setStatus(ok ? 'done' : 'failed'),
    );
  };

  return (
    <>
      <label className="bt-check">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setVoiceEnabled(e.target.checked);
            setOn(e.target.checked);
          }}
        />
        Dire les réponses à voix haute
      </label>
      <div className="bt-actions">
        <button
          type="button"
          className="bt-btn"
          onClick={listen}
          disabled={status === 'loading' || status === 'speaking'}
        >
          <Play size={16} aria-hidden="true" />
          Écouter la voix
        </button>
      </div>
      {status === 'loading' && <p className="bt-hint small">Chargement de la voix…</p>}
      {status === 'speaking' && <p className="bt-hint small">La voix parle…</p>}
      {status === 'done' && (
        <p className="bt-hint small">
          Rien entendu ? Le mode silencieux de l’iPhone coupe la voix du planner (pas la musique de Spotify) :
          désactive-le, et monte le volume.
        </p>
      )}
      {status === 'failed' && (
        <p className="bt-msg error">La voix n’a pas pu être jouée. Vérifie la connexion, puis réessaie.</p>
      )}
    </>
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
    // Dans le toucher : sur l'iPhone, le planner ne joue un son qu'après un geste
    if (voiceEnabled()) {
      primeVoice();
      say('C’est parti !');
    }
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
      stopVoice();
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
        Ouvre d’abord Spotify sur ton téléphone. Pour courir, touche « Écran de poche » pendant la partie au lieu de
        verrouiller : l’écran devient noir et la voix continue de dire les réponses.
      </p>
      <PushOffer />
    </>
  );
}

// Les réponses écran verrouillé passent par les notifications de cet appareil
function PushOffer() {
  const [state, setState] = useState('checking'); // checking, on, off, busy, failed
  const support = pushSupport();
  useEffect(() => {
    let alive = true;
    currentEndpoint().then((e) => alive && setState(e ? 'on' : 'off'));
    return () => {
      alive = false;
    };
  }, []);
  if (state === 'checking' || state === 'on') return null;
  if (support === 'ios-install') {
    return (
      <p className="bt-hint small">
        Pour recevoir les réponses écran verrouillé, ajoute le planner à l’écran d’accueil (Partager › Sur l’écran
        d’accueil) et lance-le depuis là.
      </p>
    );
  }
  if (support !== 'ok') return <p className="bt-hint small">Ce navigateur ne reçoit pas de notifications : garde le planner affiché.</p>;
  const enable = async () => {
    setState('busy');
    try {
      await subscribePush();
      setState('on');
    } catch {
      setState('failed');
    }
  };
  return (
    <div className="bt-push">
      <p className="bt-hint small">Les notifications sont coupées sur cet appareil : écran verrouillé, tu n’aurais pas la réponse.</p>
      <button type="button" className="bt-btn" onClick={enable} disabled={state === 'busy'}>
        Activer les notifications
      </button>
      {state === 'failed' && (
        <p className="bt-msg error">Notifications refusées. Autorise-les dans les réglages de l’iPhone (Notifications › Planner).</p>
      )}
    </div>
  );
}

// ── Pendant la course ────────────────────────────────────────────
const PAUSED_TEXT = {
  token: 'Partie en pause : la connexion à Spotify a expiré (elle dure une heure). Touche Reprendre.',
  spotify: 'Partie en pause : Spotify a été mis en pause. Touche Reprendre pour continuer.',
  lost: 'La partie s’est interrompue : le serveur du planner ne répond plus. Touche Reprendre.',
  error: 'Spotify ne répond plus. Touche Reprendre.',
  relay: 'La partie s’est interrompue côté serveur. Touche Reprendre.',
  notplaying: 'Spotify ne joue plus sur le téléphone. Ouvre Spotify, lance un titre, puis touche Reprendre.',
};

// Écran noir pour la poche : la page reste affichée, donc la voix continue (écran verrouillé,
// l'iPhone la couperait), et les touchers sont ignorés. Pour sortir, un toucher fait apparaître
// « Sortir » à un endroit tiré au sort : un frottement dans la poche ne tombe presque jamais dessus.
const POCKET_HINT_MS = 4000;
const POCKET_EXIT_MS = 4000;

function PocketScreen({ onExit }) {
  const [hint, setHint] = useState(true);
  const [exitAt, setExitAt] = useState(null); // { x, y } en % de l'écran
  useEffect(() => {
    const t = setTimeout(() => setHint(false), POCKET_HINT_MS);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!exitAt) return undefined;
    const t = setTimeout(() => setExitAt(null), POCKET_EXIT_MS);
    return () => clearTimeout(t);
  }, [exitAt]);

  const reveal = (e) => {
    if (e.target.closest?.('.bt-pocket-exit')) return;
    setHint(false);
    setExitAt({ x: 20 + Math.random() * 60, y: 15 + Math.random() * 70 });
  };

  return createPortal(
    <div className="bt-pocket" onClick={reveal} role="dialog" aria-modal="true" aria-label="Écran de poche">
      {hint && (
        <p className="bt-pocket-hint">
          La voix continue. Pour revenir, touche l’écran, puis « Sortir ».
        </p>
      )}
      {exitAt && (
        <button
          type="button"
          className="bt-pocket-exit"
          style={{ left: `${exitAt.x}%`, top: `${exitAt.y}%` }}
          onClick={onExit}
        >
          Sortir
        </button>
      )}
    </div>,
    document.body,
  );
}

const RELAUNCH_MAX = 3;
const RELAUNCH_WINDOW_MS = 3 * 60_000;

// Le serveur mène la partie (api/blindtest.js) ; cette page la suit dans Firestore, dit la
// réponse quand elle est affichée, et sert de télécommande (Trouvé, Pause, Terminer)
function GameScreen({ game, update, autostart, onAutostarted }) {
  const [phase, setPhase] = useState(autostart ? 'starting' : 'paused'); // starting, listen, answer, paused
  const [step, setStep] = useState({ index: game.played, lengthMs: null, at: null, elapsed: 0 });
  const [message, setMessage] = useState(null); // { kind: 'error' | 'nodevice', text }
  const [device, setDevice] = useState(null);
  const [noPush, setNoPush] = useState(false);
  const [pocket, setPocket] = useState(false);
  const phaseRef = useRef(phase);
  // Relances faites par la page toute seule : extrait de la dernière, et leurs heures
  const relaunchRef = useRef({ played: null, times: [] });
  const pausedRef = useRef(null); // partie du serveur dont la pause a déjà été traitée
  const runRef = useRef(null); // la partie du serveur suivie ici
  const deviceRef = useRef(null); // l'appareil Spotify, pour mettre en pause tout de suite
  const spokenRef = useRef(null); // dernière réponse dite (« runId:numéro »)
  const lastRunRef = useRef(null);
  const playedRef = useRef(game.played);
  const aliveRef = useRef(true);
  const startedRef = useRef(false);

  useEffect(() => {
    playedRef.current = game.played;
  }, [game.played]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const finish = () =>
    update((d) => {
      if (!d.game) return d;
      if (d.game.played === 0) return { ...d, game: null }; // rien d'entendu : rien à noter
      return { ...d, game: { ...d.game, finished: true } };
    });

  // Ce que dit le serveur : avancement, réponse à dire, pause, fin
  const apply = (view) => {
    if (!view || !aliveRef.current) return;
    if (runRef.current && view.runId !== runRef.current) return; // une partie précédente
    runRef.current = view.runId;
    if (view.deviceId) deviceRef.current = view.deviceId;
    if (view.played > playedRef.current) {
      playedRef.current = view.played;
      const { played } = view;
      update((d) =>
        d.game && d.game.at === game.at && d.game.played < played ? { ...d, game: { ...d.game, played } } : d,
      );
    }
    const fresh = Date.now() - view.at < 10_000;
    const visible = document.visibilityState === 'visible';
    if (view.phase === 'starting' || view.phase === 'listen') {
      setPhase(view.phase);
      // La réponse se charge pendant l'extrait, pour partir dès la fin
      const coming = game.tracks[view.index];
      if (view.phase === 'listen' && coming && visible && voiceEnabled()) {
        preloadSpeech(spokenAnswer(coming, view.index)).catch(() => {});
      }
      // Rattrape un extrait déjà commencé (planner rouvert en pleine partie)
      const elapsed = view.lengthMs ? Math.min(view.lengthMs, Math.max(0, Date.now() - view.at)) : 0;
      setStep({ index: view.index, lengthMs: view.lengthMs, at: view.at, elapsed });
      setMessage(null);
    } else if (view.phase === 'answer') {
      setPhase('answer');
      setStep({ index: view.index, lengthMs: null, at: view.at, elapsed: 0 });
      const key = `${view.runId}:${view.index}`;
      const track = game.tracks[view.index];
      if (track && fresh && visible && spokenRef.current !== key) {
        spokenRef.current = key;
        const info = { runId: view.runId, index: view.index, session: navigator.audioSession?.type ?? null, via: 'audio' };
        if (voiceEnabled()) say(spokenAnswer(track, view.index)).then((ok) => reportVoice({ ...info, ok }));
        else reportVoice({ ...info, off: true });
      }
    } else if (view.phase === 'paused') {
      // Une pause ne se traite qu'une fois : le document est relu à chaque écriture (voix,
      // historique), et une relance ne doit pas être reprise pour l'ancienne pause
      if (pausedRef.current === view.runId) return;
      pausedRef.current = view.runId;
      // Partie arrêtée sans qu'on l'ait demandé (Spotify qui hoquette, relais refusé par
      // Vercel, serveur muet, jeton du serveur expiré au bout d'une heure…) alors que le
      // planner est affiché : la page relance elle-même, avec un jeton neuf, à l'extrait
      // suivant. On s'arrête pour de bon si la relance précédente n'a rien joué, ou après
      // 3 relances en 3 minutes (la panne ne passe pas).
      const wasActive = ACTIVE.includes(phaseRef.current);
      const accidental = Boolean(view.reason) && view.reason !== 'stop';
      const tries = relaunchRef.current;
      const stuck = tries.played !== null && view.played <= tries.played;
      const recent = tries.times.filter((t) => Date.now() - t < RELAUNCH_WINDOW_MS);
      const relaunch = accidental && wasActive && visible && !stuck && recent.length < RELAUNCH_MAX;
      if (accidental && wasActive) {
        reportIncident({ runId: view.runId, index: view.index, reason: view.reason, message: view.message, detail: view.detail, visible, relaunch });
      }
      if (relaunch) {
        relaunchRef.current = { played: view.played, times: [...recent, Date.now()] };
        phaseRef.current = 'starting';
        setPhase('starting');
        setMessage(null);
        begin(Math.max(view.played, playedRef.current), { auto: true });
        return;
      }
      // Téléphone dans la poche : la voix prévient, l'écran de poche s'efface pour le message
      if (ACTIVE.includes(phaseRef.current) && view.reason && view.reason !== 'stop' && visible && voiceEnabled()) {
        say('Blind test en pause.');
      }
      setPocket(false);
      releaseScreen();
      phaseRef.current = 'paused';
      setPhase('paused');
      if (view.reason === 'nodevice') {
        setMessage({ kind: 'nodevice', text: view.detail ? `${NO_DEVICE} (Spotify : « ${view.detail} »)` : NO_DEVICE });
      }
      else if (view.reason && view.reason !== 'stop') {
        setMessage({ kind: 'error', text: view.message ?? PAUSED_TEXT[view.reason] ?? PAUSED_TEXT.error });
      }
    } else if (view.phase === 'ended') {
      releaseScreen();
      if (fresh && visible && voiceEnabled()) say('Fin du blind test. Bravo !');
      finish();
    }
  };

  // Suit la partie dans Firestore ; un serveur muet trop longtemps : partie interrompue
  useEffect(() => {
    aliveRef.current = true;
    const stop = watchLive((run) => {
      lastRunRef.current = run;
      apply(liveView(run, game.at, Date.now()));
    });
    const timer = setInterval(() => {
      const view = liveView(lastRunRef.current, game.at, Date.now());
      if (view?.reason === 'lost' && (!runRef.current || view.runId === runRef.current)) apply(view);
    }, 5000);
    return () => {
      aliveRef.current = false;
      stop();
      clearInterval(timer);
      releaseScreen();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lance les extraits à partir de fromIndex sur l'appareil où Spotify est ouvert
  // auto : relance faite par la page toute seule (téléphone peut-être dans la poche)
  const begin = async (fromIndex, { auto = false } = {}) => {
    const warn = () => {
      if (auto && voiceEnabled() && document.visibilityState === 'visible') say('Blind test en pause.');
    };
    try {
      const target = await findDevice();
      if (!aliveRef.current) return;
      if (!target) {
        warn();
        releaseScreen();
        setPhase('paused');
        const [devices, me] = await Promise.all([listDevices().catch(() => []), getMe().catch(() => null)]);
        if (aliveRef.current) setMessage({ kind: 'nodevice', text: noDeviceText(devices, me) });
        return;
      }
      setDevice(target.name);
      deviceRef.current = target.id;
      const runId = newRunId();
      runRef.current = runId;
      const push = await startRemote({ game, from: fromIndex, deviceId: target.id, runId });
      if (aliveRef.current) setNoPush(!push);
    } catch (e) {
      if (!aliveRef.current) return;
      warn();
      releaseScreen();
      setPhase('paused');
      setMessage({ kind: 'error', text: errorText(e) });
    }
  };

  useEffect(() => {
    if (!autostart || startedRef.current) return;
    startedRef.current = true;
    onAutostarted();
    begin(game.played);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toPocket = () => {
    keepScreenOn();
    setPocket(true);
  };

  const resume = () => {
    setPocket(false);
    relaunchRef.current = { played: null, times: [] };
    if (voiceEnabled()) {
      primeVoice(); // dans le toucher (iPhone)
      say(game.played ? 'On reprend.' : 'C’est parti !');
    }
    keepScreenOn();
    setMessage(null);
    setPhase('starting');
    begin(game.played);
  };

  // Le serveur s'arrête au prochain point de contrôle ; la musique, elle, s'arrête tout de suite
  const halt = () => {
    if (runRef.current) requestStop(runRef.current);
    // L'identifiant de l'iPhone a pu changer : sinon, l'appareil qui joue
    pausePlayback(deviceRef.current)
      .catch(() => deviceRef.current && pausePlayback(null))
      .catch(() => {});
    stopVoice();
    releaseScreen();
  };

  const pause = () => {
    halt();
    setPhase('paused');
    setMessage(null);
  };

  const end = () => {
    halt();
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

  const playing = ACTIVE.includes(phase) && phase !== 'starting';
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
              {step.at && step.lengthMs && (
                <span
                  key={step.at}
                  style={{ animationDuration: `${step.lengthMs}ms`, animationDelay: `-${step.elapsed}ms` }}
                />
              )}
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
        {playing && (
          <button type="button" className="bt-btn" onClick={toPocket}>
            <Moon size={16} aria-hidden="true" />
            Écran de poche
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
      {playing && (
        <p className="bt-hint small">
          {noPush
            ? 'Dans la poche, préfère « Écran de poche » au verrouillage : écran verrouillé, la partie continue mais sans les réponses. Tu cocheras tes trouvés à la fin.'
            : 'Dans la poche, préfère « Écran de poche » au verrouillage : écran verrouillé, la réponse arrive seulement en notification. Tu cocheras tes trouvés à la fin.'}
        </p>
      )}
      {pocket && ACTIVE.includes(phase) && <PocketScreen onExit={() => setPocket(false)} />}
    </>
  );
}

// ── Au retour : corriger et enregistrer ──────────────────────────
function Review({ game, sessions, update, onSaved }) {
  const played = playedTracks(game);
  const { heard, found } = tally(game);
  // Titres likés : uri → oui / non (null : pas encore lu)
  const [liked, setLiked] = useState(null);
  const [likeError, setLikeError] = useState(null);
  const [needsAuth, setNeedsAuth] = useState(() => canLike() === false);

  useEffect(() => {
    let alive = true;
    likedStatus(playedTracks(game).map((t) => t.uri)).then(
      (m) => alive && setLiked(m),
      () => alive && setLiked(new Map()),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleLike = async (t) => {
    const next = !liked?.get(t.uri);
    setLikeError(null);
    setLiked((m) => new Map(m ?? []).set(t.uri, next));
    try {
      await saveLike(t.uri, next);
    } catch (e) {
      setLiked((m) => new Map(m ?? []).set(t.uri, !next));
      // 403 : relié avant que le planner demande l'autorisation d'ajouter aux titres likés
      if (e instanceof SpotifyError && e.status === 403) setNeedsAuth(true);
      else setLikeError(errorText(e));
    }
  };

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
      <p className="bt-hint">
        Corrige si besoin : touche ✓ pour les titres que tu avais trouvés
        {needsAuth ? '.' : ', et le cœur pour en ajouter à tes titres likés.'}
      </p>
      {needsAuth && (
        <div className="bt-push">
          <p className="bt-hint small">
            Pour ajouter des titres à tes titres likés, Spotify doit donner une autorisation de plus : relie Spotify à
            nouveau (ta partie est gardée).
          </p>
          <button type="button" className="bt-btn" onClick={logout}>
            Relier Spotify à nouveau
          </button>
        </div>
      )}
      {likeError && <p className="bt-msg error">{likeError}</p>}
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
              <span className="bt-marks">
                {!needsAuth && (
                  <button
                    type="button"
                    className="bt-mark like"
                    aria-pressed={Boolean(liked?.get(t.uri))}
                    aria-label={`Titres likés : ${t.name}`}
                    disabled={liked === null}
                    onClick={() => toggleLike(t)}
                  >
                    <Heart size={18} fill={liked?.get(t.uri) ? 'currentColor' : 'none'} />
                  </button>
                )}
                <button
                  type="button"
                  className="bt-mark found"
                  aria-pressed={on}
                  aria-label={`Trouvé : ${t.name}`}
                  onClick={() => toggle(t.id)}
                >
                  <Check size={18} />
                </button>
              </span>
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
