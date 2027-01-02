import { useState, useEffect, lazy, Suspense } from 'react';
import { ChevronDown, Ellipsis } from 'lucide-react';
import WeekPlanner from './components/WeekPlanner/WeekPlanner';
import MealPlanner from './components/MealPlanner/MealPlanner';
import NutritionGoal from './components/Nutrition/NutritionGoal';
import IdeasList from './components/Ideas/IdeasList';
import VintedWorkshop from './components/Vinted/VintedWorkshop';
import QuestsBoard from './components/Quests/QuestsBoard';
import JournalBoard from './components/Journal/JournalBoard';
import TodayBoard from './components/Today/TodayBoard';
import StravaSync from './components/Sport/StravaSync';
import { readStravaReturn } from './data/stravaReturn';
import { TabIcon } from './components/Icons';
import './App.css';

// Chargé à la première ouverture : KaTeX, Markdown et le contenu ne pèsent pas sur le planner
const MathsBoard = lazy(() => import('./components/Maths/MathsBoard'));
const SportBoard = lazy(() => import('./components/Sport/SportBoard'));
const BlindTestBoard = lazy(() => import('./components/BlindTest/BlindTestBoard'));
const QuizBoard = lazy(() => import('./components/Quiz/QuizBoard'));

// bar : visible dans la barre du haut sur ordinateur ; primary : dans la barre du bas sur
// téléphone (4 places). Tous les autres onglets passent dans le menu « Plus ».
// Pacte et Wikichasse ont été retirés des menus le 2026-12-12 (Ugo n'y va plus). Leur code
// (components/Pacte, components/Cards) et leurs données Firestore sont gardés : pour les
// remettre, rajouter l'onglet ici et son affichage plus bas.
const TABS = [
  { id: 'today', label: 'Aujourd’hui', bar: true, primary: true },
  { id: 'week', label: 'Semaine', bar: true, primary: true },
  // Tout le sport de la saison 2027 (2026-12-29) : il remplace les onglets Natation et Renfo,
  // retirés des menus. Leur code (components/Swim, components/Renfo) est gardé. Dans la barre
  // du haut sur ordinateur depuis le 2027-01-02.
  { id: 'sport', label: 'Sport', bar: true, primary: true },
  // Rangés dans « Plus » sur ordinateur (tri du 2026-12-03)
  // Blind test Spotify à écouter en courant (2026-12-22)
  { id: 'blindtest', label: 'Blind test' },
  // Quiz à l'oreille en courant : culture générale et calcul mental (2026-12-23)
  { id: 'quiz', label: 'Quiz' },
  { id: 'maths', label: 'Maths' },
  { id: 'ideas', label: 'Idées' },
  { id: 'quests', label: 'Quêtes' },
  { id: 'journal', label: 'Carnet' },
  { id: 'meals', label: 'Repas' },
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'vinted', label: 'Vinted' },
];

// Onglet demandé par l'adresse (?tab=sport), par exemple en touchant une notification
const tabFromUrl = (url) => {
  try {
    const id = new URL(url, window.location.origin).searchParams.get('tab');
    return TABS.some((t) => t.id === id) ? id : null;
  } catch {
    return null;
  }
};

