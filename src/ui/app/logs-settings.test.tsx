// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LogEvent } from '@logging/events';
import type { MoveProgress } from '@core/dataLayout';
import { bootstrapWith, fakeApi } from '../__tests__/fakeApi';
import { createI18n } from '../i18n';
import { App } from './App';

const EVENTS: LogEvent[] = [
  {
    id: 2,
    time: '2026-11-27T10:00:01.000Z',
    level: 'error',
    category: 'export',
    projectId: 'demo',
    message: 'export failed',
    data: { code: 'ENOSPC' },
    durationMs: 1500,
    costUsd: null,
  },
  {
    id: 1,
    time: '2026-11-27T10:00:00.000Z',
    level: 'info',
    category: 'ai',
    projectId: null,
    message: 'script written',
    data: null,
    durationMs: 320,
    costUsd: 0.0125,
  },
];

function setup(settings = {}, language: 'vi' | 'en' = 'en') {
  const bootstrap = bootstrapWith(settings, language);
  const api = fakeApi(bootstrap, EVENTS);
  render(<App api={api} bootstrap={bootstrap} i18n={createI18n(language)} />);
  return api;
}

const go = (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });

beforeEach(() => {
  window.location.hash = '';
});
afterEach(cleanup);

describe('hidden Logs tab', () => {
  it('is hidden until Cmd/Ctrl+Shift+L, which opens it, and hides again', async () => {
    const api = setup();
    expect(screen.queryByTestId('nav-logs')).toBeNull();
    await go('#/logs');
    expect(screen.getByTestId('page-home')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'L', shiftKey: true, metaKey: true });
    expect(api.updateSettings).toHaveBeenLastCalledWith({ showLogTab: true });
    expect(await screen.findByTestId('page-logs')).toBeTruthy();
    expect(screen.getByTestId('nav-logs').getAttribute('aria-current')).toBe('page');

    fireEvent.keyDown(window, { key: 'l', shiftKey: true, metaKey: true });
    expect(api.updateSettings).toHaveBeenLastCalledWith({ showLogTab: false });
    await waitFor(() => expect(screen.queryByTestId('nav-logs')).toBeNull());
    expect(screen.getByTestId('page-home')).toBeTruthy();
    expect(api.log).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'action', message: 'shortcut' }),
    );
  });

  it('can be switched on in Settings', async () => {
    const api = setup();
    await go('#/settings');
    await userEvent.click(screen.getByRole('switch', { name: 'Show the Logs tab' }));
    expect(api.updateSettings).toHaveBeenLastCalledWith({ showLogTab: true });
    expect(await screen.findByTestId('nav-logs')).toBeTruthy();
  });

  it('lists, filters, shows details, exports and clears', async () => {
    const api = setup({ showLogTab: true });
    await go('#/logs');
    const table = await screen.findByTestId('logs-table');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByTestId('logs-count').textContent).toBe('Showing 2 of 2 events');
    expect(within(table).getByText('$0.0125')).toBeTruthy();
    expect(within(table).getByText('1.5 seconds')).toBeTruthy();
    expect(within(table).getByText('320 ms')).toBeTruthy();

    await userEvent.click(screen.getByTestId('filter-level-error'));
    await userEvent.click(screen.getByTestId('filter-category-export'));
    await waitFor(() =>
      expect(api.queryLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({ levels: ['error'], categories: ['export'], offset: 0 }),
      ),
    );
    await userEvent.type(screen.getByTestId('logs-search'), 'xuat');
    await waitFor(() =>
      expect(api.queryLogs).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'xuat' })),
    );

    await userEvent.click(within(table).getByText('export failed'));
    const details = await screen.findByRole('dialog', { name: 'Event details' });
    expect(within(details).getByText(/ENOSPC/)).toBeTruthy();
    await userEvent.click(within(details).getByRole('button', { name: 'Copy event' }));
    expect(api.copyText).toHaveBeenCalledWith(expect.stringContaining('"export failed"'));
    await userEvent.keyboard('{Escape}');

    api.exportLogs.mockResolvedValueOnce({ ok: true, value: { path: '/tmp/x.jsonl', count: 2 } });
    await userEvent.click(screen.getByTestId('logs-export'));
    await userEvent.click(screen.getByTestId('logs-export-option-jsonl'));
    expect(await screen.findByRole('heading', { name: 'Logs exported' })).toBeTruthy();
    expect(api.exportLogs).toHaveBeenCalledWith(
      expect.objectContaining({ levels: ['error'] }),
      'jsonl',
      expect.any(Object),
    );

    api.clearLogs.mockResolvedValueOnce(5);
    await userEvent.click(screen.getByTestId('logs-clear'));
    await userEvent.click(screen.getByTestId('logs-clear-option-month'));
    const confirm = screen.getByRole('dialog', { name: 'Delete logs?' });
    expect(
      within(confirm).getByText('Events older than 30 days will be removed from the log.'),
    ).toBeTruthy();
    expect(within(confirm).getByText('This cannot be undone.')).toBeTruthy();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete logs' }));
    expect(api.clearLogs).toHaveBeenCalledWith(expect.any(String));
    expect(await screen.findByText('5 events were deleted.')).toBeTruthy();
  });

  it('records user actions and page changes', async () => {
    const api = setup();
    await userEvent.click(screen.getByTestId('nav-library'));
    expect(api.log).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'action',
        message: 'click',
        data: expect.objectContaining({ id: 'nav-library' }),
      }),
    );
    await go('#/brand');
    expect(api.log).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'open page', data: { page: 'brand' } }),
    );
  });
});

