import React, { useEffect, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Cpu,
  Link2,
  Mail,
  RefreshCw,
  Save,
  Unlink,
} from 'lucide-react';
import { AppSettings, OllamaStatus } from '../../electron/shared/types';

interface SettingsViewProps {
  settings: AppSettings;
  googleConnected: boolean;
  outlookConnected: boolean;
  ollamaStatus: OllamaStatus | null;
  onSaveSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onConnectOutlookWebSession: () => Promise<void>;
  onConnectOutlookGraph: () => Promise<void>;
  onDisconnectOutlook: () => Promise<void>;
  onCheckOllama: (endpointOverride?: string) => Promise<void>;
  onTestDesktopNotification: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  googleConnected,
  outlookConnected,
  ollamaStatus,
  onSaveSettings,
  onConnectGoogle,
  onDisconnectGoogle,
  onConnectOutlookWebSession,
  onConnectOutlookGraph,
  onDisconnectOutlook,
  onCheckOllama,
  onTestDesktopNotification,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [keywordsText, setKeywordsText] = useState(settings.outlook.importantKeywords.join(', '));
  const [saving, setSaving] = useState(false);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [connectingOutlook, setConnectingOutlook] = useState(false);

  useEffect(() => {
    setDraft(settings);
    setKeywordsText(settings.outlook.importantKeywords.join(', '));
  }, [settings]);

