import { describe, expect, it } from 'vitest';
import {
  buildMonthGrid,
  buildWeekDays,
  findCurrentAndNextEvent,
  formatCountdownId,
  formatWeekRangeId,
  getEventTimeStatus,
  layoutOverlappingEvents,
  parseLocalDateISO,
} from '../src/lib/dateUtils';
import { ScheduleEvent } from '../electron/shared/types';

function makeEvent(overrides: Partial<ScheduleEvent>): ScheduleEvent {
  const nowIso = '2026-12-13T00:00:00.000Z';
  return {
    id: overrides.id || 'evt-1',
    title: overrides.title || 'Kuliah',
    date: overrides.date || '2026-12-13',
    startTime: overrides.startTime || '07:00',
    endTime: overrides.endTime || '08:30',
    category: overrides.category || 'kuliah',
    recurrence: overrides.recurrence || 'none',
    source: overrides.source || 'manual',
    createdAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
}

describe('dateUtils & real-time weekly timeline helpers', () => {
  it('parses local ISO dates without UTC off-by-one shift', () => {
    const dt = parseLocalDateISO('2026-12-13');
    expect(dt.getFullYear()).toBe(2026);
    expect(dt.getMonth()).toBe(11);
    expect(dt.getDate()).toBe(13);
  });

  it('synchronizes isToday across buildMonthGrid and buildWeekDays using explicit todayISO', () => {
    const cells = buildMonthGrid(2026, 11, '2026-12-15');
    const todayCells = cells.filter((c) => c.isToday);
    expect(todayCells).toHaveLength(1);
    expect(todayCells[0].dateISO).toBe('2026-12-15');

    const week = buildWeekDays('2026-12-15', '2026-12-15');
    expect(week).toHaveLength(7);
    expect(week[0].dateISO).toBe('2026-12-14'); // Monday
    expect(week[6].dateISO).toBe('2026-12-20'); // Sunday
    expect(week.filter((d) => d.isToday).map((d) => d.dateISO)).toEqual(['2026-12-15']);
  });

  it('formats same-month, cross-month, and cross-year week ranges cleanly in Indonesian', () => {
    expect(formatWeekRangeId('2026-12-15')).toBe('14 – 20 Desember 2026');
    expect(formatWeekRangeId('2026-12-02')).toBe('30 Nov – 6 Des 2026');
    expect(formatWeekRangeId('2026-12-30')).toBe('28 Des 2026 – 3 Jan 2027');
  });

  it('detects live, upcoming, and past event statuses accurately at 07:00', () => {
    const today = '2026-12-13';
    const sevenAm = 7 * 60; // 07:00

    expect(getEventTimeStatus(today, '07:00', '08:30', today, sevenAm)).toBe('live');
    expect(getEventTimeStatus(today, '06:00', '07:00', today, sevenAm)).toBe('past');
    expect(getEventTimeStatus(today, '08:00', '09:30', today, sevenAm)).toBe('upcoming');
    expect(getEventTimeStatus('2026-12-12', '23:00', '23:59', today, sevenAm)).toBe('past');
    expect(getEventTimeStatus('2026-12-14', '07:00', '08:00', today, sevenAm)).toBe('upcoming');
  });

  it('identifies the live 07:00 event and next upcoming event with countdown', () => {
    const events = [
      makeEvent({ id: 'e1', title: 'Senam Pagi', startTime: '06:00', endTime: '06:45' }),
      makeEvent({ id: 'e2', title: 'Kalkulus II', startTime: '07:00', endTime: '08:40' }),
      makeEvent({ id: 'e3', title: 'Struktur Data', startTime: '09:30', endTime: '11:10' }),
    ];

    const atSevenFifteen = findCurrentAndNextEvent(events, 7 * 60 + 15);
    expect(atSevenFifteen.liveEvents.map((e) => e.title)).toEqual(['Kalkulus II']);
    expect(atSevenFifteen.nextEvent?.title).toBe('Struktur Data');
    expect(atSevenFifteen.minutesUntilNext).toBe(135);
    expect(formatCountdownId(135)).toBe('2 jam 15 mnt lagi');
  });

  it('lays out overlapping events side-by-side without hiding concurrent classes', () => {
    const events = [
      makeEvent({ id: 'a', title: 'Kelas A', startTime: '07:00', endTime: '09:00' }),
      makeEvent({ id: 'b', title: 'Kelas B', startTime: '08:00', endTime: '10:00' }),
      makeEvent({ id: 'c', title: 'Kelas C', startTime: '11:00', endTime: '12:00' }),
    ];

    const laidOut = layoutOverlappingEvents(events);
    const a = laidOut.find((x) => x.event.id === 'a')!;
    const b = laidOut.find((x) => x.event.id === 'b')!;
    const c = laidOut.find((x) => x.event.id === 'c')!;

    expect(a.totalColumns).toBe(2);
    expect(b.totalColumns).toBe(2);
    expect(a.column).not.toBe(b.column);
    expect(c.totalColumns).toBe(1);
    expect(c.column).toBe(0);
  });
});
