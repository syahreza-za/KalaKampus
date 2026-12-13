import crypto from 'node:crypto';
import { BrowserWindow } from 'electron';
import { OutlookEmailMessage } from '../shared/types';
import { isOutlookMailUrl } from '../shared/outlookUrl';
import { matchAcademicKeywords } from './outlookService';

const OUTLOOK_WEB_PARTITION = 'persist:outlook-campus';
const OUTLOOK_WEB_URL = 'https://outlook.office.com/mail/';

export interface ScrapedOutlookRow {
  convId: string;
  sender: string;
  subject: string;
  preview: string;
  ariaLabel: string;
  isUnread: boolean;
}

interface ScrapePayload {
  isLoggedIn: boolean;
  hasMailShell: boolean;
  currentUrl: string;
  accountEmail?: string;
  rows: ScrapedOutlookRow[];
}

const SCRAPE_OUTLOOK_SCRIPT = `(() => {
  const url = window.location.href || '';
  const isLoginHost = /login\\.microsoftonline\\.com|login\\.live\\.com|login\\.microsoft\\.com|\\/adfs\\/|\\/saml/i.test(url);
  const isMailHost = !isLoginHost && (
    /^https:\\/\\/(?:outlook\\.(?:office|office365|live)\\.com|outlook\\.cloud\\.microsoft)(?:\\/|$)/i.test(url) ||
    /^https:\\/\\/[^/]+\\/owa(?:\\/|$)/i.test(url)
  );
  if (!isMailHost) {
    return { isLoggedIn: false, hasMailShell: false, currentUrl: url, rows: [] };
  }

  let accountEmail = '';
  const accountSelectors = [
    '#O365_MainLink_Me',
    'button[aria-label*="Account manager"]',
    'button[aria-label*="Manajer akun"]',
    'button[aria-label*="@"]',
    '[data-testid="me-control"]',
  ];
  for (const sel of accountSelectors) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '');
    const emailMatch = label.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i);
    if (emailMatch) {
      accountEmail = emailMatch[0];
      break;
    }
  }

  const hasMailShell = Boolean(
    document.querySelector(
      '[data-convid], [role="listbox"], #O365_MainLink_Me, #MainModule, [role="main"], button[aria-label*="New mail"], button[aria-label*="Email baru"]'
    )
  );

  const rowNodes = Array.from(
    document.querySelectorAll('[data-convid], [role="listbox"] [role="option"], [role="option"][aria-label]')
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

    const spans = Array.from(el.querySelectorAll('span[title], span, div[title]'))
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
    isLoggedIn: isMailHost && (hasMailShell || rows.length > 0),
    hasMailShell,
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
 * Supports outlook.cloud.microsoft, outlook.office.com, outlook.office365.com, outlook.live.com, and campus OWA.
 */
export class OutlookWebSessionService {
  private loginWindow: BrowserWindow | null = null;
  private backgroundWindow: BrowserWindow | null = null;
  private isPolling = false;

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
      let shellReadyTicks = 0;
      let lastKnownUrl = '';
      let lastKnownEmail: string | undefined;
      let lastKnownEmails: OutlookEmailMessage[] = [];

      const win = new BrowserWindow({
        width: 1160,
        height: 780,
        title: 'Login Outlook Kampus — Otomatis tersimpan setelah masuk Inbox',
        autoHideMenuBar: true,
        webPreferences: {
          partition: OUTLOOK_WEB_PARTITION,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      this.loginWindow = win;

      const finishLogin = (connected: boolean, accountEmail?: string, emails: OutlookEmailMessage[] = []) => {
        if (resolved) return;
        resolved = true;
        clearInterval(checkTimer);
        resolve({ connected, accountEmail, emails });
      };

      const checkTimer = setInterval(async () => {
        if (win.isDestroyed()) {
          clearInterval(checkTimer);
          return;
        }
        try {
          lastKnownUrl = win.webContents.getURL();
          const data = (await win.webContents.executeJavaScript(SCRAPE_OUTLOOK_SCRIPT)) as ScrapePayload;
          if (data?.accountEmail) lastKnownEmail = data.accountEmail;

          if (data?.isLoggedIn) {
            shellReadyTicks += 1;
            const emails = normalizeScrapedOutlookRows(data.rows || [], keywords);
            if (emails.length > 0) {
              lastKnownEmails = emails;
            }

            // Close automatically as soon as emails are detected OR after mail shell stays ready for ~6s (e.g. empty inbox)
            if (emails.length > 0 || shellReadyTicks >= 3) {
              onDetectedInbox?.({ accountEmail: lastKnownEmail, emails: lastKnownEmails });
              setTimeout(() => {
                if (!win.isDestroyed()) win.close();
              }, 1200);
              finishLogin(true, lastKnownEmail, lastKnownEmails);
            }
          } else {
            shellReadyTicks = 0;
          }
        } catch {
          // Page is still navigating / authenticating
        }
      }, 2000);

      win.on('closed', () => {
        clearInterval(checkTimer);
        this.loginWindow = null;
        // If user manually closed the window after already reaching Outlook Mail, still treat as connected!
        if (!resolved) {
          if (isOutlookMailUrl(lastKnownUrl)) {
            finishLogin(true, lastKnownEmail, lastKnownEmails);
          } else {
            finishLogin(false, undefined, []);
          }
        }
      });

      void win.loadURL(OUTLOOK_WEB_URL);
    });
  }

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

      const deadline = Date.now() + 15_000;
      let latest: ScrapePayload | null = null;

      while (Date.now() < deadline) {
        if (win.isDestroyed()) break;
        const currentUrl = win.webContents.getURL();
        if (/login\.microsoftonline\.com|login\.live\.com|login\.microsoft\.com/i.test(currentUrl)) {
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

      const finalUrl = win.isDestroyed() ? '' : win.webContents.getURL();
      return {
        sessionValid: Boolean(latest?.isLoggedIn) || isOutlookMailUrl(finalUrl),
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