describe('Settings: data folder', () => {
  it('shows the location, confirms the move, shows progress and success', async () => {
    const api = setup({}, 'vi');
    let report: ((p: MoveProgress) => void) | undefined;
    api.onDataMoveProgress.mockImplementation((listener) => {
      report = listener;
      return () => {};
    });
    let finish: (() => void) | undefined;
    api.moveDataFolder.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({ ok: true, value: { dataDir: '/new/VoxMotion', files: 42, bytes: 1000 } });
        }),
    );
    api.chooseDataFolder.mockResolvedValueOnce('/new/VoxMotion');
    await go('#/settings');
    expect((await screen.findByTestId('data-dir')).textContent).toBe('/data/VoxMotion');

    await userEvent.click(screen.getByTestId('data-change'));
    const confirm = await screen.findByRole('dialog', { name: 'Chuyển dữ liệu sang chỗ mới?' });
    expect(within(confirm).getByText(/sẽ được chép sang \/new\/VoxMotion/)).toBeTruthy();
    expect(within(confirm).getByText('Bạn có thể chuyển lại bất cứ lúc nào.')).toBeTruthy();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Chuyển dữ liệu' }));
    expect(api.moveDataFolder).toHaveBeenCalledWith('/new/VoxMotion');

    act(() =>
      report?.({
        phase: 'copy',
        copiedBytes: 500,
        totalBytes: 1000,
        copiedFiles: 21,
        totalFiles: 42,
        currentFile: 'projects/a.json',
      }),
    );
    expect(
      await screen.findByText('Đang chép: projects/a.json', {}, { timeout: 2000 }),
    ).toBeTruthy();
    expect(screen.getByTestId('task-percent').textContent).toBe('47%');

    await act(async () => finish?.());
    expect(await screen.findByRole('heading', { name: 'Đã chuyển dữ liệu' })).toBeTruthy();
    expect(screen.getByText('Từ giờ VoxMotion lưu dữ liệu ở /new/VoxMotion.')).toBeTruthy();
    expect(screen.getByTestId('data-dir').textContent).toBe('/new/VoxMotion');
  });

  it('explains a refused location in plain words', async () => {
    const api = setup({}, 'vi');
    api.chooseDataFolder.mockResolvedValueOnce('/busy');
    api.moveDataFolder.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'locationNotUsable', message: 'Target folder is not empty: /busy' },
    });
    await go('#/settings');
    await userEvent.click(await screen.findByTestId('data-change'));
    await userEvent.click(screen.getByRole('button', { name: 'Chuyển dữ liệu' }));
    const alert = await screen.findByRole('alert', {}, { timeout: 2000 });
    expect(
      within(alert).getByRole('heading', { name: 'Không dùng được thư mục này' }),
    ).toBeTruthy();
    expect(within(alert).getByText('Dữ liệu chưa được chuyển; mọi thứ vẫn ở chỗ cũ.')).toBeTruthy();
  });
});
