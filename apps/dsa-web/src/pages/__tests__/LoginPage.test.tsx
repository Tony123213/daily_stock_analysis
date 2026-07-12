import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '../LoginPage';

const { navigate, useSearchParamsMock, useAuthMock, getCaptcha } = vi.hoisted(() => ({
  navigate: vi.fn(),
  useSearchParamsMock: vi.fn(),
  useAuthMock: vi.fn(),
  getCaptcha: vi.fn(),
}));

vi.mock('../../hooks', () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock('../../api/auth', () => ({
  authApi: {
    getCaptcha,
  },
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigate,
    useSearchParams: () => useSearchParamsMock(),
  };
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCaptcha.mockReset();
    document.documentElement.className = 'light';
    useSearchParamsMock.mockReturnValue([new URLSearchParams('redirect=%2Fsettings')]);
  });

  it('blocks first-time setup when confirmation does not match', async () => {
    const login = vi.fn();
    useAuthMock.mockReturnValue({
      login,
      passwordSet: false,
      setupState: 'no_password',
    });

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('管理员密码'), { target: { value: 'passwd6' } });
    fireEvent.change(screen.getByLabelText('确认密码'), { target: { value: 'passwd7' } });
    fireEvent.click(screen.getByRole('button', { name: '完成设置并登录' }));

    expect(await screen.findByText('两次输入的密码不一致')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
    expect(screen.getByLabelText('管理员密码')).toHaveAttribute('data-appearance', 'login');
    expect(screen.getByLabelText('确认密码')).toHaveAttribute('data-appearance', 'login');
  });

  it('navigates to redirect after a successful login', async () => {
    useAuthMock.mockReturnValue({
      login: vi.fn().mockResolvedValue({ success: true }),
      passwordSet: true,
      setupState: 'enabled',
    });

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('登录密码'), { target: { value: 'passwd6' } });
    fireEvent.click(screen.getByRole('button', { name: '授权进入工作台' }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/settings', { replace: true }));
    expect(screen.getByLabelText('登录密码')).toHaveAttribute('data-appearance', 'login');
  });

  it('does not override login theme tokens inline so light mode can take effect', () => {
    useAuthMock.mockReturnValue({
      login: vi.fn(),
      passwordSet: true,
      setupState: 'enabled',
    });

    const { container } = render(<LoginPage />);
    const pageRoot = container.firstElementChild as HTMLElement | null;

    expect(pageRoot).not.toBeNull();
    expect(pageRoot?.getAttribute('style') ?? '').not.toContain('--login-bg-main');
  });

  it('keeps the latest captcha when register mode requests resolve out of order in StrictMode', async () => {
    const firstRequest = createDeferred<{ question: string; captchaToken: string }>();
    const secondRequest = createDeferred<{ question: string; captchaToken: string }>();
    getCaptcha
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise);
    useAuthMock.mockReturnValue({
      login: vi.fn(),
      register: vi.fn(),
      passwordSet: true,
      setupState: 'enabled',
      registrationEnabled: true,
      registrationInviteRequired: false,
    });

    render(
      <StrictMode>
        <LoginPage />
      </StrictMode>
    );

    fireEvent.click(screen.getByRole('button', { name: '没有账号？注册一个普通账号' }));
    await waitFor(() => expect(getCaptcha).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: '已有账号？返回登录' }));
    fireEvent.click(screen.getByRole('button', { name: '没有账号？注册一个普通账号' }));
    await waitFor(() => expect(getCaptcha).toHaveBeenCalledTimes(2));

    await act(async () => {
      secondRequest.resolve({ question: '2 + 2 = ?', captchaToken: 'new-token' });
      await secondRequest.promise;
    });
    expect(await screen.findByText(/2 \+ 2 = \?/)).toBeInTheDocument();

    await act(async () => {
      firstRequest.resolve({ question: '1 + 1 = ?', captchaToken: 'old-token' });
      await firstRequest.promise;
    });
    expect(screen.queryByText(/1 \+ 1 = \?/)).not.toBeInTheDocument();
  });

  it('refreshes the captcha after a failed registration', async () => {
    const register = vi.fn().mockResolvedValue({ success: false, error: '注册失败' });
    getCaptcha
      .mockResolvedValueOnce({ question: '3 + 4 = ?', captchaToken: 'first-token' })
      .mockResolvedValueOnce({ question: '5 + 6 = ?', captchaToken: 'second-token' });
    useAuthMock.mockReturnValue({
      login: vi.fn(),
      register,
      passwordSet: true,
      setupState: 'enabled',
      registrationEnabled: true,
      registrationInviteRequired: false,
    });

    render(<LoginPage />);

    fireEvent.click(screen.getByRole('button', { name: '没有账号？注册一个普通账号' }));
    expect(await screen.findByText(/3 \+ 4 = \?/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('用户名'), { target: { value: 'new-user' } });
    fireEvent.change(screen.getByLabelText('登录密码'), { target: { value: 'passwd6' } });
    fireEvent.change(screen.getByLabelText('确认密码'), { target: { value: 'passwd6' } });
    fireEvent.change(screen.getByLabelText('验证码答案'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: '注册并进入工作台' }));

    await waitFor(() => expect(register).toHaveBeenCalledWith('new-user', 'passwd6', 'passwd6', 'first-token', '7', undefined));
    expect(await screen.findByText(/5 \+ 6 = \?/)).toBeInTheDocument();
    expect(getCaptcha).toHaveBeenCalledTimes(2);
  });
});
