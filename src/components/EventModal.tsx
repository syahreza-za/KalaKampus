import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { EventCategory, RecurrenceRule, ScheduleEvent } from '../../electron/shared/types';
import { formatLocalDateISO } from '../../electron/shared/scheduleParser';

interface EventModalProps {
  isOpen: boolean;
  initialEvent?: ScheduleEvent | null;
  defaultDate?: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  googleConnected: boolean;
  onClose: () => void;
  onSave: (event: ScheduleEvent, syncToGoogle: boolean) => Promise<void>;
  onDelete?: (eventId: string) => Promise<void>;
}

export const EventModal: React.FC<EventModalProps> = ({
  isOpen,
  initialEvent,
  defaultDate,
  defaultStartTime,
  defaultEndTime,
  googleConnected,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDate || formatLocalDateISO(new Date()));
  const [startTime, setStartTime] = useState(defaultStartTime || '08:00');
  const [endTime, setEndTime] = useState(defaultEndTime || '09:40');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<EventCategory>('kuliah');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [recurrenceWeeks, setRecurrenceWeeks] = useState(14);
  const [reminderMinutes, setReminderMinutes] = useState(30);
  const [syncToGoogle, setSyncToGoogle] = useState(googleConnected);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialEvent) {
      setTitle(initialEvent.title);
      setDate(initialEvent.date);
      setStartTime(initialEvent.startTime);
      setEndTime(initialEvent.endTime);
      setLocation(initialEvent.location || '');
      setDescription(initialEvent.description || '');
      setCategory(initialEvent.category);
      setRecurrence(initialEvent.recurrence);
      setRecurrenceWeeks(initialEvent.recurrenceWeeks || 14);
      setReminderMinutes(initialEvent.reminderMinutes ?? 30);
      setSyncToGoogle(googleConnected);
    } else {
      setTitle('');
      setDate(defaultDate || formatLocalDateISO(new Date()));
      setStartTime(defaultStartTime || '08:00');
      setEndTime(defaultEndTime || '09:40');
      setLocation('');
      setDescription('');
      setCategory('kuliah');
      setRecurrence('none');
      setRecurrenceWeeks(14);
      setReminderMinutes(30);
      setSyncToGoogle(googleConnected);
    }
  }, [isOpen, initialEvent, defaultDate, defaultStartTime, defaultEndTime, googleConnected]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      await onSave(
        {
          id: initialEvent?.id || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: title.trim(),
          date,
          startTime,
          endTime,
          location: location.trim() || undefined,
          description: description.trim() || undefined,
          category,
          recurrence,
          recurrenceWeeks: recurrence === 'weekly' ? recurrenceWeeks : undefined,
          source: initialEvent?.source || 'manual',
          googleEventId: initialEvent?.googleEventId,
          googleCalendarId: initialEvent?.googleCalendarId,
          syncedToGoogle: initialEvent?.syncedToGoogle,
          reminderMinutes,
          createdAt: initialEvent?.createdAt || nowIso,
          updatedAt: nowIso,
        },
        syncToGoogle
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2>{initialEvent ? 'Edit Jadwal' : 'Tambah Jadwal Baru'}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div>
              <label className="field-label" htmlFor="evt-title">
                Nama Mata Kuliah / Kegiatan *
              </label>
              <input
                id="evt-title"
                className="input"
                required
                placeholder="Contoh: Algoritma & Struktur Data"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="evt-date">
                  Tanggal
                </label>
                <input
                  id="evt-date"
                  type="date"
                  className="input"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="evt-category">
                  Kategori
                </label>
                <select
                  id="evt-category"
                  className="select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                >
                  <option value="kuliah">Kuliah / Praktikum</option>
                  <option value="tugas">Tugas / Deadline</option>
                  <option value="ujian">Ujian (UTS / UAS / Kuis)</option>
                  <option value="organisasi">Organisasi / Seminar</option>
                  <option value="pribadi">Pribadi</option>
                </select>
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="evt-start">
                  Jam Mulai
                </label>
                <input
                  id="evt-start"
                  type="time"
                  className="input"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="evt-end">
                  Jam Selesai
                </label>
                <input
                  id="evt-end"
                  type="time"
                  className="input"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="evt-location">
                  Ruangan / Lokasi
                </label>
                <input
                  id="evt-location"
                  className="input"
                  placeholder="Gedung B R.204 / Zoom"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="evt-reminder">
                  Pengingat Sebelum Mulai
                </label>
                <select
                  id="evt-reminder"
                  className="select"
                  value={reminderMinutes}
                  onChange={(e) => setReminderMinutes(Number(e.target.value))}
                >
                  <option value={10}>10 menit sebelumnya</option>
                  <option value={15}>15 menit sebelumnya</option>
                  <option value={30}>30 menit sebelumnya</option>
                  <option value={60}>1 jam sebelumnya</option>
                  <option value={120}>2 jam sebelumnya</option>
                </select>
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="evt-recurrence">
                  Pengulangan
                </label>
                <select
                  id="evt-recurrence"
                  className="select"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as RecurrenceRule)}
                >
                  <option value="none">Sekali saja</option>
                  <option value="weekly">Mingguan (Jadwal Kuliah)</option>
                  <option value="daily">Harian</option>
                </select>
              </div>
              {recurrence === 'weekly' && (
                <div>
                  <label className="field-label" htmlFor="evt-weeks">
                    Jumlah Minggu (Semester)
                  </label>
                  <input
                    id="evt-weeks"
                    type="number"
                    min={1}
                    max={30}
                    className="input"
                    value={recurrenceWeeks}
                    onChange={(e) => setRecurrenceWeeks(Number(e.target.value) || 14)}
                  />
                </div>
              )}
            </div>

            <div>
              <label className="field-label" htmlFor="evt-desc">
                Catatan / Nama Dosen
              </label>
              <textarea
                id="evt-desc"
                className="textarea"
                rows={3}
                placeholder="Catatan tambahan, link kelas, atau nama dosen..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {googleConnected && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={syncToGoogle}
                  onChange={(e) => setSyncToGoogle(e.target.checked)}
                />
                <span>Langsung sinkronkan perubahan ini ke Google Calendar</span>
              </label>
            )}
          </div>

          <div className="modal-footer">
            <div>
              {initialEvent && onDelete && (
                <button
                  id="btn-delete-event"
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    await onDelete(initialEvent.id);
                    onClose();
                  }}
                >
                  <Trash2 size={14} /> Hapus
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                Batal
              </button>
              <button id="btn-save-event" type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan Jadwal'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
