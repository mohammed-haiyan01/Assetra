import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import EducationalBanner from './components/EducationalBanner';
import DashboardView from './views/DashboardView';
import ExploreAssetsView from './views/ExploreAssetsView';
import RiskAnalysisView from './views/RiskAnalysisView';
import AIAssistantView from './views/AIAssistantView';
import PortfolioSimulatorView from './views/PortfolioSimulatorView';
import ScenarioComparisonView from './views/ScenarioComparisonView';
import LearningView from './views/LearningView';
import SettingsView from './views/SettingsView';
import { api } from './services/api';

const ROUTE_TO_TAB = {
  '/dashboard': 'dashboard',
  '/assets': 'assets',
  '/simulator': 'simulator',
  '/risk': 'risk',
  '/scenarios': 'scenarios',
  '/assistant': 'assistant',
  '/learning': 'learning',
  '/settings': 'settings'
};

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const activeTab = ROUTE_TO_TAB[location.pathname] || 'dashboard';

  const navigateToSection = (tabId) => {
    const targetPath = Object.keys(ROUTE_TO_TAB).find((k) => ROUTE_TO_TAB[k] === tabId) || '/dashboard';
    navigate(targetPath);
  };

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('assetra_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showBanner, setShowBanner] = useState(true);
  const [defaultCurrency, setDefaultCurrency] = useState('INR');

  const [assets, setAssets] = useState([]);
  const [marketOverview, setMarketOverview] = useState(null);
  const [savedSimulations, setSavedSimulations] = useState([]);
  const [currentPortfolio, setCurrentPortfolio] = useState(null);
  const [pendingAssetToAdd, setPendingAssetToAdd] = useState(null);
  const [initialAIPrompt, setInitialAIPrompt] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    try {
      localStorage.setItem('assetra_sidebar_collapsed', String(sidebarCollapsed));
    } catch {
      // ignore storage errors
    }
  }, [sidebarCollapsed]);

  const loadInitialData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [assetsData, marketData, simsData] = await Promise.all([
        api.getAssets(),
        api.getMarketOverview(),
        api.getSimulations()
      ]);

      setAssets(assetsData);
      setMarketOverview(marketData);
      setSavedSimulations(simsData);

      if (simsData && simsData.length > 0) {
        setCurrentPortfolio((prev) => {
          if (prev) {
            const match = simsData.find((s) => s.id === prev.id);
            if (match) return match;
          }
          return simsData[0];
        });
      }
    } catch (err) {
      console.error('Initialization error:', err);
      setError('Could not connect to the Assetra backend service. Please ensure the Python server is running.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  const handleAskAIWithContext = (prompt) => {
    setInitialAIPrompt(prompt);
    navigate('/assistant');
  };

  const handleAddToSimulation = (symbol) => {
    setPendingAssetToAdd(symbol);
    navigate('/simulator');
  };

  const handlePortfolioSaved = (newPortfolio) => {
    setCurrentPortfolio(newPortfolio);
    setSavedSimulations((prev) => [newPortfolio, ...prev.filter((p) => p.id !== newPortfolio.id)]);
  };

  const handleSelectPortfolio = (portfolio) => {
    setCurrentPortfolio(portfolio);
  };

  const handleDeletePortfolio = async (id) => {
    try {
      await api.deleteSimulation(id);
      setSavedSimulations((prev) => {
        const next = prev.filter((p) => p.id !== id);
        if (currentPortfolio?.id === id && next.length > 0) {
          setCurrentPortfolio(next[0]);
        }
        return next;
      });
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-navy-950 font-sans antialiased text-slate-100">
      {/* Collapsible Sticky Desktop + Mobile (<768px) Slide-Out Sidebar */}
      <Sidebar
        isCollapsed={sidebarCollapsed}
        setIsCollapsed={setSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
      />

      {/* Main Content Area (resizes dynamically alongside sidebar) */}
      <div className="flex-1 flex flex-col min-w-0">
        {showBanner && <EducationalBanner />}

        <Header
          activeTab={activeTab}
          currentPortfolio={currentPortfolio}
          marketOverview={marketOverview}
          onRefresh={loadInitialData}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenAI={() => {
            setInitialAIPrompt('');
            navigate('/assistant');
          }}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            {loading ? (
              <div className="h-96 flex flex-col items-center justify-center gap-3">
                <div className="w-9 h-9 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
                <p className="text-xs font-mono text-slate-400">Loading Assetra Multi-Asset Quantitative Engine...</p>
              </div>
            ) : error ? (
              <div className="p-6 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-center space-y-3">
                <p className="text-sm font-semibold text-rose-300">{error}</p>
                <button
                  onClick={loadInitialData}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium"
                >
                  Retry Connection
                </button>
              </div>
            ) : (
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route
                  path="/dashboard"
                  element={
                    <DashboardView
                      portfolio={currentPortfolio}
                      marketOverview={marketOverview}
                      savedSimulations={savedSimulations}
                      onNavigate={navigateToSection}
                      onSelectPortfolio={(sim) => {
                        handleSelectPortfolio(sim);
                        navigate('/simulator');
                      }}
                      onAskAI={handleAskAIWithContext}
                    />
                  }
                />
                <Route
                  path="/assets"
                  element={
                    <ExploreAssetsView
                      assets={assets}
                      onAddToSimulation={handleAddToSimulation}
                      onAskAI={handleAskAIWithContext}
                    />
                  }
                />
                <Route
                  path="/simulator"
                  element={
                    <PortfolioSimulatorView
                      allAssets={assets}
                      currentPortfolio={currentPortfolio}
                      savedSimulations={savedSimulations}
                      pendingAssetToAdd={pendingAssetToAdd}
                      onClearPendingAsset={() => setPendingAssetToAdd(null)}
                      onSavePortfolio={handlePortfolioSaved}
                      onSelectPortfolio={handleSelectPortfolio}
                      onDeletePortfolio={handleDeletePortfolio}
                      onAskAI={handleAskAIWithContext}
                      defaultCurrency={defaultCurrency}
                    />
                  }
                />
                <Route
                  path="/risk"
                  element={
                    <RiskAnalysisView
                      currentPortfolio={currentPortfolio}
                      savedSimulations={savedSimulations}
                      onSelectPortfolio={handleSelectPortfolio}
                      onAskAI={handleAskAIWithContext}
                    />
                  }
                />
                <Route
                  path="/scenarios"
                  element={
                    <ScenarioComparisonView
                      allAssets={assets}
                      onAskAI={handleAskAIWithContext}
                    />
                  }
                />
                <Route
                  path="/assistant"
                  element={
                    <AIAssistantView
                      currentPortfolio={currentPortfolio}
                      initialPrompt={initialAIPrompt}
                    />
                  }
                />
                <Route
                  path="/learning"
                  element={
                    <LearningView
                      onAskAI={handleAskAIWithContext}
                      onNavigate={navigateToSection}
                    />
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <SettingsView
                      settings={{
                        defaultCurrency,
                        sidebarCollapsed,
                        showBanner
                      }}
                      onUpdateSettings={(next) => {
                        setDefaultCurrency(next.defaultCurrency);
                        setSidebarCollapsed(next.sidebarCollapsed);
                        setShowBanner(next.showBanner);
                      }}
                      assets={assets}
                      savedSimulations={savedSimulations}
                      onRefreshData={loadInitialData}
                    />
                  }
                />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
