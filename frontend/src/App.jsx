import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import EducationalBanner from './components/EducationalBanner';
import DashboardView from './views/DashboardView';
import PersonalizedPlanView from './views/PersonalizedPlanView';
import ExploreAssetsView from './views/ExploreAssetsView';
import RiskAnalysisView from './views/RiskAnalysisView';
import AIAssistantView from './views/AIAssistantView';
import PortfolioSimulatorView from './views/PortfolioSimulatorView';
import ScenarioComparisonView from './views/ScenarioComparisonView';
import LearningView from './views/LearningView';
import SettingsView from './views/SettingsView';
import TimeROIView from './views/TimeROIView';
import ProductivityView from './views/ProductivityView';
import AdvisoryConsentView from './views/AdvisoryConsentView';
import LoginView from './views/LoginView';
import MLInsightsView from './views/MLInsightsView';
import { LiveQuotesProvider } from './context/LiveQuotesContext';
import { api } from './services/api';

const ROUTE_TO_TAB = {
  '/dashboard': 'dashboard',
  '/plan': 'plan',
  '/assets': 'assets',
  '/simulator': 'simulator',
  '/risk': 'risk',
  '/scenarios': 'scenarios',
  '/time-roi': 'time-roi',
  '/productivity': 'productivity',
  '/ml-insights': 'ml-insights',
  '/assistant': 'assistant',
  '/learning': 'learning',
  '/settings': 'settings',
  '/login': 'login'
};

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const activeTab = ROUTE_TO_TAB[location.pathname] || 'dashboard';

  const navigateToSection = (tabId) => {
    const targetPath = Object.keys(ROUTE_TO_TAB).find((k) => ROUTE_TO_TAB[k] === tabId) || '/dashboard';
    navigate(targetPath);
  };

  const [sidebarPinned, setSidebarPinned] = useState(() => {
    try {
      return localStorage.getItem('assetra_sidebar_pinned') === 'true';
    } catch {
      return false;
    }
  });
  const [sidebarExpandedDesktop, setSidebarExpandedDesktop] = useState(() => sidebarPinned);
  const [isTouchOnly, setIsTouchOnly] = useState(() => {
    try {
      return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(hover: none)')?.matches);
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showBanner, setShowBanner] = useState(true);
  const [defaultCurrency, setDefaultCurrency] = useState('INR');
  const [consentAccepted, setConsentAccepted] = useState(() => {
    try {
      return localStorage.getItem('assetra_consent_accepted') === 'true';
    } catch {
      return false;
    }
  });
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const raw = localStorage.getItem('assetra_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [assets, setAssets] = useState([]);
  const [marketOverview, setMarketOverview] = useState(null);
  const [savedSimulations, setSavedSimulations] = useState([]);
  const [currentPortfolio, setCurrentPortfolio] = useState(null);
  const [pendingAssetToAdd, setPendingAssetToAdd] = useState(null);
  const [pendingPlanForSimulator, setPendingPlanForSimulator] = useState(null);
  const [initialAIPrompt, setInitialAIPrompt] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    try {
      localStorage.setItem('assetra_sidebar_pinned', String(sidebarPinned));
    } catch {
      // ignore storage errors
    }
  }, [sidebarPinned]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(hover: none)');
    const onChange = () => setIsTouchOnly(Boolean(mq.matches));
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const loadInitialData = async (silent = false) => {
    if (!silent) setLoading(true);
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

  const handleAskAIWithContext = (prompt, ctx = null) => {
    if (ctx?.portfolio) {
      setCurrentPortfolio(ctx.portfolio);
    }
    setInitialAIPrompt(prompt);
    navigate('/assistant');
  };

  const handleAddToSimulation = (symbol) => {
    setPendingAssetToAdd(symbol);
    navigate('/simulator');
  };

  const handleOpenPlanInSimulator = (planData) => {
    setPendingPlanForSimulator(planData);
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

  const handleAcceptConsent = () => {
    try {
      localStorage.setItem('assetra_consent_accepted', 'true');
    } catch {
      // ignore storage errors
    }
    setConsentAccepted(true);
    navigate('/dashboard');
  };

  const handleRevokeConsent = () => {
    try {
      localStorage.removeItem('assetra_consent_accepted');
    } catch {
      // ignore storage errors
    }
    setConsentAccepted(false);
  };

  const handleUserLogin = (user) => {
    try {
      if (user) {
        localStorage.setItem('assetra_user', JSON.stringify(user));
      } else {
        localStorage.removeItem('assetra_user');
      }
    } catch {
      // ignore storage errors
    }
    setCurrentUser(user);
    if (user) {
      navigate('/dashboard');
    }
  };

  const handleContinueGuest = () => {
    const guest = {
      name: 'Demo Learner',
      email: 'demo@assetra.edu',
      role: 'Guest',
      signedInAt: new Date().toISOString()
    };
    handleUserLogin(guest);
  };

  if (!consentAccepted) {
    return <AdvisoryConsentView onAccept={handleAcceptConsent} />;
  }

  return (
    <LiveQuotesProvider enabled={consentAccepted && !loading && !error}>
      <div className="min-h-screen w-full overflow-x-hidden bg-[#07110D] font-sans antialiased text-slate-100">
      {/* Desktop Hover/Pin Sidebar + Mobile (<768px / hover:none) Slide-Out Drawer */}
      <Sidebar
        isPinned={sidebarPinned}
        setIsPinned={setSidebarPinned}
        isTouchOnly={isTouchOnly}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
        onExpandedChange={setSidebarExpandedDesktop}
      />

      {/* Main Content Area: shifts & resizes smoothly in lockstep with desktop sidebar; mobile stays full width */}
      <div
        data-testid="main-content-shell"
        className={`flex flex-col min-h-screen min-w-0 assetra-main-push ${
          isTouchOnly
            ? 'ml-0 w-full'
            : sidebarExpandedDesktop
              ? 'ml-0 w-full md:ml-64 md:w-[calc(100%-16rem)]'
              : 'ml-0 w-full md:ml-16 md:w-[calc(100%-4rem)]'
        }`}
      >
        {showBanner && <EducationalBanner />}

        <Header
          activeTab={activeTab}
          currentPortfolio={currentPortfolio}
          marketOverview={marketOverview}
          currentUser={currentUser}
          onRefresh={loadInitialData}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          isTouchOnly={isTouchOnly}
          onOpenLogin={() => navigate('/login')}
          onOpenAI={() => {
            setInitialAIPrompt('');
            navigate('/assistant');
          }}
        />

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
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
                      assets={assets}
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
                  path="/plan"
                  element={
                    <PersonalizedPlanView
                      allAssets={assets}
                      onOpenInSimulator={handleOpenPlanInSimulator}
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
                      pendingPlan={pendingPlanForSimulator}
                      onClearPendingPlan={() => setPendingPlanForSimulator(null)}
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
                  path="/time-roi"
                  element={
                    <TimeROIView
                      currentPortfolio={currentPortfolio}
                      onAskAI={handleAskAIWithContext}
                    />
                  }
                />
                <Route
                  path="/productivity"
                  element={
                    <ProductivityView
                      assets={assets}
                      savedSimulations={savedSimulations}
                      currentPortfolio={currentPortfolio}
                      onNavigatePath={(path) => navigate(path)}
                      onAskAI={handleAskAIWithContext}
                    />
                  }
                />
                <Route
                  path="/ml-insights"
                  element={
                    <MLInsightsView
                      assets={assets}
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
                        sidebarPinned,
                        showBanner
                      }}
                      onUpdateSettings={(next) => {
                        setDefaultCurrency(next.defaultCurrency);
                        setSidebarPinned(next.sidebarPinned);
                        setShowBanner(next.showBanner);
                      }}
                      assets={assets}
                      savedSimulations={savedSimulations}
                      onRefreshData={() => loadInitialData(true)}
                      onRevokeConsent={handleRevokeConsent}
                    />
                  }
                />
                <Route
                  path="/login"
                  element={
                    <LoginView
                      currentUser={currentUser}
                      onLogin={handleUserLogin}
                      onContinueGuest={handleContinueGuest}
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
    </LiveQuotesProvider>
  );
}
