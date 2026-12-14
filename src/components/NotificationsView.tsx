import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Clock,
  Mail,
  MapPin,
  Sun,
  Sunrise,
} from 'lucide-react';
import {
  AppSettings,
  NotificationLogEntry,
  ScheduleEvent,
} from '../../electron/shared/types';
import { buildScheduleDigest } from '../../electron/shared/digestBuilder';
import { formatRelativeTimeId } from '../lib/dateUtils';
import { LiveClockState } from '../lib/useLiveClock';

interface NotificationsViewProps {
  events: ScheduleEvent[];
  notifications: NotificationLogEntry[];
  settings: AppSettings;
  clock: LiveClockState;
  outlookConnected: boolean;
  onTriggerBriefing: (kind: 'today-briefing' | 'tomorrow-briefing', sendEmail: boolean) => Promise<void>;
  onTestDesktopNotification: () => Promise<void>;
  onMarkAllRead: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onEditEvent: (event: ScheduleEvent) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  events,
  notifications,
  settings,
  clock,
  outlookConnected,
  onTriggerBriefing,
  onTestDesktopNotification,
  onMarkAllRead,
  onUpdateSettings,
  onEditEvent,
}) => {
  const [busyKind, setBusyKind] = useState<string | null>(null);

  const todayDigest = useMemo(
    () => buildScheduleDigest(events, 'today-briefing', clock.now, settings.userName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, clock.todayISO, settings.userName]
  );

  const tomorrowDigest = useMemo(
    () => buildScheduleDigest(events, 'tomorrow-briefing', clock.now, settings.userName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, clock.todayISO, settings.userName]
  );

  const handleTrigger = async (kind: 'today-briefing' | 'tomorrow-briefing', sendEmail: boolean) => {
    setBusyKind(`${kind}-${sendEmail}`);
    try {
      await onTriggerBriefing(kind, sendEmail);
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <div>
      <div className="briefing-pair">
        {/* Jadwal Hari Ini */}
        <section className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <Sunrise size={18} style={{ color: 'var(--accent-primary)' }} />
              <div>
                <h2>Jadwal Hari Ini</h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{todayDigest.formattedDate}</div>
              </div>
            </div>
            <span className="summary-count today">{todayDigest.events.length} agenda</span>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {todayDigest.events.length === 0 ? (
              <div className="empty-state" style={{ padding: '22px 12px' }}>
                Tidak ada jadwal kuliah atau kegiatan untuk hari ini.
              </div>
            ) : (
              todayDigest.events.map((ev) => (
                <div key={ev.id} className="event-row-card" onClick={() => onEditEvent(ev)}>
                  <div className="event-time-col">
                    <span>{ev.startTime}</span>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>{ev.endTime}</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13.5 }}>{ev.title}</strong>
                      <span className={`cat-tag cat-${ev.category}`}>{ev.category}</span>
                    </div>
                    {ev.location && (
                      <div className="event-meta">
                        <MapPin size={12} /> {ev.location}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              <button
                id="btn-test-today-desktop"
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busyKind !== null}
                onClick={() => handleTrigger('today-briefing', false)}
              >
                <BellRing size={14} />
                <span>Notifikasi Desktop Hari Ini</span>
              </button>
              <button
                id="btn-test-today-email"
                type="button"
                className="btn btn-sm"
                disabled={busyKind !== null || !outlookConnected}
                title={outlookConnected ? 'Kirim ringkasan hari ini ke Outlook kampus' : 'Hubungkan Outlook di Pengaturan'}
                onClick={() => handleTrigger('today-briefing', true)}
              >
                <Mail size={14} /> Kirim ke Outlook
              </button>
            </div>
          </div>
        </section>

        {/* Jadwal Besok */}
        <section className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <Sun size={18} style={{ color: 'var(--accent-amber)' }} />
              <div>
                <h2>Jadwal Besok</h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{tomorrowDigest.formattedDate}</div>
              </div>
            </div>
            <span className="summary-count tomorrow">{tomorrowDigest.events.length} agenda</span>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {tomorrowDigest.events.length === 0 ? (
              <div className="empty-state" style={{ padding: '22px 12px' }}>
                Besok belum ada jadwal tercatat di kalender Anda.
              </div>
            ) : (
              tomorrowDigest.events.map((ev) => (
                <div key={ev.id} className="event-row-card" onClick={() => onEditEvent(ev)}>
                  <div className="event-time-col" style={{ color: 'var(--accent-amber)' }}>
                    <span>{ev.startTime}</span>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>{ev.endTime}</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13.5 }}>{ev.title}</strong>
                      <span className={`cat-tag cat-${ev.category}`}>{ev.category}</span>
                    </div>
                    {ev.location && (
                      <div className="event-meta">
                        <MapPin size={12} /> {ev.location}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              <button
                id="btn-test-tomorrow-desktop"
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busyKind !== null}
                onClick={() => handleTrigger('tomorrow-briefing', false)}
              >
                <BellRing size={14} />
                <span>Notifikasi Desktop Besok</span>
              </button>
              <button
                id="btn-test-tomorrow-email"
                type="button"
                className="btn btn-sm"
                disabled={busyKind !== null || !outlookConnected}
                title={outlookConnected ? 'Kirim ringkasan besok ke Outlook kampus' : 'Hubungkan Outlook di Pengaturan'}
                onClick={() => handleTrigger('tomorrow-briefing', true)}
              >
                <Mail size={14} /> Kirim ke Outlook
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Quick Timing Bar */}
      <section className="panel" style={{ marginBottom: 18 }}>
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Clock size={16} />
            <h3>Jadwal Pengingat Otomatis ke Laptop</h3>
            <span className={`cat-tag ${settings.notifications.launchAtLogin ? 'cat-kuliah' : 'cat-pribadi'}`}>
              {settings.notifications.launchAtLogin ? 'Auto-Start Saat Laptop Hidup: Aktif' : 'Auto-Start Nonaktif'}
            </span>
          </div>
          <button
            id="btn-quick-test-laptop-notif"
            type="button"
            className="btn btn-sm"
            onClick={() => void onTestDesktopNotification()}
          >
            <BellRing size={14} /> Uji Notifikasi Laptop
          </button>
        </div>
        <div className="panel-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
          <div>
            <label className="field-label" htmlFor="quick-today-time">
              Jam Notifikasi &ldquo;Jadwal Hari Ini&rdquo;
            </label>
            <input
              id="quick-today-time"
              type="time"
              className="input"
              value={settings.notifications.todayBriefingTime}
              onChange={(e) =>
                void onUpdateSettings({
                  notifications: { ...settings.notifications, todayBriefingTime: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="field-label" htmlFor="quick-tomorrow-time">
              Jam Notifikasi &ldquo;Jadwal Besok&rdquo; (Malam Hari)
            </label>
            <input
              id="quick-tomorrow-time"
              type="time"
              className="input"
              value={settings.notifications.tomorrowBriefingTime}
              onChange={(e) =>
                void onUpdateSettings({
                  notifications: { ...settings.notifications, tomorrowBriefingTime: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="field-label" htmlFor="quick-preevent-min">
              Pengingat Sebelum Acara Dimulai
            </label>
            <select
              id="quick-preevent-min"
              className="select"
              value={settings.notifications.preEventMinutes}
              onChange={(e) =>
                void onUpdateSettings({
                  notifications: { ...settings.notifications, preEventMinutes: Number(e.target.value) },
                })
              }
            >
              <option value={15}>15 menit sebelumnya</option>
              <option value={30}>30 menit sebelumnya</option>
              <option value={60}>60 menit sebelumnya</option>
            </select>
          </div>
        </div>
      </section>

      {/* Notification History */}
      <section className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={16} />
            <h3>Riwayat Notifikasi Terkirim</h3>
          </div>
          {notifications.some((n) => !n.read) && (
            <button type="button" className="btn btn-sm" onClick={onMarkAllRead}>
              <CheckCheck size={14} /> Tandai Semua Dibaca
            </button>
          )}
        </div>
        <div>
          {notifications.length === 0 ? (
            <div className="empty-state">
              Belum ada notifikasi terkirim. Klik tombol &ldquo;Notifikasi Desktop Hari Ini&rdquo; atau &ldquo;Besok&rdquo; di atas untuk langsung menguji.
            </div>
          ) : (
            notifications.map((entry) => (
              <div key={entry.id} className="notif-log-item">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 13.5 }}>{entry.title}</strong>
                    <span className="cat-tag cat-pribadi">{entry.kind}</span>
                    {entry.deliveredDesktop && <span className="cat-tag cat-kuliah">Desktop</span>}
                    {entry.deliveredOutlookEmail && <span className="cat-tag cat-organisasi">Outlook Email</span>}
                  </div>
                  <p className="notif-body-pre">{entry.body}</p>
                </div>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {formatRelativeTimeId(entry.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
