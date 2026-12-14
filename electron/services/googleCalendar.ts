import http from 'node:http';
import crypto from 'node:crypto';
import { google, calendar_v3 } from 'googleapis';
import { StorageService } from './storageService';
import { ScheduleEvent, SyncResult } from '../shared/types';
import { addMinutesToTime, formatLocalDateISO, inferCategory } from '../shared/scheduleParser';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/gmail.send',
];

export class GoogleCalendarService {
  private readonly storage: StorageService;
  private readonly openExternalUrl: (url: string) => Promise<void> | void;

  constructor(storage: StorageService, openExternalUrl: (url: string) => Promise<void> | void) {
    this.storage = storage;
    this.openExternalUrl = openExternalUrl;
  }

  isConnected(): boolean {
    const tokens = this.storage.getGoogleTokens();
    return Boolean(tokens && (tokens.refresh_token || tokens.access_token));
  }

  private createOAuthClient(redirectUri?: string) {
    const { google: cfg } = this.storage.getSettings();
    if (!cfg.clientId || !cfg.clientSecret) {
      throw new Error(
        'Google Client ID dan Client Secret belum diisi. Masukkan kredensial OAuth Desktop Google Cloud di Pengaturan terlebih dahulu.'
      );
    }
    const client = new google.auth.OAuth2(cfg.clientId.trim(), cfg.clientSecret.trim(), redirectUri);
    const savedTokens = this.storage.getGoogleTokens();
    if (savedTokens) {
      client.setCredentials(savedTokens);
    }
    client.on('tokens', (newTokens) => {
      const existing = this.storage.getGoogleTokens() || {};
      this.storage.setGoogleTokens({
        ...existing,
        ...newTokens,
      });
    });
    return client;
  }

