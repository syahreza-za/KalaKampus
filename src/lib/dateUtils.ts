import { ScheduleEvent } from '../../electron/shared/types';
import { formatLocalDateISO } from '../../electron/shared/scheduleParser';

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export const WEEKDAY_SHORT_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
export const WEEKDAY_FULL_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export interface CalendarDayCell {
  dateISO: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export interface WeekDayInfo {
  dateISO: string;
  dayName: string;
  dayNumber: number;
  monthIndex: number;
  monthShort: string;
  year: number;
  isToday: boolean;
}

export type EventTimeStatus = 'live' | 'upcoming' | 'past';

export interface PositionedTimelineEvent {
  event: ScheduleEvent;
  startMinutes: number;
  endMinutes: number;
  column: number;
  totalColumns: number;
}

/**
 * Safely parses a local YYYY-MM-DD string without UTC timezone shift.
 */
export function parseLocalDateISO(dateISO: string): Date {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/**
 * Returns the first day of the month for a given YYYY-MM-DD local date string.
 */
export function getMonthCursorFromISO(dateISO: string): Date {
  const [y, m] = dateISO.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1);
}

export function buildMonthGrid(
  year: number,
  monthIndex: number,
  todayISO: string = formatLocalDateISO(new Date())
): CalendarDayCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  // Monday-first grid offset (0 = Mon .. 6 = Sun)
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - startOffset);

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const dateISO = formatLocalDateISO(dt);
    cells.push({
      dateISO,
      dayNumber: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex,
      isToday: dateISO === todayISO,
    });
  }
  return cells;
}

export function buildWeekDays(
  anchorDateISO: string,
  todayISO: string = formatLocalDateISO(new Date())
): WeekDayInfo[] {
  const anchor = parseLocalDateISO(anchorDateISO);
  const mondayOffset = (anchor.getDay() + 6) % 7;
  const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - mondayOffset);

  const days: WeekDayInfo[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const dateISO = formatLocalDateISO(dt);
    const monthIndex = dt.getMonth();
    days.push({
      dateISO,
      dayName: WEEKDAY_SHORT_ID[i],
      dayNumber: dt.getDate(),
      monthIndex,
      monthShort: MONTH_SHORT_ID[monthIndex],
      year: dt.getFullYear(),
      isToday: dateISO === todayISO,
    });
  }
  return days;
}

/**
 * Formats the Monday–Sunday date span for a given anchor date in natural Indonesian.
 * Examples:
 *  - "7 – 13 Desember 2026"
 *  - "30 Nov – 6 Des 2026"
 *  - "28 Des 2026 – 3 Jan 2027"
 */
export function formatWeekRangeId(anchorDateISO: string): string {
  const days = buildWeekDays(anchorDateISO);
  const first = days[0];
  const last = days[6];

  if (first.year === last.year && first.monthIndex === last.monthIndex) {
    return `${first.dayNumber} – ${last.dayNumber} ${MONTH_NAMES_ID[first.monthIndex]} ${first.year}`;
  }
  if (first.year === last.year) {
    return `${first.dayNumber} ${first.monthShort} – ${last.dayNumber} ${last.monthShort} ${first.year}`;
  }
  return `${first.dayNumber} ${first.monthShort} ${first.year} – ${last.dayNumber} ${last.monthShort} ${last.year}`;
}

export function formatIndonesianShortDate(dateISO: string): string {
  const dt = parseLocalDateISO(dateISO);
  const dayName = WEEKDAY_FULL_ID[dt.getDay()].slice(0, 3);
  return `${dayName}, ${dt.getDate()} ${MONTH_SHORT_ID[dt.getMonth()]}`;
}

