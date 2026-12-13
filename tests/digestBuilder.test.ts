import { describe, expect, it } from 'vitest';
import { buildScheduleDigest, getEventsForDate } from '../electron/shared/digestBuilder';
import { ScheduleEvent } from '../electron/shared/types';

describe('digestBuilder', () => {
  const refDate = new Date(2026, 11, 13, 7, 0, 0); // Sunday 2026-12-13
  const nowIso = refDate.toISOString();

  const events: ScheduleEvent[] = [
    {
      id: 'e1',
      title: 'Pemrograman Desktop',
      date: '2026-12-06', // Previous Sunday, weekly recurrence
      startTime: '09:00',
      endTime: '10:40',
      location: 'Lab 1',
      category: 'kuliah',
      recurrence: 'weekly',
      recurrenceWeeks: 14,
      source: 'manual',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'e2',
      title: 'Deadline Tugas AI',
      date: '2026-12-14', // Tomorrow (Monday)
      startTime: '08:00',
      endTime: '09:00',
      location: 'E-Learning',
      category: 'tugas',
      recurrence: 'none',
      source: 'outlook-email',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'e3',
      title: 'UTS Jaringan Komputer',
      date: '2026-12-14',
      startTime: '13:00',
      endTime: '15:00',
      location: 'Gedung B <R.202>',
      category: 'ujian',
      recurrence: 'none',
      source: 'ai-photo',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  it('expands weekly recurring events onto matching weekday', () => {
    const sundayEvents = getEventsForDate(events, '2026-12-13');
    expect(sundayEvents).toHaveLength(1);
    expect(sundayEvents[0].title).toBe('Pemrograman Desktop');
  });

  it('builds Today and Tomorrow desktop + HTML email digests cleanly', () => {
    const todayDigest = buildScheduleDigest(events, 'today-briefing', refDate, 'Reza');
    expect(todayDigest.targetDateISO).toBe('2026-12-13');
    expect(todayDigest.events).toHaveLength(1);
    expect(todayDigest.desktopTitle).toContain('Jadwal Hari Ini (1 agenda)');
    expect(todayDigest.desktopBody).toContain('09:00-10:40 Pemrograman Desktop');

    const tomorrowDigest = buildScheduleDigest(events, 'tomorrow-briefing', refDate, 'Reza');
    expect(tomorrowDigest.targetDateISO).toBe('2026-12-14');
    expect(tomorrowDigest.events).toHaveLength(2);
    expect(tomorrowDigest.desktopTitle).toContain('Jadwal Besok (2 agenda)');
    expect(tomorrowDigest.emailHtml).toContain('Gedung B &lt;R.202&gt;');
    expect(tomorrowDigest.emailSubject).toContain('Jadwal Besok');
  });
});
