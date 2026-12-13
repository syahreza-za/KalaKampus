import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  ExternalLink,
  Mail,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
} from 'lucide-react';
import {
  DeviceCodePrompt,
  OutlookEmailMessage,
  ScheduleEvent,
} from '../../electron/shared/types';
import { formatRelativeTimeId } from '../lib/dateUtils';
import { desktopApi } from '../lib/api';

interface OutlookViewProps {
  emails: OutlookEmailMessage[];
  outlookConnected: boolean;
  connectedAccount?: string;
  campusEmail: string;
  lastCheckedAt?: string;
  deviceCodePrompt: DeviceCodePrompt | null;
  onConnectOutlookWeb: () => Promise<void>;
  onOpenOutlookWeb: () => void;
  onRefreshInbox: () => Promise<void>;
  onMarkRead: (emailId: string) => void;
  onSendDigest: (kind: 'today-briefing' | 'tomorrow-briefing') => Promise<void>;
  onOpenSettings: () => void;
  onSaveExtractedEvents: (events: ScheduleEvent[], syncToGoogle: boolean) => Promise<void>;
  googleConnected: boolean;
  onToast: (message: string, isError?: boolean) => void;
}

export const OutlookView: React.FC<OutlookViewProps> = ({
  emails,
  outlookConnected,
  connectedAccount,
  campusEmail,
  lastCheckedAt,
  deviceCodePrompt,
  onConnectOutlookWeb,
  onOpenOutlookWeb,
  onRefreshInbox,
  onMarkRead,
  onSendDigest,
  onOpenSettings,
  onSaveExtractedEvents,
  googleConnected,
  onToast,
}) => {
  const [selectedId, setSelectedId] = useState<string>(emails[0]?.id || '');
  const [filterMode, setFilterMode] = useState<'all' | 'important' | 'unread'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [connectingWeb, setConnectingWeb] = useState(false);
  const [sendingKind, setSendingKind] = useState<'today-briefing' | 'tomorrow-briefing' | null>(null);
  const [extracting, setExtracting] = useState(false);

  const visibleEmails = useMemo(() => {
    return emails.filter((mail) => {
      if (filterMode === 'important') return mail.isImportant;
      if (filterMode === 'unread') return !mail.isRead;
      return true;
    });
  }, [emails, filterMode]);

  const selectedEmail = useMemo(
    () => emails.find((m) => m.id === selectedId) || visibleEmails[0] || null,
    [emails, selectedId, visibleEmails]
  );

  const handleSelectEmail = (mail: OutlookEmailMessage) => {
    setSelectedId(mail.id);
    if (!mail.isRead) {
      onMarkRead(mail.id);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshInbox();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSendDigestClick = async (kind: 'today-briefing' | 'tomorrow-briefing') => {
    setSendingKind(kind);
    try {
      await onSendDigest(kind);
    } finally {
      setSendingKind(null);
    }
  };

  const handleExtractScheduleFromEmail = async (mail: OutlookEmailMessage) => {
    setExtracting(true);
    try {
      const res = await desktopApi.extractScheduleFromText(`${mail.subject}\n\n${mail.bodyText}`);
      if (res.items.length === 0) {
        onToast('Tidak ditemukan jam/tanggal spesifik di email ini.', true);
        return;
      }
      const nowIso = new Date().toISOString();
      const events: ScheduleEvent[] = res.items.map((it, i) => ({
        id: `mail-evt-${Date.now()}-${i}`,
        title: it.title || mail.subject,
        date: it.date,
        startTime: it.startTime,
        endTime: it.endTime,
        location: it.location || undefined,
        description: `Dari email ${mail.fromName}: ${mail.subject}`,
        category: it.category,
        recurrence: 'none',
        source: 'outlook-email',
        reminderMinutes: 60,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));
      await onSaveExtractedEvents(events, googleConnected);
      onToast(`${events.length} jadwal berhasil diekstrak dari email ke Kalender!`);
    } catch (err) {
      onToast(`Gagal mengekstrak jadwal dari email: ${(err as Error).message}`, true);
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {deviceCodePrompt && (
        <div className="panel" style={{ borderColor: 'var(--accent-primary)', background: 'var(--accent-primary-soft)' }}>
          <div className="panel-body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <strong style={{ fontSize: 14, color: 'var(--accent-primary-ink)' }}>
                Selesaikan Login Outlook Kampus (Microsoft 365)
              </strong>
              <p style={{ margin: '4px 0 0', fontSize: 13 }}>
                Buka <span className="code-inline">{deviceCodePrompt.verificationUri}</span> lalu masukkan kode:{' '}
                <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 16 }}>{deviceCodePrompt.userCode}</strong>
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void desktopApi.openExternal(deviceCodePrompt.verificationUri)}
            >
              <ExternalLink size={14} /> Buka Halaman Login Microsoft
            </button>
          </div>
        </div>
      )}

      <div className="panel">
        <div
          className="panel-body"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Mail size={17} style={{ color: 'var(--accent-primary)' }} />
              <strong style={{ fontSize: 14.5 }}>
                {outlookConnected
                  ? `Terhubung: ${connectedAccount || campusEmail || 'Outlook Web Kampus'}`
                  : 'Outlook Kampus Belum Terhubung — Login Langsung Tanpa Admin Entra'}
              </strong>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
              Memantau email masuk kampus secara berkala + mengirim pengingat jadwal harian &amp; besok ke alamat Outlook Anda.
              {lastCheckedAt && ` Terakhir cek: ${new Date(lastCheckedAt).toLocaleTimeString('id-ID')}.`}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {!outlookConnected ? (
              <button
                id="btn-outlook-login-direct"
                type="button"
                className="btn btn-primary btn-sm"
                disabled={connectingWeb}
                onClick={async () => {
                  setConnectingWeb(true);
                  try {
                    await onConnectOutlookWeb();
                  } finally {
                    setConnectingWeb(false);
                  }
                }}
              >
                <Mail size={14} /> {connectingWeb ? 'Menunggu Login...' : 'Login Outlook Kampus (Tanpa Admin)'}
              </button>
            ) : (
              <button type="button" className="btn btn-sm" onClick={onOpenOutlookWeb}>
                <ExternalLink size={14} /> Buka Outlook Web
              </button>
            )}

            <button
              id="btn-outlook-refresh"
              type="button"
              className="btn btn-sm"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw size={14} /> {refreshing ? 'Memeriksa...' : 'Cek Email Masuk'}
            </button>

            <button
              id="btn-outlook-send-today"
              type="button"
              className="btn btn-sm"
              disabled={sendingKind !== null}
              onClick={() => handleSendDigestClick('today-briefing')}
            >
              <Send size={14} /> {sendingKind === 'today-briefing' ? 'Mengirim...' : 'Kirim Jadwal Hari Ini'}
            </button>

            <button
              id="btn-outlook-send-tomorrow"
              type="button"
              className="btn btn-sm"
              disabled={sendingKind !== null}
              onClick={() => handleSendDigestClick('tomorrow-briefing')}
            >
              <Send size={14} /> {sendingKind === 'tomorrow-briefing' ? 'Mengirim...' : 'Kirim Jadwal Besok'}
            </button>

            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenSettings}>
              <Settings size={14} /> Atur Akun
            </button>
          </div>
        </div>
      </div>

      <div className="outlook-split">
        <section className="panel" style={{ overflow: 'hidden' }}>
          <div className="panel-header">
            <h3>Kotak Masuk Kampus</h3>
            <div className="segmented">
              <button
                type="button"
                className={filterMode === 'all' ? 'active' : ''}
                onClick={() => setFilterMode('all')}
              >
                Semua
              </button>
              <button
                type="button"
                className={filterMode === 'important' ? 'active' : ''}
                onClick={() => setFilterMode('important')}
              >
                Penting
              </button>
              <button
                type="button"
                className={filterMode === 'unread' ? 'active' : ''}
                onClick={() => setFilterMode('unread')}
              >
                Belum Dibaca
              </button>
            </div>
          </div>

          <div className="email-list">
            {visibleEmails.length === 0 ? (
              <div className="empty-state">Tidak ada email pada filter ini.</div>
            ) : (
              visibleEmails.map((mail) => (
                <div
                  key={mail.id}
                  className={`email-list-item ${!mail.isRead ? 'unread' : ''} ${
                    selectedEmail?.id === mail.id ? 'selected' : ''
                  }`}
                  onClick={() => handleSelectEmail(mail)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                      {mail.fromName}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {formatRelativeTimeId(mail.receivedAt)}
                    </span>
                  </div>
                  <div className="email-subject">{mail.subject}</div>
                  <div className="email-preview">{mail.preview}</div>
                  {mail.matchedKeywords.length > 0 && (
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 4 }}>
                      {mail.matchedKeywords.slice(0, 4).map((kw) => (
                        <span key={kw} className="keyword-chip">
                          {kw}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          {selectedEmail ? (
            <>
              <div className="panel-header" style={{ alignItems: 'flex-start' }}>
                <div>
                  <h2 style={{ fontSize: 16, lineHeight: 1.35 }}>{selectedEmail.subject}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Dari <strong>{selectedEmail.fromName}</strong> &lt;{selectedEmail.fromAddress}&gt; •{' '}
                    {new Date(selectedEmail.receivedAt).toLocaleString('id-ID')}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button
                    id="btn-extract-from-email"
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={extracting}
                    onClick={() => handleExtractScheduleFromEmail(selectedEmail)}
                  >
                    <CalendarPlus size={14} />
                    <span>{extracting ? 'Mengekstrak...' : 'Ekstrak ke Kalender (AI)'}</span>
                  </button>
                  {selectedEmail.webLink && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void desktopApi.openExternal(selectedEmail.webLink!)}
                    >
                      <ExternalLink size={14} /> Outlook Web
                    </button>
                  )}
                </div>
              </div>

              <div className="panel-body">
                {selectedEmail.matchedKeywords.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
                    <Sparkles size={14} style={{ color: 'var(--accent-amber)' }} />
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Kata kunci akademik terdeteksi:</span>
                    {selectedEmail.matchedKeywords.map((kw) => (
                      <span key={kw} className="keyword-chip">
                        {kw}
                      </span>
                    ))}
                  </div>
                )}

                <div
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontSize: 13.5,
                    lineHeight: 1.7,
                    color: 'var(--text-primary)',
                    background: 'var(--bg-canvas)',
                    padding: 18,
                    borderRadius: 10,
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  {selectedEmail.bodyText || selectedEmail.preview}
                </div>
              </div>
            </>
          ) : (
            <div className="empty-state">Pilih email di sebelah kiri untuk membaca isinya.</div>
          )}
        </section>
      </div>
    </div>
  );
};
