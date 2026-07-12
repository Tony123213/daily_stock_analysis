import type React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const {
  mockAuthState,
  mockHomePage,
  mockLoginPage,
  mockPortfolioPage,
  mockRefreshStatus,
  mockSetCurrentRoute,
} = vi.hoisted(() => ({
  mockAuthState: {
    authEnabled: false,
    loggedIn: false,
    isLoading: false,
    loadError: null as { message: string } | null,
    refreshStatus: vi.fn(),
  },
  mockHomePage: vi.fn(() => 'HOME_PAGE'),
  mockLoginPage: vi.fn(() => 'LOGIN_PAGE'),
  mockPortfolioPage: vi.fn(() => 'PORTFOLIO_PAGE'),
  mockRefreshStatus: vi.fn(),
  mockSetCurrentRoute: vi.fn(),
}));

vi.mock('./contexts/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => mockAuthState,
}));

vi.mock('./components/common', async () => {
  const { Outlet } = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ApiErrorAlert: ({ error }: { error: { message: string } }) => <div role="alert">{error.message}</div>,
    Shell: () => <Outlet />,
  };
});

vi.mock('./stores/agentChatStore', () => ({
  useAgentChatStore: {
    getState: () => ({ setCurrentRoute: mockSetCurrentRoute }),
  },
}));

vi.mock('./pages/HomePage', () => ({ default: mockHomePage }));
vi.mock('./pages/LoginPage', () => ({ default: mockLoginPage }));
vi.mock('./pages/PortfolioPage', () => ({ default: mockPortfolioPage }));
vi.mock('./pages/BacktestPage', () => ({ default: () => 'BACKTEST_PAGE' }));
vi.mock('./pages/SettingsPage', () => ({ default: () => 'SETTINGS_PAGE' }));
vi.mock('./pages/NotFoundPage', () => ({ default: () => 'NOT_FOUND_PAGE' }));
vi.mock('./pages/ChatPage', () => ({ default: () => 'CHAT_PAGE' }));
vi.mock('./pages/AlertsPage', () => ({ default: () => 'ALERTS_PAGE' }));

describe('App route loading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(mockAuthState, {
      authEnabled: false,
      loggedIn: false,
      isLoading: false,
      loadError: null,
      refreshStatus: mockRefreshStatus,
    });
    window.history.replaceState({}, '', '/');
  });

  it('keeps route pages suspended while authentication status is loading', () => {
    mockAuthState.isLoading = true;

    render(<App />);

    expect(screen.getByRole('status', { name: '正在加载页面' })).toBeInTheDocument();
    expect(mockHomePage).not.toHaveBeenCalled();
  });

  it('preserves authentication load errors and retry behavior', () => {
    mockAuthState.loadError = { message: '认证状态加载失败' };

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    expect(screen.getByRole('alert')).toHaveTextContent('认证状态加载失败');
    expect(mockRefreshStatus).toHaveBeenCalledTimes(1);
    expect(mockHomePage).not.toHaveBeenCalled();
  });

  it('redirects protected routes to the lazy login page when logged out', async () => {
    Object.assign(mockAuthState, { authEnabled: true, loggedIn: false });
    window.history.replaceState({}, '', '/portfolio?tab=positions');

    render(<App />);

    expect(await screen.findByText('LOGIN_PAGE')).toBeInTheDocument();
    expect(mockPortfolioPage).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/login');
    expect(window.location.search).toBe('?redirect=%2Fportfolio%3Ftab%3Dpositions');
  });

  it('loads only the matched protected route after authentication resolves', async () => {
    Object.assign(mockAuthState, { authEnabled: true, loggedIn: true });
    window.history.replaceState({}, '', '/portfolio');

    render(<App />);

    expect(await screen.findByText('PORTFOLIO_PAGE')).toBeInTheDocument();
    await waitFor(() => {
      expect(mockSetCurrentRoute).toHaveBeenCalledWith('/portfolio');
    });
    expect(mockHomePage).not.toHaveBeenCalled();
    expect(mockLoginPage).not.toHaveBeenCalled();
  });
});
