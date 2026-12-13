import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';

export interface AutoLaunchConfig {
  enabled: boolean;
  startMinimized: boolean;
}

/**
 * Configures OS-level auto-start on login/boot across Windows, macOS, and Linux.
 * Only modifies OS login items when running the packaged desktop app (skipped in dev mode).
 */
export function applyAutoLaunchSetting(config: AutoLaunchConfig): { applied: boolean; reason?: string } {
  if (!app.isPackaged) {
    return { applied: false, reason: 'dev-mode' };
  }

  try {
    if (process.platform === 'win32' || process.platform === 'darwin') {
      const args = config.startMinimized ? ['--hidden'] : [];
      app.setLoginItemSettings({
        openAtLogin: config.enabled,
        openAsHidden: config.startMinimized,
        path: process.execPath,
        args,
      });
      return { applied: true };
    }

    if (process.platform === 'linux') {
      const autostartDir = path.join(os.homedir(), '.config', 'autostart');
      const desktopFile = path.join(autostartDir, 'kalakampus.desktop');

      if (!config.enabled) {
        if (fs.existsSync(desktopFile)) {
          fs.unlinkSync(desktopFile);
        }
        return { applied: true };
      }

      fs.mkdirSync(autostartDir, { recursive: true });
      const execPath = process.env.APPIMAGE || process.execPath;
      const execLine = config.startMinimized ? `"${execPath}" --hidden` : `"${execPath}"`;
      const content = [
        '[Desktop Entry]',
        'Type=Application',
        'Version=1.0',
        'Name=KalaKampus',
        'Comment=Asisten Jadwal & Outlook Kampus',
        `Exec=${execLine}`,
        'Terminal=false',
        'X-GNOME-Autostart-enabled=true',
      ].join('\n');
      fs.writeFileSync(desktopFile, `${content}\n`, 'utf-8');
      return { applied: true };
    }

    return { applied: false, reason: 'unsupported-platform' };
  } catch (err) {
    return { applied: false, reason: (err as Error).message };
  }
}

export function isLaunchedHidden(): boolean {
  if (process.argv.includes('--hidden')) return true;
  if (process.platform === 'darwin') {
    try {
      const loginSettings = app.getLoginItemSettings();
      if (loginSettings.wasOpenedAsHidden) return true;
    } catch {
      // ignore
    }
  }
  return false;
}
