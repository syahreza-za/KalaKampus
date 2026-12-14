import path from 'node:path';
import fs from 'node:fs';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} from 'electron';
import { StorageService } from './services/storageService';
import { GoogleCalendarService } from './services/googleCalendar';
import { LocalAiService } from './services/localAiService';
import { OutlookCampusService } from './services/outlookService';
import { OutlookWebSessionService } from './services/outlookWebSession';
import { NotificationScheduler } from './services/notificationScheduler';
import { applyAutoLaunchSetting, isLaunchedHidden } from './services/autoLaunchService';
import { AppSettings, ScheduleEvent } from './shared/types';
import { buildScheduleDigest } from './shared/digestBuilder';

// Required on Windows 10/11 so native OS Toast Notifications appear reliably in Action Center
if (process.platform === 'win32') {
  app.setAppUserModelId('id.syahreza.kalakampus');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

let storage: StorageService;
let googleCalendar: GoogleCalendarService;
let localAi: LocalAiService;
let outlookWebSession: OutlookWebSessionService;
let outlookService: OutlookCampusService;
let scheduler: NotificationScheduler;

function createTrayIcon(): Electron.NativeImage {
  // Minimal crisp 16x16 SVG calendar badge icon for System Tray
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect x="2" y="4" width="28" height="26" rx="6" fill="#0F766E"/>
    <rect x="2" y="4" width="28" height="9" rx="4" fill="#115E59"/>
    <circle cx="10" cy="8.5" r="1.8" fill="#FAF9F6"/>
    <circle cx="22" cy="8.5" r="1.8" fill="#FAF9F6"/>
    <rect x="8" y="17" width="6" height="5" rx="1.2" fill="#FAF9F6"/>
    <rect x="17" y="17" width="7" height="5" rx="1.2" fill="#F59E0B"/>
  </svg>`;
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl).resize({ width: 18, height: 18 });
}

function updateTrayMenu(): void {
  if (!tray || !storage) return;
  const events = storage.getEvents();
  const todayDigest = buildScheduleDigest(events, 'today-briefing');
  const tomorrowDigest = buildScheduleDigest(events, 'tomorrow-briefing');

  const menu = Menu.buildFromTemplate([
    {
      label: `KalaKampus — Hari Ini (${todayDigest.events.length} agenda)`,
      enabled: false,
    },
    ...(todayDigest.events.length > 0
      ? todayDigest.events.slice(0, 4).map((ev) => ({
          label: `  • ${ev.startTime} ${ev.title}`,
          click: () => showMainWindow(),
        }))
      : [{ label: '  (Tidak ada agenda hari ini)', enabled: false }]),
    { type: 'separator' },
    {
      label: `Besok (${tomorrowDigest.events.length} agenda)`,
      enabled: false,
    },
    ...(tomorrowDigest.events.length > 0
      ? tomorrowDigest.events.slice(0, 4).map((ev) => ({
          label: `  • ${ev.startTime} ${ev.title}`,
          click: () => showMainWindow(),
        }))
      : [{ label: '  (Tidak ada agenda besok)', enabled: false }]),
    { type: 'separator' },
    {
      label: 'Buka KalaKampus',
      click: () => showMainWindow(),
    },
    {
      label: 'Kirim Notifikasi Jadwal Hari Ini',
      click: () => {
        void scheduler.triggerBriefing('today-briefing', { sendEmail: false });
      },
    },
    {
      label: 'Kirim Notifikasi Jadwal Besok',
      click: () => {
        void scheduler.triggerBriefing('tomorrow-briefing', { sendEmail: false });
      },
    },
    { type: 'separator' },
    {
      label: 'Keluar',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setToolTip(`KalaKampus • Hari ini: ${todayDigest.events.length} | Besok: ${tomorrowDigest.events.length}`);
  tray.setContextMenu(menu);
}

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(startHidden = false): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1020,
    minHeight: 680,
    show: !startHidden,
    title: 'KalaKampus — Asisten Jadwal & Outlook Kampus',
    backgroundColor: '#FAF9F6',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || (app.isPackaged ? undefined : 'http://localhost:5173');
  if (devUrl && !app.isPackaged) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('close', (event) => {
    const minimizeToTray = storage?.getSettings().notifications.minimizeToTray ?? true;
    if (!isQuitting && minimizeToTray && tray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function showDesktopNotification(title: string, body: string): void {
  if (!Notification.isSupported()) return;
  const notif = new Notification({
    title,
    body,
    icon: createTrayIcon(),
    silent: false,
  });
  notif.on('click', () => showMainWindow());
  notif.show();
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:bootstrap', () => ({
    isElectron: true,
    events: storage.getEvents(),
    emails: storage.getEmails(),
    notifications: storage.getNotifications(),
    settings: storage.getSettings(),
    googleConnected: googleCalendar.isConnected(),
    outlookConnected: outlookService.isConnected(),
  }));

  // --- Schedule Events ---
  ipcMain.handle('events:list', () => storage.getEvents());

  ipcMain.handle('events:save', async (_e, event: ScheduleEvent, syncToGoogle?: boolean) => {
    const nowIso = new Date().toISOString();
    const toSave: ScheduleEvent = {
      ...event,
      id: event.id || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: event.createdAt || nowIso,
      updatedAt: nowIso,
    };
    let saved = storage.saveEvent(toSave);
    const autoSync = syncToGoogle ?? storage.getSettings().google.autoSyncOnChange;
    if (autoSync && googleCalendar.isConnected()) {
      try {
        saved = await googleCalendar.pushEventToGoogle(saved);
      } catch {
        // Keep local save even if offline
      }
    }
    updateTrayMenu();
    return saved;
  });

  ipcMain.handle('events:saveBatch', async (_e, events: ScheduleEvent[], syncToGoogle?: boolean) => {
    const nowIso = new Date().toISOString();
    const prepared = events.map((ev, idx) => ({
      ...ev,
      id: ev.id || `evt-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: ev.createdAt || nowIso,
      updatedAt: nowIso,
    }));
    const saved = storage.saveEventsBatch(prepared);
    const shouldSync = syncToGoogle ?? storage.getSettings().google.autoSyncOnChange;
    if (shouldSync && googleCalendar.isConnected()) {
      const synced: ScheduleEvent[] = [];
      for (const item of saved) {
        try {
          synced.push(await googleCalendar.pushEventToGoogle(item));
        } catch {
          synced.push(item);
        }
      }
      updateTrayMenu();
      return synced;
    }
    updateTrayMenu();
    return saved;
  });

  ipcMain.handle('events:delete', async (_e, eventId: string) => {
    const existing = storage.getEvents().find((ev) => ev.id === eventId);
    if (existing?.googleEventId && googleCalendar.isConnected()) {
      await googleCalendar.deleteGoogleEvent(existing);
    }
    const ok = storage.deleteEvent(eventId);
    updateTrayMenu();
    return ok;
  });

  // --- Google Calendar ---
  ipcMain.handle('google:connect', async () => {
    const res = await googleCalendar.connectWithLoopbackOAuth();
    return { connected: true, email: res.email, settings: storage.getSettings() };
  });

  ipcMain.handle('google:disconnect', () => {
    googleCalendar.disconnect();
    return { connected: false, settings: storage.getSettings() };
  });

  ipcMain.handle('google:sync', async () => {
    const result = await googleCalendar.syncTwoWay();
    updateTrayMenu();
    return {
      result,
      events: storage.getEvents(),
      settings: storage.getSettings(),
    };
  });

  ipcMain.handle('google:exportIcs', async () => {
    const ics = googleCalendar.exportToIcs(storage.getEvents());
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Ekspor Jadwal ke File iCalendar (.ics)',
      defaultPath: 'kalakampus-jadwal.ics',
      filters: [{ name: 'iCalendar', extensions: ['ics'] }],
    });
    if (canceled || !filePath) return { saved: false };
    fs.writeFileSync(filePath, ics, 'utf-8');
    return { saved: true, filePath };
  });

  ipcMain.handle('google:importIcs', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Impor File Kalender (.ics)',
      properties: ['openFile'],
      filters: [{ name: 'iCalendar', extensions: ['ics'] }],
    });
    if (canceled || !filePaths.length) return { imported: 0, events: storage.getEvents() };
    const content = fs.readFileSync(filePaths[0], 'utf-8');
    const created = googleCalendar.importFromIcs(content);
    updateTrayMenu();
    return { imported: created.length, events: storage.getEvents() };
  });

  // --- Local AI Vision & Text Extraction ---
  ipcMain.handle('ai:checkOllama', (_e, endpointOverride?: string) => localAi.checkOllamaStatus(endpointOverride));

  ipcMain.handle(
    'ai:extractFromImage',
    (
      _e,
      payload: {
        base64DataUrl: string;
        preferredEngine?: 'auto' | 'ollama' | 'tesseract';
        modelOverride?: string;
        ignoreCrossedOut?: boolean;
        customHint?: string;
      }
    ) => localAi.extractScheduleFromImage(payload)
  );

  ipcMain.handle('ai:extractFromText', (_e, rawText: string) => localAi.extractScheduleFromText(rawText));

  // --- Campus Outlook Email ---
  ipcMain.handle('outlook:connectWebSession', async () => {
    const res = await outlookService.connectWithWebSession();
    return {
      connected: res.connected,
      accountEmail: res.accountEmail,
      emails: res.emails,
      settings: storage.getSettings(),
    };
  });

  ipcMain.handle('outlook:openWebWindow', () => {
    outlookService.openWebWindow();
    return true;
  });

  ipcMain.handle('outlook:connectGraph', async () => {
    const result = await outlookService.startMicrosoftDeviceCodeFlow((prompt) => {
      mainWindow?.webContents.send('outlook:deviceCode', prompt);
      void shell.openExternal(prompt.verificationUri);
    });
    return { connected: true, accountEmail: result.accountEmail, settings: storage.getSettings() };
  });

  ipcMain.handle('outlook:disconnect', () => {
    outlookService.disconnect();
    return { connected: false, settings: storage.getSettings() };
  });

  ipcMain.handle('outlook:fetchInbox', async () => {
    const res = await outlookService.fetchInbox();
    return {
      emails: res.emails,
      newlyArrivedCount: res.newlyArrived.length,
      settings: storage.getSettings(),
    };
  });

  ipcMain.handle('outlook:markRead', (_e, emailId: string) => {
    storage.markEmailRead(emailId);
    return storage.getEmails();
  });

  ipcMain.handle(
    'outlook:sendDigest',
    async (_e, kind: 'today-briefing' | 'tomorrow-briefing', toAddress?: string) => {
      const settings = storage.getSettings();
      const digest = buildScheduleDigest(storage.getEvents(), kind, new Date(), settings.userName);
      return outlookService.sendScheduleEmail({
        toAddress,
        subject: digest.emailSubject,
        text: digest.emailText,
        html: digest.emailHtml,
      });
    }
  );

  // --- Notifications & Briefings ---
  ipcMain.handle('notifications:list', () => storage.getNotifications());

  ipcMain.handle('notifications:markAllRead', () => {
    storage.markAllNotificationsRead();
    return storage.getNotifications();
  });

  ipcMain.handle(
    'notifications:triggerBriefing',
    async (_e, kind: 'today-briefing' | 'tomorrow-briefing', sendEmail?: boolean) => {
      const entry = await scheduler.triggerBriefing(kind, { sendEmail: Boolean(sendEmail) });
      return {
        entry,
        notifications: storage.getNotifications(),
      };
    }
  );

  ipcMain.handle('notifications:testDesktop', () => {
    const entry = scheduler.sendTestDesktopNotification();
    return {
      entry,
      notifications: storage.getNotifications(),
    };
  });

  // --- Settings & External Links ---
  ipcMain.handle('settings:update', (_e, partial: Partial<AppSettings>) => {
    const updated = storage.updateSettings(partial);
    applyAutoLaunchSetting({
      enabled: updated.notifications.launchAtLogin,
      startMinimized: updated.notifications.startMinimizedOnBoot,
    });
    updateTrayMenu();
    return updated;
  });

  ipcMain.handle('app:openExternal', (_e, url: string) => shell.openExternal(url));
}

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;

  const dataDir = path.join(app.getPath('userData'), 'data');
  storage = new StorageService(dataDir);
  googleCalendar = new GoogleCalendarService(storage, (url) => shell.openExternal(url));
  localAi = new LocalAiService(storage);
  outlookWebSession = new OutlookWebSessionService();
  outlookService = new OutlookCampusService(storage, {
    webSession: outlookWebSession,
    gmailSender: (payload) => googleCalendar.sendEmailViaGmail(payload),
  });
  scheduler = new NotificationScheduler(storage, outlookService, {
    showDesktopNotification,
    onLogAdded: (entry) => {
      mainWindow?.webContents.send('notifications:new', entry);
      updateTrayMenu();
    },
    onEmailsUpdated: () => {
      mainWindow?.webContents.send('outlook:emailsUpdated', storage.getEmails());
    },
    onEventsUpdated: () => {
      mainWindow?.webContents.send('events:updated', storage.getEvents());
      updateTrayMenu();
    },
    onDayChanged: () => {
      updateTrayMenu();
    },
    syncGoogleCalendar: async () => {
      if (!googleCalendar.isConnected()) return false;
      await googleCalendar.syncTwoWay();
      return true;
    },
  });

  const initialSettings = storage.getSettings();
  applyAutoLaunchSetting({
    enabled: initialSettings.notifications.launchAtLogin,
    startMinimized: initialSettings.notifications.startMinimizedOnBoot,
  });

  registerIpcHandlers();

  try {
    tray = new Tray(createTrayIcon());
    tray.on('double-click', () => showMainWindow());
    tray.on('click', () => showMainWindow());
    updateTrayMenu();
  } catch {
    // Headless Linux environments without tray support
  }

  const startHidden = isLaunchedHidden() && initialSettings.notifications.startMinimizedOnBoot && Boolean(tray);
  createWindow(startHidden);

  scheduler.start();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(false);
    } else {
      showMainWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  scheduler?.stop();
  outlookWebSession?.destroy();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !(storage?.getSettings().notifications.minimizeToTray && tray)) {
    app.quit();
  }
});
