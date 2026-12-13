import { contextBridge, ipcRenderer } from 'electron';
import {
  AiExtractionResult,
  AppBootstrapData,
  AppSettings,
  DeviceCodePrompt,
  NotificationLogEntry,
  OllamaStatus,
  OutlookEmailMessage,
  ScheduleEvent,
  SyncResult,
} from './shared/types';

export interface KalaKampusDesktopApi {
  bootstrap: () => Promise<AppBootstrapData>;
  listEvents: () => Promise<ScheduleEvent[]>;
  saveEvent: (event: ScheduleEvent, syncToGoogle?: boolean) => Promise<ScheduleEvent>;
  saveEventsBatch: (events: ScheduleEvent[], syncToGoogle?: boolean) => Promise<ScheduleEvent[]>;
  deleteEvent: (eventId: string) => Promise<boolean>;

  connectGoogle: () => Promise<{ connected: boolean; email?: string; settings: AppSettings }>;
  disconnectGoogle: () => Promise<{ connected: boolean; settings: AppSettings }>;
  syncGoogle: () => Promise<{ result: SyncResult; events: ScheduleEvent[]; settings: AppSettings }>;
  exportIcs: () => Promise<{ saved: boolean; filePath?: string }>;
  importIcs: () => Promise<{ imported: number; events: ScheduleEvent[] }>;

  checkOllama: (endpointOverride?: string) => Promise<OllamaStatus>;
  extractScheduleFromImage: (payload: {
    base64DataUrl: string;
    preferredEngine?: 'auto' | 'ollama' | 'tesseract';
    modelOverride?: string;
    ignoreCrossedOut?: boolean;
    customHint?: string;
  }) => Promise<AiExtractionResult>;
  extractScheduleFromText: (rawText: string) => Promise<AiExtractionResult>;

  connectOutlookWebSession: () => Promise<{
    connected: boolean;
    accountEmail?: string;
    emails: OutlookEmailMessage[];
    settings: AppSettings;
  }>;
  openOutlookWebWindow: () => Promise<boolean>;
  connectOutlookGraph: () => Promise<{ connected: boolean; accountEmail: string; settings: AppSettings }>;
  disconnectOutlook: () => Promise<{ connected: boolean; settings: AppSettings }>;
  fetchOutlookInbox: () => Promise<{
    emails: OutlookEmailMessage[];
    newlyArrivedCount: number;
    settings: AppSettings;
  }>;
  markEmailRead: (emailId: string) => Promise<OutlookEmailMessage[]>;
  sendOutlookDigest: (
    kind: 'today-briefing' | 'tomorrow-briefing',
    toAddress?: string
  ) => Promise<{ delivered: boolean; recipient: string; method: 'gmail' | 'graph' | 'smtp' }>;

  listNotifications: () => Promise<NotificationLogEntry[]>;
  markAllNotificationsRead: () => Promise<NotificationLogEntry[]>;
  triggerBriefing: (
    kind: 'today-briefing' | 'tomorrow-briefing',
    sendEmail?: boolean
  ) => Promise<{ entry: NotificationLogEntry; notifications: NotificationLogEntry[] }>;
  testDesktopNotification: () => Promise<{ entry: NotificationLogEntry; notifications: NotificationLogEntry[] }>;

  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  openExternal: (url: string) => Promise<void>;

  onDeviceCodePrompt: (listener: (prompt: DeviceCodePrompt) => void) => () => void;
  onNewNotification: (listener: (entry: NotificationLogEntry) => void) => () => void;
  onEmailsUpdated: (listener: (emails: OutlookEmailMessage[]) => void) => () => void;
  onEventsUpdated: (listener: (events: ScheduleEvent[]) => void) => () => void;
}

const api: KalaKampusDesktopApi = {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  listEvents: () => ipcRenderer.invoke('events:list'),
  saveEvent: (event, syncToGoogle) => ipcRenderer.invoke('events:save', event, syncToGoogle),
  saveEventsBatch: (events, syncToGoogle) => ipcRenderer.invoke('events:saveBatch', events, syncToGoogle),
  deleteEvent: (eventId) => ipcRenderer.invoke('events:delete', eventId),

  connectGoogle: () => ipcRenderer.invoke('google:connect'),
  disconnectGoogle: () => ipcRenderer.invoke('google:disconnect'),
  syncGoogle: () => ipcRenderer.invoke('google:sync'),
  exportIcs: () => ipcRenderer.invoke('google:exportIcs'),
  importIcs: () => ipcRenderer.invoke('google:importIcs'),

  checkOllama: (endpointOverride) => ipcRenderer.invoke('ai:checkOllama', endpointOverride),
  extractScheduleFromImage: (payload) => ipcRenderer.invoke('ai:extractFromImage', payload),
  extractScheduleFromText: (rawText) => ipcRenderer.invoke('ai:extractFromText', rawText),

  connectOutlookWebSession: () => ipcRenderer.invoke('outlook:connectWebSession'),
  openOutlookWebWindow: () => ipcRenderer.invoke('outlook:openWebWindow'),
  connectOutlookGraph: () => ipcRenderer.invoke('outlook:connectGraph'),
  disconnectOutlook: () => ipcRenderer.invoke('outlook:disconnect'),
  fetchOutlookInbox: () => ipcRenderer.invoke('outlook:fetchInbox'),
  markEmailRead: (emailId) => ipcRenderer.invoke('outlook:markRead', emailId),
  sendOutlookDigest: (kind, toAddress) => ipcRenderer.invoke('outlook:sendDigest', kind, toAddress),

  listNotifications: () => ipcRenderer.invoke('notifications:list'),
  markAllNotificationsRead: () => ipcRenderer.invoke('notifications:markAllRead'),
  triggerBriefing: (kind, sendEmail) => ipcRenderer.invoke('notifications:triggerBriefing', kind, sendEmail),
  testDesktopNotification: () => ipcRenderer.invoke('notifications:testDesktop'),

  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),

  onDeviceCodePrompt: (listener) => {
    const wrapped = (_e: Electron.IpcRendererEvent, prompt: DeviceCodePrompt) => listener(prompt);
    ipcRenderer.on('outlook:deviceCode', wrapped);
    return () => ipcRenderer.removeListener('outlook:deviceCode', wrapped);
  },
  onNewNotification: (listener) => {
    const wrapped = (_e: Electron.IpcRendererEvent, entry: NotificationLogEntry) => listener(entry);
    ipcRenderer.on('notifications:new', wrapped);
    return () => ipcRenderer.removeListener('notifications:new', wrapped);
  },
  onEmailsUpdated: (listener) => {
    const wrapped = (_e: Electron.IpcRendererEvent, emails: OutlookEmailMessage[]) => listener(emails);
    ipcRenderer.on('outlook:emailsUpdated', wrapped);
    return () => ipcRenderer.removeListener('outlook:emailsUpdated', wrapped);
  },
  onEventsUpdated: (listener) => {
    const wrapped = (_e: Electron.IpcRendererEvent, events: ScheduleEvent[]) => listener(events);
    ipcRenderer.on('events:updated', wrapped);
    return () => ipcRenderer.removeListener('events:updated', wrapped);
  },
};

contextBridge.exposeInMainWorld('kalakampus', api);
