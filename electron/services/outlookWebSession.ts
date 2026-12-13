import crypto from 'node:crypto';
import { BrowserWindow } from 'electron';
import { OutlookEmailMessage } from '../shared/types';
import { matchAcademicKeywords } from './outlookService';

const OUTLOOK_WEB_PARTITION = 'persist:outlook-campus';
const OUTLOOK_WEB_URL = 'https://outlook.office.com/mail/';

interface ScrapedOutlookRow {
  convId: string;
  sender: string;
  subject: string;
  preview: string;
  ariaLabel: string;
  isUnread: boolean;
}

interface ScrapePayload {
  isLoggedIn: boolean;
  currentUrl: string;
  accountEmail?: string;
  rows: ScrapedOutlookRow[];
}

const SCRAPE_OUTLOOK_SCRIPT = `(() => {
  const url = window.location.href || '';
  const isMailHost = /outlook\\.(office|office365|cloud\\.microsoft|live)\\.com/i.test(url) && /\\/mail/i.test(url);
  if (!isMailHost) {
    return { isLoggedIn: false, currentUrl: url, rows: [] };
  }

  let accountEmail = '';
  const meBtn = document.querySelector('#O365_MainLink_Me, button[aria-label*="Account manager"], button[aria-label*="Manajer akun"]');
  if (meBtn) {
    const label = meBtn.getAttribute('aria-label') || meBtn.textContent || '';
    const emailMatch = label.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i);
    if (emailMatch) accountEmail = emailMatch[0];
  }

  const rowNodes = Array.from(
    document.querySelectorAll('[data-convid], [role="option"][aria-label]')
  );

  const seen = new Set();
  const rows = [];

  for (const el of rowNodes) {
    if (rows.length >= 20) break;
    const convId = el.getAttribute('data-convid') || '';
    const ariaLabel = (el.getAttribute('aria-label') || '').trim();
    if (!convId && ariaLabel.length < 15) continue;

    const dedupeKey = convId || ariaLabel.slice(0, 80);
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    // Outlook Web commonly renders sender, subject, preview as span/div lines inside the row
    const spans = Array.from(el.querySelectorAll('span[title], span'))
      .map((s) => (s.textContent || '').replace(/\\s+/g, ' ').trim())
      .filter((t) => t.length > 0 && t.length < 220);

    const uniqueLines = [];
    for (const t of spans) {
      if (!uniqueLines.includes(t)) uniqueLines.push(t);
    }

    const isUnread =
      /^\\s*(unread|belum dibaca)/i.test(ariaLabel) ||
      Boolean(el.querySelector('[aria-label*="Unread"], [aria-label*="Belum dibaca"], [style*="font-weight: 600"]'));

    let sender = uniqueLines[0] || '';
    let subject = uniqueLines[1] || '';
    let preview = uniqueLines[2] || '';

    // Fallback parse from rich aria-label if DOM spans are sparse
    if ((!sender || !subject) && ariaLabel) {
      const cleaned = ariaLabel
        .replace(/^(Unread|Belum dibaca|Collapsed|Expanded|Has attachments|Memiliki lampiran|Flagged|Pinned)\\s+/gi, '')
        .trim();
      const parts = cleaned.split(/\\s{2,}|\\n/).filter(Boolean);
      if (!sender && parts[0]) sender = parts[0].slice(0, 80);
      if (!subject && parts[1]) subject = parts[1].slice(0, 140);
      if (!preview && parts[2]) preview = parts.slice(2).join(' ').slice(0, 200);
    }

    if (!subject && sender) {
      subject = sender;
      sender = 'Outlook Kampus';
    }
    if (!subject && !ariaLabel) continue;

    rows.push({
      convId,
      sender: sender || 'Outlook Kampus',
      subject: subject || ariaLabel.slice(0, 120),
      preview: preview || ariaLabel.slice(0, 220),
      ariaLabel,
      isUnread,
    });
  }

  return {
    isLoggedIn: isMailHost && (rows.length > 0 || Boolean(document.querySelector('[role="main"], [aria-label*="Mail"], [aria-label*="Email"]'))),
    currentUrl: url,
    accountEmail,
    rows,
  };
})()`;

export function normalizeScrapedOutlookRows(
  rows: ScrapedOutlookRow[],
  keywords: string[]
): OutlookEmailMessage[] {
  const nowIso = new Date().toISOString();
  return rows.map((row) => {
    const idSeed = row.convId || `${row.sender}|${row.subject}`;
    const stableId =
      row.convId ||
      `ow-${crypto.createHash('sha1').update(idSeed).digest('hex').slice(0, 14)}`;
    const matchedKeywords = matchAcademicKeywords(
      `${row.subject} ${row.preview} ${row.ariaLabel}`,
      keywords
    );
    return {
      id: stableId,
      subject: row.subject,
      fromName: row.sender,
      fromAddress: row.sender.includes('@') ? row.sender : 'outlook-kampus',
      receivedAt: nowIso,
      preview: row.preview,
      bodyText: row.ariaLabel || `${row.subject}\n\n${row.preview}`,
      isRead: !row.isUnread,
      isImportant: matchedKeywords.length > 0 || row.isUnread,
      matchedKeywords,
      webLink: OUTLOOK_WEB_URL,
      source: 'web-session',
    };
  });
}

/**
 * Zero-admin Campus Outlook connector using a persistent Electron BrowserWindow session.
 * Works with any university Microsoft 365 / SSO / MFA login without Entra ID administrator privileges.
 */
