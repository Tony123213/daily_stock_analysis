import type React from 'react';
import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiError, createParsedApiError } from '../../api/error';
import PortfolioPage from '../PortfolioPage';

const {
  getAccounts,
  getSnapshot,
  getRisk,
  refreshFx,
  listImportBrokers,
  listTrades,
  listCashLedger,
  listCorporateActions,
  createTrade,
  deleteTrade,
  createCashLedger,
  deleteCashLedger,
  createCorporateAction,
  deleteCorporateAction,
  parseCsvImport,
  commitCsvImport,
  createAccount,
} = vi.hoisted(() => ({
  getAccounts: vi.fn(),
  getSnapshot: vi.fn(),
  getRisk: vi.fn(),
  refreshFx: vi.fn(),
  listImportBrokers: vi.fn(),
  listTrades: vi.fn(),
  listCashLedger: vi.fn(),
  listCorporateActions: vi.fn(),
  createTrade: vi.fn(),
  deleteTrade: vi.fn(),
  createCashLedger: vi.fn(),
  deleteCashLedger: vi.fn(),
  createCorporateAction: vi.fn(),
  deleteCorporateAction: vi.fn(),
  parseCsvImport: vi.fn(),
  commitCsvImport: vi.fn(),
  createAccount: vi.fn(),
}));

vi.mock('../../api/portfolio', () => ({
  portfolioApi: {
    getAccounts,
    getSnapshot,
    getRisk,
    refreshFx,
    listImportBrokers,
    listTrades,
    listCashLedger,
    listCorporateActions,
    createTrade,
    deleteTrade,
    createCashLedger,
    deleteCashLedger,
    createCorporateAction,
    deleteCorporateAction,
    parseCsvImport,
    commitCsvImport,
    createAccount,
  },
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children, data }: { children: React.ReactNode; data: unknown[] }) => (
    <div data-testid="concentration-pie" data-items={JSON.stringify(data)}>{children}</div>
  ),
  Tooltip: () => null,
  Legend: () => null,
  Cell: ({ fill }: { fill: string }) => <span data-testid="concentration-pie-cell" data-fill={fill} />,
}));

type AccountItem = {
  id: number;
  name: string;
  market?: 'cn' | 'hk' | 'us';
  baseCurrency?: string;
};

function makeAccounts(items: AccountItem[] = [{ id: 1, name: 'Main' }]) {
  return {
    accounts: items.map((item) => ({
      id: item.id,
      name: item.name,
      broker: 'Demo',
      market: item.market ?? 'us',
      baseCurrency: item.baseCurrency ?? 'CNY',
      isActive: true,
      ownerId: null,
      createdAt: '2026-03-19T00:00:00Z',
      updatedAt: '2026-03-19T00:00:00Z',
    })),
  };
}

function makeSnapshot(options: {
  accountId?: number;
  fxStale?: boolean;
  accountCount?: number;
  positions?: Array<Record<string, unknown>>;
} = {}) {
  const accountId = options.accountId ?? 1;
  return {
    asOf: '2026-03-19',
    costMethod: 'fifo' as const,
    currency: 'CNY',
    accountCount: options.accountCount ?? 1,
    totalCash: 1000,
    totalMarketValue: 2000,
    totalEquity: 3000,
    realizedPnl: 0,
    unrealizedPnl: 0,
    feeTotal: 0,
    taxTotal: 0,
    fxStale: options.fxStale ?? true,
    accounts: [
      {
        accountId,
        accountName: `Account ${accountId}`,
        ownerId: null,
        broker: 'Demo',
        market: 'us',
        baseCurrency: 'CNY',
        asOf: '2026-03-19',
        costMethod: 'fifo' as const,
        totalCash: 1000,
        totalMarketValue: 2000,
        totalEquity: 3000,
        realizedPnl: 0,
        unrealizedPnl: 0,
        feeTotal: 0,
        taxTotal: 0,
        fxStale: options.fxStale ?? true,
        positions: options.positions ?? [],
      },
    ],
  };
}

