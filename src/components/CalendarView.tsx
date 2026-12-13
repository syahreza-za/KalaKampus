import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  MapPin,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Upload,
} from 'lucide-react';
import { EventCategory, ScheduleEvent } from '../../electron/shared/types';
import { formatIndonesianLongDate, getEventsForDate } from '../../electron/shared/digestBuilder';
import { addDaysISO, formatLocalDateISO } from '../../electron/shared/scheduleParser';
import { buildMonthGrid, buildWeekDays, MONTH_NAMES_ID, WEEKDAY_SHORT_ID } from '../lib/dateUtils';

interface CalendarViewProps {
  events: ScheduleEvent[];
  googleConnected: boolean;
  lastGoogleSync?: string;
  isSyncingGoogle: boolean;
  onSyncGoogle: () => void;
  onImportIcs: () => void;
  onExportIcs: () => void;
  onAddEvent: (defaultDate?: string) => void;
  onEditEvent: (event: ScheduleEvent) => void;
  onOpenAiScan: () => void;
}

type CalendarMode = 'month' | 'week' | 'agenda';

const CATEGORY_LABELS: Record<EventCategory | 'all', string> = {
  all: 'Semua',
  kuliah: 'Kuliah',
  tugas: 'Tugas',
  ujian: 'Ujian',
  organisasi: 'Organisasi',
  pribadi: 'Pribadi',
};

