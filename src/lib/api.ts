import Tesseract from 'tesseract.js';
import type { KalaKampusDesktopApi } from '../../electron/preload';
import {
  AiExtractionResult,
  AppBootstrapData,
  AppSettings,
  DEFAULT_SETTINGS,
  NotificationLogEntry,
  OllamaStatus,
  OutlookEmailMessage,
  ScheduleEvent,
} from '../../electron/shared/types';
import { addDaysISO, formatLocalDateISO, parseOcrTextToSchedules } from '../../electron/shared/scheduleParser';
import { buildScheduleDigest } from '../../electron/shared/digestBuilder';

declare global {
  interface Window {
    kalakampus?: KalaKampusDesktopApi;
  }
}

const STORAGE_KEY = 'kalakampus_web_fallback_v1';

interface WebStore {
  events: ScheduleEvent[];
  emails: OutlookEmailMessage[];
  notifications: NotificationLogEntry[];
  settings: AppSettings;
  googleConnected: boolean;
  outlookConnected: boolean;
}

function createInitialWebStore(): WebStore {
  const today = formatLocalDateISO(new Date());
  const tomorrow = addDaysISO(today, 1);
  const dayAfter = addDaysISO(today, 2);
  const nowIso = new Date().toISOString();

  return {
    googleConnected: false,
    outlookConnected: false,
    settings: structuredClone(DEFAULT_SETTINGS),
    events: [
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
    ],
    emails: [
      {
        id: 'demo-mail-1',
        subject: '[Penting] Pengingat Deadline Laporan Praktikum Basis Data Besok Pukul 10.00',
        fromName: 'Dr. Hendra Wijaya (Dosen)',
        fromAddress: 'hendra.wijaya@kampus.ac.id',
        receivedAt: new Date(Date.now() - 42 * 60_000).toISOString(),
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
        receivedAt: new Date(Date.now() - 185 * 60_000).toISOString(),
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
        receivedAt: new Date(Date.now() - 540 * 60_000).toISOString(),
        preview: 'Pendaftaran beasiswa prestasi dibuka hingga akhir bulan. Lengkapi transkrip dan surat rekomendasi.',
        bodyText:
          'Halo rekan mahasiswa,\n\nPendaftaran Beasiswa Prestasi Semester Genap telah dibuka. Silakan unggah berkas transkrip nilai dan CV sebelum tanggal 28 bulan ini melalui portal kemahasiswaan.',
        isRead: true,
        isImportant: true,
        matchedKeywords: ['beasiswa', 'nilai'],
        source: 'demo',
      },
    ],
    notifications: [],
  };
}

function loadWebStore(): WebStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as WebStore;
  } catch {
    // ignore
  }
  const init = createInitialWebStore();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
  return init;
}