export function timeToMinutes(hhmm: string, fallback = 0): number {
  const match = hhmm?.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getEventTimeStatus(
  eventDateISO: string,
  startTime: string,
  endTime: string,
  todayISO: string,
  nowMinutes: number
): EventTimeStatus {
  if (eventDateISO < todayISO) return 'past';
  if (eventDateISO > todayISO) return 'upcoming';

  const startMin = timeToMinutes(startTime, 0);
  const rawEnd = timeToMinutes(endTime, startMin + 60);
  const endMin = rawEnd > startMin ? rawEnd : Math.min(24 * 60, startMin + 30);

  if (nowMinutes >= startMin && nowMinutes < endMin) return 'live';
  if (nowMinutes >= endMin) return 'past';
  return 'upcoming';
}

export function findCurrentAndNextEvent(
  todayEvents: ScheduleEvent[],
  nowMinutes: number
): {
  liveEvents: ScheduleEvent[];
  nextEvent: ScheduleEvent | null;
  minutesUntilNext: number | null;
} {
  const liveEvents: ScheduleEvent[] = [];
  let nextEvent: ScheduleEvent | null = null;
  let minutesUntilNext: number | null = null;

  const sorted = [...todayEvents].sort((a, b) => a.startTime.localeCompare(b.startTime));

  for (const ev of sorted) {
    const startMin = timeToMinutes(ev.startTime, 0);
    const rawEnd = timeToMinutes(ev.endTime, startMin + 60);
    const endMin = rawEnd > startMin ? rawEnd : Math.min(24 * 60, startMin + 30);

    if (nowMinutes >= startMin && nowMinutes < endMin) {
      liveEvents.push(ev);
    } else if (startMin > nowMinutes && !nextEvent) {
      nextEvent = ev;
      minutesUntilNext = startMin - nowMinutes;
    }
  }

  return { liveEvents, nextEvent, minutesUntilNext };
}

/**
 * Computes side-by-side column positions for overlapping events within a single day column.
 */
export function layoutOverlappingEvents(dayEvents: ScheduleEvent[]): PositionedTimelineEvent[] {
  if (dayEvents.length === 0) return [];

  const normalized = dayEvents
    .map((event) => {
      const startMinutes = timeToMinutes(event.startTime, 8 * 60);
      const rawEnd = timeToMinutes(event.endTime, startMinutes + 60);
      const endMinutes = Math.min(24 * 60, Math.max(startMinutes + 30, rawEnd));
      return { event, startMinutes, endMinutes };
    })
    .sort((a, b) => a.startMinutes - b.startMinutes || b.endMinutes - a.endMinutes);

  const positioned: PositionedTimelineEvent[] = [];
  let cluster: Array<{ event: ScheduleEvent; startMinutes: number; endMinutes: number }> = [];
  let clusterMaxEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const colEndTimes: number[] = [];
    const assigned: Array<{
      event: ScheduleEvent;
      startMinutes: number;
      endMinutes: number;
      column: number;
    }> = [];

    for (const item of cluster) {
      let colIdx = colEndTimes.findIndex((end) => end <= item.startMinutes);
      if (colIdx === -1) {
        colIdx = colEndTimes.length;
        colEndTimes.push(item.endMinutes);
      } else {
        colEndTimes[colIdx] = item.endMinutes;
      }
      assigned.push({ ...item, column: colIdx });
    }

    const totalColumns = Math.max(1, colEndTimes.length);
    for (const a of assigned) {
      positioned.push({ ...a, totalColumns });
    }
    cluster = [];
    clusterMaxEnd = -1;
  };

  for (const item of normalized) {
    if (cluster.length > 0 && item.startMinutes >= clusterMaxEnd) {
      flushCluster();
    }
    cluster.push(item);
    if (item.endMinutes > clusterMaxEnd) {
      clusterMaxEnd = item.endMinutes;
    }
  }
  flushCluster();

  return positioned;
}

export function formatRelativeTimeId(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60_000));
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} mnt lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

export function formatCountdownId(minutes: number): string {
  if (minutes <= 0) return 'sekarang';
  if (minutes < 60) return `${minutes} mnt lagi`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} jam ${m} mnt lagi` : `${h} jam lagi`;
}
