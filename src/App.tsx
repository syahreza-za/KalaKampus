import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Camera, Plus } from 'lucide-react';
import {
  AppSettings,
  DEFAULT_SETTINGS,
  DeviceCodePrompt,
  NotificationLogEntry,
  OllamaStatus,
  OutlookEmailMessage,
  ScheduleEvent,
} from '../electron/shared/types';
import { getEventsForDate } from '../electron/shared/digestBuilder';
import { desktopApi } from './lib/api';
import { useLiveClock } from './lib/useLiveClock';
import { ActiveTab, Sidebar } from './components/Sidebar';
import { CalendarMode, CalendarView } from './components/CalendarView';
import { EventModal } from './components/EventModal';
import { AiScanView } from './components/AiScanView';
import { OutlookView } from './components/OutlookView';
import { NotificationsView } from './components/NotificationsView';
import { SettingsView } from './components/SettingsView';

const TAB_HEADER: Record<ActiveTab, { title: string; subtitle: string }> = {
  calendar: {
    title: 'Kalender Kampus',
    subtitle: 'Kelola kuliah, tugas, dan ujian — terintegrasi dua arah dengan Google Calendar.',
  },
  weekly: {
    title: 'Jadwal Mingguan Real-Time',
    subtitle: 'Pantau jadwal kuliah & kegiatan per jam secara langsung — otomatis fokus ke jam dan acara saat ini.',
  },
  'ai-scan': {
    title: 'Scan Foto Jadwal (AI Lokal)',
    subtitle: 'Unggah atau tempel foto KRS, papan tulis, atau poster untuk mengisi jadwal secara otomatis.',
  },
  outlook: {
    title: 'Email Outlook Kampus',
    subtitle: 'Pantau kotak masuk kampus secara otomatis dan kirim ringkasan jadwal ke Outlook Anda.',
  },
  notifications: {
    title: 'Ringkasan Hari Ini & Besok',
    subtitle: 'Pantau agenda hari ini, persiapan esok hari, dan riwayat pengingat otomatis.',
  },
  settings: {
    title: 'Pengaturan Integrasi',
    subtitle: 'Konfigurasi Google Calendar, model AI lokal Ollama, akun Outlook kampus, dan jadwal notifikasi.',
  },
};

