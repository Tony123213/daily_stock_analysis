import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { agentApi } from '../agent';
import { analysisApi } from '../analysis';
import apiClient from '../index';
import { joinApiUrl } from '../utils';

describe('stream API URLs', () => {
  const originalBaseUrl = apiClient.defaults.baseURL;
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    apiClient.defaults.baseURL = originalBaseUrl;
    vi.unstubAllGlobals();
  });

  it('joins cross-origin bases with trailing slashes for both stream endpoints', async () => {
    apiClient.defaults.baseURL = 'https://api.example.com/backend/';

    expect(analysisApi.getTaskStreamUrl()).toBe(
      'https://api.example.com/backend/api/v1/analysis/tasks/stream',
    );

    await agentApi.chatStream({ message: 'hello' });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/backend/api/v1/agent/chat/stream',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      }),
    );
  });

  it('keeps both stream endpoints as same-origin absolute paths for an empty base', async () => {
    apiClient.defaults.baseURL = '';

    expect(analysisApi.getTaskStreamUrl()).toBe('/api/v1/analysis/tasks/stream');

    await agentApi.chatStream({ message: 'hello' });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/agent/chat/stream',
      expect.any(Object),
    );
  });

  it('preserves encoded query parameters while normalizing boundary slashes', () => {
    expect(joinApiUrl(
      'https://api.example.com/backend///',
      '///api/v1/stream?task_id=a%2Fb&cursor=next%20page',
    )).toBe(
      'https://api.example.com/backend/api/v1/stream?task_id=a%2Fb&cursor=next%20page',
    );
  });
});
