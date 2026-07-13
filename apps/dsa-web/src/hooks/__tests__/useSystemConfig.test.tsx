import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSystemConfig } from '../useSystemConfig';

const { getConfig, validate, update } = vi.hoisted(() => ({
  getConfig: vi.fn(),
  validate: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../../api/systemConfig', () => ({
  systemConfigApi: {
    getConfig,
    validate,
    update,
  },
  SystemConfigConflictError: class extends Error {},
  SystemConfigValidationError: class extends Error {
    issues: unknown[] = [];
    parsedError = {
      title: 'validation error',
      message: 'validation error',
      rawMessage: 'validation error',
      category: 'http_error',
    };
  },
}));

const sampleConfig = {
  configVersion: 'v1',
  maskToken: '******',
  items: [
    {
      key: 'STOCK_LIST',
      value: 'SH600000',
      rawValueExists: true,
      isMasked: false,
      schema: {
        key: 'STOCK_LIST',
        category: 'base',
        dataType: 'string',
        uiControl: 'textarea',
        isSensitive: false,
        isRequired: false,
        isEditable: true,
        options: [],
        validation: {},
        displayOrder: 1,
      },
    },
  ],
};

describe('useSystemConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getConfig.mockResolvedValue(sampleConfig);
    validate.mockResolvedValue({ valid: true, issues: [] });
    update.mockResolvedValue({ warnings: [] });
  });

  it('keeps load callback stable after a successful load', async () => {
    const { result } = renderHook(() => useSystemConfig());
    const firstLoad = result.current.load;

    await act(async () => {
      await result.current.load();
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(getConfig).toHaveBeenCalledTimes(1);
    expect(result.current.load).toBe(firstLoad);
  });

  it('preserves dirty drafts when an earlier refresh callback applies newer server items', async () => {
    const refreshedConfig = {
      ...sampleConfig,
      configVersion: 'v2',
      items: sampleConfig.items.map((item) => ({
        ...item,
        value: 'SH600002',
      })),
    };
    getConfig
      .mockResolvedValueOnce(sampleConfig)
      .mockResolvedValueOnce(refreshedConfig);

    const { result } = renderHook(() => useSystemConfig());
    const refreshAfterExternalSave = result.current.refreshAfterExternalSave;

    await act(async () => {
      await result.current.load();
    });
    act(() => {
      result.current.setDraftValue('STOCK_LIST', 'SH600001');
    });

    await act(async () => {
      await refreshAfterExternalSave([]);
    });

    expect(result.current.serverItems[0]?.value).toBe('SH600002');
    expect(result.current.itemsByCategory.base[0]?.value).toBe('SH600001');
    expect(result.current.hasDirty).toBe(true);
  });
});
