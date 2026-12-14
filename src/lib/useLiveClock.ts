import { useEffect, useState } from 'react';
import { addDaysISO, formatLocalDateISO } from '../../electron/shared/scheduleParser';
import { formatIndonesianLongDate } from '../../electron/shared/digestBuilder';

export interface LiveClockState {
  now: Date;
  todayISO: string;
  tomorrowISO: string;
  nowMinutes: number;
  currentTimeLabel: string;
  formattedTodayLong: string;
}

function buildLiveClockState(now: Date = new Date()): LiveClockState {
  const todayISO = formatLocalDateISO(now);
  const tomorrowISO = addDaysISO(todayISO, 1);
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const nowMinutes = hours * 60 + minutes;
  const currentTimeLabel = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const formattedTodayLong = formatIndonesianLongDate(todayISO);

  return {
    now,
    todayISO,
    tomorrowISO,
    nowMinutes,
    currentTimeLabel,
    formattedTodayLong,
  };
}

/**
 * Real-time synchronized clock hook.
 * Automatically updates on interval, window focus, and visibilitychange (e.g. waking from sleep or tray),
 * so calendar dates and "today" never drift out of sync across midnight.
 */
export function useLiveClock(intervalMs = 15_000): LiveClockState {
  const [clock, setClock] = useState<LiveClockState>(() => buildLiveClockState());

  useEffect(() => {
    const syncNow = () => {
      setClock((prev) => {
        const next = buildLiveClockState(new Date());
        if (
          prev.todayISO === next.todayISO &&
          prev.nowMinutes === next.nowMinutes
        ) {
          return prev;
        }
        return next;
      });
    };

    const timer = window.setInterval(syncNow, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };

    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs]);

  return clock;
}