function saveWebStore(store: WebStore): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function createWebFallbackApi(): KalaKampusDesktopApi {
  return {
    async bootstrap(): Promise<AppBootstrapData> {
      const store = loadWebStore();
      return {
        isElectron: false,
        ...store,
      };
    },
    async listEvents() {
      return loadWebStore().events;
    },
    async saveEvent(event) {
      const store = loadWebStore();
      const nowIso = new Date().toISOString();
      const item: ScheduleEvent = {
        ...event,
        id: event.id || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: event.createdAt || nowIso,
        updatedAt: nowIso,
      };
      const idx = store.events.findIndex((e) => e.id === item.id);
      if (idx >= 0) store.events[idx] = item;
      else store.events.push(item);
      saveWebStore(store);
      return item;
    },
    async saveEventsBatch(events) {
      const store = loadWebStore();
      const nowIso = new Date().toISOString();
      const prepared = events.map((ev, i) => ({
        ...ev,
        id: ev.id || `evt-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: ev.createdAt || nowIso,
        updatedAt: nowIso,
      }));
      store.events.push(...prepared);
      saveWebStore(store);
      return prepared;
    },
    async deleteEvent(eventId) {
      const store = loadWebStore();
      store.events = store.events.filter((e) => e.id !== eventId);
      saveWebStore(store);
      return true;
    },
    async connectGoogle() {
      throw new Error('OAuth loopback Google Calendar berjalan di aplikasi Desktop Electron (npm run start:electron).');
    },
    async disconnectGoogle() {
      const store = loadWebStore();
      store.googleConnected = false;
      saveWebStore(store);
      return { connected: false, settings: store.settings };
    },
    async syncGoogle() {
      throw new Error('Sinkronisasi langsung Google Calendar memerlukan mode Desktop Electron.');
    },
    async exportIcs() {
      return { saved: false };
    },
    async importIcs() {
      return { imported: 0, events: loadWebStore().events };
    },
    async checkOllama(endpointOverride): Promise<OllamaStatus> {
      const endpoint = endpointOverride || loadWebStore().settings.localAi.ollamaEndpoint;
      return {
        available: false,
        endpoint,
        models: [],
        error: 'Mode pratinjau web: jalankan lewat Electron Desktop agar terhubung ke Ollama lokal (127.0.0.1:11434). OCR offline lokal tetap aktif.',
      };
    },
    async extractScheduleFromImage({ base64DataUrl }): Promise<AiExtractionResult> {
      const started = Date.now();
      const ocr = await Tesseract.recognize(base64DataUrl, 'eng');
      const rawText = ocr.data.text || '';
      const items = parseOcrTextToSchedules(rawText, new Date());
      return {
        engine: 'tesseract-ocr',
        modelUsed: 'Tesseract.js Local OCR (Browser)',
        rawText,
        items,
        warnings: items.length === 0 ? ['Tidak ada jam/jadwal terdeteksi otomatis; Anda bisa menambah atau menyunting baris manual.'] : [],
        durationMs: Date.now() - started,
      };
    },
    async extractScheduleFromText(rawText): Promise<AiExtractionResult> {
      const started = Date.now();
      const items = parseOcrTextToSchedules(rawText, new Date());
      return {
        engine: 'rule-parser',
        modelUsed: 'Parser Jadwal Lokal (Offline)',
        rawText,
        items,
        warnings: [],
        durationMs: Date.now() - started,
      };
    },
    async connectOutlookWebSession() {
      throw new Error('Login Outlook Web Kampus berjalan di aplikasi Desktop Electron.');
    },
    async openOutlookWebWindow() {
      window.open('https://outlook.office.com/mail/', '_blank', 'noopener,noreferrer');
      return true;
    },
    async connectOutlookGraph() {
      throw new Error('Autentikasi Microsoft Graph Outlook berjalan di aplikasi Desktop Electron.');
    },
    async disconnectOutlook() {
      const store = loadWebStore();
      store.outlookConnected = false;
      saveWebStore(store);
      return { connected: false, settings: store.settings };
    },
    async fetchOutlookInbox() {
      const store = loadWebStore();
      return { emails: store.emails, newlyArrivedCount: 0, settings: store.settings };
    },
    async markEmailRead(emailId) {
      const store = loadWebStore();
      const mail = store.emails.find((m) => m.id === emailId);
      if (mail) mail.isRead = true;
      saveWebStore(store);
      return store.emails;
    },
    async sendOutlookDigest() {
      throw new Error('Pengiriman email Outlook (Graph/SMTP) memerlukan aplikasi Desktop Electron yang telah dikonfigurasi.');
    },
    async listNotifications() {
      return loadWebStore().notifications;
    },
    async markAllNotificationsRead() {
      const store = loadWebStore();
      store.notifications.forEach((n) => (n.read = true));
      saveWebStore(store);
      return store.notifications;
    },
    async triggerBriefing(kind) {
      const store = loadWebStore();
      const digest = buildScheduleDigest(store.events, kind, new Date(), store.settings.userName);
      const entry: NotificationLogEntry = {
        id: `notif-${Date.now()}`,
        kind,
        title: digest.desktopTitle,
        body: digest.desktopBody,
        createdAt: new Date().toISOString(),
        deliveredDesktop: true,
        deliveredOutlookEmail: false,
        read: false,
      };
      store.notifications.unshift(entry);
      saveWebStore(store);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(entry.title, { body: entry.body });
      }
      return { entry, notifications: store.notifications };
    },
    async testDesktopNotification() {
      const store = loadWebStore();
      const entry: NotificationLogEntry = {
        id: `notif-${Date.now()}`,
        kind: 'system',
        title: 'Tes Notifikasi Laptop KalaKampus Berhasil!',
        body: 'Notifikasi otomatis siap berjalan di laptop Anda.',
        createdAt: new Date().toISOString(),
        deliveredDesktop: true,
        deliveredOutlookEmail: false,
        read: false,
      };
      store.notifications.unshift(entry);
      saveWebStore(store);
      return { entry, notifications: store.notifications };
    },
    async updateSettings(partial) {
      const store = loadWebStore();
      store.settings = {
        ...store.settings,
        ...partial,
        google: { ...store.settings.google, ...(partial.google || {}) },
        localAi: { ...store.settings.localAi, ...(partial.localAi || {}) },
        outlook: { ...store.settings.outlook, ...(partial.outlook || {}) },
        notifications: { ...store.settings.notifications, ...(partial.notifications || {}) },
      };
      saveWebStore(store);
      return store.settings;
    },
    async openExternal(url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    onDeviceCodePrompt: () => () => {},
    onNewNotification: () => () => {},
    onEmailsUpdated: () => () => {},
    onEventsUpdated: () => () => {},
  };
}

export const desktopApi: KalaKampusDesktopApi =
  typeof window !== 'undefined' && window.kalakampus ? window.kalakampus : createWebFallbackApi();