  /**
   * Runs standard Desktop OAuth2 loopback flow (http://127.0.0.1:<port>/oauth/callback).
   */
  async connectWithLoopbackOAuth(): Promise<{ email?: string }> {
    const state = crypto.randomBytes(16).toString('hex');

    return new Promise((resolve, reject) => {
      const server = http.createServer();
      let timeoutHandle: NodeJS.Timeout | undefined;

      server.listen(0, '127.0.0.1', async () => {
        const address = server.address();
        if (!address || typeof address === 'string') {
          server.close();
          reject(new Error('Gagal membuka port loopback OAuth lokal.'));
          return;
        }
        const redirectUri = `http://127.0.0.1:${address.port}/oauth/callback`;
        let oauth2Client;
        try {
          oauth2Client = this.createOAuthClient(redirectUri);
        } catch (err) {
          server.close();
          reject(err);
          return;
        }

        const authUrl = oauth2Client.generateAuthUrl({
          access_type: 'offline',
          prompt: 'consent',
          scope: GOOGLE_SCOPES,
          state,
        });

        server.on('request', async (req, res) => {
          try {
            const url = new URL(req.url || '/', redirectUri);
            if (url.pathname !== '/oauth/callback') {
              res.writeHead(404);
              res.end('Not Found');
              return;
            }
            const code = url.searchParams.get('code');
            const returnedState = url.searchParams.get('state');
            const errorParam = url.searchParams.get('error');

            if (errorParam) {
              res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end('<h2>Autentikasi Google Calendar dibatalkan.</h2><p>Anda dapat menutup tab ini.</p>');
              clearTimeout(timeoutHandle);
              server.close();
              reject(new Error(`Google OAuth dibatalkan: ${errorParam}`));
              return;
            }

            if (!code || returnedState !== state) {
              res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end('<h2>State OAuth tidak valid.</h2>');
              clearTimeout(timeoutHandle);
              server.close();
              reject(new Error('Kode atau state OAuth Google tidak valid.'));
              return;
            }

            const { tokens } = await oauth2Client!.getToken(code);
            oauth2Client!.setCredentials(tokens);
            this.storage.setGoogleTokens(tokens);

            let email: string | undefined;
            try {
              const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
              const userInfo = await oauth2.userinfo.get();
              email = userInfo.data.email || undefined;
            } catch {
              // Optional profile lookup
            }

            const settings = this.storage.getSettings();
            this.storage.updateSettings({
              google: {
                ...settings.google,
                connectedEmail: email,
                connectedAt: new Date().toISOString(),
              },
            });

            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              '<div style="font-family:sans-serif;max-width:460px;margin:60px auto;text-align:center;">' +
                '<h2 style="color:#0f766e;">Google Calendar Terhubung!</h2>' +
                '<p>KalaKampus siap menyinkronkan jadwal Anda secara otomatis. Tab ini boleh ditutup.</p>' +
                '</div>'
            );

            clearTimeout(timeoutHandle);
            server.close();
            resolve({ email });
          } catch (err) {
            res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Terjadi kesalahan saat menukar token OAuth.');
            clearTimeout(timeoutHandle);
            server.close();
            reject(err);
          }
        });

        timeoutHandle = setTimeout(() => {
          server.close();
          reject(new Error('Waktu autentikasi Google OAuth habis (3 menit). Silakan coba lagi.'));
        }, 180_000);

        await this.openExternalUrl(authUrl);
      });
    });
  }

  disconnect(): void {
    this.storage.setGoogleTokens(undefined);
    const settings = this.storage.getSettings();
    this.storage.updateSettings({
      google: {
        ...settings.google,
        connectedEmail: undefined,
        connectedAt: undefined,
      },
    });
  }

  async pushEventToGoogle(event: ScheduleEvent): Promise<ScheduleEvent> {
    if (!this.isConnected()) return event;
    const auth = this.createOAuthClient();
    const calendar = google.calendar({ version: 'v3', auth });
    const calendarId = this.storage.getSettings().google.calendarId || 'primary';
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';

    const requestBody: calendar_v3.Schema$Event = {
      summary: event.title,
      location: event.location || undefined,
      description: [event.description, `[KalaKampus:${event.category}]`].filter(Boolean).join('\n'),
      start: {
        dateTime: formatLocalRfc3339(event.date, event.startTime),
        timeZone,
      },
      end: {
        dateTime: formatLocalRfc3339(event.date, event.endTime),
        timeZone,
      },
      recurrence:
        event.recurrence === 'weekly'
          ? [`RRULE:FREQ=WEEKLY;COUNT=${event.recurrenceWeeks || 14}`]
          : event.recurrence === 'daily'
            ? ['RRULE:FREQ=DAILY;COUNT=14']
            : undefined,
      reminders:
        event.reminderMinutes !== undefined
          ? {
              useDefault: false,
              overrides: [{ method: 'popup', minutes: event.reminderMinutes }],
            }
          : { useDefault: true },
    };

    let response;
    if (event.googleEventId) {
      response = await calendar.events.update({
        calendarId,
        eventId: event.googleEventId,
        requestBody,
      });
    } else {
      response = await calendar.events.insert({
        calendarId,
        requestBody,
      });
    }

    const updated: ScheduleEvent = {
      ...event,
      googleEventId: response.data.id || event.googleEventId,
      googleCalendarId: calendarId,
      syncedToGoogle: true,
      updatedAt: new Date().toISOString(),
    };
    this.storage.saveEvent(updated);
    return updated;
  }

  async deleteGoogleEvent(event: ScheduleEvent): Promise<void> {
    if (!this.isConnected() || !event.googleEventId) return;
    const auth = this.createOAuthClient();
    const calendar = google.calendar({ version: 'v3', auth });
    const calendarId = event.googleCalendarId || this.storage.getSettings().google.calendarId || 'primary';
    try {
      await calendar.events.delete({
        calendarId,
        eventId: event.googleEventId,
      });
    } catch {
      // Event may already be deleted remotely
    }
  }

  /**
   * 2-Way Sync between local database and Google Calendar.
   */
  async syncTwoWay(): Promise<SyncResult> {
    if (!this.isConnected()) {
      throw new Error('Google Calendar belum terhubung. Hubungkan akun Google terlebih dahulu di menu Pengaturan.');
    }

    const auth = this.createOAuthClient();
    const calendar = google.calendar({ version: 'v3', auth });
    const calendarId = this.storage.getSettings().google.calendarId || 'primary';

    const errors: string[] = [];
    let pulled = 0;
    let pushed = 0;
    let updated = 0;

    // 1. Pull upcoming & recent Google Calendar events (-14 days to +90 days)
    const timeMin = new Date(Date.now() - 14 * 86400_000).toISOString();
    const timeMax = new Date(Date.now() + 90 * 86400_000).toISOString();

    const listRes = await calendar.events.list({
      calendarId,
      timeMin,
      timeMax,
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 250,
    });

    const localEvents = this.storage.getEvents();
    const byGoogleId = new Map<string, ScheduleEvent>();
    for (const ev of localEvents) {
      if (ev.googleEventId) byGoogleId.set(ev.googleEventId, ev);
    }

    for (const gEvent of listRes.data.items || []) {
      if (!gEvent.id || gEvent.status === 'cancelled') continue;
      // Avoid duplicating expanded Google instances when the master recurring event is already tracked locally
      if (gEvent.recurringEventId && byGoogleId.has(gEvent.recurringEventId)) {
        continue;
      }
      const mapped = mapGoogleEventToLocal(gEvent, calendarId);
      if (!mapped) continue;

      const existing = byGoogleId.get(gEvent.id);
      if (!existing) {
        this.storage.saveEvent(mapped);
        pulled += 1;
      } else {
        const merged: ScheduleEvent = {
          ...existing,
          title: mapped.title,
          date: mapped.date,
          startTime: mapped.startTime,
          endTime: mapped.endTime,
          location: mapped.location || existing.location,
          description: mapped.description || existing.description,
          syncedToGoogle: true,
          updatedAt: new Date().toISOString(),
        };
        this.storage.saveEvent(merged);
        updated += 1;
      }
    }

    // 2. Push local unsynced events to Google Calendar
    const refreshedLocal = this.storage.getEvents();
    for (const ev of refreshedLocal) {
      if (!ev.googleEventId) {
        try {
          await this.pushEventToGoogle(ev);
          pushed += 1;
        } catch (err) {
          errors.push(`Gagal push "${ev.title}": ${(err as Error).message}`);
        }
      }
    }

    const syncedAt = new Date().toISOString();
    const settings = this.storage.getSettings();
    this.storage.updateSettings({
      google: {
        ...settings.google,
        lastSyncAt: syncedAt,
      },
    });

    return { pulled, pushed, updated, errors, syncedAt };
  }

  /**
   * Sends a schedule notification email (e.g. to the student's campus Outlook address)
   * using the already connected Google account via Gmail API — zero campus Entra admin required!
   */
  async sendEmailViaGmail(params: {
    toAddress: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<{ delivered: boolean; recipient: string }> {
    if (!this.isConnected()) {
      throw new Error('Akun Google belum terhubung. Hubungkan Google di Pengaturan untuk mengirim pengingat email.');
    }
    const auth = this.createOAuthClient();
    const gmail = google.gmail({ version: 'v1', auth });
    const boundary = `kalakampus_${Date.now()}`;
    const encodedSubject = `=?UTF-8?B?${Buffer.from(params.subject, 'utf-8').toString('base64')}?=`;

    const mimeLines = [
      `To: ${params.toAddress}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(params.text, 'utf-8').toString('base64'),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(params.html, 'utf-8').toString('base64'),
      '',
      `--${boundary}--`,
    ];

    const raw = Buffer.from(mimeLines.join('\r\n'), 'utf-8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });

    return { delivered: true, recipient: params.toAddress };
  }

  /**
   * Export local schedules as standard .ics (iCalendar) file for Google Calendar / Apple / Outlook import.
   */
  exportToIcs(events: ScheduleEvent[]): string {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//KalaKampus//Campus Schedule Desktop//ID',
      'CALSCALE:GREGORIAN',
    ];

    for (const ev of events) {
      const compactDate = ev.date.replace(/-/g, '');
      const compactStart = ev.startTime.replace(':', '') + '00';
      const compactEnd = ev.endTime.replace(':', '') + '00';
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${ev.id}@kalakampus.local`);
      lines.push(`DTSTART:${compactDate}T${compactStart}`);
      lines.push(`DTEND:${compactDate}T${compactEnd}`);
      lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
      if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
      if (ev.description) lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
      if (ev.recurrence === 'weekly') {
        lines.push(`RRULE:FREQ=WEEKLY;COUNT=${ev.recurrenceWeeks || 14}`);
      } else if (ev.recurrence === 'daily') {
        lines.push('RRULE:FREQ=DAILY;COUNT=14');
      }
      lines.push('END:VEVENT');
    }

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  /**
   * Import standard .ics content (e.g. downloaded from Google Calendar or campus portal).
   */
  importFromIcs(icsContent: string): ScheduleEvent[] {
    const blocks = icsContent.split(/BEGIN:VEVENT/i).slice(1);
    const created: ScheduleEvent[] = [];
    const nowIso = new Date().toISOString();

    for (const block of blocks) {
      const summary = matchIcsField(block, 'SUMMARY');
      const dtstart = matchIcsField(block, 'DTSTART');
      const dtend = matchIcsField(block, 'DTEND');
      const location = matchIcsField(block, 'LOCATION');
      const description = matchIcsField(block, 'DESCRIPTION');
      const rrule = matchIcsField(block, 'RRULE');

      if (!summary || !dtstart) continue;
      const parsedStart = parseIcsDateTime(dtstart);
      if (!parsedStart) continue;
      const parsedEnd = dtend ? parseIcsDateTime(dtend) : null;

      const event: ScheduleEvent = {
        id: `ics-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: summary,
        date: parsedStart.date,
        startTime: parsedStart.time,
        endTime: parsedEnd?.time || addMinutesToTime(parsedStart.time, 90),
        location: location || undefined,
        description: description || undefined,
        category: inferCategory(`${summary} ${description || ''}`),
        recurrence: rrule?.includes('FREQ=WEEKLY') ? 'weekly' : rrule?.includes('FREQ=DAILY') ? 'daily' : 'none',
        recurrenceWeeks: rrule?.includes('FREQ=WEEKLY') ? 14 : undefined,
        source: 'ics',
        reminderMinutes: 30,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      created.push(event);
    }

    if (created.length > 0) {
      this.storage.saveEventsBatch(created);
    }
    return created;
  }
}

export function mapGoogleEventToLocal(
  gEvent: calendar_v3.Schema$Event,
  calendarId: string
): ScheduleEvent | null {
  const title = gEvent.summary?.trim();
  if (!title) return null;

  let dateISO: string;
  let startTime = '08:00';
  let endTime = '09:30';

  if (gEvent.start?.dateTime) {
    const startDt = new Date(gEvent.start.dateTime);
    dateISO = formatLocalDateISO(startDt);
    startTime = `${String(startDt.getHours()).padStart(2, '0')}:${String(startDt.getMinutes()).padStart(2, '0')}`;
    if (gEvent.end?.dateTime) {
      const endDt = new Date(gEvent.end.dateTime);
      const endDateISO = formatLocalDateISO(endDt);
      if (endDateISO > dateISO) {
        endTime = '23:59';
      } else {
        endTime = `${String(endDt.getHours()).padStart(2, '0')}:${String(endDt.getMinutes()).padStart(2, '0')}`;
      }
    } else {
      endTime = addMinutesToTime(startTime, 60);
    }
  } else if (gEvent.start?.date) {
    dateISO = gEvent.start.date;
    startTime = '08:00';
    endTime = '09:00';
  } else {
    return null;
  }

  const nowIso = new Date().toISOString();
  return {
    id: `gcal-${gEvent.id}`,
    title,
    date: dateISO,
    startTime,
    endTime,
    location: gEvent.location || undefined,
    description: gEvent.description || undefined,
    category: inferCategory(`${title} ${gEvent.description || ''}`),
    recurrence: 'none',
    source: 'google',
    googleEventId: gEvent.id || undefined,
    googleCalendarId: calendarId,
    syncedToGoogle: true,
    reminderMinutes: 30,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Formats a local date (YYYY-MM-DD) + time (HH:mm) as RFC3339 with the host's explicit UTC offset,
 * preventing timezone drift when pushing events to Google Calendar.
 */
export function formatLocalRfc3339(dateISO: string, timeHHmm: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const [hh, mm] = timeHHmm.split(':').map(Number);
  const localDt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);
  const offsetMinutes = -localDt.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetH = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offsetM = String(absOffset % 60).padStart(2, '0');
  return `${dateISO}T${timeHHmm}:00${sign}${offsetH}:${offsetM}`;
}

function escapeIcsText(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function matchIcsField(block: string, fieldName: string): string | undefined {
  const unfolded = block.replace(/\r?\n[ \t]/g, '');
  const regex = new RegExp(`^${fieldName}(?:;[^:]*)?:(.*)$`, 'im');
  const match = unfolded.match(regex);
  return match ? match[1].trim().replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';') : undefined;
}

export function parseIcsDateTime(raw: string): { date: string; time: string } | null {
  const m = raw.trim().match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(?:(\d{2}))?(Z)?)?/i);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hasTime = Boolean(m[4] && m[5]);
  const isUtc = Boolean(m[7] && m[7].toUpperCase() === 'Z');

  if (hasTime && isUtc) {
    const dt = new Date(Date.UTC(year, month - 1, day, Number(m[4]), Number(m[5]), Number(m[6] || 0)));
    return {
      date: formatLocalDateISO(dt),
      time: `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`,
    };
  }

  return {
    date: `${m[1]}-${m[2]}-${m[3]}`,
    time: hasTime ? `${m[4]}:${m[5]}` : '08:00',
  };
}
