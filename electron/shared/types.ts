export type EventCategory = 'kuliah' | 'tugas' | 'ujian' | 'organisasi' | 'pribadi';

export type RecurrenceRule = 'none' | 'daily' | 'weekly';

export type EventSource = 'manual' | 'google' | 'ai-photo' | 'outlook-email' | 'ics';

export interface ScheduleEvent {
  id: string;
  title: string;
  /** YYYY-MM-DD in local time */
  date: string;
  /** HH:mm (24h) */
  startTime: string;
  /** HH:mm (24h) */
  endTime: string;
  location?: string;
  description?: string;
  category: EventCategory;
  recurrence: RecurrenceRule;
  /** Optional number of weekly occurrences when created from a KRS/timetable */
  recurrenceWeeks?: number;
  source: EventSource;
  googleEventId?: string;
  googleCalendarId?: string;
  syncedToGoogle?: boolean;
  reminderMinutes?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedScheduleItem {
  id: string;
  selected: boolean;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** Optional weekday label detected from image (e.g. "Senin") */
  dayLabel?: string;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
  category: EventCategory;
  recurrence: RecurrenceRule;
  recurrenceWeeks: number;
  confidence: number;
}

export interface AiExtractionResult {
  engine: 'ollama-vision' | 'tesseract-ocr' | 'ollama-text' | 'rule-parser';
  modelUsed: string;
  rawText: string;
  items: ExtractedScheduleItem[];
  warnings: string[];
  durationMs: number;
}

export interface OllamaStatus {
  available: boolean;
  endpoint: string;
  models: Array<{
    name: string;
    sizeBytes?: number;
    isVision: boolean;
  }>;
  error?: string;
}

export interface OutlookEmailMessage {
  id: string;
  subject: string;
  fromName: string;
  fromAddress: string;
  receivedAt: string;
  preview: string;
  bodyText: string;
  isRead: boolean;
  isImportant: boolean;
  matchedKeywords: string[];
  webLink?: string;
  source: 'web-session' | 'graph' | 'imap' | 'demo';
}

export type NotificationKind = 'today-briefing' | 'tomorrow-briefing' | 'pre-event' | 'outlook-email' | 'system';

export interface NotificationLogEntry {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: string;
  deliveredDesktop: boolean;
  deliveredOutlookEmail: boolean;
  read: boolean;
  relatedEventId?: string;
  relatedEmailId?: string;
}

export interface GoogleCalendarSettings {
  clientId: string;
  clientSecret: string;
  calendarId: string;
  autoSyncOnChange: boolean;
  syncIntervalMinutes: number;
  connectedEmail?: string;
  connectedAt?: string;
  lastSyncAt?: string;
}

export interface LocalAiSettings {
  enginePreference: 'auto' | 'ollama' | 'tesseract';
  ollamaEndpoint: string;
  ollamaVisionModel: string;
  ollamaTextModel: string;
  ocrLanguage: string;
}

export interface OutlookSettings {
  mode: 'web-session' | 'graph' | 'imap-smtp';
  /** True once user signed in to Outlook Web inside Electron without needing Entra Admin */
  webSessionConnected?: boolean;
  /** Microsoft Entra ID / Azure App Registration client ID (public client / device code) */
  graphClientId: string;
  /** 'organizations', 'common', or specific university tenant ID */
  graphTenantId: string;
  campusEmail: string;
  /** IMAP/SMTP credentials (for campuses with IMAP/SMTP enabled) */
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  imapUser: string;
  imapPassword: string;
  pollIntervalMinutes: number;
  notifyOnNewEmail: boolean;
  importantKeywords: string[];
  sendScheduleDigestToEmail: boolean;
  connectedAccount?: string;
  lastCheckedAt?: string;
}

export interface NotificationSettings {
  enableDesktopNotifications: boolean;
  enableTodayBriefing: boolean;
  /** HH:mm */
  todayBriefingTime: string;
  enableTomorrowBriefing: boolean;
  /** HH:mm */
  tomorrowBriefingTime: string;
  enablePreEventReminder: boolean;
  preEventMinutes: number;
  sendTodayBriefingEmail: boolean;
  sendTomorrowBriefingEmail: boolean;
  minimizeToTray: boolean;
  /** Automatically launch KalaKampus when laptop boots / user logs in */
  launchAtLogin: boolean;
  /** Start silently in System Tray on boot so background notifications run without blocking the screen */
  startMinimizedOnBoot: boolean;
  /** Send a quick Today & Tomorrow summary notification to the laptop right after startup */
  notifyOnStartup: boolean;
}

export interface AppSettings {
  theme: 'light' | 'dark';
  userName: string;
  campusName: string;
  google: GoogleCalendarSettings;
  localAi: LocalAiSettings;
  outlook: OutlookSettings;
  notifications: NotificationSettings;
}

export interface DeviceCodePrompt {
  userCode: string;
  verificationUri: string;
  message: string;
  expiresInSeconds: number;
}

export interface SyncResult {
  pulled: number;
  pushed: number;
  updated: number;
  errors: string[];
  syncedAt: string;
}

export interface AppBootstrapData {
  isElectron: boolean;
  events: ScheduleEvent[];
  emails: OutlookEmailMessage[];
  notifications: NotificationLogEntry[];
  settings: AppSettings;
  googleConnected: boolean;
  outlookConnected: boolean;
}

export const DEFAULT_IMPORTANT_KEYWORDS = [
  'ujian',
  'uts',
  'uas',
  'tugas',
  'deadline',
  'kuliah',
  'jadwal',
  'dosen',
  'nilai',
  'krs',
  'beasiswa',
  'revisi',
  'sidang',
  'pengumuman',
  'praktikum',
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  userName: 'Mahasiswa',
  campusName: 'Universitas',
  google: {
    clientId: '',
    clientSecret: '',
    calendarId: 'primary',
    autoSyncOnChange: true,
    syncIntervalMinutes: 15,
  },
  localAi: {
    enginePreference: 'auto',
    ollamaEndpoint: 'http://127.0.0.1:11434',
    ollamaVisionModel: 'qwen2.5vl:7b',
    ollamaTextModel: 'qwen2.5:7b',
    ocrLanguage: 'ind+eng',
  },
  outlook: {
    mode: 'web-session',
    webSessionConnected: false,
    graphClientId: '',
    graphTenantId: 'organizations',
    campusEmail: '',
    imapHost: 'outlook.office365.com',
    imapPort: 993,
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    imapUser: '',
    imapPassword: '',
    pollIntervalMinutes: 3,
    notifyOnNewEmail: true,
    importantKeywords: DEFAULT_IMPORTANT_KEYWORDS,
    sendScheduleDigestToEmail: true,
  },
  notifications: {
    enableDesktopNotifications: true,
    enableTodayBriefing: true,
    todayBriefingTime: '07:00',
    enableTomorrowBriefing: true,
    tomorrowBriefingTime: '20:00',
    enablePreEventReminder: true,
    preEventMinutes: 30,
    sendTodayBriefingEmail: true,
    sendTomorrowBriefingEmail: true,
    minimizeToTray: true,
    launchAtLogin: true,
    startMinimizedOnBoot: true,
    notifyOnStartup: true,
  },
};
