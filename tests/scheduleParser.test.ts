import { describe, expect, it } from 'vitest';
import {
  normalizeTimeString,
  parseAiJsonResponse,
  parseDateExpression,
  parseOcrTextToSchedules,
  resolveNextWeekdayDate,
} from '../electron/shared/scheduleParser';

describe('scheduleParser', () => {
  // Reference: Sunday, 2026-12-13
  const refDate = new Date(2026, 11, 13, 9, 0, 0);

  it('resolves Indonesian weekday names to the next upcoming date', () => {
    expect(resolveNextWeekdayDate('Senin', refDate)).toBe('2026-12-14');
    expect(resolveNextWeekdayDate('Rabu', refDate)).toBe('2026-12-16');
    expect(resolveNextWeekdayDate('Minggu', refDate)).toBe('2026-12-13');
  });

  it('parses Indonesian explicit and relative date expressions', () => {
    expect(parseDateExpression('14 Desember 2026', refDate)).toBe('2026-12-14');
    expect(parseDateExpression('20/12/2026', refDate)).toBe('2026-12-20');
    expect(parseDateExpression('besok pukul 10:00', refDate)).toBe('2026-12-14');
    expect(parseDateExpression('hari ini', refDate)).toBe('2026-12-13');
  });

  it('normalizes Indonesian dot times and AM/PM formats', () => {
    expect(normalizeTimeString('08.30')).toBe('08:30');
    expect(normalizeTimeString('1:45 PM')).toBe('13:45');
    expect(normalizeTimeString('12:00 AM')).toBe('00:00');
  });

  it('extracts structured schedules from Ollama Vision JSON wrapped in markdown fences', () => {
    const raw = `Berikut hasil pembacaan foto jadwal:
\`\`\`json
[
  {
    "title": "Algoritma & Struktur Data",
    "dayOfWeek": "Senin",
    "startTime": "08.00",
    "endTime": "09.40",
    "location": "Ruang R.301",
    "category": "kuliah",
    "recurrence": "weekly",
    "confidence": 0.96
  },
  {
    "title": "UTS Basis Data",
    "date": "2026-12-18",
    "startTime": "10:00",
    "endTime": "12:00",
    "location": "Auditorium FTI",
    "category": "ujian",
    "recurrence": "none"
  }
]
\`\`\``;

    const items = parseAiJsonResponse(raw, refDate);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: 'Algoritma & Struktur Data',
      date: '2026-12-14',
      startTime: '08:00',
      endTime: '09:40',
      location: 'Ruang R.301',
      category: 'kuliah',
      recurrence: 'weekly',
    });
    expect(items[1]).toMatchObject({
      title: 'UTS Basis Data',
      date: '2026-12-18',
      category: 'ujian',
      recurrence: 'none',
    });
  });

  it('extracts schedules from raw offline OCR text (Indonesian KRS timetable)', () => {
    const ocr = `
      JADWAL KULIAH SEMESTER GANJIL
      Senin 08:00 - 09:40 Struktur Data Ruang R.301
      Selasa 10:00 - 11:40 Jaringan Komputer Lab Jaringan
      Rabu 13:00 - 15:00 Rekayasa Perangkat Lunak Gedung FTI 204
    `;

    const items = parseOcrTextToSchedules(ocr, refDate);
    expect(items).toHaveLength(3);
    expect(items[0].date).toBe('2026-12-14');
    expect(items[0].startTime).toBe('08:00');
    expect(items[0].endTime).toBe('09:40');
    expect(items[0].location).toContain('Ruang R.301');
    expect(items[0].recurrence).toBe('weekly');

    expect(items[1].date).toBe('2026-12-15');
    expect(items[2].date).toBe('2026-12-16');
  });

  it('extracts all non-crossed-out items from structured {transcription, events} JSON and skips crossed-out entries', () => {
    const structured = JSON.stringify({
      transcription:
        '[CORET] Quiz 1 Calculus 30 Oct 2026\nQuiz 2 Calculus 17 Dec 2026\nTest 1 Calculus 18 Dec 2026\nTest 2 Calculus 28 Feb 2027',
      events: [
        {
          title: 'Quiz 1 Calculus',
          date: '2026-10-30',
          startTime: '08:00',
          endTime: '09:30',
          category: 'ujian',
          recurrence: 'none',
          isCrossedOut: true,
        },
        {
          title: 'Quiz 2 Calculus',
          date: '2026-12-17',
          startTime: '08:00',
          endTime: '09:30',
          category: 'ujian',
          recurrence: 'none',
          isCrossedOut: false,
        },
        {
          title: 'Test 1 Calculus',
          date: '2026-12-18',
          startTime: '08:00',
          endTime: '09:30',
          category: 'ujian',
          recurrence: 'none',
          isCrossedOut: false,
        },
        {
          title: 'Test 2 Calculus',
          date: '2027-02-28',
          startTime: '08:00',
          endTime: '09:30',
          category: 'ujian',
          recurrence: 'none',
          isCrossedOut: false,
        },
      ],
    });

    const activeOnly = parseAiJsonResponse(structured, refDate, { ignoreCrossedOut: true });
    expect(activeOnly).toHaveLength(3);
    expect(activeOnly.map((e) => e.title)).toEqual([
      'Quiz 2 Calculus',
      'Test 1 Calculus',
      'Test 2 Calculus',
    ]);

    const includeAll = parseAiJsonResponse(structured, refDate, { ignoreCrossedOut: false });
    expect(includeAll).toHaveLength(4);
  });
});
