import { StorageService } from './storageService';
import { OutlookCampusService } from './outlookService';
import { NotificationKind, NotificationLogEntry } from '../shared/types';
import { buildScheduleDigest, getEventsForDate } from '../shared/digestBuilder';
import { addDaysISO, formatLocalDateISO } from '../shared/scheduleParser';

export interface NotificationDispatcher {
  showDesktopNotification: (title: string, body: string) => void;
  onLogAdded?: (entry: NotificationLogEntry) => void;
  onEmailsUpdated?: () => void;
  onEventsUpdated?: () => void;
  onDayChanged?: (newDateISO: string) => void;
  syncGoogleCalendar?: () => Promise<boolean>;
}

export class NotificationScheduler {
  private readonly storage: StorageService;
  private readonly outlook: OutlookCampusService;
  private readonly dispatcher: NotificationDispatcher;
  private timer?: NodeJS.Timeout;
  private lastOutlookPollMs = 0;
  private lastGoogleSyncMs = 0;
  private lastTickDateISO = '';
  private startupNotified = false;

  constructor(
    storage: StorageService,
    outlook: OutlookCampusService,
    dispatcher: NotificationDispatcher
  ) {
    this.storage = storage;
    this.outlook = outlook;
    this.dispatcher = dispatcher;
  }

