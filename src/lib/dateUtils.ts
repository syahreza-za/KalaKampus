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

export const WEEKDAY_SHORT_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
export const WEEKDAY_FULL_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export interface CalendarDayCell {
  dateISO: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function buildMonthGrid(year: number, monthIndex: number): CalendarDayCell[] {
  const todayISO = formatLocalDateISO(new Date());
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

export function buildWeekDays(anchorDateISO: string): Array<{
  dateISO: string;
  dayName: string;
  dayNumber: number;
  isToday: boolean;
}> {
  const todayISO = formatLocalDateISO(new Date());
  const [y, m, d] = anchorDateISO.split('-').map(Number);
  const anchor = new Date(y, m - 1, d);
  const mondayOffset = (anchor.getDay() + 6) % 7;
  const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - mondayOffset);

  const days = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const dateISO = formatLocalDateISO(dt);
    days.push({
      dateISO,
      dayName: WEEKDAY_SHORT_ID[i],
      dayNumber: dt.getDate(),
      isToday: dateISO === todayISO,
    });
  }
  return days;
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