export const App: React.FC = () => {
  const clock = useLiveClock(15_000);
  const [activeTab, setActiveTab] = useState<ActiveTab>('calendar');
  const [calendarMode, setCalendarMode] = useState<CalendarMode>('month');
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [emails, setEmails] = useState<OutlookEmailMessage[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [outlookConnected, setOutlookConnected] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [deviceCodePrompt, setDeviceCodePrompt] = useState<DeviceCodePrompt | null>(null);

  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ScheduleEvent | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string | undefined>(undefined);
  const [modalDefaultStartTime, setModalDefaultStartTime] = useState<string | undefined>(undefined);
  const [modalDefaultEndTime, setModalDefaultEndTime] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const workspaceBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (workspaceBodyRef.current) {
      workspaceBodyRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const checkOllama = useCallback(async (endpointOverride?: string) => {
    try {
      const status = await desktopApi.checkOllama(endpointOverride);
      setOllamaStatus(status);
    } catch {
      setOllamaStatus({
        available: false,
        endpoint: endpointOverride || 'http://127.0.0.1:11434',
        models: [],
      });
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const data = await desktopApi.bootstrap();
      setEvents(data.events);
      setEmails(data.emails);
      setNotifications(data.notifications);
      setSettings(data.settings);
      setGoogleConnected(data.googleConnected);
      setOutlookConnected(data.outlookConnected);
      document.documentElement.setAttribute('data-theme', data.settings.theme);
      void checkOllama(data.settings.localAi.ollamaEndpoint);
    })();

    const unsubDevice = desktopApi.onDeviceCodePrompt((prompt) => {
      setDeviceCodePrompt(prompt);
      setActiveTab('outlook');
    });
    const unsubNotif = desktopApi.onNewNotification((entry) => {
      setNotifications((prev) => [entry, ...prev]);
    });
    const unsubMail = desktopApi.onEmailsUpdated((updatedEmails) => {
      setEmails(updatedEmails);
    });
    const unsubEvents = desktopApi.onEventsUpdated((updatedEvents) => {
      setEvents(updatedEvents);
    });

    return () => {
      unsubDevice();
      unsubNotif();
      unsubMail();
      unsubEvents();
    };
  }, [checkOllama]);

  const { todayISO, tomorrowISO } = clock;

  const todayCount = useMemo(() => getEventsForDate(events, todayISO).length, [events, todayISO]);
  const tomorrowCount = useMemo(() => getEventsForDate(events, tomorrowISO).length, [events, tomorrowISO]);
  const unreadEmails = useMemo(() => emails.filter((m) => !m.isRead).length, [emails]);
  const unreadNotifications = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const handleSelectTab = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'weekly') {
      setCalendarMode('week');
    } else if (tab === 'calendar') {
      setCalendarMode((prev) => (prev === 'week' ? 'month' : prev));
    }
  }, []);

  const handleCalendarModeChange = useCallback((nextMode: CalendarMode) => {
    setCalendarMode(nextMode);
    setActiveTab(nextMode === 'week' ? 'weekly' : 'calendar');
  }, []);

  const handleToggleTheme = async () => {
    const nextTheme = settings.theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', nextTheme);
    const updated = await desktopApi.updateSettings({ theme: nextTheme });
    setSettings(updated);
  };

  const handleSaveEvent = async (event: ScheduleEvent, syncToGoogle: boolean) => {
    const saved = await desktopApi.saveEvent(event, syncToGoogle);
    setEvents((prev) => {
      const idx = prev.findIndex((e) => e.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [...prev, saved];
    });
    showToast(`Jadwal "${saved.title}" tersimpan${saved.syncedToGoogle ? ' & sinkron Google Calendar' : ''}.`);
  };

  const handleSaveBatch = async (newEvents: ScheduleEvent[], syncToGoogle: boolean) => {
    const saved = await desktopApi.saveEventsBatch(newEvents, syncToGoogle);
    setEvents((prev) => [...prev, ...saved]);
    showToast(`${saved.length} jadwal berhasil ditambahkan ke kalender!`);
    setActiveTab('calendar');
  };

  const handleDeleteEvent = async (eventId: string) => {
    await desktopApi.deleteEvent(eventId);
    setEvents((prev) => prev.filter((e) => e.id !== eventId));
    showToast('Jadwal dihapus.');
  };

  const handleSyncGoogle = async () => {
    if (!googleConnected) {
      setActiveTab('settings');
      showToast('Hubungkan akun Google Calendar terlebih dahulu di Pengaturan.');
      return;
    }
    setIsSyncingGoogle(true);
    try {
      const res = await desktopApi.syncGoogle();
      setEvents(res.events);
      setSettings(res.settings);
      showToast(
        `Sinkronisasi Google selesai: +${res.result.pulled} ditarik, +${res.result.pushed} diunggah, ${res.result.updated} diperbarui.`
      );
    } catch (err) {
      showToast((err as Error).message, true);
    } finally {
      setIsSyncingGoogle(false);
    }
  };

  const handleImportIcs = async () => {
    const res = await desktopApi.importIcs();
    if (res.imported > 0) {
      setEvents(res.events);
      showToast(`${res.imported} jadwal berhasil diimpor dari file .ics.`);
    }
  };

  const handleExportIcs = async () => {
    const res = await desktopApi.exportIcs();
    if (res.saved) {
      showToast(`Kalender berhasil diekspor ke ${res.filePath || 'file .ics'}.`);
    }
  };

  const handleTriggerBriefing = async (kind: 'today-briefing' | 'tomorrow-briefing', sendEmail: boolean) => {
    try {
      const res = await desktopApi.triggerBriefing(kind, sendEmail);
      setNotifications(res.notifications);
      showToast(
        `Notifikasi ${kind === 'today-briefing' ? 'Jadwal Hari Ini' : 'Jadwal Besok'} berhasil dikirim${
          res.entry.deliveredOutlookEmail ? ' ke Desktop & Outlook Kampus' : ' ke Desktop'
        }.`
      );
    } catch (err) {
      showToast((err as Error).message, true);
    }
  };

  const handleRefreshOutlook = async () => {
    try {
      const res = await desktopApi.fetchOutlookInbox();
      setEmails(res.emails);
      setSettings(res.settings);
      showToast(
        res.newlyArrivedCount > 0
          ? `${res.newlyArrivedCount} email Outlook kampus baru ditemukan!`
          : 'Kotak masuk Outlook kampus sudah terbaru.'
      );
    } catch (err) {
      showToast((err as Error).message, true);
    }
  };

  const handleSendOutlookDigest = async (kind: 'today-briefing' | 'tomorrow-briefing') => {
    try {
      const res = await desktopApi.sendOutlookDigest(kind);
      showToast(`Ringkasan jadwal terkirim ke ${res.recipient} (${res.method.toUpperCase()}).`);
    } catch (err) {
      showToast((err as Error).message, true);
    }
  };

  const handleSaveSettings = async (partial: Partial<AppSettings>) => {
    const updated = await desktopApi.updateSettings(partial);
    setSettings(updated);
    if (updated.outlook.mode === 'imap-smtp' && updated.outlook.imapUser && updated.outlook.imapPassword) {
      setOutlookConnected(true);
    }
    showToast('Pengaturan berhasil disimpan.');
  };

  const headerInfo = TAB_HEADER[activeTab];

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        clock={clock}
        todayCount={todayCount}
        tomorrowCount={tomorrowCount}
        unreadEmails={unreadEmails}
        unreadNotifications={unreadNotifications}
        googleConnected={googleConnected}
        outlookConnected={outlookConnected}
        ollamaAvailable={Boolean(ollamaStatus?.available)}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="main-workspace">
        <header className="workspace-topbar">
          <div className="page-title-block">
            <h1>{headerInfo.title}</h1>
            <p>{headerInfo.subtitle}</p>
          </div>
          <div className="topbar-actions">
            <button
              id="topbar-btn-today-notif"
              type="button"
              className="btn btn-sm"
              onClick={() => void handleTriggerBriefing('today-briefing', false)}
            >
              <BellRing size={14} /> Cek Jadwal Hari Ini
            </button>
            <button
              id="topbar-btn-scan-photo"
              type="button"
              className="btn btn-sm"
              onClick={() => handleSelectTab('ai-scan')}
            >
              <Camera size={14} /> Scan Foto AI
            </button>
            <button
              id="topbar-btn-add-event"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingEvent(null);
                setModalDefaultDate(todayISO);
                setModalDefaultStartTime(undefined);
                setModalDefaultEndTime(undefined);
                setModalOpen(true);
              }}
            >
              <Plus size={15} /> Jadwal Baru
            </button>
          </div>
        </header>

        <div className="workspace-body" ref={workspaceBodyRef}>
          {(activeTab === 'calendar' || activeTab === 'weekly') && (
            <CalendarView
              events={events}
              clock={clock}
              mode={activeTab === 'weekly' ? 'week' : calendarMode}
              onModeChange={handleCalendarModeChange}
              googleConnected={googleConnected}
              lastGoogleSync={settings.google.lastSyncAt}
              isSyncingGoogle={isSyncingGoogle}
              onSyncGoogle={handleSyncGoogle}
              onImportIcs={handleImportIcs}
              onExportIcs={handleExportIcs}
              onAddEvent={(dateISO, startTime, endTime) => {
                setEditingEvent(null);
                setModalDefaultDate(dateISO || todayISO);
                setModalDefaultStartTime(startTime);
                setModalDefaultEndTime(endTime);
                setModalOpen(true);
              }}
              onEditEvent={(ev) => {
                setEditingEvent(ev);
                setModalOpen(true);
              }}
              onOpenAiScan={() => handleSelectTab('ai-scan')}
            />
          )}

          {activeTab === 'ai-scan' && (
            <AiScanView
              ollamaStatus={ollamaStatus}
              preferredVisionModel={settings.localAi.ollamaVisionModel}
              googleConnected={googleConnected}
              onRefreshOllama={() => void checkOllama(settings.localAi.ollamaEndpoint)}
              onSaveExtractedEvents={handleSaveBatch}
              onToast={showToast}
            />
          )}

          {activeTab === 'outlook' && (
            <OutlookView
              emails={emails}
              outlookConnected={outlookConnected}
              connectedAccount={settings.outlook.connectedAccount}
              campusEmail={settings.outlook.campusEmail}
              lastCheckedAt={settings.outlook.lastCheckedAt}
              deviceCodePrompt={deviceCodePrompt}
              onConnectOutlookWeb={async () => {
                try {
                  const res = await desktopApi.connectOutlookWebSession();
                  if (res.connected) {
                    setOutlookConnected(true);
                    setEmails(res.emails);
                    setSettings(res.settings);
                    showToast(`Outlook Kampus terhubung (${res.accountEmail || 'Outlook Web'})!`);
                  }
                } catch (err) {
                  showToast((err as Error).message, true);
                }
              }}
              onOpenOutlookWeb={() => void desktopApi.openOutlookWebWindow()}
              onRefreshInbox={handleRefreshOutlook}
              onMarkRead={async (emailId) => {
                const updated = await desktopApi.markEmailRead(emailId);
                setEmails(updated);
              }}
              onSendDigest={handleSendOutlookDigest}
              onOpenSettings={() => handleSelectTab('settings')}
              onSaveExtractedEvents={handleSaveBatch}
              googleConnected={googleConnected}
              onToast={showToast}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              events={events}
              notifications={notifications}
              settings={settings}
              clock={clock}
              outlookConnected={outlookConnected || googleConnected}
              onTriggerBriefing={handleTriggerBriefing}
              onTestDesktopNotification={async () => {
                const res = await desktopApi.testDesktopNotification();
                setNotifications(res.notifications);
                showToast('Notifikasi uji dikirim ke sistem notifikasi laptop Anda!');
              }}
              onMarkAllRead={async () => {
                const updated = await desktopApi.markAllNotificationsRead();
                setNotifications(updated);
              }}
              onUpdateSettings={handleSaveSettings}
              onEditEvent={(ev) => {
                setEditingEvent(ev);
                setModalOpen(true);
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              googleConnected={googleConnected}
              outlookConnected={outlookConnected}
              ollamaStatus={ollamaStatus}
              onSaveSettings={handleSaveSettings}
              onConnectGoogle={async () => {
                try {
                  const res = await desktopApi.connectGoogle();
                  setGoogleConnected(res.connected);
                  setSettings(res.settings);
                  showToast(`Google Calendar terhubung (${res.email || 'Berhasil'}).`);
                } catch (err) {
                  showToast((err as Error).message, true);
                }
              }}
              onDisconnectGoogle={async () => {
                const res = await desktopApi.disconnectGoogle();
                setGoogleConnected(res.connected);
                setSettings(res.settings);
                showToast('Koneksi Google Calendar diputus.');
              }}
              onConnectOutlookWebSession={async () => {
                try {
                  const res = await desktopApi.connectOutlookWebSession();
                  if (res.connected) {
                    setOutlookConnected(true);
                    setEmails(res.emails);
                    setSettings(res.settings);
                    showToast(`Outlook Kampus terhubung (${res.accountEmail || 'Outlook Web'})!`);
                  }
                } catch (err) {
                  showToast((err as Error).message, true);
                }
              }}
              onConnectOutlookGraph={async () => {
                try {
                  const res = await desktopApi.connectOutlookGraph();
                  setOutlookConnected(res.connected);
                  setSettings(res.settings);
                  setDeviceCodePrompt(null);
                  showToast(`Outlook Kampus terhubung (${res.accountEmail}).`);
                } catch (err) {
                  setDeviceCodePrompt(null);
                  showToast((err as Error).message, true);
                }
              }}
              onDisconnectOutlook={async () => {
                const res = await desktopApi.disconnectOutlook();
                setOutlookConnected(res.connected);
                setSettings(res.settings);
                showToast('Koneksi Outlook Kampus diputus.');
              }}
              onCheckOllama={async (endpoint) => {
                await checkOllama(endpoint);
                showToast('Status Ollama lokal diperbarui.');
              }}
              onTestDesktopNotification={async () => {
                const res = await desktopApi.testDesktopNotification();
                setNotifications(res.notifications);
                showToast('Notifikasi uji dikirim ke sistem notifikasi laptop Anda!');
              }}
            />
          )}
        </div>
      </main>

      <EventModal
        isOpen={modalOpen}
        initialEvent={editingEvent}
        defaultDate={modalDefaultDate}
        defaultStartTime={modalDefaultStartTime}
        defaultEndTime={modalDefaultEndTime}
        googleConnected={googleConnected}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
      />

      {toast && (
        <div className={`toast-bar ${toast.isError ? 'error' : ''}`} role="status">
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};