  start(): void {
    this.stop();

    // Send startup laptop summary shortly after boot/app open, then run immediate scheduler tick
    setTimeout(() => {
      void this.triggerStartupSummaryIfEnabled(new Date());
      void this.tick(new Date());
    }, 5000);

    this.timer = setInterval(() => {
      void this.tick(new Date());
    }, 30_000);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  /**
   * Sends a concise native desktop notification when the laptop boots / KalaKampus starts,
   * so the user immediately sees Today's & Tomorrow's schedule status on their laptop.
   */
  async triggerStartupSummaryIfEnabled(now: Date = new Date()): Promise<NotificationLogEntry | null> {
    if (this.startupNotified) return null;
    this.startupNotified = true;

    const settings = this.storage.getSettings();
    const notifCfg = settings.notifications;
    if (!notifCfg.enableDesktopNotifications || !notifCfg.notifyOnStartup) {
      return null;
    }

    const events = this.storage.getEvents();
    const todayISO = formatLocalDateISO(now);
    const tomorrowISO = addDaysISO(todayISO, 1);
    const todayEvents = getEventsForDate(events, todayISO);
    const tomorrowEvents = getEventsForDate(events, tomorrowISO);

    const title = `KalaKampus Aktif — Hari Ini: ${todayEvents.length} | Besok: ${tomorrowEvents.length} agenda`;
    const lines: string[] = [];

    if (todayEvents.length > 0) {
      lines.push(
        `Hari ini: ${todayEvents
          .slice(0, 3)
          .map((e) => `${e.startTime} ${e.title}`)
          .join(', ')}${todayEvents.length > 3 ? ` (+${todayEvents.length - 3} lainnya)` : ''}`
      );
    } else {
      lines.push('Hari ini tidak ada agenda terjadwal.');
    }

    if (tomorrowEvents.length > 0) {
      lines.push(
        `Besok: ${tomorrowEvents
          .slice(0, 2)
          .map((e) => `${e.startTime} ${e.title}`)
          .join(', ')}${tomorrowEvents.length > 2 ? ` (+${tomorrowEvents.length - 2} lainnya)` : ''}`
      );
    }

    return this.recordAndDispatch({
      kind: 'system',
      title,
      body: lines.join('\n'),
      sendDesktop: true,
      deliveredOutlookEmail: false,
    });
  }

  sendTestDesktopNotification(): NotificationLogEntry {
    const events = this.storage.getEvents();
    const todayISO = formatLocalDateISO(new Date());
    const todayCount = getEventsForDate(events, todayISO).length;
    const tomorrowCount = getEventsForDate(events, addDaysISO(todayISO, 1)).length;

    return this.recordAndDispatch({
      kind: 'system',
      title: 'Tes Notifikasi Laptop KalaKampus Berhasil!',
      body: `Notifikasi otomatis aktif di latar belakang. Hari ini: ${todayCount} agenda • Besok: ${tomorrowCount} agenda.`,
      sendDesktop: true,
      deliveredOutlookEmail: false,
    });
  }

  /**
   * Core scheduler tick — testable directly with any injected Date.
   */
  async tick(now: Date = new Date()): Promise<NotificationLogEntry[]> {
    const settings = this.storage.getSettings();
    const notifCfg = settings.notifications;
    const todayISO = formatLocalDateISO(now);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const emitted: NotificationLogEntry[] = [];

    if (this.lastTickDateISO && this.lastTickDateISO !== todayISO) {
      this.dispatcher.onDayChanged?.(todayISO);
    }
    this.lastTickDateISO = todayISO;

    // 0. Periodic Background Google Calendar 2-Way Sync (so events added from phone notify on laptop!)
    const gcalIntervalMs = Math.max(5, settings.google.syncIntervalMinutes || 15) * 60_000;
    if (
      this.dispatcher.syncGoogleCalendar &&
      now.getTime() - this.lastGoogleSyncMs >= gcalIntervalMs
    ) {
      this.lastGoogleSyncMs = now.getTime();
      try {
        const synced = await this.dispatcher.syncGoogleCalendar();
        if (synced) {
          this.dispatcher.onEventsUpdated?.();
        }
      } catch {
        // Silent retry on next interval
      }
    }

    const events = this.storage.getEvents();

    // 1. Today's Schedule Briefing ("Jadwal Hari Ini")
    if (notifCfg.enableTodayBriefing) {
      const targetMin = parseHHmmToMinutes(notifCfg.todayBriefingTime, 7 * 60);
      const dispatchKey = `today-briefing:${todayISO}`;
      if (nowMinutes >= targetMin && !this.storage.hasDispatchedKey(dispatchKey)) {
        const entry = await this.triggerBriefing('today-briefing', {
          referenceDate: now,
          sendEmail: notifCfg.sendTodayBriefingEmail && settings.outlook.sendScheduleDigestToEmail,
        });
        this.storage.markDispatchedKey(dispatchKey);
        emitted.push(entry);
      }
    }

    // 2. Tomorrow's Schedule Preview ("Jadwal Besok")
    if (notifCfg.enableTomorrowBriefing) {
      const targetMin = parseHHmmToMinutes(notifCfg.tomorrowBriefingTime, 20 * 60);
      const dispatchKey = `tomorrow-briefing:${todayISO}`;
      if (nowMinutes >= targetMin && !this.storage.hasDispatchedKey(dispatchKey)) {
        const entry = await this.triggerBriefing('tomorrow-briefing', {
          referenceDate: now,
          sendEmail: notifCfg.sendTomorrowBriefingEmail && settings.outlook.sendScheduleDigestToEmail,
        });
        this.storage.markDispatchedKey(dispatchKey);
        emitted.push(entry);
      }
    }

    // 3. Pre-Event Reminders (X minutes before each event today)
    if (notifCfg.enablePreEventReminder) {
      const todayEvents = getEventsForDate(events, todayISO);
      for (const ev of todayEvents) {
        const startMin = parseHHmmToMinutes(ev.startTime, -1);
        if (startMin < 0) continue;
        const leadMin = ev.reminderMinutes ?? notifCfg.preEventMinutes ?? 30;
        const diff = startMin - nowMinutes;
        const dispatchKey = `pre-event:${todayISO}:${ev.id}`;
        if (diff > 0 && diff <= leadMin && !this.storage.hasDispatchedKey(dispatchKey)) {
          const title = `Segera Dimulai (${diff} menit lagi): ${ev.title}`;
          const body = `${ev.startTime} - ${ev.endTime}${ev.location ? ` • ${ev.location}` : ''}`;
          const entry = this.recordAndDispatch({
            kind: 'pre-event',
            title,
            body,
            sendDesktop: notifCfg.enableDesktopNotifications,
            deliveredOutlookEmail: false,
            relatedEventId: ev.id,
          });
          this.storage.markDispatchedKey(dispatchKey);
          emitted.push(entry);
        }
      }
    }

    // 4. Campus Outlook Email Monitoring
    const pollIntervalMs = Math.max(1, settings.outlook.pollIntervalMinutes || 3) * 60_000;
    if (
      settings.outlook.notifyOnNewEmail &&
      this.outlook.isConnected() &&
      now.getTime() - this.lastOutlookPollMs >= pollIntervalMs
    ) {
      this.lastOutlookPollMs = now.getTime();
      try {
        const { newlyArrived } = await this.outlook.fetchInbox();
        if (newlyArrived.length > 0) {
          this.dispatcher.onEmailsUpdated?.();
          for (const mail of newlyArrived.slice(0, 5)) {
            const prefix = mail.isImportant ? '[Penting] Email Kampus' : 'Email Outlook Kampus';
            const entry = this.recordAndDispatch({
              kind: 'outlook-email',
              title: `${prefix}: ${mail.subject}`,
              body: `Dari ${mail.fromName} — ${mail.preview}`,
              sendDesktop: notifCfg.enableDesktopNotifications,
              deliveredOutlookEmail: false,
              relatedEmailId: mail.id,
            });
            emitted.push(entry);
          }
        }
      } catch {
        // Silent retry on next interval so network blips don't crash scheduler
      }
    }

    return emitted;
  }

  /**
   * Manually or automatically dispatches Today / Tomorrow schedule briefing.
   */
  async triggerBriefing(
    kind: 'today-briefing' | 'tomorrow-briefing',
    options?: { referenceDate?: Date; sendEmail?: boolean }
  ): Promise<NotificationLogEntry> {
    const settings = this.storage.getSettings();
    const events = this.storage.getEvents();
    const digest = buildScheduleDigest(
      events,
      kind,
      options?.referenceDate || new Date(),
      settings.userName || 'Mahasiswa'
    );

    let deliveredOutlookEmail = false;
    if (options?.sendEmail && (this.outlook.isConnected() || settings.outlook.campusEmail.includes('@'))) {
      try {
        await this.outlook.sendScheduleEmail({
          subject: digest.emailSubject,
          text: digest.emailText,
          html: digest.emailHtml,
        });
        deliveredOutlookEmail = true;
      } catch {
        deliveredOutlookEmail = false;
      }
    }

    return this.recordAndDispatch({
      kind,
      title: digest.desktopTitle,
      body: digest.desktopBody,
      sendDesktop: settings.notifications.enableDesktopNotifications,
      deliveredOutlookEmail,
    });
  }

  private recordAndDispatch(params: {
    kind: NotificationKind;
    title: string;
    body: string;
    sendDesktop: boolean;
    deliveredOutlookEmail: boolean;
    relatedEventId?: string;
    relatedEmailId?: string;
  }): NotificationLogEntry {
    if (params.sendDesktop) {
      this.dispatcher.showDesktopNotification(params.title, params.body);
    }

    const entry: NotificationLogEntry = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: params.kind,
      title: params.title,
      body: params.body,
      createdAt: new Date().toISOString(),
      deliveredDesktop: params.sendDesktop,
      deliveredOutlookEmail: params.deliveredOutlookEmail,
      read: false,
      relatedEventId: params.relatedEventId,
      relatedEmailId: params.relatedEmailId,
    };

    this.storage.addNotification(entry);
    this.dispatcher.onLogAdded?.(entry);
    return entry;
  }
}

export function parseHHmmToMinutes(value: string, fallback: number): number {
  const match = value?.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
  return h * 60 + m;
}
