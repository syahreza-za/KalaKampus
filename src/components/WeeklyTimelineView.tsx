import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Clock, Crosshair, MapPin, Plus, Radio, Repeat } from 'lucide-react';
import { ScheduleEvent } from '../../electron/shared/types';
import { getEventsForDate } from '../../electron/shared/digestBuilder';
import { addMinutesToTime } from '../../electron/shared/scheduleParser';
import {
  findCurrentAndNextEvent,
  formatCountdownId,
  getEventTimeStatus,
  layoutOverlappingEvents,
  minutesToTime,
  timeToMinutes,
  WeekDayInfo,
} from '../lib/dateUtils';

export const HOUR_HEIGHT_PX = 64;
const HOURS = Array.from({ length: 24 }, (_, idx) => idx);

interface WeeklyTimelineViewProps {
  weekDays: WeekDayInfo[];
  events: ScheduleEvent[];
  selectedDate: string;
  todayISO: string;
  nowMinutes: number;
  currentTimeLabel: string;
  formattedTodayLong: string;
  scrollTrigger: number;
  onSelectDate: (dateISO: string) => void;
  onJumpToNow: () => void;
  onEditEvent: (event: ScheduleEvent) => void;
  onAddEventAtSlot: (dateISO: string, startTime: string, endTime: string) => void;
}

