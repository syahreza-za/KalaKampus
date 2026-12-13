import fs from 'node:fs';
import path from 'node:path';
import {
  AppSettings,
  DEFAULT_SETTINGS,
  NotificationLogEntry,
  OutlookEmailMessage,
  ScheduleEvent,
} from '../shared/types';
import { addDaysISO, formatLocalDateISO } from '../shared/scheduleParser';

export interface GoogleTokens {
  access_token?: string | null;
  refresh_token?: string | null;
  expiry_date?: number | null;
  scope?: string;
  token_type?: string | null;
}

export interface OutlookTokens {
  access_token: string;
  refresh_token?: string;
  expires_at: number;
  scope?: string;
  accountEmail?: string;
}

export interface PersistedDatabase {
  version: number;
  events: ScheduleEvent[];
  emails: OutlookEmailMessage[];
  notifications: NotificationLogEntry[];
  settings: AppSettings;
  googleTokens?: GoogleTokens;
  outlookTokens?: OutlookTokens;
  sentDispatchKeys: string[];
  seenEmailIds: string[];
}

function createStarterEvents(referenceDate: Date = new Date()): ScheduleEvent[] {
  const today = formatLocalDateISO(referenceDate);
  const tomorrow = addDaysISO(today, 1);
  const dayAfter = addDaysISO(today, 2);
  const nowIso = new Date().toISOString();

  return [
    {
      id: 'evt-starter-1',
      title: 'Pemrograman Berorientasi Objek',
      date: today,
      startTime: '08:00',
      endTime: '09:40',
      location: 'Gedung Teknik R.302',
      description: 'Materi Design Pattern & Studi Kasus Desktop App (3 SKS)',
      category: 'kuliah',
      recurrence: 'weekly',
      recurrenceWeeks: 14,
      source: 'manual',
      reminderMinutes: 30,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-starter-2',
      title: 'Praktikum Basis Data Lanjut',
      date: today,
      startTime: '13:30',
      endTime: '15:30',
      location: 'Lab Komputer 2',
      description: 'Bawa modul indexing PostgreSQL dan laptop',
      category: 'kuliah',
      recurrence: 'weekly',
      recurrenceWeeks: 14,
      source: 'manual',
      reminderMinutes: 30,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-starter-3',
      title: 'Deadline Pengumpulan Laporan Praktikum',
      date: tomorrow,
      startTime: '10:00',
      endTime: '11:00',
      location: 'Portal E-Learning Kampus',
      description: 'Upload PDF + repositori GitHub sebelum pukul 10:00 WIB',
      category: 'tugas',
      recurrence: 'none',
      source: 'outlook-email',
      reminderMinutes: 60,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-starter-4',
      title: 'Kecerdasan Buatan & Visi Komputer',
      date: tomorrow,
      startTime: '13:00',
      endTime: '14:40',
      location: 'Gedung FTI R.205',
      description: 'Presentasi kelompok model Vision Lokal (Ollama / OCR)',
      category: 'kuliah',
      recurrence: 'weekly',
      recurrenceWeeks: 14,
      source: 'ai-photo',
      reminderMinutes: 30,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'evt-starter-5',
      title: 'Rapat Koordinasi Panitia Seminar Nasional',
      date: dayAfter,
      startTime: '16:00',
      endTime: '17:30',
      location: 'Ruang Himpunan Lt. 2',
      description: 'Finalisasi rundown pembicara dan publikasi poster',
      category: 'organisasi',
      recurrence: 'none',
      source: 'manual',
      reminderMinutes: 30,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

function createStarterEmails(): OutlookEmailMessage[] {
  const now = Date.now();
  return [
    {
      id: 'demo-mail-1',
      subject: '[Penting] Pengingat Deadline Laporan Praktikum Basis Data Besok Pukul 10.00',
      fromName: 'Dr. Hendra Wijaya (Dosen)',
      fromAddress: 'hendra.wijaya@kampus.ac.id',
      receivedAt: new Date(now - 1000 * 60 * 42).toISOString(),
      preview: 'Mohon seluruh mahasiswa kelas B mengunggah laporan praktikum paling lambat besok pukul 10:00 WIB di e-learning.',
      bodyText:
        'Halo mahasiswa kelas B,\n\nSebagai pengingat, deadline pengumpulan laporan praktikum Basis Data Lanjut adalah besok pukul 10:00 - 11:00 WIB di Portal E-Learning Kampus.\nPastikan menyertakan file PDF dan tautan repositori.\n\nSalam,\nDr. Hendra Wijaya',
      isRead: false,
      isImportant: true,
      matchedKeywords: ['deadline', 'praktikum', 'dosen'],
      source: 'demo',
    },
    {
      id: 'demo-mail-2',
      subject: 'Perubahan Ruangan Kuliah Kecerdasan Buatan — Gedung FTI R.205',
      fromName: 'Akademik Fakultas Teknik',
      fromAddress: 'akademik.fti@kampus.ac.id',
      receivedAt: new Date(now - 1000 * 60 * 185).toISOString(),
      preview: 'Diberitahukan bahwa kelas Kecerdasan Buatan dipindahkan ke Gedung FTI R.205 pukul 13:00 - 14:40 WIB.',
      bodyText:
        'Yth. Mahasiswa FTI,\n\nDiberitahukan bahwa perkuliahan Kecerdasan Buatan besok pukul 13:00 - 14:40 WIB dipindahkan ke Gedung FTI R.205 karena pemeliharaan proyektor di ruang lama.\n\nTerima kasih,\nBagian Akademik FTI',
      isRead: false,
      isImportant: true,
      matchedKeywords: ['kuliah', 'jadwal'],
      source: 'demo',
    },
    {
      id: 'demo-mail-3',
      subject: 'Pembukaan Pendaftaran Beasiswa Prestasi Semester Genap',
      fromName: 'Kemahasiswaan & Beasiswa',
      fromAddress: 'kemahasiswaan@kampus.ac.id',
      receivedAt: new Date(now - 1000 * 60 * 60 * 9).toISOString(),
      preview: 'Pendaftaran beasiswa prestasi dibuka hingga akhir bulan. Lengkapi transkrip dan surat rekomendasi.',
      bodyText:
        'Halo rekan mahasiswa,\n\nPendaftaran Beasiswa Prestasi Semester Genap telah dibuka. Silakan unggah berkas transkrip nilai dan CV sebelum tanggal 28 bulan ini melalui portal kemahasiswaan.',
      isRead: true,
      isImportant: true,
      matchedKeywords: ['beasiswa', 'nilai'],
      source: 'demo',
    },
  ];
}

export class StorageService {
  private readonly filePath: string;
  private db: PersistedDatabase;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.filePath = path.join(userDataDir, 'kalakampus-db.json');
    this.db = this.loadFromDisk();
  }

  private loadFromDisk(): PersistedDatabase {
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
        return {
          version: 1,
          events: Array.isArray(parsed.events) ? parsed.events : createStarterEvents(),
          emails: Array.isArray(parsed.emails) ? parsed.emails : createStarterEmails(),
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          settings: this.mergeSettings(parsed.settings),
          googleTokens: parsed.googleTokens,
          outlookTokens: parsed.outlookTokens,
          sentDispatchKeys: Array.isArray(parsed.sentDispatchKeys) ? parsed.sentDispatchKeys : [],
          seenEmailIds: Array.isArray(parsed.seenEmailIds) ? parsed.seenEmailIds : [],
        };
      } catch {
        // Corrupted file fallback
      }
    }

    const initial: PersistedDatabase = {
      version: 1,
      events: createStarterEvents(),
      emails: createStarterEmails(),
      notifications: [],
      settings: structuredClone(DEFAULT_SETTINGS),
      sentDispatchKeys: [],
      seenEmailIds: ['demo-mail-1', 'demo-mail-2', 'demo-mail-3'],
    };
    this.db = initial;
    this.saveToDisk();
    return initial;
  }

  private mergeSettings(partial?: Partial<AppSettings>): AppSettings {
    if (!partial) return structuredClone(DEFAULT_SETTINGS);
    const mergedOutlook = { ...DEFAULT_SETTINGS.outlook, ...(partial.outlook || {}) };
    // Auto-migrate v1.0.0 users who had default 'graph' mode without Entra Client ID
    if (mergedOutlook.mode === 'graph' && !mergedOutlook.graphClientId.trim()) {
      mergedOutlook.mode = 'web-session';
    }
    return {
      ...DEFAULT_SETTINGS,
      ...partial,
      google: { ...DEFAULT_SETTINGS.google, ...(partial.google || {}) },
      localAi: { ...DEFAULT_SETTINGS.localAi, ...(partial.localAi || {}) },
      outlook: mergedOutlook,
      notifications: { ...DEFAULT_SETTINGS.notifications, ...(partial.notifications || {}) },
    };
  }

  private saveToDisk(): void {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.db, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getEvents(): ScheduleEvent[] {
    return [...this.db.events];
  }

  saveEvent(event: ScheduleEvent): ScheduleEvent {
    const idx = this.db.events.findIndex((e) => e.id === event.id);
    if (idx >= 0) {
      this.db.events[idx] = event;
    } else {
      this.db.events.push(event);
    }
    this.saveToDisk();
    return event;
  }

  saveEventsBatch(events: ScheduleEvent[]): ScheduleEvent[] {
    for (const ev of events) {
      const idx = this.db.events.findIndex((e) => e.id === ev.id);
      if (idx >= 0) {
        this.db.events[idx] = ev;
      } else {
        this.db.events.push(ev);
      }
    }
    this.saveToDisk();
    return events;
  }

  deleteEvent(eventId: string): boolean {
    const before = this.db.events.length;
    this.db.events = this.db.events.filter((e) => e.id !== eventId);
    if (this.db.events.length !== before) {
      this.saveToDisk();
      return true;
    }
    return false;
  }

  getEmails(): OutlookEmailMessage[] {
    return [...this.db.emails].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }

  setEmails(emails: OutlookEmailMessage[]): void {
    this.db.emails = emails;
    this.saveToDisk();
  }

  markEmailRead(emailId: string): void {
    const found = this.db.emails.find((m) => m.id === emailId);
    if (found) {
      found.isRead = true;
      this.saveToDisk();
    }
  }

  getSeenEmailIds(): Set<string> {
    return new Set(this.db.seenEmailIds);
  }

  addSeenEmailIds(ids: string[]): void {
    const set = new Set(this.db.seenEmailIds);
    for (const id of ids) set.add(id);
    // Keep last 500 IDs
    this.db.seenEmailIds = Array.from(set).slice(-500);
    this.saveToDisk();
  }

  getNotifications(): NotificationLogEntry[] {
    return [...this.db.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  addNotification(entry: NotificationLogEntry): NotificationLogEntry {
    this.db.notifications.unshift(entry);
    this.db.notifications = this.db.notifications.slice(0, 150);
    this.saveToDisk();
    return entry;
  }

  markAllNotificationsRead(): void {
    for (const n of this.db.notifications) {
      n.read = true;
    }
    this.saveToDisk();
  }

  getSettings(): AppSettings {
    return structuredClone(this.db.settings);
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    this.db.settings = this.mergeSettings({
      ...this.db.settings,
      ...partial,
      google: { ...this.db.settings.google, ...(partial.google || {}) },
      localAi: { ...this.db.settings.localAi, ...(partial.localAi || {}) },
      outlook: { ...this.db.settings.outlook, ...(partial.outlook || {}) },
      notifications: { ...this.db.settings.notifications, ...(partial.notifications || {}) },
    });
    this.saveToDisk();
    return this.getSettings();
  }

  getGoogleTokens(): GoogleTokens | undefined {
    return this.db.googleTokens;
  }

  setGoogleTokens(tokens?: GoogleTokens): void {
    this.db.googleTokens = tokens;
    this.saveToDisk();
  }

  getOutlookTokens(): OutlookTokens | undefined {
    return this.db.outlookTokens;
  }

  setOutlookTokens(tokens?: OutlookTokens): void {
    this.db.outlookTokens = tokens;
    this.saveToDisk();
  }

  hasDispatchedKey(key: string): boolean {
    return this.db.sentDispatchKeys.includes(key);
  }

  markDispatchedKey(key: string): void {
    if (!this.db.sentDispatchKeys.includes(key)) {
      this.db.sentDispatchKeys.push(key);
      this.db.sentDispatchKeys = this.db.sentDispatchKeys.slice(-500);
      this.saveToDisk();
    }
  }
}