  const handleSaveAll = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const parsedKeywords = keywordsText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      await onSaveSettings({
        ...draft,
        outlook: {
          ...draft.outlook,
          importantKeywords: parsedKeywords,
        },
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConnectGoogleClick = async () => {
    await handleSaveAll();
    setConnectingGoogle(true);
    try {
      await onConnectGoogle();
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleConnectOutlookClick = async () => {
    await handleSaveAll();
    setConnectingOutlook(true);
    try {
      await onConnectOutlookGraph();
    } finally {
      setConnectingOutlook(false);
    }
  };

  const handleConnectOutlookWebClick = async () => {
    await handleSaveAll();
    setConnectingOutlook(true);
    try {
      await onConnectOutlookWebSession();
    } finally {
      setConnectingOutlook(false);
    }
  };

  return (
    <form onSubmit={handleSaveAll} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button id="btn-save-settings" type="submit" className="btn btn-primary" disabled={saving}>
          <Save size={15} /> {saving ? 'Menyimpan...' : 'Simpan Semua Pengaturan'}
        </button>
      </div>

      <div className="settings-grid">
        {/* 1. Google Calendar */}
        <section className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CalendarDays size={17} style={{ color: 'var(--accent-primary)' }} />
              <h2>1. Integrasi Google Calendar</h2>
            </div>
            <span className={`cat-tag ${googleConnected ? 'cat-kuliah' : 'cat-pribadi'}`}>
              {googleConnected ? 'Terhubung' : 'Belum Terhubung'}
            </span>
          </div>
          <div className="panel-body form-stack">
            <div className="info-callout">
              Aktifkan <strong>Google Calendar API</strong> (dan <strong>Gmail API</strong> agar bisa mengirim pengingat jadwal ke email Outlook kampus) di Google Cloud Console.
              <br />
              <strong>Penting (jika muncul Error 403 access_denied):</strong> buka <em>Google Auth Platform → Audience → Test users</em>, lalu tambahkan alamat Gmail Anda.
            </div>

            <div>
              <label className="field-label" htmlFor="set-gcal-cid">
                Google OAuth Client ID
              </label>
              <input
                id="set-gcal-cid"
                className="input"
                placeholder="xxxxx.apps.googleusercontent.com"
                value={draft.google.clientId}
                onChange={(e) =>
                  setDraft({ ...draft, google: { ...draft.google, clientId: e.target.value } })
                }
              />
            </div>

            <div>
              <label className="field-label" htmlFor="set-gcal-secret">
                Google OAuth Client Secret
              </label>
              <input
                id="set-gcal-secret"
                type="password"
                className="input"
                placeholder="GOCSPX-..."
                value={draft.google.clientSecret}
                onChange={(e) =>
                  setDraft({ ...draft, google: { ...draft.google, clientSecret: e.target.value } })
                }
              />
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="set-gcal-id">
                  Calendar ID
                </label>
                <input
                  id="set-gcal-id"
                  className="input"
                  value={draft.google.calendarId}
                  onChange={(e) =>
                    setDraft({ ...draft, google: { ...draft.google, calendarId: e.target.value } })
                  }
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, paddingBottom: 8 }}>
                  <input
                    type="checkbox"
                    checked={draft.google.autoSyncOnChange}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        google: { ...draft.google, autoSyncOnChange: e.target.checked },
                      })
                    }
                  />
                  Auto-sync saat simpan jadwal
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {googleConnected ? (
                <>
                  <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Akun: <strong>{draft.google.connectedEmail || 'Google Calendar'}</strong>
                  </span>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void onDisconnectGoogle()}
                  >
                    <Unlink size={14} /> Putuskan
                  </button>
                </>
              ) : (
                <button
                  id="btn-connect-google"
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={connectingGoogle}
                  onClick={handleConnectGoogleClick}
                >
                  <Link2 size={14} /> {connectingGoogle ? 'Menunggu Login Browser...' : 'Hubungkan Google Calendar'}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 2. Local AI Vision */}
        <section className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cpu size={17} style={{ color: 'var(--accent-primary)' }} />
              <h2>2. AI Lokal Pembaca Foto Jadwal</h2>
            </div>
            <span className={`cat-tag ${ollamaStatus?.available ? 'cat-kuliah' : 'cat-tugas'}`}>
              {ollamaStatus?.available ? 'Ollama Aktif' : 'OCR Fallback'}
            </span>
          </div>
          <div className="panel-body form-stack">
            <div className="info-callout">
              100% lokal di perangkat Anda. Pasang <strong>Ollama</strong> lalu unduh model Vision seperti{' '}
              <span className="code-inline">ollama pull qwen2.5vl:7b</span> atau{' '}
              <span className="code-inline">ollama pull llama3.2-vision</span>. Tanpa Ollama, aplikasi tetap berjalan
              offline memakai <strong>Tesseract.js OCR</strong>.
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="set-ai-endpoint">
                  Endpoint Ollama Lokal
                </label>
                <input
                  id="set-ai-endpoint"
                  className="input"
                  value={draft.localAi.ollamaEndpoint}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      localAi: { ...draft.localAi, ollamaEndpoint: e.target.value },
                    })
                  }
                />
              </div>
              <div>
                <label className="field-label" htmlFor="set-ai-engine">
                  Mode Mesin AI
                </label>
                <select
                  id="set-ai-engine"
                  className="select"
                  value={draft.localAi.enginePreference}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      localAi: {
                        ...draft.localAi,
                        enginePreference: e.target.value as 'auto' | 'ollama' | 'tesseract',
                      },
                    })
                  }
                >
                  <option value="auto">Otomatis (Ollama Vision → OCR)</option>
                  <option value="ollama">Prioritaskan Ollama Vision</option>
                  <option value="tesseract">Selalu OCR Offline (Ringan)</option>
                </select>
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="set-ai-vision-model">
                  Model Ollama Vision
                </label>
                <input
                  id="set-ai-vision-model"
                  className="input"
                  value={draft.localAi.ollamaVisionModel}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      localAi: { ...draft.localAi, ollamaVisionModel: e.target.value },
                    })
                  }
                />
              </div>
              <div>
                <label className="field-label" htmlFor="set-ai-ocr-lang">
                  Bahasa OCR Offline
                </label>
                <input
                  id="set-ai-ocr-lang"
                  className="input"
                  value={draft.localAi.ocrLanguage}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      localAi: { ...draft.localAi, ocrLanguage: e.target.value },
                    })
                  }
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => void onCheckOllama(draft.localAi.ollamaEndpoint)}
            >
              <RefreshCw size={14} /> Uji Koneksi Ollama Lokal
            </button>
          </div>
        </section>

        {/* 3. Outlook Kampus */}
        <section className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Mail size={17} style={{ color: 'var(--accent-primary)' }} />
              <h2>3. Email Outlook Kampus</h2>
            </div>
            <span className={`cat-tag ${outlookConnected ? 'cat-kuliah' : 'cat-pribadi'}`}>
              {outlookConnected ? 'Terhubung' : 'Belum Terhubung'}
            </span>
          </div>
          <div className="panel-body form-stack">
            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="set-outlook-mode">
                  Metode Koneksi
                </label>
                <select
                  id="set-outlook-mode"
                  className="select"
                  value={draft.outlook.mode}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      outlook: { ...draft.outlook, mode: e.target.value as 'web-session' | 'graph' | 'imap-smtp' },
                    })
                  }
                >
                  <option value="web-session">Login Outlook Web Kampus — Tanpa Admin Entra (Disarankan)</option>
                  <option value="imap-smtp">IMAP + SMTP Langsung (App Password)</option>
                  <option value="graph">Microsoft Graph OAuth2 (Butuh Entra App Registration)</option>
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="set-outlook-email">
                  Alamat Email Outlook Kampus
                </label>
                <input
                  id="set-outlook-email"
                  type="email"
                  className="input"
                  placeholder="nama@mahasiswa.kampus.ac.id"
                  value={draft.outlook.campusEmail}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      outlook: { ...draft.outlook, campusEmail: e.target.value },
                    })
                  }
                />
              </div>
            </div>

            {draft.outlook.mode === 'web-session' ? (
              <>
                <div className="info-callout">
                  <strong>Tidak perlu akses Administrator Entra ID kampus!</strong> Klik tombol di bawah untuk login langsung ke{' '}
                  <span className="code-inline">outlook.office.com</span> (mendukung SSO &amp; MFA kampus). KalaKampus memantau
                  email masuk dari sesi Anda secara otomatis, dan mengirim pengingat jadwal ke alamat Outlook kampus Anda lewat
                  akun Google (Gmail API) yang terhubung.
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {outlookConnected ? (
                    <>
                      <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        Sesi aktif: <strong>{draft.outlook.connectedAccount || draft.outlook.campusEmail || 'Outlook Web'}</strong>
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={connectingOutlook}
                        onClick={handleConnectOutlookWebClick}
                      >
                        Login Ulang
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void onDisconnectOutlook()}
                      >
                        <Unlink size={14} /> Putuskan
                      </button>
                    </>
                  ) : (
                    <button
                      id="btn-connect-outlook-web"
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={connectingOutlook}
                      onClick={handleConnectOutlookWebClick}
                    >
                      <Link2 size={14} />{' '}
                      {connectingOutlook ? 'Menunggu Login Outlook...' : 'Login Outlook Kampus (Tanpa Admin)'}
                    </button>
                  )}
                </div>
              </>
            ) : draft.outlook.mode === 'graph' ? (
              <>
                <div className="form-grid-2">
                  <div>
                    <label className="field-label" htmlFor="set-graph-cid">
                      Microsoft Entra Application (Client) ID
                    </label>
                    <input
                      id="set-graph-cid"
                      className="input"
                      placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                      value={draft.outlook.graphClientId}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          outlook: { ...draft.outlook, graphClientId: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="set-graph-tenant">
                      Tenant ID
                    </label>
                    <input
                      id="set-graph-tenant"
                      className="input"
                      placeholder="organizations / common"
                      value={draft.outlook.graphTenantId}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          outlook: { ...draft.outlook, graphTenantId: e.target.value },
                        })
                      }
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {outlookConnected ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => void onDisconnectOutlook()}
                    >
                      <Unlink size={14} /> Putuskan Outlook
                    </button>
                  ) : (
                    <button
                      id="btn-connect-outlook"
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={connectingOutlook}
                      onClick={handleConnectOutlookClick}
                    >
                      <Link2 size={14} />{' '}
                      {connectingOutlook ? 'Menunggu Device Code...' : 'Login Outlook Kampus (Device Code)'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="form-grid-2">
                  <div>
                    <label className="field-label" htmlFor="set-imap-host">
                      IMAP Host / Port
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        id="set-imap-host"
                        className="input"
                        value={draft.outlook.imapHost}
                        onChange={(e) =>
                          setDraft({ ...draft, outlook: { ...draft.outlook, imapHost: e.target.value } })
                        }
                      />
                      <input
                        type="number"
                        className="input"
                        style={{ width: 84 }}
                        value={draft.outlook.imapPort}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            outlook: { ...draft.outlook, imapPort: Number(e.target.value) || 993 },
                          })
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="set-smtp-host">
                      SMTP Host / Port
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        id="set-smtp-host"
                        className="input"
                        value={draft.outlook.smtpHost}
                        onChange={(e) =>
                          setDraft({ ...draft, outlook: { ...draft.outlook, smtpHost: e.target.value } })
                        }
                      />
                      <input
                        type="number"
                        className="input"
                        style={{ width: 84 }}
                        value={draft.outlook.smtpPort}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            outlook: { ...draft.outlook, smtpPort: Number(e.target.value) || 587 },
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="form-grid-2">
                  <div>
                    <label className="field-label" htmlFor="set-imap-user">
                      Email Login IMAP/SMTP
                    </label>
                    <input
                      id="set-imap-user"
                      className="input"
                      value={draft.outlook.imapUser}
                      onChange={(e) =>
                        setDraft({ ...draft, outlook: { ...draft.outlook, imapUser: e.target.value } })
                      }
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="set-imap-pass">
                      Password / App Password
                    </label>
                    <input
                      id="set-imap-pass"
                      type="password"
                      className="input"
                      value={draft.outlook.imapPassword}
                      onChange={(e) =>
                        setDraft({ ...draft, outlook: { ...draft.outlook, imapPassword: e.target.value } })
                      }
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="field-label" htmlFor="set-keywords">
                Kata Kunci Prioritas Email Kampus (pisahkan dengan koma)
              </label>
              <input
                id="set-keywords"
                className="input"
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
              />
            </div>

            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>Notifikasi desktop saat email Outlook kampus masuk</span>
              <input
                type="checkbox"
                checked={draft.outlook.notifyOnNewEmail}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    outlook: { ...draft.outlook, notifyOnNewEmail: e.target.checked },
                  })
                }
              />
            </div>
            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>Kirim ringkasan jadwal ke email Outlook kampus</span>
              <input
                type="checkbox"
                checked={draft.outlook.sendScheduleDigestToEmail}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    outlook: { ...draft.outlook, sendScheduleDigestToEmail: e.target.checked },
                  })
                }
              />
            </div>
          </div>
        </section>

        {/* 4. Notifications & Profile */}
        <section className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Bell size={17} style={{ color: 'var(--accent-primary)' }} />
              <h2>4. Profil &amp; Notifikasi Harian</h2>
            </div>
          </div>
          <div className="panel-body form-stack">
            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="set-username">
                  Nama Panggilan
                </label>
                <input
                  id="set-username"
                  className="input"
                  value={draft.userName}
                  onChange={(e) => setDraft({ ...draft, userName: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="set-campus">
                  Nama Kampus
                </label>
                <input
                  id="set-campus"
                  className="input"
                  value={draft.campusName}
                  onChange={(e) => setDraft({ ...draft, campusName: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="set-today-time">
                  Jam Briefing Jadwal Hari Ini
                </label>
                <input
                  id="set-today-time"
                  type="time"
                  className="input"
                  value={draft.notifications.todayBriefingTime}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notifications: { ...draft.notifications, todayBriefingTime: e.target.value },
                    })
                  }
                />
              </div>
              <div>
                <label className="field-label" htmlFor="set-tomorrow-time">
                  Jam Briefing Jadwal Besok
                </label>
                <input
                  id="set-tomorrow-time"
                  type="time"
                  className="input"
                  value={draft.notifications.tomorrowBriefingTime}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notifications: { ...draft.notifications, tomorrowBriefingTime: e.target.value },
                    })
                  }
                />
              </div>
            </div>

            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>Aktifkan notifikasi desktop OS</span>
              <input
                type="checkbox"
                checked={draft.notifications.enableDesktopNotifications}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notifications: {
                      ...draft.notifications,
                      enableDesktopNotifications: e.target.checked,
                    },
                  })
                }
              />
            </div>

            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>Aktifkan pengingat otomatis jadwal hari ini</span>
              <input
                type="checkbox"
                checked={draft.notifications.enableTodayBriefing}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notifications: { ...draft.notifications, enableTodayBriefing: e.target.checked },
                  })
                }
              />
            </div>

            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>Aktifkan pengingat otomatis jadwal besok</span>
              <input
                type="checkbox"
                checked={draft.notifications.enableTomorrowBriefing}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notifications: { ...draft.notifications, enableTomorrowBriefing: e.target.checked },
                  })
                }
              />
            </div>

            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>
                <strong>Otomatis hidup saat laptop menyala (Auto-Start)</strong>
              </span>
              <input
                id="toggle-launch-at-login"
                type="checkbox"
                checked={draft.notifications.launchAtLogin}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notifications: { ...draft.notifications, launchAtLogin: e.target.checked },
                  })
                }
              />
            </div>

            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>Mulai diam-diam di System Tray saat laptop baru menyala</span>
              <input
                id="toggle-start-minimized"
                type="checkbox"
                checked={draft.notifications.startMinimizedOnBoot}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notifications: { ...draft.notifications, startMinimizedOnBoot: e.target.checked },
                  })
                }
              />
            </div>

            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>Kirim notifikasi ringkasan jadwal saat laptop baru hidup</span>
              <input
                id="toggle-notify-startup"
                type="checkbox"
                checked={draft.notifications.notifyOnStartup}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notifications: { ...draft.notifications, notifyOnStartup: e.target.checked },
                  })
                }
              />
            </div>

            <div className="toggle-row">
              <span style={{ fontSize: 13 }}>Tetap aktif di System Tray saat jendela ditutup</span>
              <input
                type="checkbox"
                checked={draft.notifications.minimizeToTray}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notifications: { ...draft.notifications, minimizeToTray: e.target.checked },
                  })
                }
              />
            </div>

            <div style={{ paddingTop: 6 }}>
              <button
                id="btn-settings-test-notif"
                type="button"
                className="btn btn-sm"
                onClick={() => void onTestDesktopNotification()}
              >
                <Bell size={14} /> Uji Notifikasi Laptop Sekarang
              </button>
            </div>
          </div>
        </section>
      </div>
    </form>
  );
};