export const WeeklyTimelineView: React.FC<WeeklyTimelineViewProps> = ({
  weekDays,
  events,
  selectedDate,
  todayISO,
  nowMinutes,
  currentTimeLabel,
  formattedTodayLong,
  scrollTrigger,
  onSelectDate,
  onJumpToNow,
  onEditEvent,
  onAddEventAtSlot,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const hasAutoScrolledRef = useRef(false);

  const todayEvents = useMemo(
    () => getEventsForDate(events, todayISO),
    [events, todayISO]
  );

  const { liveEvents, nextEvent, minutesUntilNext } = useMemo(
    () => findCurrentAndNextEvent(todayEvents, nowMinutes),
    [todayEvents, nowMinutes]
  );

  const isCurrentWeekVisible = useMemo(
    () => weekDays.some((d) => d.dateISO === todayISO),
    [weekDays, todayISO]
  );

  const positionedByDay = useMemo(() => {
    return weekDays.map((day) => {
      const dayEvents = getEventsForDate(events, day.dateISO);
      return {
        day,
        rawCount: dayEvents.length,
        positioned: layoutOverlappingEvents(dayEvents),
      };
    });
  }, [weekDays, events]);

  const scrollToMinute = useCallback((targetMinutes: number, behavior: ScrollBehavior = 'smooth') => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const targetPx = (targetMinutes / 60) * HOUR_HEIGHT_PX;
    // Place the target time comfortably in the upper-third of the visible viewport
    const offset = Math.max(0, targetPx - Math.min(130, container.clientHeight * 0.25));
    container.scrollTo({ top: offset, behavior });
  }, []);

  // Auto-scroll straight to current time (or ongoing live event) on mount and whenever user triggers Jump-to-Now
  useEffect(() => {
    const focusMinute =
      liveEvents.length > 0
        ? Math.min(nowMinutes, timeToMinutes(liveEvents[0].startTime, nowMinutes))
        : nowMinutes;

    const behavior: ScrollBehavior = hasAutoScrolledRef.current ? 'smooth' : 'auto';
    const raf = window.requestAnimationFrame(() => {
      scrollToMinute(focusMinute, behavior);
      hasAutoScrolledRef.current = true;
    });
    return () => window.cancelAnimationFrame(raf);
    // Intentionally triggered on mount & explicit scrollTrigger changes (not every minute tick so user scrolling isn't hijacked)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollTrigger]);

  const nowTopPx = (nowMinutes / 60) * HOUR_HEIGHT_PX;
  const currentHour = Math.floor(nowMinutes / 60);
  const primaryLiveEvent = liveEvents[0] || null;

  return (
    <div className="weekly-realtime-shell">
      {/* Live Real-Time Status Strip */}
      <div className="weekly-live-banner" role="region" aria-label="Status jadwal real-time">
        <div className="weekly-live-left">
          <div className="live-clock-pill" title="Waktu lokal perangkat (tersinkron real-time)">
            <span className="live-pulse-dot" aria-hidden="true" />
            <span className="live-clock-time">{currentTimeLabel}</span>
            <span className="live-clock-date">{formattedTodayLong}</span>
          </div>

          <div className="live-status-detail">
            {primaryLiveEvent ? (
              <>
                <span className="live-badge-now">
                  <Radio size={11} /> Sedang Berlangsung
                </span>
                <button
                  type="button"
                  className="live-event-link"
                  onClick={() => onEditEvent(primaryLiveEvent)}
                  title="Klik untuk melihat detail atau mengedit jadwal ini"
                >
                  <strong>{primaryLiveEvent.title}</strong>
                  <span className="live-event-meta">
                    {primaryLiveEvent.startTime}–{primaryLiveEvent.endTime}
                    {primaryLiveEvent.location ? ` • ${primaryLiveEvent.location}` : ''}
                  </span>
                </button>
              </>
            ) : nextEvent ? (
              <>
                <span className="live-badge-next">
                  <Clock size={11} /> Berikutnya ({formatCountdownId(minutesUntilNext ?? 0)})
                </span>
                <button
                  type="button"
                  className="live-event-link"
                  onClick={() => {
                    if (!isCurrentWeekVisible) onJumpToNow();
                    scrollToMinute(timeToMinutes(nextEvent.startTime, nowMinutes), 'smooth');
                  }}
                  title="Klik untuk langsung lompat ke jam acara ini"
                >
                  <strong>{nextEvent.title}</strong>
                  <span className="live-event-meta">
                    {nextEvent.startTime}–{nextEvent.endTime}
                    {nextEvent.location ? ` • ${nextEvent.location}` : ''}
                  </span>
                </button>
              </>
            ) : (
              <span className="live-idle-text">
                Tidak ada acara aktif atau tersisa hari ini ({todayEvents.length} agenda tercatat hari ini).
              </span>
            )}
          </div>
        </div>

        <div className="weekly-live-actions">
          {primaryLiveEvent && (
            <button
              id="btn-focus-live-event"
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (!isCurrentWeekVisible) onJumpToNow();
                scrollToMinute(timeToMinutes(primaryLiveEvent.startTime, nowMinutes), 'smooth');
              }}
            >
              Lihat Acara Jam {primaryLiveEvent.startTime}
            </button>
          )}
          <button
            id="btn-scroll-to-now"
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              onJumpToNow();
              scrollToMinute(nowMinutes, 'smooth');
            }}
            title="Lompat ke minggu hari ini dan gulir langsung ke jam sekarang"
          >
            <Crosshair size={14} />
            <span>Ke Jam {currentTimeLabel}</span>
          </button>
        </div>
      </div>

      {/* 7-Day Sticky Header */}
      <div className="week-timeline-header">
        <div className="week-gutter-header">
          <span>JAM</span>
        </div>
        {positionedByDay.map(({ day, rawCount }, idx) => {
          const showMonthBadge = idx === 0 || day.dayNumber === 1;
          const isSelected = day.dateISO === selectedDate;
          return (
            <button
              key={day.dateISO}
              type="button"
              className={`week-day-head-btn ${day.isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
              onClick={() => onSelectDate(day.dateISO)}
            >
              <div className="week-day-head-top">
                <span className="week-day-name">{day.dayName}</span>
                {showMonthBadge && <span className="week-day-month">{day.monthShort}</span>}
              </div>
              <div className="week-day-num-row">
                <span className={`week-day-num ${day.isToday ? 'today' : ''}`}>{day.dayNumber}</span>
                {rawCount > 0 && (
                  <span className="week-day-count" title={`${rawCount} jadwal`}>
                    {rawCount}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Scrollable 24-Hour Body */}
      <div
        ref={scrollContainerRef}
        className="week-timeline-scroll"
        aria-label="Jadwal mingguan berbasis jam real-time"
      >
        <div className="week-timeline-canvas" style={{ height: 24 * HOUR_HEIGHT_PX }}>
          {/* Time Gutter */}
          <div className="week-time-gutter">
            {HOURS.map((hour) => (
              <div
                key={hour}
                className={`week-hour-label ${isCurrentWeekVisible && hour === currentHour ? 'is-current-hour' : ''}`}
                style={{ height: HOUR_HEIGHT_PX }}
              >
                <span>{`${String(hour).padStart(2, '0')}:00`}</span>
              </div>
            ))}

            {/* Floating Live Time Pill in Gutter */}
            <div
              className="week-now-gutter-badge"
              style={{ top: nowTopPx }}
              title={`Waktu sekarang: ${currentTimeLabel}`}
            >
              {currentTimeLabel}
            </div>
          </div>

          {/* 7 Day Columns */}
          <div className="week-days-columns">
            {positionedByDay.map(({ day, positioned }) => {
              const isSelected = day.dateISO === selectedDate;
              return (
                <div
                  key={day.dateISO}
                  className={`week-day-column ${day.isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                >
                  {/* 24 Clickable Hour Slots */}
                  {HOURS.map((hour) => {
                    const slotStart = minutesToTime(hour * 60);
                    const slotEnd = addMinutesToTime(slotStart, 90);
                    return (
                      <div
                        key={hour}
                        className="week-hour-slot"
                        style={{ height: HOUR_HEIGHT_PX }}
                        onClick={() => onAddEventAtSlot(day.dateISO, slotStart, slotEnd)}
                        title={`Klik untuk menambah jadwal ${day.dayName} ${day.dayNumber} ${day.monthShort} pukul ${slotStart}`}
                      >
                        <span className="week-slot-add-hint">
                          <Plus size={11} /> {slotStart}
                        </span>
                      </div>
                    );
                  })}

                  {/* Real-Time Current Time Line */}
                  {day.isToday ? (
                    <div
                      className="week-now-line-active"
                      style={{ top: nowTopPx }}
                      aria-label={`Garis waktu saat ini ${currentTimeLabel}`}
                    >
                      <span className="week-now-dot" />
                    </div>
                  ) : isCurrentWeekVisible ? (
                    <div className="week-now-line-guide" style={{ top: nowTopPx }} aria-hidden="true" />
                  ) : null}

                  {/* Scheduled Event Cards */}
                  {positioned.map(({ event, startMinutes, endMinutes, column, totalColumns }) => {
                    const topPx = (startMinutes / 60) * HOUR_HEIGHT_PX;
                    const heightPx = Math.max(28, ((endMinutes - startMinutes) / 60) * HOUR_HEIGHT_PX - 3);
                    const widthPct = 100 / totalColumns;
                    const leftPct = column * widthPct;
                    const status = getEventTimeStatus(
                      day.dateISO,
                      event.startTime,
                      event.endTime,
                      todayISO,
                      nowMinutes
                    );
                    const isCompact = heightPx < 48;

                    return (
                      <button
                        key={`${day.dateISO}-${event.id}`}
                        type="button"
                        className={`week-timed-event cat-${event.category} status-${status} ${
                          isCompact ? 'is-compact' : ''
                        }`}
                        style={{
                          top: topPx + 1,
                          height: heightPx,
                          left: `calc(${leftPct}% + 3px)`,
                          width: `calc(${widthPct}% - 6px)`,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditEvent(event);
                        }}
                        title={`${event.title} (${event.startTime}–${event.endTime})${
                          event.location ? ` • ${event.location}` : ''
                        }`}
                      >
                        <div className="week-timed-event-top">
                          <span className="week-timed-event-time">
                            {event.startTime}–{event.endTime}
                          </span>
                          {status === 'live' && <span className="week-timed-live-tag">LIVE</span>}
                          {status !== 'live' && event.recurrence !== 'none' && (
                            <Repeat size={10} style={{ opacity: 0.75, flexShrink: 0 }} />
                          )}
                        </div>
                        <div className="week-timed-event-title">{event.title}</div>
                        {!isCompact && event.location && (
                          <div className="week-timed-event-loc">
                            <MapPin size={10} style={{ flexShrink: 0 }} />
                            <span>{event.location}</span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
