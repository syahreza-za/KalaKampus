import React from 'react';
import {
  Bell,
  CalendarDays,
  Camera,
  Clock,
  Mail,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { formatIndonesianShortDate } from '../lib/dateUtils';
import { LiveClockState } from '../lib/useLiveClock';

export type ActiveTab = 'calendar' | 'weekly' | 'ai-scan' | 'outlook' | 'notifications' | 'settings';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  clock: LiveClockState;
  todayCount: number;
  tomorrowCount: number;
  unreadEmails: number;
  unreadNotifications: number;
  googleConnected: boolean;
  outlookConnected: boolean;
  ollamaAvailable: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  clock,
  todayCount,
  tomorrowCount,
  unreadEmails,
  unreadNotifications,
  googleConnected,
  outlookConnected,
  ollamaAvailable,
  theme,
  onToggleTheme,
}) => {
  return (
    <aside className="sidebar" aria-label="Navigasi Utama">
      <div className="brand-header">
        <div className="brand-mark" aria-hidden="true">
          <CalendarDays size={20} strokeWidth={2.2} />
        </div>
        <div>
          <div className="brand-title">KalaKampus</div>
          <div className="brand-subtitle">Jadwal &amp; Outlook Desktop</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        <button
          id="nav-calendar"
          type="button"
          className={`nav-item ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => onSelectTab('calendar')}
        >
          <span className="nav-item-left">
            <CalendarDays size={17} />
            <span>Kalender</span>
          </span>
          <span className="nav-badge neutral">{todayCount}</span>
        </button>

        <button
          id="nav-weekly"
          type="button"
          className={`nav-item ${activeTab === 'weekly' ? 'active' : ''}`}
          onClick={() => onSelectTab('weekly')}
        >
          <span className="nav-item-left">
            <Clock size={17} />
            <span>Mingguan Live</span>
          </span>
          <span className="nav-badge neutral">{clock.currentTimeLabel}</span>
        </button>

        <button
          id="nav-ai-scan"
          type="button"
          className={`nav-item ${activeTab === 'ai-scan' ? 'active' : ''}`}
          onClick={() => onSelectTab('ai-scan')}
        >
          <span className="nav-item-left">
            <Camera size={17} />
            <span>Scan Foto AI</span>
          </span>
        </button>

        <button
          id="nav-outlook"
          type="button"
          className={`nav-item ${activeTab === 'outlook' ? 'active' : ''}`}
          onClick={() => onSelectTab('outlook')}
        >
          <span className="nav-item-left">
            <Mail size={17} />
            <span>Outlook Kampus</span>
          </span>
          {unreadEmails > 0 && <span className="nav-badge">{unreadEmails}</span>}
        </button>

        <button
          id="nav-notifications"
          type="button"
          className={`nav-item ${activeTab === 'notifications' ? 'active' : ''}`}
          onClick={() => onSelectTab('notifications')}
        >
          <span className="nav-item-left">
            <Bell size={17} />
            <span>Hari Ini &amp; Besok</span>
          </span>
          {unreadNotifications > 0 && <span className="nav-badge">{unreadNotifications}</span>}
        </button>

        <button
          id="nav-settings"
          type="button"
          className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => onSelectTab('settings')}
        >
          <span className="nav-item-left">
            <Settings size={17} />
            <span>Pengaturan</span>
          </span>
        </button>
      </nav>

      <div className="sidebar-summary-box">
        <div className="sidebar-live-clock" title="Tanggal & waktu lokal tersinkron otomatis">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, color: 'var(--text-primary)' }}>
            <span className="live-pulse-dot" style={{ width: 6, height: 6 }} aria-hidden="true" />
            {formatIndonesianShortDate(clock.todayISO)}
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-primary-ink)' }}>
            {clock.currentTimeLabel}
          </span>
        </div>
        <div className="summary-row">
          <span className="summary-label">Agenda Hari Ini</span>
          <span className="summary-count today">{todayCount} jadwal</span>
        </div>
        <div className="summary-row">
          <span className="summary-label">Agenda Besok</span>
          <span className="summary-count tomorrow">{tomorrowCount} jadwal</span>
        </div>
      </div>

      <div className="sidebar-integrations">
        <div className="status-row">
          <span className="status-dot-wrap">
            <span className={`status-dot ${googleConnected ? 'connected' : ''}`} />
            <span>Google Calendar</span>
          </span>
          <span>{googleConnected ? 'Aktif' : 'Lokal'}</span>
        </div>
        <div className="status-row">
          <span className="status-dot-wrap">
            <span className={`status-dot ${ollamaAvailable ? 'connected' : 'warning'}`} />
            <span>AI Lokal</span>
          </span>
          <span>{ollamaAvailable ? 'Ollama' : 'OCR'}</span>
        </div>
        <div className="status-row">
          <span className="status-dot-wrap">
            <span className={`status-dot ${outlookConnected ? 'connected' : ''}`} />
            <span>Outlook Kampus</span>
          </span>
          <span>{outlookConnected ? 'Aktif' : 'Siaga'}</span>
        </div>

        <div className="sidebar-footer">
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>v1.3 Desktop</span>
          <button
            id="btn-toggle-theme"
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onToggleTheme}
            title="Ganti tema tampilan"
          >
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
            <span>{theme === 'light' ? 'Gelap' : 'Terang'}</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
