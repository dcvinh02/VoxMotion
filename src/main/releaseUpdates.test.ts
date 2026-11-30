import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({
  checkForUpdates: vi.fn(),
  showMessageBox: vi.fn(),
  openExternal: vi.fn(),
  downloadUpdate: vi.fn(),
  quitAndInstall: vi.fn(),
  once: vi.fn(),
  autoInstallOnAppQuit: true,
  autoDownload: true,
}));
vi.mock('electron', () => ({
  app: { once: mock.once },
  dialog: { showMessageBox: mock.showMessageBox },
  shell: { openExternal: mock.openExternal },
}));
vi.mock('electron-updater', () => ({ default: { autoUpdater: mock } }));
import { scheduleReleaseUpdates } from './releaseUpdates';
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mock.checkForUpdates.mockResolvedValue({
    isUpdateAvailable: true,
    updateInfo: { version: '0.2.0', releaseNotes: 'VI / EN' },
  });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('defers checks while rendering and rechecks before applying a selection', async () => {
  let busy = true;
  mock.showMessageBox.mockImplementation(async () => {
    busy = true;
    return { response: 0 };
  });
  scheduleReleaseUpdates(
    () => busy,
    () => true,
  );
  await vi.advanceTimersByTimeAsync(60_000);
  expect(mock.checkForUpdates).not.toHaveBeenCalled();
  busy = false;
  await vi.advanceTimersByTimeAsync(3600_000);
  expect(mock.showMessageBox).toHaveBeenCalledOnce();
  expect(mock.openExternal).not.toHaveBeenCalled();
  expect(mock.downloadUpdate).not.toHaveBeenCalled();
  expect(mock.quitAndInstall).not.toHaveBeenCalled();
  expect(mock.autoInstallOnAppQuit).toBe(false);
});

it('installs a Windows release only after download and final confirmation while idle', async () => {
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'win32' } }));
  mock.showMessageBox.mockResolvedValue({ response: 0 });
  mock.downloadUpdate.mockResolvedValue([]);
  scheduleReleaseUpdates(
    () => false,
    () => false,
  );
  await vi.advanceTimersByTimeAsync(60000);
  expect(mock.downloadUpdate).toHaveBeenCalledOnce();
  expect(mock.showMessageBox).toHaveBeenCalledTimes(2);
  expect(mock.quitAndInstall).toHaveBeenCalledOnce();
});
it('keeps an export that starts during an update download running', async () => {
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'win32' } }));
  let busy = false;
  mock.showMessageBox.mockResolvedValue({ response: 0 });
  mock.downloadUpdate.mockImplementation(async () => {
    busy = true;
    return [];
  });
  scheduleReleaseUpdates(
    () => busy,
    () => true,
  );
  await vi.advanceTimersByTimeAsync(60000);
  expect(mock.quitAndInstall).not.toHaveBeenCalled();
  expect(mock.showMessageBox).toHaveBeenCalledTimes(1);
});
