import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageService } from '../electron/services/storageService';
import { OutlookCampusService } from '../electron/services/outlookService';
import { NotificationScheduler } from '../electron/services/notificationScheduler';

describe('NotificationScheduler', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  function createEnv() {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kalakampus-test-'));
    tempDirs.push(tmp);
    const storage = new StorageService(tmp);
    const outlook = new OutlookCampusService(storage);
    const showDesktopNotification = vi.fn();
    const scheduler = new NotificationScheduler(storage, outlook, {
      showDesktopNotification,
    });
    return { storage, outlook, scheduler, showDesktopNotification };
  }

  it('dispatches Today briefing at configured morning time and deduplicates subsequent ticks', async () => {
    const { storage, scheduler, showDesktopNotification } = createEnv();
    storage.updateSettings({
      notifications: {
        ...storage.getSettings().notifications,
        todayBriefingTime: '07:00',
        tomorrowBriefingTime: '20:00',
        enablePreEventReminder: false,
      },
    });

    // At 06:45 nothing fires yet
    const early = await scheduler.tick(new Date(2026, 11, 13, 6, 45, 0));
    expect(early).toHaveLength(0);

    // At 07:05 Today briefing fires once
    const morning = await scheduler.tick(new Date(2026, 11, 13, 7, 5, 0));
    expect(morning).toHaveLength(1);
    expect(morning[0].kind).toBe('today-briefing');
    expect(showDesktopNotification).toHaveBeenCalledTimes(1);

    // Second tick at 07:30 does not duplicate
    const repeat = await scheduler.tick(new Date(2026, 11, 13, 7, 30, 0));
    expect(repeat).toHaveLength(0);

    // Evening tick at 20:01 fires Tomorrow briefing once
    const evening = await scheduler.tick(new Date(2026, 11, 13, 20, 1, 0));
    expect(evening).toHaveLength(1);
    expect(evening[0].kind).toBe('tomorrow-briefing');
    expect(showDesktopNotification).toHaveBeenCalledTimes(2);
  });

  it('dispatches pre-event reminder within lead window before class start', async () => {
    const { storage, scheduler, showDesktopNotification } = createEnv();
    const nowIso = new Date().toISOString();
    storage.saveEvent({
      id: 'pre-test-1',
      title: 'Kuis Matematika Diskrit',
      date: '2026-12-13',
      startTime: '10:00',
      endTime: '11:00',
      location: 'R.201',
      category: 'ujian',
      recurrence: 'none',
      source: 'manual',
      reminderMinutes: 30,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    storage.updateSettings({
      notifications: {
        ...storage.getSettings().notifications,
        enableTodayBriefing: false,
        enableTomorrowBriefing: false,
        enablePreEventReminder: true,
      },
    });

    // At 09:40 (20 minutes before 10:00) -> fires pre-event reminder
    const emitted = await scheduler.tick(new Date(2026, 11, 13, 9, 40, 0));
    expect(emitted.some((n) => n.kind === 'pre-event' && n.relatedEventId === 'pre-test-1')).toBe(true);
    expect(showDesktopNotification).toHaveBeenCalled();
  });

  it('sends a single startup summary notification to the laptop on boot when enabled', async () => {
    const { scheduler, showDesktopNotification } = createEnv();

    const first = await scheduler.triggerStartupSummaryIfEnabled(new Date(2026, 11, 13, 8, 0, 0));
    expect(first).not.toBeNull();
    expect(first?.title).toContain('KalaKampus Aktif');
    expect(showDesktopNotification).toHaveBeenCalledTimes(1);

    // Calling again in same boot session does not duplicate
    const second = await scheduler.triggerStartupSummaryIfEnabled(new Date(2026, 11, 13, 8, 5, 0));
    expect(second).toBeNull();
    expect(showDesktopNotification).toHaveBeenCalledTimes(1);
  });
});
