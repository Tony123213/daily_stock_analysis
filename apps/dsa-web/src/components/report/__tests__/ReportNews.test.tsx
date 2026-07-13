import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { historyApi } from '../../../api/history';
import { ReportNews } from '../ReportNews';

vi.mock('../../../api/history', () => ({
  historyApi: {
    getNews: vi.fn(),
  },
}));

describe('ReportNews', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders news items and refreshes with preserved subpanel styling', async () => {
    vi.mocked(historyApi.getNews).mockResolvedValue({
      total: 1,
      items: [
        {
          title: '茅台发布最新经营数据',
          snippet: '公司披露季度经营情况，市场关注度提升。',
          url: 'https://example.com/news',
        },
      ],
    });

    const { container } = render(<ReportNews recordId={1} />);

    expect(await screen.findByText('茅台发布最新经营数据')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '跳转' })).toHaveAttribute('href', 'https://example.com/news');
    expect(container.querySelector('.home-panel-card')).toBeTruthy();
    expect(container.querySelector('.home-subpanel')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '刷新' }));

    await waitFor(() => {
      expect(historyApi.getNews).toHaveBeenCalledTimes(2);
    });
  });

  it('renders the empty state when no news exists', async () => {
    vi.mocked(historyApi.getNews).mockResolvedValue({
      total: 0,
      items: [],
    });

    render(<ReportNews recordId={1} />);

    expect(await screen.findByText('暂无相关资讯')).toBeInTheDocument();
    expect(screen.getByText('可稍后刷新以获取最新资讯。')).toBeInTheDocument();
  });

  it('localizes the empty state description for english reports', async () => {
    vi.mocked(historyApi.getNews).mockResolvedValue({
      total: 0,
      items: [],
    });

    render(<ReportNews recordId={1} language="en" />);

    expect(await screen.findByText('No related news')).toBeInTheDocument();
    expect(screen.getByText('Refresh later to check for the latest updates.')).toBeInTheDocument();
  });

  it('renders the error state and supports retry', async () => {
    vi.mocked(historyApi.getNews)
      .mockRejectedValueOnce(new Error('network failed'))
      .mockResolvedValueOnce({
        total: 1,
        items: [
          {
            title: '重试成功',
            snippet: '第二次请求成功返回。',
            url: 'https://example.com/retry',
          },
        ],
      });

    render(<ReportNews recordId={1} />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    expect(await screen.findByText('重试成功')).toBeInTheDocument();
  });

  it('ignores an outdated response after the record changes', async () => {
    let resolveFirst!: (value: Awaited<ReturnType<typeof historyApi.getNews>>) => void;
    let resolveSecond!: (value: Awaited<ReturnType<typeof historyApi.getNews>>) => void;
    const firstResponse = new Promise<Awaited<ReturnType<typeof historyApi.getNews>>>((resolve) => {
      resolveFirst = resolve;
    });
    const secondResponse = new Promise<Awaited<ReturnType<typeof historyApi.getNews>>>((resolve) => {
      resolveSecond = resolve;
    });

    vi.mocked(historyApi.getNews)
      .mockReturnValueOnce(firstResponse)
      .mockReturnValueOnce(secondResponse);

    const { rerender } = render(<ReportNews recordId={1} />);
    rerender(<ReportNews recordId={2} />);

    await act(async () => {
      resolveSecond({
        total: 1,
        items: [{ title: 'Current record news', snippet: '', url: '' }],
      });
    });
    expect(await screen.findByText('Current record news')).toBeInTheDocument();

    await act(async () => {
      resolveFirst({
        total: 1,
        items: [{ title: 'Outdated record news', snippet: '', url: '' }],
      });
    });
    expect(screen.queryByText('Outdated record news')).not.toBeInTheDocument();
    expect(screen.getByText('Current record news')).toBeInTheDocument();
  });
});