export class OutlookWebSessionService {
  private loginWindow: BrowserWindow | null = null;
  private backgroundWindow: BrowserWindow | null = null;
  private isPolling = false;

  /**
   * Opens an interactive Outlook Web window inside Electron so the student can sign in
   * normally with their campus Microsoft 365 account + MFA/SSO.
   */
  async openInteractiveLogin(
    keywords: string[],
    onDetectedInbox?: (payload: { accountEmail?: string; emails: OutlookEmailMessage[] }) => void
  ): Promise<{ connected: boolean; accountEmail?: string; emails: OutlookEmailMessage[] }> {
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      this.loginWindow.focus();
      return { connected: false, emails: [] };
    }

    return new Promise((resolve) => {
      let resolved = false;
      const win = new BrowserWindow({
        width: 1160,
        height: 780,
        title: 'Login Outlook Kampus — KalaKampus',
        autoHideMenuBar: true,
        webPreferences: {
          partition: OUTLOOK_WEB_PARTITION,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      this.loginWindow = win;

      const checkTimer = setInterval(async () => {
        if (win.isDestroyed()) {
          clearInterval(checkTimer);
          return;
        }
        try {
          const data = (await win.webContents.executeJavaScript(SCRAPE_OUTLOOK_SCRIPT)) as ScrapePayload;
          if (data?.isLoggedIn && data.rows.length > 0) {
            const emails = normalizeScrapedOutlookRows(data.rows, keywords);
            onDetectedInbox?.({ accountEmail: data.accountEmail, emails });
            if (!resolved) {
              resolved = true;
              clearInterval(checkTimer);
              // Give user a short moment to see inbox loaded, then close login popup cleanly
              setTimeout(() => {
                if (!win.isDestroyed()) win.close();
              }, 1200);
              resolve({
                connected: true,
                accountEmail: data.accountEmail,
                emails,
              });
            }
          }
        } catch {
          // Page is still navigating / authenticating
        }
      }, 2500);

      win.on('closed', () => {
        clearInterval(checkTimer);
        this.loginWindow = null;
        if (!resolved) {
          resolved = true;
          resolve({ connected: false, emails: [] });
        }
      });

      void win.loadURL(OUTLOOK_WEB_URL);
    });
  }

  /**
   * Opens Outlook Web in a visible window using the already saved campus login session.
   */
  openOutlookWebWindow(): void {
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      this.loginWindow.focus();
      return;
    }
    const win = new BrowserWindow({
      width: 1200,
      height: 800,
      title: 'Outlook Kampus — KalaKampus',
      autoHideMenuBar: true,
      webPreferences: {
        partition: OUTLOOK_WEB_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    this.loginWindow = win;
    win.on('closed', () => {
      this.loginWindow = null;
    });
    void win.loadURL(OUTLOOK_WEB_URL);
  }

  /**
   * Silently refreshes the saved Outlook Web session in a hidden window and scrapes latest inbox items.
   */
  async pollInboxSilently(keywords: string[]): Promise<{
    sessionValid: boolean;
    accountEmail?: string;
    emails: OutlookEmailMessage[];
  }> {
    if (this.isPolling) {
      return { sessionValid: true, emails: [] };
    }
    this.isPolling = true;

    try {
      if (!this.backgroundWindow || this.backgroundWindow.isDestroyed()) {
        this.backgroundWindow = new BrowserWindow({
          width: 1100,
          height: 760,
          show: false,
          webPreferences: {
            partition: OUTLOOK_WEB_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
          },
        });
      }

      const win = this.backgroundWindow;
      await win.loadURL(OUTLOOK_WEB_URL);

      // Wait up to 14s for Outlook Web SPA inbox rows to render
      const deadline = Date.now() + 14_000;
      let latest: ScrapePayload | null = null;

      while (Date.now() < deadline) {
        if (win.isDestroyed()) break;
        const currentUrl = win.webContents.getURL();
        if (/login\.microsoftonline\.com|login\.live\.com/i.test(currentUrl)) {
          return { sessionValid: false, emails: [] };
        }
        try {
          latest = (await win.webContents.executeJavaScript(SCRAPE_OUTLOOK_SCRIPT)) as ScrapePayload;
          if (latest?.isLoggedIn && latest.rows.length > 0) {
            return {
              sessionValid: true,
              accountEmail: latest.accountEmail,
              emails: normalizeScrapedOutlookRows(latest.rows, keywords),
            };
          }
        } catch {
          // Still loading SPA bundle
        }
        await sleep(1500);
      }

      return {
        sessionValid: Boolean(latest?.isLoggedIn),
        accountEmail: latest?.accountEmail,
        emails: latest?.rows ? normalizeScrapedOutlookRows(latest.rows, keywords) : [],
      };
    } finally {
      this.isPolling = false;
    }
  }

  async clearSession(): Promise<void> {
    if (this.backgroundWindow && !this.backgroundWindow.isDestroyed()) {
      await this.backgroundWindow.webContents.session.clearStorageData();
      this.backgroundWindow.destroy();
      this.backgroundWindow = null;
    }
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      await this.loginWindow.webContents.session.clearStorageData();
      this.loginWindow.close();
      this.loginWindow = null;
    }
  }

  destroy(): void {
    if (this.backgroundWindow && !this.backgroundWindow.isDestroyed()) {
      this.backgroundWindow.destroy();
      this.backgroundWindow = null;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
