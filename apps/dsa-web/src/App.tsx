import type React from 'react';
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ApiErrorAlert, Shell } from './components/common';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useAgentChatStore } from './stores/agentChatStore';
import './App.css';

const HomePage = lazy(() => import('./pages/HomePage'));
const BacktestPage = lazy(() => import('./pages/BacktestPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const ChatPage = lazy(() => import('./pages/ChatPage'));
const PortfolioPage = lazy(() => import('./pages/PortfolioPage'));
const AlertsPage = lazy(() => import('./pages/AlertsPage'));

const AppLoading: React.FC<{ fullPage?: boolean }> = ({ fullPage = false }) => (
  <div
    className={`flex items-center justify-center bg-base ${fullPage ? 'min-h-screen' : 'min-h-[50vh]'}`}
    role="status"
    aria-label="正在加载页面"
  >
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan/20 border-t-cyan" />
  </div>
);

const RoutePage: React.FC<{ children: React.ReactNode; fullPage?: boolean }> = ({ children, fullPage }) => (
  <Suspense fallback={<AppLoading fullPage={fullPage} />}>
    {children}
  </Suspense>
);

const AppContent: React.FC = () => {
  const location = useLocation();
  const { authEnabled, loggedIn, isLoading, loadError, refreshStatus } = useAuth();

  useEffect(() => {
    useAgentChatStore.getState().setCurrentRoute(location.pathname);
  }, [location.pathname]);

  if (isLoading) {
    return <AppLoading fullPage />;
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-base px-4">
        <div className="w-full max-w-lg">
          <ApiErrorAlert error={loadError} />
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => void refreshStatus()}
        >
          重试
        </button>
      </div>
    );
  }

  if (authEnabled && !loggedIn) {
    if (location.pathname === '/login') {
      return <RoutePage fullPage><LoginPage /></RoutePage>;
    }
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  if (location.pathname === '/login') {
    return <Navigate to="/" replace />;
  }

  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<RoutePage><HomePage /></RoutePage>} />
        <Route path="/chat" element={<RoutePage><ChatPage /></RoutePage>} />
        <Route path="/portfolio" element={<RoutePage><PortfolioPage /></RoutePage>} />
        <Route path="/backtest" element={<RoutePage><BacktestPage /></RoutePage>} />
        <Route path="/alerts" element={<RoutePage><AlertsPage /></RoutePage>} />
        <Route path="/settings" element={<RoutePage><SettingsPage /></RoutePage>} />
        <Route path="*" element={<RoutePage><NotFoundPage /></RoutePage>} />
      </Route>
      <Route path="/login" element={<RoutePage fullPage><LoginPage /></RoutePage>} />
    </Routes>
  );
};

const App: React.FC = () => {
  return (
    <Router>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </Router>
  );
};

export default App;
