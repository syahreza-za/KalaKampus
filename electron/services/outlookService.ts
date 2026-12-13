import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import { StorageService } from './storageService';
import { DeviceCodePrompt, OutlookEmailMessage } from '../shared/types';

const GRAPH_SCOPES = 'offline_access Mail.Read Mail.Send User.Read';

export class OutlookCampusService {
  private readonly storage: StorageService;
  private activePollAbort?: AbortController;

  constructor(storage: StorageService) {
    this.storage = storage;
  }

  isConnected(): boolean {
    const cfg = this.storage.getSettings().outlook;
    if (cfg.mode === 'graph') {
      const tokens = this.storage.getOutlookTokens();
      return Boolean(tokens?.access_token);
    }
    return Boolean(cfg.imapUser && cfg.imapPassword);
  }

  /**
   * Starts Microsoft Entra ID (Office 365 Campus) Device Code OAuth2 login.
   * Works with university accounts that enforce MFA / Modern Auth.
   */
  async startMicrosoftDeviceCodeFlow(
    onDeviceCode: (prompt: DeviceCodePrompt) => void
  ): Promise<{ accountEmail: string }> {
    const cfg = this.storage.getSettings().outlook;
    if (!cfg.graphClientId.trim()) {
      throw new Error(
        'Microsoft Graph Client ID belum diisi. Daftarkan aplikasi Public Client gratis di Microsoft Entra / Azure Portal lalu masukkan Client ID di Pengaturan.'
      );
    }

    const tenant = encodeURIComponent((cfg.graphTenantId || 'organizations').trim());
    const deviceCodeRes = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/devicecode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: cfg.graphClientId.trim(),
        scope: GRAPH_SCOPES,
      }),
    });

    const deviceData = (await deviceCodeRes.json()) as {
      device_code?: string;
      user_code?: string;
      verification_uri?: string;
      message?: string;
      expires_in?: number;
      interval?: number;
      error_description?: string;
    };

    if (!deviceCodeRes.ok || !deviceData.device_code || !deviceData.user_code || !deviceData.verification_uri) {
      throw new Error(deviceData.error_description || 'Gagal memulai Microsoft Device Code Login.');
    }

    onDeviceCode({
      userCode: deviceData.user_code,
      verificationUri: deviceData.verification_uri,
      message: deviceData.message || `Buka ${deviceData.verification_uri} dan masukkan kode ${deviceData.user_code}`,
      expiresInSeconds: deviceData.expires_in || 900,
    });

    this.activePollAbort?.abort();
    const abortController = new AbortController();
    this.activePollAbort = abortController;

    const intervalMs = Math.max(3000, (deviceData.interval || 5) * 1000);
    const deadline = Date.now() + (deviceData.expires_in || 600) * 1000;

    while (Date.now() < deadline && !abortController.signal.aborted) {
      await sleep(intervalMs);
      const tokenRes = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          client_id: cfg.graphClientId.trim(),
          device_code: deviceData.device_code,
        }),
      });

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
        error?: string;
        error_description?: string;
      };

      if (tokenRes.ok && tokenJson.access_token) {
        const accountEmail = await this.fetchGraphProfileEmail(tokenJson.access_token);
        this.storage.setOutlookTokens({
          access_token: tokenJson.access_token,
          refresh_token: tokenJson.refresh_token,
          expires_at: Date.now() + (tokenJson.expires_in || 3600) * 1000,
          scope: tokenJson.scope,
          accountEmail,
        });

        const current = this.storage.getSettings();
        this.storage.updateSettings({
          outlook: {
            ...current.outlook,
            connectedAccount: accountEmail,
            campusEmail: current.outlook.campusEmail || accountEmail,
          },
        });

        return { accountEmail };
      }

      if (tokenJson.error === 'authorization_pending' || tokenJson.error === 'slow_down') {
        continue;
      }

      throw new Error(tokenJson.error_description || `Autentikasi Outlook gagal: ${tokenJson.error}`);
    }

    throw new Error('Autentikasi Outlook dibatalkan atau waktu habis.');
  }

  disconnect(): void {
    this.activePollAbort?.abort();
    this.storage.setOutlookTokens(undefined);
    const current = this.storage.getSettings();
    this.storage.updateSettings({
      outlook: {
        ...current.outlook,
        connectedAccount: undefined,
      },
    });
  }

  private async ensureValidGraphAccessToken(): Promise<string> {
    const tokens = this.storage.getOutlookTokens();
    if (!tokens) {
      throw new Error('Akun Outlook Microsoft Graph belum terhubung.');
    }

    if (Date.now() < tokens.expires_at - 60_000) {
      return tokens.access_token;
    }

    if (!tokens.refresh_token) {
      throw new Error('Sesi Outlook telah kedaluwarsa. Silakan hubungkan ulang akun Outlook kampus Anda.');
    }

    const cfg = this.storage.getSettings().outlook;
    const tenant = encodeURIComponent((cfg.graphTenantId || 'organizations').trim());
    const refreshRes = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: cfg.graphClientId.trim(),
        refresh_token: tokens.refresh_token,
        scope: GRAPH_SCOPES,
      }),
    });

    const data = (await refreshRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };

    if (!refreshRes.ok || !data.access_token) {
      throw new Error(data.error_description || 'Gagal memperbarui token Outlook Microsoft Graph.');
    }

    this.storage.setOutlookTokens({
      ...tokens,
      access_token: data.access_token,
      refresh_token: data.refresh_token || tokens.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
    });

    return data.access_token;
  }

  private async fetchGraphProfileEmail(accessToken: string): Promise<string> {
    try {
      const res = await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return '';
      const data = (await res.json()) as { mail?: string; userPrincipalName?: string };
      return data.mail || data.userPrincipalName || '';
    } catch {
      return '';
    }
  }

  /**
   * Fetches latest campus Outlook emails (via Microsoft Graph OR IMAP) and returns newly arrived ones.
   */
  async fetchInbox(): Promise<{ emails: OutlookEmailMessage[]; newlyArrived: OutlookEmailMessage[] }> {
    const cfg = this.storage.getSettings().outlook;
    if (!this.isConnected()) {
      return { emails: this.storage.getEmails(), newlyArrived: [] };
    }

    const fetched = cfg.mode === 'graph' ? await this.fetchInboxViaGraph() : await this.fetchInboxViaImap();
    const seen = this.storage.getSeenEmailIds();
    const newlyArrived = fetched.filter((m) => !seen.has(m.id));

    this.storage.setEmails(fetched);
    this.storage.addSeenEmailIds(fetched.map((m) => m.id));

    const current = this.storage.getSettings();
    this.storage.updateSettings({
      outlook: {
        ...current.outlook,
        lastCheckedAt: new Date().toISOString(),
      },
    });

    return { emails: fetched, newlyArrived };
  }

  private async fetchInboxViaGraph(): Promise<OutlookEmailMessage[]> {
    const accessToken = await this.ensureValidGraphAccessToken();
    const keywords = this.storage.getSettings().outlook.importantKeywords;

    const url =
      'https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=20&$orderby=receivedDateTime desc&$select=id,subject,from,receivedDateTime,bodyPreview,body,isRead,importance,webLink';
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Prefer: 'outlook.body-content-type="text"',
      },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Gagal mengambil email Outlook Graph (HTTP ${res.status}): ${text.slice(0, 120)}`);
    }

    const json = (await res.json()) as {
      value?: Array<{
        id: string;
        subject?: string;
        from?: { emailAddress?: { name?: string; address?: string } };
        receivedDateTime?: string;
        bodyPreview?: string;
        body?: { content?: string };
        isRead?: boolean;
        importance?: string;
        webLink?: string;
      }>;
    };

    return (json.value || []).map((msg) => {
      const subject = msg.subject || '(Tanpa Subjek)';
      const bodyText = msg.body?.content || msg.bodyPreview || '';
      const matchedKeywords = matchAcademicKeywords(`${subject} ${bodyText}`, keywords);
      return {
        id: msg.id,
        subject,
        fromName: msg.from?.emailAddress?.name || msg.from?.emailAddress?.address || 'Pengirim',
        fromAddress: msg.from?.emailAddress?.address || '',
        receivedAt: msg.receivedDateTime || new Date().toISOString(),
        preview: msg.bodyPreview || bodyText.slice(0, 160),
        bodyText,
        isRead: Boolean(msg.isRead),
        isImportant: msg.importance === 'high' || matchedKeywords.length > 0,
        matchedKeywords,
        webLink: msg.webLink,
        source: 'graph',
      };
    });
  }

  private async fetchInboxViaImap(): Promise<OutlookEmailMessage[]> {
    const cfg = this.storage.getSettings().outlook;
    const client = new ImapFlow({
      host: cfg.imapHost || 'outlook.office365.com',
      port: cfg.imapPort || 993,
      secure: true,
      auth: {
        user: cfg.imapUser,
        pass: cfg.imapPassword,
      },
      logger: false,
    });

    const messages: OutlookEmailMessage[] = [];
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const total = client.mailbox ? client.mailbox.exists : 0;
      if (total > 0) {
        const startSeq = Math.max(1, total - 19);
        for await (const msg of client.fetch(`${startSeq}:${total}`, {
          uid: true,
          flags: true,
          envelope: true,
          source: true,
        })) {
          const parsed = msg.source ? await simpleParser(msg.source) : null;
          const subject = parsed?.subject || msg.envelope?.subject || '(Tanpa Subjek)';
          const bodyText = parsed?.text || '';
          const fromEntry = msg.envelope?.from?.[0];
          const fromName = fromEntry?.name || fromEntry?.address || 'Pengirim';
          const fromAddress = fromEntry?.address || '';
          const matchedKeywords = matchAcademicKeywords(`${subject} ${bodyText}`, cfg.importantKeywords);

          messages.push({
            id: `imap-${msg.uid}`,
            subject,
            fromName,
            fromAddress,
            receivedAt: (parsed?.date || msg.envelope?.date || new Date()).toISOString(),
            preview: bodyText.replace(/\s+/g, ' ').trim().slice(0, 180),
            bodyText,
            isRead: Boolean(msg.flags?.has('\\Seen')),
            isImportant: matchedKeywords.length > 0,
            matchedKeywords,
            source: 'imap',
          });
        }
      }
    } finally {
      lock.release();
      await client.logout().catch(() => {});
    }

    return messages.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }

  /**
   * Sends a schedule notification / digest email to the user's campus Outlook address.
   */
  async sendScheduleEmail(params: {
    toAddress?: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<{ delivered: boolean; recipient: string; method: 'graph' | 'smtp' }> {
    const cfg = this.storage.getSettings().outlook;
    const recipient = (params.toAddress || cfg.campusEmail || cfg.connectedAccount || cfg.imapUser || '').trim();
    if (!recipient) {
      throw new Error('Alamat email Outlook kampus tujuan belum diatur di Pengaturan.');
    }

    if (cfg.mode === 'graph') {
      const accessToken = await this.ensureValidGraphAccessToken();
      const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            subject: params.subject,
            body: {
              contentType: 'HTML',
              content: params.html,
            },
            toRecipients: [{ emailAddress: { address: recipient } }],
          },
          saveToSentItems: true,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Microsoft Graph gagal mengirim email (HTTP ${res.status}): ${errText.slice(0, 140)}`);
      }
      return { delivered: true, recipient, method: 'graph' };
    }

    if (!cfg.imapUser || !cfg.imapPassword) {
      throw new Error('Kredensial SMTP Outlook kampus belum diisi di Pengaturan.');
    }

    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost || 'smtp.office365.com',
      port: cfg.smtpPort || 587,
      secure: (cfg.smtpPort || 587) === 465,
      auth: {
        user: cfg.imapUser,
        pass: cfg.imapPassword,
      },
    });

    await transporter.sendMail({
      from: `"KalaKampus Pengingat" <${cfg.imapUser}>`,
      to: recipient,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    return { delivered: true, recipient, method: 'smtp' };
  }
}

export function matchAcademicKeywords(text: string, keywords: string[]): string[] {
  const lower = text.toLowerCase();
  return keywords.filter((kw) => kw.trim().length > 0 && lower.includes(kw.trim().toLowerCase()));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
