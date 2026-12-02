import React, { useState, useEffect } from 'react';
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

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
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
    setActiveTab('assistant');
  };

  const handleAddToSimulation = (symbol) => {
    setPendingAssetToAdd(symbol);
    setActiveTab('simulator');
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
    <div className="flex h-screen w-screen overflow-hidden bg-navy-950 font-sans antialiased text-slate-100">
      {/* Collapsible Sticky Desktop + Mobile Slide-Out Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isCollapsed={sidebarCollapsed}
        setIsCollapsed={setSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {showBanner && <EducationalBanner />}

        <Header
          activeTab={activeTab}
          currentPortfolio={currentPortfolio}
          onRefresh={loadInitialData}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenAI={() => {
            setInitialAIPrompt('');
            setActiveTab('assistant');
          }}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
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
              <>
                {activeTab === 'dashboard' && (
                  <DashboardView
                    portfolio={currentPortfolio}
                    marketOverview={marketOverview}
                    savedSimulations={savedSimulations}
                    onNavigate={setActiveTab}
                    onSelectPortfolio={(sim) => {
                      handleSelectPortfolio(sim);
                      setActiveTab('simulator');
                    }}
                    onAskAI={handleAskAIWithContext}
                  />
                )}

                {activeTab === 'assets' && (
                  <ExploreAssetsView
                    assets={assets}
                    onAddToSimulation={handleAddToSimulation}
                    onAskAI={handleAskAIWithContext}
                  />
                )}

                {activeTab === 'simulator' && (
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
                )}

                {activeTab === 'risk' && (
                  <RiskAnalysisView
                    currentPortfolio={currentPortfolio}
                    savedSimulations={savedSimulations}
                    onSelectPortfolio={handleSelectPortfolio}
                    onAskAI={handleAskAIWithContext}
                  />
                )}

                {activeTab === 'scenarios' && (
                  <ScenarioComparisonView
                    allAssets={assets}
                    onAskAI={handleAskAIWithContext}
                  />
                )}

                {activeTab === 'assistant' && (
                  <AIAssistantView
                    currentPortfolio={currentPortfolio}
                    initialPrompt={initialAIPrompt}
                  />
                )}

                {activeTab === 'learning' && (
                  <LearningView
                    onAskAI={handleAskAIWithContext}
                    onNavigate={setActiveTab}
                  />
                )}

                {activeTab === 'settings' && (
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
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
