import { app, dialog, shell } from 'electron';
import updater from 'electron-updater';

const releases = 'https://github.com/dcvinh02/VoxMotion/releases/latest';

/** Keep installation explicit so queued work can be checked again after the download. */
export function scheduleReleaseUpdates(busy: () => boolean, vietnamese: () => boolean) {
  const { autoUpdater } = updater;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  let running = false;
  let notified = '';
  async function check() {
    if (running || busy()) return;
    running = true;
    try {
      const result = await autoUpdater.checkForUpdates();
      if (!result?.isUpdateAvailable || busy() || notified === result.updateInfo.version) return;
      const vi = vietnamese();
      const version = result.updateInfo.version;
      const manual = process.platform === 'darwin';
      const notes = result.updateInfo.releaseNotes;
      const prompt = await dialog.showMessageBox({
        type: 'info',
        title: 'VoxMotion',
        message: vi ? 'Có phiên bản mới · ' + version : 'Update available · ' + version,
        detail: typeof notes === 'string' ? notes.replace(/<[^>]*>/g, '').slice(0, 4000) : version,
        buttons: [
          manual
            ? vi
              ? 'Mở bản phát hành'
              : 'View release'
            : vi
              ? 'Tải bản cập nhật'
              : 'Download update',
          vi ? 'Để sau' : 'Later',
        ],
        cancelId: 1,
        defaultId: 1,
      });
      if (busy()) return;
      if (prompt.response !== 0) {
        notified = version;
        return;
      }
      if (manual) {
        await shell.openExternal(releases);
        notified = version;
        return;
      }
      await autoUpdater.downloadUpdate();
      if (busy()) return;
      const install = await dialog.showMessageBox({
        type: 'info',
        message: vi ? 'Khởi động lại để cập nhật?' : 'Restart to install the update?',
        buttons: [vi ? 'Cài đặt' : 'Install', vi ? 'Để sau' : 'Later'],
        defaultId: 1,
        cancelId: 1,
      });
      if (busy()) return;
      notified = version;
      if (install.response === 0) autoUpdater.quitAndInstall();
    } catch {
      // Offline and private repositories remain usable. Retry at the next scheduled check.
    } finally {
      running = false;
    }
  }
  const first = setTimeout(() => void check(), 60_000);
  const timer = setInterval(() => void check(), 60 * 60_000);
  app.once('will-quit', () => {
    clearTimeout(first);
    clearInterval(timer);
  });
}