export default function App() {
  // Retour de Strava (code dans l'adresse) : l'onglet Sport, où le branchement s'affiche
  const [activeTab, setActiveTab] = useState(
    () => tabFromUrl(window.location.href) ?? (readStravaReturn(window.location.search) ? 'sport' : 'today'),
  );
  const [weekOffset, setWeekOffset] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (navigator.storage?.persist) {
      navigator.storage.persist();
    }
  }, []);

  // ?tab= lu au démarrage, puis retiré de l'adresse ; une notification touchée alors que
  // l'appli est déjà ouverte arrive par un message du service worker
  useEffect(() => {
    if (window.location.search.includes('tab=')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    const onMessage = (e) => {
      const id = e.data?.type === 'open-url' ? tabFromUrl(e.data.url) : null;
      if (!id) return;
      setMoreOpen(false);
      window.scrollTo({ top: 0 });
      setActiveTab(id);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  // Changer d'onglet ramène en haut de page, comme dans une appli native
  const openTab = (id) => {
    setMoreOpen(false);
    if (id !== activeTab) window.scrollTo({ top: 0 });
    setActiveTab(id);
  };

  const active = TABS.find((t) => t.id === activeTab);
  const activeIsSecondary = !active?.primary;
  const activeInDeskMenu = !active?.bar;

  return (
    <div className="app">
      <StravaSync />
      <header className="app-header">
        <h1 className="app-title">Mon Planner</h1>
        <nav className="tab-nav" aria-label="Sections">
          {TABS.filter((t) => t.bar).map((tab) => (
            <button
              key={tab.id}
              className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => openTab(tab.id)}
              aria-current={activeTab === tab.id ? 'page' : undefined}
            >
              <TabIcon id={tab.id} className="tab-icon" />
              <span className="tab-label">{tab.label}</span>
            </button>
          ))}
          <div className="tab-more">
            <button
              className={`tab-btn ${activeInDeskMenu ? 'active' : ''}`}
              onClick={() => setMoreOpen((o) => !o)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
            >
              {activeInDeskMenu ? (
                <TabIcon id={activeTab} className="tab-icon" />
              ) : (
                <Ellipsis size={16} className="tab-icon" aria-hidden="true" />
              )}
              <span className="tab-label">{activeInDeskMenu ? active.label : 'Plus'}</span>
              <ChevronDown size={14} className="tab-icon" aria-hidden="true" />
            </button>
            {moreOpen && (
              <>
                <div className="tab-more-backdrop" onClick={() => setMoreOpen(false)} />
                <div className="tab-more-menu" role="menu" aria-label="Autres sections">
                  {TABS.filter((t) => !t.bar).map((tab) => (
                    <button
                      key={tab.id}
                      role="menuitem"
                      className={`tab-more-item${activeTab === tab.id ? ' active' : ''}`}
                      onClick={() => openTab(tab.id)}
                    >
                      <TabIcon id={tab.id} size={16} />
                      {tab.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </nav>
      </header>

      <main className="app-main">
        {activeTab === 'today' && <TodayBoard onOpenTab={openTab} />}
        {activeTab === 'week' && (
          <WeekPlanner weekOffset={weekOffset} setWeekOffset={setWeekOffset} />
        )}
        {activeTab === 'meals' && (
          <MealPlanner weekOffset={weekOffset} setWeekOffset={setWeekOffset} />
        )}
        {activeTab === 'nutrition' && <NutritionGoal />}
        {activeTab === 'ideas' && <IdeasList />}
        {activeTab === 'vinted' && <VintedWorkshop />}
        {activeTab === 'quests' && <QuestsBoard />}
        {activeTab === 'journal' && <JournalBoard />}
        {activeTab === 'maths' && (
          <Suspense fallback={<p className="tab-loading">Chargement…</p>}>
            <MathsBoard />
          </Suspense>
        )}
        {activeTab === 'sport' && (
          <Suspense fallback={<p className="tab-loading">Chargement…</p>}>
            <SportBoard />
          </Suspense>
        )}
        {activeTab === 'blindtest' && (
          <Suspense fallback={<p className="tab-loading">Chargement…</p>}>
            <BlindTestBoard />
          </Suspense>
        )}
        {activeTab === 'quiz' && (
          <Suspense fallback={<p className="tab-loading">Chargement…</p>}>
            <QuizBoard />
          </Suspense>
        )}
      </main>

      {/* ── Téléphone : barre d'onglets en bas, à portée de pouce ── */}
      {moreOpen && (
        <>
          <div className="more-backdrop" onClick={() => setMoreOpen(false)} />
          <div className="more-sheet" role="menu" aria-label="Autres sections">
            {TABS.filter((t) => !t.primary).map((tab) => (
              <button
                key={tab.id}
                role="menuitem"
                className={`more-item${activeTab === tab.id ? ' active' : ''}`}
                onClick={() => openTab(tab.id)}
              >
                <TabIcon id={tab.id} size={20} />
                {tab.label}
              </button>
            ))}
          </div>
        </>
      )}
      <nav className="bottom-nav" aria-label="Sections">
        {TABS.filter((t) => t.primary).map((tab) => (
          <button
            key={tab.id}
            className={`bottom-nav-btn${activeTab === tab.id ? ' active' : ''}`}
            onClick={() => openTab(tab.id)}
            aria-current={activeTab === tab.id ? 'page' : undefined}
          >
            <TabIcon id={tab.id} size={22} />
            <span>{tab.label}</span>
          </button>
        ))}
        <button
          className={`bottom-nav-btn${activeIsSecondary ? ' active' : ''}`}
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          aria-haspopup="menu"
        >
          <Ellipsis size={22} aria-hidden="true" />
          <span>{activeIsSecondary ? active.label : 'Plus'}</span>
        </button>
      </nav>
    </div>
  );
}