export const CalendarView: React.FC<CalendarViewProps> = ({
  events,
  googleConnected,
  lastGoogleSync,
  isSyncingGoogle,
  onSyncGoogle,
  onImportIcs,
  onExportIcs,
  onAddEvent,
  onEditEvent,
  onOpenAiScan,
}) => {
  const todayISO = formatLocalDateISO(new Date());
  const tomorrowISO = addDaysISO(todayISO, 1);

  const [mode, setMode] = useState<CalendarMode>('month');
  const [selectedDate, setSelectedDate] = useState<string>(todayISO);
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<EventCategory | 'all'>('all');

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        (ev.location || '').toLowerCase().includes(q) ||
        (ev.description || '').toLowerCase().includes(q)
      );
    });
  }, [events, searchQuery, categoryFilter]);

  const monthCells = useMemo(
    () => buildMonthGrid(cursorDate.getFullYear(), cursorDate.getMonth()),
    [cursorDate]
  );

  const weekDays = useMemo(() => buildWeekDays(selectedDate), [selectedDate]);

  const selectedDayEvents = useMemo(
    () => getEventsForDate(filteredEvents, selectedDate),
    [filteredEvents, selectedDate]
  );

  const agendaDays = useMemo(() => {
    const list: Array<{ dateISO: string; events: ScheduleEvent[] }> = [];
    for (let i = 0; i < 14; i++) {
      const dateISO = addDaysISO(todayISO, i);
      const dayEvents = getEventsForDate(filteredEvents, dateISO);
      if (dayEvents.length > 0 || i <= 1) {
        list.push({ dateISO, events: dayEvents });
      }
    }
    return list;
  }, [filteredEvents, todayISO]);

  const navigatePrev = () => {
    if (mode === 'week') {
      setSelectedDate((prev) => addDaysISO(prev, -7));
    } else {
      setCursorDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    }
  };

  const navigateNext = () => {
    if (mode === 'week') {
      setSelectedDate((prev) => addDaysISO(prev, 7));
    } else {
      setCursorDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    }
  };

  const jumpToToday = () => {
    const now = new Date();
    setCursorDate(now);
    setSelectedDate(todayISO);
  };

  return (
    <div>
      <div className="calendar-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button id="cal-prev" type="button" className="btn btn-icon" onClick={navigatePrev} aria-label="Sebelumnya">
              <ChevronLeft size={16} />
            </button>
            <button id="cal-today" type="button" className="btn btn-sm" onClick={jumpToToday}>
              Hari Ini
            </button>
            <button id="cal-next" type="button" className="btn btn-icon" onClick={navigateNext} aria-label="Berikutnya">
              <ChevronRight size={16} />
            </button>
          </div>

          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, letterSpacing: '-0.015em' }}>
            {MONTH_NAMES_ID[cursorDate.getMonth()]} {cursorDate.getFullYear()}
          </h2>

          <div className="segmented" role="tablist" aria-label="Tampilan kalender">
            <button
              id="cal-mode-month"
              type="button"
              className={mode === 'month' ? 'active' : ''}
              onClick={() => setMode('month')}
            >
              Bulan
            </button>
            <button
              id="cal-mode-week"
              type="button"
              className={mode === 'week' ? 'active' : ''}
              onClick={() => setMode('week')}
            >
              Minggu
            </button>
            <button
              id="cal-mode-agenda"
              type="button"
              className={mode === 'agenda' ? 'active' : ''}
              onClick={() => setMode('agenda')}
            >
              Agenda 14 Hari
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: 210 }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              id="cal-search-input"
              type="text"
              className="input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 12.5 }}
              placeholder="Cari mata kuliah / ruang..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            id="cal-category-filter"
            className="select"
            style={{ width: 130, paddingTop: 6, paddingBottom: 6, fontSize: 12.5 }}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as EventCategory | 'all')}
          >
            {(Object.keys(CATEGORY_LABELS) as Array<EventCategory | 'all'>).map((key) => (
              <option key={key} value={key}>
                {CATEGORY_LABELS[key]}
              </option>
            ))}
          </select>

          <button
            id="btn-sync-google"
            type="button"
            className="btn btn-sm"
            onClick={onSyncGoogle}
            disabled={isSyncingGoogle}
            title={googleConnected ? 'Sinkronisasi 2 arah dengan Google Calendar' : 'Hubungkan Google Calendar di Pengaturan'}
          >
            <RefreshCw size={14} className={isSyncingGoogle ? 'spin' : ''} />
            <span>{isSyncingGoogle ? 'Menyinkron...' : googleConnected ? 'Sinkron Google' : 'Google Calendar'}</span>
          </button>

          <button id="btn-import-ics" type="button" className="btn btn-sm" onClick={onImportIcs} title="Impor file .ics">
            <Upload size={14} />
            <span>Impor .ics</span>
          </button>

          <button id="btn-export-ics" type="button" className="btn btn-sm" onClick={onExportIcs} title="Ekspor jadwal ke file .ics">
            <Download size={14} />
            <span>Ekspor .ics</span>
          </button>
        </div>
      </div>

      <div className="calendar-layout">
        <section className="panel" style={{ overflow: 'hidden' }}>
          {mode === 'month' && (
            <div className="month-grid">
              {WEEKDAY_SHORT_ID.map((day) => (
                <div key={day} className="month-weekday-head">
                  {day}
                </div>
              ))}
              {monthCells.map((cell) => {
                const dayEvents = getEventsForDate(filteredEvents, cell.dateISO);
                return (
                  <div
                    key={cell.dateISO}
                    className={`month-cell ${!cell.inCurrentMonth ? 'other-month' : ''} ${
                      selectedDate === cell.dateISO ? 'selected' : ''
                    }`}
                    onClick={() => setSelectedDate(cell.dateISO)}
                    onDoubleClick={() => onAddEvent(cell.dateISO)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className={`month-day-num ${cell.isToday ? 'today' : ''}`}>{cell.dayNumber}</span>
                      {cell.dateISO === tomorrowISO && (
                        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-amber)' }}>Besok</span>
                      )}
                    </div>
                    {dayEvents.slice(0, 3).map((ev) => (
                      <button
                        key={`${cell.dateISO}-${ev.id}`}
                        type="button"
                        className={`calendar-chip cat-${ev.category}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditEvent(ev);
                        }}
                      >
                        <span className="chip-time">{ev.startTime}</span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{ev.title}</span>
                      </button>
                    ))}
                    {dayEvents.length > 3 && (
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', paddingLeft: 4 }}>
                        +{dayEvents.length - 3} lainnya
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {mode === 'week' && (
            <div className="week-grid">
              {weekDays.map((day) => {
                const dayEvents = getEventsForDate(filteredEvents, day.dateISO);
                return (
                  <div key={day.dateISO} className="week-col">
                    <div
                      className={`week-col-header ${day.isToday ? 'today' : ''}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedDate(day.dateISO)}
                    >
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>{day.dayName}</div>
                      <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>{day.dayNumber}</div>
                    </div>
                    <div className="week-col-body">
                      {dayEvents.length === 0 ? (
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center', marginTop: 12 }}>
                          Kosong
                        </span>
                      ) : (
                        dayEvents.map((ev) => (
                          <div
                            key={`${day.dateISO}-${ev.id}`}
                            className={`week-event-card cat-${ev.category}`}
                            onClick={() => onEditEvent(ev)}
                          >
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, fontWeight: 700 }}>
                              {ev.startTime}–{ev.endTime}
                            </div>
                            <div style={{ fontWeight: 700, fontSize: 12.5, marginTop: 2 }}>{ev.title}</div>
                            {ev.location && (
                              <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2 }}>{ev.location}</div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {mode === 'agenda' && (
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {agendaDays.map(({ dateISO, events: dayEvents }) => (
                <div key={dateISO}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                    }}
                  >
                    <strong style={{ fontSize: 13.5 }}>
                      {dateISO === todayISO ? 'Hari Ini — ' : dateISO === tomorrowISO ? 'Besok — ' : ''}
                      {formatIndonesianLongDate(dateISO)}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onAddEvent(dateISO)}
                    >
                      <Plus size={13} /> Tambah
                    </button>
                  </div>
                  {dayEvents.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '6px 0 10px' }}>
                      Tidak ada agenda terjadwal.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {dayEvents.map((ev) => (
                        <div key={`${dateISO}-${ev.id}`} className="event-row-card" onClick={() => onEditEvent(ev)}>
                          <div className="event-time-col">
                            <span>{ev.startTime}</span>
                            <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>{ev.endTime}</span>
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 13.5 }}>{ev.title}</strong>
                              <span className={`cat-tag cat-${ev.category}`}>{ev.category}</span>
                            </div>
                            <div className="event-meta">
                              {ev.location && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <MapPin size={12} /> {ev.location}
                                </span>
                              )}
                              {ev.recurrence !== 'none' && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <Repeat size={12} /> {ev.recurrence === 'weekly' ? 'Mingguan' : 'Harian'}
                                </span>
                              )}
                              {ev.syncedToGoogle && (
                                <span style={{ color: 'var(--accent-primary-ink)', fontWeight: 600 }}>• Google Sync</span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="day-agenda-stack">
          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 style={{ fontSize: 14 }}>
                  {selectedDate === todayISO
                    ? 'Agenda Hari Ini'
                    : selectedDate === tomorrowISO
                      ? 'Agenda Besok'
                      : 'Detail Tanggal'}
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {formatIndonesianLongDate(selectedDate)}
                </div>
              </div>
              <button
                id="btn-add-selected-day"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onAddEvent(selectedDate)}
              >
                <Plus size={14} /> Tambah
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {selectedDayEvents.length === 0 ? (
                <div className="empty-state" style={{ padding: '20px 10px' }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Belum ada jadwal</div>
                  <div style={{ fontSize: 12, marginTop: 4 }}>
                    Klik &ldquo;Tambah&rdquo; atau scan foto jadwal dengan AI lokal.
                  </div>
                </div>
              ) : (
                selectedDayEvents.map((ev) => (
                  <div key={ev.id} className="event-row-card" onClick={() => onEditEvent(ev)}>
                    <div className="event-time-col">
                      <span>{ev.startTime}</span>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>{ev.endTime}</span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{ev.title}</div>
                      <div className="event-meta">
                        <span className={`cat-tag cat-${ev.category}`}>{ev.category}</span>
                        {ev.location && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <MapPin size={11} /> {ev.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}

              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => setSelectedDate(todayISO)}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => setSelectedDate(tomorrowISO)}
                >
                  Besok
                </button>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 13.5 }}>Isi Jadwal dari Foto</strong>
                <span className="cat-tag cat-kuliah">AI Lokal</span>
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Punya foto KRS, papan tulis jadwal kuliah, atau poster acara kampus? Unggah foto agar AI lokal langsung mengisinya ke kalender.
              </p>
              <button id="btn-quick-ai-scan" type="button" className="btn btn-primary btn-sm" onClick={onOpenAiScan}>
                Buka Scan Foto Jadwal
              </button>
              {lastGoogleSync && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Clock size={12} /> Sinkron Google terakhir: {new Date(lastGoogleSync).toLocaleTimeString('id-ID')}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
