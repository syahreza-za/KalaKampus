import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StorageService } from '../electron/services/storageService';
import {
  formatLocalRfc3339,
  GoogleCalendarService,
  mapGoogleEventToLocal,
  parseIcsDateTime,
} from '../electron/services/googleCalendar';
import { ScheduleEvent } from '../electron/shared/types';

describe('GoogleCalendarService (.ics & mapping)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('exports and re-imports .ics calendar schedules cleanly', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kalakampus-ics-'));
    tempDirs.push(tmp);
    const storage = new StorageService(tmp);
    const service = new GoogleCalendarService(storage, () => {});
    const nowIso = new Date().toISOString();

    const sample: ScheduleEvent[] = [
      {
        id: 'ics-roundtrip-1',
        title: 'Sistem Terdistribusi',
        date: '2026-12-15',
        startTime: '08:00',
        endTime: '09:40',
        location: 'Gedung FTI R.401',
        description: 'Dosen: Dr. Rina',
        category: 'kuliah',
        recurrence: 'weekly',
        recurrenceWeeks: 14,
        source: 'manual',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    const ics = service.exportToIcs(sample);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Sistem Terdistribusi');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;COUNT=14');

    const imported = service.importFromIcs(ics);
    expect(imported).toHaveLength(1);
    expect(imported[0]).toMatchObject({
      title: 'Sistem Terdistribusi',
      date: '2026-12-15',
      startTime: '08:00',
      endTime: '09:40',
      location: 'Gedung FTI R.401',
      recurrence: 'weekly',
      source: 'ics',
    });
  });

  it('maps Google Calendar API event objects to local ScheduleEvent', () => {
    const mapped = mapGoogleEventToLocal(
      {
        id: 'google-abc-123',
        summary: 'UTS Rekayasa Perangkat Lunak',
        location: 'Auditorium Utama',
        description: 'Ujian tertulis closed book',
        start: { dateTime: '2026-12-18T10:00:00+07:00' },
        end: { dateTime: '2026-12-18T12:00:00+07:00' },
      },
      'primary'
    );

    expect(mapped).not.toBeNull();
    expect(mapped?.googleEventId).toBe('google-abc-123');
    expect(mapped?.category).toBe('ujian');
    expect(mapped?.syncedToGoogle).toBe(true);
    expect(mapped?.location).toBe('Auditorium Utama');
  });

  it('converts UTC Z .ics timestamps into local date/time and formats local RFC3339 with offset', () => {
    const parsedUtc = parseIcsDateTime('20261213T230000Z');
    const expectedLocal = new Date(Date.UTC(2026, 11, 13, 23, 0, 0));
    const expectedDate = `${expectedLocal.getFullYear()}-${String(expectedLocal.getMonth() + 1).padStart(2, '0')}-${String(expectedLocal.getDate()).padStart(2, '0')}`;
    const expectedTime = `${String(expectedLocal.getHours()).padStart(2, '0')}:${String(expectedLocal.getMinutes()).padStart(2, '0')}`;
    expect(parsedUtc).toEqual({ date: expectedDate, time: expectedTime });

    const rfc = formatLocalRfc3339('2026-12-13', '07:00');
    expect(rfc).toMatch(/^2026-12-13T07:00:00[+-]\d{2}:\d{2}$/);
  });
});