function makeRisk() {
  return {
    asOf: '2026-03-19',
    accountId: null,
    costMethod: 'fifo' as const,
    currency: 'CNY',
    thresholds: {},
    concentration: {
      totalMarketValue: 0,
      topWeightPct: 0,
      alert: false,
      topPositions: [],
    },
    sectorConcentration: {
      totalMarketValue: 0,
      topWeightPct: 0,
      alert: false,
      topSectors: [],
      coverage: {},
      errors: [],
    },
    drawdown: {
      seriesPoints: 0,
      maxDrawdownPct: 0,
      currentDrawdownPct: 0,
      alert: false,
      fxStale: false,
    },
    stopLoss: {
      nearAlert: false,
      triggeredCount: 0,
      nearCount: 0,
      items: [],
    },
  };
}

function deferredPromise<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function waitForInitialLoad() {
  await waitFor(() => expect(getAccounts).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(getSnapshot).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(getRisk).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(listTrades).toHaveBeenCalledTimes(1));
}

function readConcentrationPieData(): Array<{ name: string; value: number; isOther: boolean }> {
  const serialized = screen.getByTestId('concentration-pie').getAttribute('data-items');
  return JSON.parse(serialized || '[]');
}

describe('PortfolioPage FX refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    getAccounts.mockResolvedValue(makeAccounts());
    getSnapshot.mockImplementation(async ({ accountId }: { accountId?: number } = {}) => makeSnapshot({ accountId, fxStale: true }));
    getRisk.mockResolvedValue(makeRisk());
    refreshFx.mockResolvedValue({
      asOf: '2026-03-19',
      accountCount: 1,
      refreshEnabled: true,
      disabledReason: null,
      pairCount: 1,
      updatedCount: 1,
      staleCount: 0,
      errorCount: 0,
    });
    listImportBrokers.mockResolvedValue({
      brokers: [{ broker: 'huatai', aliases: [], displayName: '华泰' }],
    });
    listTrades.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    listCashLedger.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    listCorporateActions.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    createTrade.mockResolvedValue({ id: 1 });
    deleteTrade.mockResolvedValue({ deleted: 1 });
    createCashLedger.mockResolvedValue({ id: 1 });
    deleteCashLedger.mockResolvedValue({ deleted: 1 });
    createCorporateAction.mockResolvedValue({ id: 1 });
    deleteCorporateAction.mockResolvedValue({ deleted: 1 });
    parseCsvImport.mockResolvedValue({ broker: 'huatai', recordCount: 0, skippedCount: 0, errorCount: 0, records: [], errors: [] });
    commitCsvImport.mockResolvedValue({
      accountId: 1,
      recordCount: 0,
      insertedCount: 0,
      duplicateCount: 0,
      failedCount: 0,
      dryRun: true,
      errors: [],
    });
    createAccount.mockResolvedValue({ id: 1 });
  });

  it('renders stale FX status with a manual refresh button', async () => {
    render(<PortfolioPage />);

    await waitForInitialLoad();

    expect(await screen.findByText('过期')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '刷新汇率' })).toBeInTheDocument();
  });

  it('adds an other slice so top-six sector weights retain their true percentages', async () => {
    const risk = makeRisk();
    getRisk.mockResolvedValueOnce({
      ...risk,
      sectorConcentration: {
        ...risk.sectorConcentration,
        topSectors: [
          { sector: '金融', marketValueBase: 30, weightPct: 30, symbolCount: 1, isAlert: false },
          { sector: '科技', marketValueBase: 20, weightPct: 20, symbolCount: 1, isAlert: false },
          { sector: '消费', marketValueBase: 10, weightPct: 10, symbolCount: 1, isAlert: false },
          { sector: '医药', marketValueBase: 8, weightPct: 8, symbolCount: 1, isAlert: false },
          { sector: '能源', marketValueBase: 7, weightPct: 7, symbolCount: 1, isAlert: false },
          { sector: '工业', marketValueBase: 5, weightPct: 5, symbolCount: 1, isAlert: false },
          { sector: '材料', marketValueBase: 4, weightPct: 4, symbolCount: 1, isAlert: false },
        ],
      },
    });

    render(<PortfolioPage />);
    await waitForInitialLoad();

    const pieData = readConcentrationPieData();
    expect(pieData.map((item) => [item.name, item.value])).toEqual([
      ['金融', 30],
      ['科技', 20],
      ['消费', 10],
      ['医药', 8],
      ['能源', 7],
      ['工业', 5],
      ['其他', 20],
    ]);
    expect(pieData.reduce((total, item) => total + item.value, 0)).toBe(100);
    expect(screen.getAllByTestId('concentration-pie-cell').map((cell) => cell.getAttribute('data-fill'))).toEqual([
      '#00d4ff',
      '#00ff88',
      '#ffaa00',
      '#ff7a45',
      '#7f8cff',
      '#ff4466',
      '#64748b',
    ]);
  });

  it('assigns the visible rounding remainder to other', async () => {
    const risk = makeRisk();
    getRisk.mockResolvedValueOnce({
      ...risk,
      sectorConcentration: {
        ...risk.sectorConcentration,
        topSectors: ['A', 'B', 'C'].map((sector) => ({
          sector,
          marketValueBase: 1,
          weightPct: 33.333,
          symbolCount: 1,
          isAlert: false,
        })),
      },
    });

    render(<PortfolioPage />);
    await waitForInitialLoad();

    const pieData = readConcentrationPieData();
    expect(pieData.map((item) => item.value)).toEqual([33.33, 33.33, 33.33, 0.01]);
    expect(pieData.at(-1)).toEqual({ name: '其他', value: 0.01, isOther: true });
    expect(pieData.reduce((total, item) => total + item.value, 0)).toBe(100);
  });

  it('falls back to bounded position weights when sector weights are invalid', async () => {
    const risk = makeRisk();
    getRisk.mockResolvedValueOnce({
      ...risk,
      concentration: {
        ...risk.concentration,
        topPositions: [
          { symbol: 'AAPL', marketValueBase: 80, weightPct: 80, isAlert: false },
          { symbol: 'MSFT', marketValueBase: 40, weightPct: 40, isAlert: false },
          { symbol: 'BAD_INF', marketValueBase: 1, weightPct: Number.POSITIVE_INFINITY, isAlert: false },
          { symbol: 'BAD_NEGATIVE', marketValueBase: 1, weightPct: -5, isAlert: false },
        ],
      },
      sectorConcentration: {
        ...risk.sectorConcentration,
        topSectors: [
          { sector: '无效', marketValueBase: 1, weightPct: Number.NaN, symbolCount: 1, isAlert: false },
        ],
      },
    });

    render(<PortfolioPage />);
    await waitForInitialLoad();

    const pieData = readConcentrationPieData();
    expect(pieData).toEqual([
      { name: 'AAPL', value: 66.67, isOther: false },
      { name: 'MSFT', value: 33.33, isOther: false },
    ]);
    expect(pieData.reduce((total, item) => total + item.value, 0)).toBe(100);
    expect(screen.getByText('展示口径: 个股维度（降级显示）')).toBeInTheDocument();
  });

  it('starts account and broker metadata loading once and in parallel under StrictMode', async () => {
    const accountsRequest = deferredPromise<ReturnType<typeof makeAccounts>>();
    const brokersRequest = deferredPromise<{
      brokers: Array<{ broker: string; aliases: string[]; displayName: string }>;
    }>();
    getAccounts.mockImplementationOnce(() => accountsRequest.promise);
    listImportBrokers.mockImplementationOnce(() => brokersRequest.promise);

    render(
      <StrictMode>
        <PortfolioPage />
      </StrictMode>,
    );

    await waitFor(() => {
      expect(getAccounts).toHaveBeenCalledTimes(1);
      expect(listImportBrokers).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      accountsRequest.resolve(makeAccounts());
      brokersRequest.resolve({
        brokers: [{ broker: 'huatai', aliases: [], displayName: '华泰' }],
      });
      await Promise.all([accountsRequest.promise, brokersRequest.promise]);
    });
  });

  it('keeps the built-in broker fallback when initial metadata is empty', async () => {
    listImportBrokers.mockResolvedValueOnce({ brokers: [] });

    render(<PortfolioPage />);

    expect(await screen.findByText(/券商列表接口返回为空/)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /citic/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /cmb/ })).toBeInTheDocument();
  });

  it('loads the initial snapshot and risk once in StrictMode', async () => {
    render(
      <StrictMode>
        <PortfolioPage />
      </StrictMode>,
    );

    await waitFor(() => expect(getSnapshot).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getRisk).toHaveBeenCalledTimes(1));
  });

  it('does not let an older account snapshot load risk or replace the latest snapshot', async () => {
    const oldSnapshot = deferredPromise<ReturnType<typeof makeSnapshot>>();
    getAccounts.mockResolvedValueOnce(makeAccounts([{ id: 1, name: 'Main' }, { id: 2, name: 'Alt' }]));
    getSnapshot
      .mockResolvedValueOnce(makeSnapshot({ accountCount: 2 }))
      .mockReturnValueOnce(oldSnapshot.promise)
      .mockResolvedValueOnce(makeSnapshot({ accountId: 2, positions: [{
        symbol: 'NEW', market: 'us', currency: 'USD', quantity: 1, avgCost: 100,
        totalCost: 100, lastPrice: 100, marketValueBase: 100, unrealizedPnlBase: 0,
        unrealizedPnlPct: 0, valuationCurrency: 'USD', priceSource: 'history_close',
        priceDate: '2026-03-19', priceStale: false, priceAvailable: true,
      }] }));

    render(<PortfolioPage />);
    await waitForInitialLoad();

    const accountSelect = screen.getAllByRole('combobox')[0];
    fireEvent.change(accountSelect, { target: { value: '1' } });
    await waitFor(() => expect(getSnapshot).toHaveBeenCalledTimes(2));
    fireEvent.change(accountSelect, { target: { value: '2' } });

    expect(await screen.findByText('NEW')).toBeInTheDocument();
    await waitFor(() => expect(getRisk).toHaveBeenCalledTimes(2));

    await act(async () => {
      oldSnapshot.resolve(makeSnapshot({ accountId: 1, positions: [{
        symbol: 'OLD', market: 'us', currency: 'USD', quantity: 1, avgCost: 100,
        totalCost: 100, lastPrice: 100, marketValueBase: 100, unrealizedPnlBase: 0,
        unrealizedPnlPct: 0, valuationCurrency: 'USD', priceSource: 'history_close',
        priceDate: '2026-03-19', priceStale: false, priceAvailable: true,
      }] }));
      await oldSnapshot.promise;
    });

    expect(getRisk).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('OLD')).not.toBeInTheDocument();
    expect(screen.getByText('NEW')).toBeInTheDocument();
  });

  it('does not load risk when the snapshot resolves after unmount', async () => {
    const pendingSnapshot = deferredPromise<ReturnType<typeof makeSnapshot>>();
    getSnapshot.mockReturnValueOnce(pendingSnapshot.promise);

    const { unmount } = render(<PortfolioPage />);
    await waitFor(() => expect(getSnapshot).toHaveBeenCalledTimes(1));
    unmount();

    await act(async () => {
      pendingSnapshot.resolve(makeSnapshot());
      await pendingSnapshot.promise;
    });

    expect(getRisk).not.toHaveBeenCalled();
  });

  it('resets event pagination in the same update as filter and account changes', async () => {
    getAccounts.mockResolvedValueOnce(makeAccounts([{ id: 1, name: 'Main' }, { id: 2, name: 'Alt' }]));
    listTrades.mockImplementation(async (params: { page: number }) => ({
      items: [],
      total: 40,
      page: params.page,
      pageSize: 20,
    }));

    render(<PortfolioPage />);
    await waitForInitialLoad();
    expect(listTrades).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    await waitFor(() => expect(listTrades).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));

    fireEvent.change(screen.getByPlaceholderText('按股票代码筛选'), { target: { value: 'AAPL' } });
    await waitFor(() => expect(listTrades).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      symbol: 'AAPL',
    })));
    expect(listTrades).not.toHaveBeenCalledWith(expect.objectContaining({ page: 2, symbol: 'AAPL' }));

    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    await waitFor(() => expect(listTrades).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 2,
      symbol: 'AAPL',
    })));
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '1' } });
    await waitFor(() => expect(listTrades).toHaveBeenLastCalledWith(expect.objectContaining({
      accountId: 1,
      page: 1,
      symbol: 'AAPL',
    })));
  });

  it('loads the initial event list once in StrictMode', async () => {
    render(
      <StrictMode>
        <PortfolioPage />
      </StrictMode>,
    );

    await waitFor(() => expect(listTrades).toHaveBeenCalledTimes(1));
    expect(listCashLedger).not.toHaveBeenCalled();
    expect(listCorporateActions).not.toHaveBeenCalled();
  });

  it('ignores an older event response after switching event type', async () => {
    const oldTrades = deferredPromise<{ items: []; total: number; page: number; pageSize: number }>();
    listTrades.mockReturnValueOnce(oldTrades.promise);

    render(<PortfolioPage />);
    await waitFor(() => expect(listTrades).toHaveBeenCalledTimes(1));

    const eventTypeSelect = screen.getByRole('option', { name: '资金流水' }).closest('select');
    expect(eventTypeSelect).not.toBeNull();
    fireEvent.change(eventTypeSelect as HTMLSelectElement, { target: { value: 'cash' } });
    await waitFor(() => expect(listCashLedger).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: '下一页' })).toBeDisabled();

    await act(async () => {
      oldTrades.resolve({ items: [], total: 40, page: 1, pageSize: 20 });
      await oldTrades.promise;
    });

    expect(screen.getByRole('button', { name: '下一页' })).toBeDisabled();
    expect(listCashLedger).toHaveBeenCalledTimes(1);
  });

  it('ignores an event response that arrives after unmount', async () => {
    const pendingTrades = deferredPromise<{ items: []; total: number; page: number; pageSize: number }>();
    listTrades.mockReturnValueOnce(pendingTrades.promise);

    const { unmount } = render(<PortfolioPage />);
    await waitFor(() => expect(listTrades).toHaveBeenCalledTimes(1));
    unmount();

    await act(async () => {
      pendingTrades.resolve({ items: [], total: 40, page: 1, pageSize: 20 });
      await pendingTrades.promise;
    });

    expect(listCashLedger).not.toHaveBeenCalled();
    expect(listCorporateActions).not.toHaveBeenCalled();
  });

  it('refreshes FX for a single selected account and only reloads snapshot/risk', async () => {
    getSnapshot
      .mockResolvedValueOnce(makeSnapshot({ fxStale: true }))
      .mockResolvedValueOnce(makeSnapshot({ accountId: 1, fxStale: true }))
      .mockResolvedValueOnce(makeSnapshot({ accountId: 1, fxStale: false }));

    render(<PortfolioPage />);

    await waitForInitialLoad();

    const accountSelect = screen.getAllByRole('combobox')[0];
    fireEvent.change(accountSelect, { target: { value: '1' } });

    await waitFor(() => {
      expect(getSnapshot).toHaveBeenLastCalledWith({ accountId: 1, costMethod: 'fifo' });
    });

    const snapshotCallsBeforeRefresh = getSnapshot.mock.calls.length;
    const riskCallsBeforeRefresh = getRisk.mock.calls.length;
    const tradeCallsBeforeRefresh = listTrades.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));

    await waitFor(() => expect(refreshFx).toHaveBeenCalledWith({ accountId: 1 }));
    expect(await screen.findByText('汇率已刷新，共更新 1 对。')).toBeInTheDocument();
    await waitFor(() => expect(getSnapshot).toHaveBeenCalledTimes(snapshotCallsBeforeRefresh + 1));
    await waitFor(() => expect(getRisk).toHaveBeenCalledTimes(riskCallsBeforeRefresh + 1));
    expect(listTrades).toHaveBeenCalledTimes(tradeCallsBeforeRefresh);
    expect(listCashLedger).not.toHaveBeenCalled();
    expect(listCorporateActions).not.toHaveBeenCalled();
    expect(screen.getByText('最新')).toBeInTheDocument();
  });

  it('refreshes FX for the full portfolio without sending accountId and shows neutral feedback when no pair exists', async () => {
    refreshFx.mockResolvedValueOnce({
      asOf: '2026-03-19',
      accountCount: 1,
      refreshEnabled: true,
      disabledReason: null,
      pairCount: 0,
      updatedCount: 0,
      staleCount: 0,
      errorCount: 0,
    });

    render(<PortfolioPage />);

    await waitForInitialLoad();

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));

    await waitFor(() => expect(refreshFx).toHaveBeenCalledWith({ accountId: undefined }));
    expect(await screen.findByText('当前范围无可刷新的汇率对。')).toBeInTheDocument();
  });

  it('shows disabled feedback when FX online refresh is disabled even without a disabled reason', async () => {
    refreshFx.mockResolvedValueOnce({
      asOf: '2026-03-19',
      accountCount: 1,
      refreshEnabled: false,
      pairCount: 1,
      updatedCount: 0,
      staleCount: 0,
      errorCount: 0,
    });

    render(<PortfolioPage />);

    await waitForInitialLoad();

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));

    expect(await screen.findByText('汇率在线刷新已被禁用。')).toBeInTheDocument();
  });

  it('renders backend-provided position valuation fields and stale missing-price hint', async () => {
    getSnapshot.mockResolvedValueOnce(makeSnapshot({ fxStale: true, positions: [
      { symbol: 'HK00700', market: 'hk', currency: 'HKD', quantity: 10, avgCost: 400, totalCost: 4000, lastPrice: 420, marketValueBase: 4200, unrealizedPnlBase: 200, unrealizedPnlPct: 5, valuationCurrency: 'HKD', priceSource: 'history_close', priceDate: '2026-03-18', priceStale: true, priceAvailable: true },
      { symbol: 'AAPL', market: 'us', currency: 'USD', quantity: 5, avgCost: 100, totalCost: 500, lastPrice: 0, marketValueBase: 0, unrealizedPnlBase: 0, unrealizedPnlPct: null, valuationCurrency: 'USD', priceSource: 'missing', priceDate: null, priceStale: true, priceAvailable: false },
    ] }));

    render(<PortfolioPage />);

    await waitForInitialLoad();

    expect(await screen.findByText('HK00700')).toBeInTheDocument();
    expect(screen.getByText('420.0000')).toBeInTheDocument();
    expect(screen.getByText('HKD 4,200.00')).toBeInTheDocument();
    expect(screen.getByText('+5.00%')).toBeInTheDocument();
    expect(screen.getByText('收盘价 · 2026-03-18')).toBeInTheDocument();
    expect(screen.getByText('缺价')).toBeInTheDocument();
    expect(screen.getAllByText('--').length).toBeGreaterThanOrEqual(2);

    const hkRow = screen.getByText('HK00700').closest('tr');
    const aaplRow = screen.getByText('AAPL').closest('tr');
    expect(hkRow).not.toBeNull();
    expect(aaplRow).not.toBeNull();

    const hkRowCells = within(hkRow as HTMLTableRowElement).getAllByRole('cell');
    const aaplRowCells = within(aaplRow as HTMLTableRowElement).getAllByRole('cell');
    expect(hkRowCells.at(-1)).toHaveClass('text-success');
    expect(aaplRowCells.at(-1)).toHaveClass('text-secondary');
  });

  it('prefers disabled feedback over empty-pair feedback when refresh is disabled', async () => {
    refreshFx.mockResolvedValueOnce({
      asOf: '2026-03-19',
      accountCount: 1,
      refreshEnabled: false,
      disabledReason: 'portfolio_fx_update_disabled',
      pairCount: 0,
      updatedCount: 0,
      staleCount: 0,
      errorCount: 0,
    });

    render(<PortfolioPage />);

    await waitForInitialLoad();

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));

    expect(await screen.findByText('汇率在线刷新已被禁用。')).toBeInTheDocument();
    expect(screen.queryByText('当前范围无可刷新的汇率对。')).not.toBeInTheDocument();
  });

  it('shows warning feedback when FX refresh still falls back to stale rates', async () => {
    refreshFx.mockResolvedValueOnce({
      asOf: '2026-03-19',
      accountCount: 1,
      pairCount: 2,
      updatedCount: 1,
      staleCount: 1,
      errorCount: 0,
    });

    render(<PortfolioPage />);

    await waitForInitialLoad();

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));

    expect(await screen.findByText(/stale\/fallback 汇率/)).toBeInTheDocument();
  });

  it('shows warning feedback when FX refresh returns online errors without stale pairs', async () => {
    refreshFx.mockResolvedValueOnce({
      asOf: '2026-03-19',
      accountCount: 1,
      pairCount: 1,
      updatedCount: 0,
      staleCount: 0,
      errorCount: 1,
    });

    render(<PortfolioPage />);

    await waitForInitialLoad();

    const snapshotCallsBeforeRefresh = getSnapshot.mock.calls.length;
    const riskCallsBeforeRefresh = getRisk.mock.calls.length;
    const tradeCallsBeforeRefresh = listTrades.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));

    expect(await screen.findByText(/在线刷新未完全成功/)).toBeInTheDocument();
    await waitFor(() => expect(getSnapshot).toHaveBeenCalledTimes(snapshotCallsBeforeRefresh + 1));
    await waitFor(() => expect(getRisk).toHaveBeenCalledTimes(riskCallsBeforeRefresh + 1));
    expect(listTrades).toHaveBeenCalledTimes(tradeCallsBeforeRefresh);
    expect(listCashLedger).not.toHaveBeenCalled();
    expect(listCorporateActions).not.toHaveBeenCalled();
  });

  it('restores the button state and shows the existing error alert when FX refresh fails', async () => {
    refreshFx.mockRejectedValueOnce(
      createApiError(
        createParsedApiError({
          title: '刷新失败',
          message: '汇率服务暂时不可用',
        }),
      ),
    );

    render(<PortfolioPage />);

    await waitForInitialLoad();

    const refreshButton = screen.getByRole('button', { name: '刷新汇率' });
    fireEvent.click(refreshButton);

    const fxAlertTitle = await screen.findByText('刷新失败');
    expect(fxAlertTitle.closest('[role="alert"]')).toHaveTextContent('汇率服务暂时不可用');
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新汇率' })).not.toBeDisabled());
  });

  it('does not keep success feedback when snapshot reload fails after FX refresh succeeds', async () => {
    getSnapshot
      .mockResolvedValueOnce(makeSnapshot({ fxStale: true }))
      .mockRejectedValueOnce(
        createApiError(
          createParsedApiError({
            title: '快照刷新失败',
            message: '无法加载最新持仓快照',
          }),
        ),
      );

    render(<PortfolioPage />);

    await waitForInitialLoad();

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));

    const fxAlertTitle = await screen.findByText('快照刷新失败');
    expect(fxAlertTitle.closest('[role="alert"]')).toHaveTextContent('无法加载最新持仓快照');
    await waitFor(() => expect(screen.queryByText('汇率已刷新，共更新 1 对。')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新汇率' })).not.toBeDisabled());
  });

  it('drops late FX refresh results after switching to another account scope', async () => {
    getAccounts.mockResolvedValueOnce(makeAccounts([{ id: 1, name: 'Main' }, { id: 2, name: 'Alt' }]));
    getSnapshot.mockImplementation(async ({ accountId }: { accountId?: number } = {}) => {
      if (accountId === 2) {
        return makeSnapshot({ accountId: 2, fxStale: false });
      }
      return makeSnapshot({ accountId: accountId ?? 1, fxStale: true, accountCount: accountId ? 1 : 2 });
    });

    const pendingRefresh = deferredPromise<{
      asOf: string;
      accountCount: number;
      pairCount: number;
      updatedCount: number;
      staleCount: number;
      errorCount: number;
    }>();
    refreshFx.mockImplementationOnce(() => pendingRefresh.promise);

    render(<PortfolioPage />);

    await waitForInitialLoad();

    const accountSelect = screen.getAllByRole('combobox')[0];
    fireEvent.change(accountSelect, { target: { value: '1' } });
    await waitFor(() => expect(getSnapshot).toHaveBeenLastCalledWith({ accountId: 1, costMethod: 'fifo' }));

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));
    expect(await screen.findByRole('button', { name: '刷新中...' })).toBeDisabled();

    fireEvent.change(accountSelect, { target: { value: '2' } });
    await waitFor(() => expect(getSnapshot).toHaveBeenLastCalledWith({ accountId: 2, costMethod: 'fifo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新汇率' })).not.toBeDisabled());

    const snapshotCallsAfterSwitch = getSnapshot.mock.calls.length;
    const riskCallsAfterSwitch = getRisk.mock.calls.length;

    await act(async () => {
      pendingRefresh.resolve({
        asOf: '2026-03-19',
        accountCount: 1,
        pairCount: 1,
        updatedCount: 1,
        staleCount: 0,
        errorCount: 0,
      });
      await pendingRefresh.promise;
    });

    expect(getSnapshot).toHaveBeenCalledTimes(snapshotCallsAfterSwitch);
    expect(getRisk).toHaveBeenCalledTimes(riskCallsAfterSwitch);
    expect(screen.queryByText('汇率已刷新，共更新 1 对。')).not.toBeInTheDocument();
  });

  it('clears completed FX refresh feedback when switching portfolio view', async () => {
    render(<PortfolioPage />);

    await waitForInitialLoad();

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));
    expect(await screen.findByText('汇率已刷新，共更新 1 对。')).toBeInTheDocument();

    const costMethodSelect = screen.getAllByRole('combobox')[1];
    fireEvent.change(costMethodSelect, { target: { value: 'avg' } });

    expect(screen.queryByText('汇率已刷新，共更新 1 对。')).not.toBeInTheDocument();
  });

  it('clears the read-only write warning after selecting a concrete account', async () => {
    render(<PortfolioPage />);

    await waitForInitialLoad();

    const tradeSubmitButton = screen.getByRole('button', { name: '提交交易' });
    fireEvent.submit(tradeSubmitButton.closest('form')!);

    expect(await screen.findByText('请先在右上角选择具体账户，再进行录入或导入提交。')).toBeInTheDocument();
    expect(createTrade).not.toHaveBeenCalled();

    const accountSelect = screen.getAllByRole('combobox')[0];
    fireEvent.change(accountSelect, { target: { value: '1' } });

    expect(screen.queryByText('请先在右上角选择具体账户，再进行录入或导入提交。')).not.toBeInTheDocument();
    expect(tradeSubmitButton).not.toBeDisabled();
  });

  it('drops late FX refresh results after switching cost method', async () => {
    const pendingRefresh = deferredPromise<{
      asOf: string;
      accountCount: number;
      pairCount: number;
      updatedCount: number;
      staleCount: number;
      errorCount: number;
    }>();
    refreshFx.mockImplementationOnce(() => pendingRefresh.promise);

    render(<PortfolioPage />);

    await waitForInitialLoad();

    const costMethodSelect = screen.getAllByRole('combobox')[1];

    fireEvent.click(screen.getByRole('button', { name: '刷新汇率' }));
    expect(await screen.findByRole('button', { name: '刷新中...' })).toBeDisabled();

    fireEvent.change(costMethodSelect, { target: { value: 'avg' } });
    await waitFor(() => expect(getSnapshot).toHaveBeenLastCalledWith({ accountId: undefined, costMethod: 'avg' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新汇率' })).not.toBeDisabled());

    const snapshotCallsAfterSwitch = getSnapshot.mock.calls.length;
    const riskCallsAfterSwitch = getRisk.mock.calls.length;

    await act(async () => {
      pendingRefresh.resolve({
        asOf: '2026-03-19',
        accountCount: 1,
        pairCount: 1,
        updatedCount: 1,
        staleCount: 0,
        errorCount: 0,
      });
      await pendingRefresh.promise;
    });

    expect(getSnapshot).toHaveBeenCalledTimes(snapshotCallsAfterSwitch);
    expect(getRisk).toHaveBeenCalledTimes(riskCallsAfterSwitch);
    expect(screen.queryByText('汇率已刷新，共更新 1 对。')).not.toBeInTheDocument();
  });
});
