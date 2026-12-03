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
import { TabIcon } from './components/Icons';
import './App.css';

// Chargé à la première ouverture : KaTeX, Markdown et le contenu ne pèsent pas sur le planner
const MathsBoard = lazy(() => import('./components/Maths/MathsBoard'));
const SwimBoard = lazy(() => import('./components/Swim/SwimBoard'));
const CardsBoard = lazy(() => import('./components/Cards/CardsBoard'));

// bar : visible dans la barre du haut sur ordinateur ; primary : dans la barre du bas sur
// téléphone (4 places). Tous les autres onglets passent dans le menu « Plus ».
const TABS = [
  { id: 'today', label: 'Aujourd’hui', bar: true, primary: true },
  { id: 'week', label: 'Semaine', bar: true, primary: true },
  { id: 'swim', label: 'Natation', bar: true, primary: true },
  { id: 'maths', label: 'Maths', bar: true },
  { id: 'cards', label: 'Wikichasse', bar: true, primary: true },
  { id: 'ideas', label: 'Idées', bar: true },
  { id: 'quests', label: 'Quêtes' },
  { id: 'journal', label: 'Carnet' },
  { id: 'meals', label: 'Repas' },
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'vinted', label: 'Vinted' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('today');
  const [weekOffset, setWeekOffset] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (navigator.storage?.persist) {
      navigator.storage.persist();
    }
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
        {activeTab === 'today' && <TodayBoard />}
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
        {activeTab === 'swim' && (
          <Suspense fallback={<p className="tab-loading">Chargement…</p>}>
            <SwimBoard />
          </Suspense>
        )}
        {activeTab === 'cards' && (
          <Suspense fallback={<p className="tab-loading">Chargement…</p>}>
            <CardsBoard />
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
