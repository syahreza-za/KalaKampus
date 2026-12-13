import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageService } from '../electron/services/storageService';
import { OutlookCampusService } from '../electron/services/outlookService';

describe('Zero-Admin Outlook Web Session & Gmail Digest Fallback', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('connects via Outlook Web session, detects newly arrived campus emails, and sends digests via Gmail without Entra admin', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kalakampus-ow-'));
    tempDirs.push(tmp);
    const storage = new StorageService(tmp);

    const mockWebSession = {
      openInteractiveLogin: vi.fn().mockResolvedValue({
        connected: true,
        accountEmail: 'syahreza@student.kampus.ac.id',
        emails: [
          {
            id: 'ow-1',
            subject: 'Jadwal UTS Basis Data',
            fromName: 'Akademik Kampus',
            fromAddress: 'akademik@kampus.ac.id',
            receivedAt: new Date().toISOString(),
            preview: 'UTS dilaksanakan besok pukul 09:00',
            bodyText: 'UTS dilaksanakan besok pukul 09:00',
            isRead: false,
            isImportant: true,
            matchedKeywords: ['uts', 'jadwal'],
            source: 'web-session' as const,
          },
        ],
      }),
      pollInboxSilently: vi.fn().mockResolvedValue({
        sessionValid: true,
        accountEmail: 'syahreza@student.kampus.ac.id',
        emails: [
          {
            id: 'ow-1',
            subject: 'Jadwal UTS Basis Data',
            fromName: 'Akademik Kampus',
            fromAddress: 'akademik@kampus.ac.id',
            receivedAt: new Date().toISOString(),
            preview: 'UTS dilaksanakan besok pukul 09:00',
            bodyText: 'UTS dilaksanakan besok pukul 09:00',
            isRead: false,
            isImportant: true,
            matchedKeywords: ['uts', 'jadwal'],
            source: 'web-session' as const,
          },
          {
            id: 'ow-2',
            subject: 'Pengumuman Beasiswa Baru',
            fromName: 'Kemahasiswaan',
            fromAddress: 'kemahasiswaan@kampus.ac.id',
            receivedAt: new Date().toISOString(),
            preview: 'Beasiswa dibuka hari ini',
            bodyText: 'Beasiswa dibuka hari ini',
            isRead: false,
            isImportant: true,
            matchedKeywords: ['beasiswa'],
            source: 'web-session' as const,
          },
        ],
      }),
      openOutlookWebWindow: vi.fn(),
      clearSession: vi.fn().mockResolvedValue(undefined),
    };

    const mockGmailSender = vi.fn().mockResolvedValue({
      delivered: true,
      recipient: 'syahreza@student.kampus.ac.id',
    });

    const outlook = new OutlookCampusService(storage, {
      webSession: mockWebSession,
      gmailSender: mockGmailSender,
    });

    const loginRes = await outlook.connectWithWebSession();
    expect(loginRes.connected).toBe(true);
    expect(outlook.isConnected()).toBe(true);
    expect(storage.getSettings().outlook.campusEmail).toBe('syahreza@student.kampus.ac.id');

    const polled = await outlook.fetchInbox();
    expect(polled.newlyArrived).toHaveLength(1);
    expect(polled.newlyArrived[0].id).toBe('ow-2');

    const sent = await outlook.sendScheduleEmail({
      subject: '[KalaKampus] Jadwal Besok',
      text: '1. 09:00 UTS Basis Data',
      html: '<p>1. 09:00 UTS Basis Data</p>',
    });
    expect(sent).toEqual({
      delivered: true,
      recipient: 'syahreza@student.kampus.ac.id',
      method: 'gmail',
    });
    expect(mockGmailSender).toHaveBeenCalledTimes(1);
  });
});
