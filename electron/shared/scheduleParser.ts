import { EventCategory, ExtractedScheduleItem, RecurrenceRule } from './types';

const INDONESIAN_DAYS: Record<string, number> = {
  minggu: 0,
  ahad: 0,
  sunday: 0,
  sun: 0,
  senin: 1,
  monday: 1,
  mon: 1,
  selasa: 2,
  tuesday: 2,
  tue: 2,
  rabu: 3,
  wednesday: 3,
  wed: 3,
  kamis: 4,
  thursday: 4,
  thu: 4,
  jumat: 5,
  "jum'at": 5,
  friday: 5,
  fri: 5,
  sabtu: 6,
  saturday: 6,
  sat: 6,
};

const INDONESIAN_DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const INDONESIAN_MONTHS: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  ags: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

export function formatLocalDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return formatLocalDateISO(dt);
}

/**
 * Resolve a weekday name (e.g. "Senin", "Rabu", "Monday") to the next occurrence
 * on or after referenceDate.
 */
export function resolveNextWeekdayDate(dayToken: string, referenceDate: Date = new Date()): string | null {
  const normalized = dayToken.trim().toLowerCase();
  const targetDow = INDONESIAN_DAYS[normalized];
  if (targetDow === undefined) return null;

  const base = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const currentDow = base.getDay();
  const diff = (targetDow - currentDow + 7) % 7;
  base.setDate(base.getDate() + diff);
  return formatLocalDateISO(base);
}

export function normalizeTimeString(raw: string, fallback = '08:00'): string {
  if (!raw) return fallback;
  const cleaned = raw.trim().replace(/\./g, ':').toUpperCase();
  const match = cleaned.match(/(\d{1,2})\s*:\s*(\d{2})(?:\s*(AM|PM))?/);
  if (!match) {
    const hourOnly = cleaned.match(/^(\d{1,2})\s*(AM|PM)?$/);
    if (!hourOnly) return fallback;
    let h = parseInt(hourOnly[1], 10);
    if (hourOnly[2] === 'PM' && h < 12) h += 12;
    if (hourOnly[2] === 'AM' && h === 12) h = 0;
    if (h < 0 || h > 23) return fallback;
    return `${String(h).padStart(2, '0')}:00`;
  }
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3];
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return fallback;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function addMinutesToTime(timeHHmm: string, minutesToAdd: number): string {
  const [h, m] = timeHHmm.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + minutesToAdd));
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export function parseDateExpression(raw: string, referenceDate: Date = new Date()): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();

  // YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // "14 Desember 2026" or "14 Des"
  const textDateMatch = trimmed.match(
    /\b(\d{1,2})\s+(januari|january|jan|februari|february|feb|maret|march|mar|april|apr|mei|may|juni|june|jun|juli|july|jul|agustus|august|agu|ags|aug|september|sept|sep|oktober|october|okt|oct|november|nov|desember|december|des|dec)(?:\s+(\d{4}))?\b/i
  );
  if (textDateMatch) {
    const d = Number(textDateMatch[1]);
    const m = INDONESIAN_MONTHS[textDateMatch[2].toLowerCase()];
    const y = textDateMatch[3] ? Number(textDateMatch[3]) : referenceDate.getFullYear();
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // "December 14, 2026" or "Dec 14"
  const monthFirstMatch = trimmed.match(
    /\b(januari|january|jan|februari|february|feb|maret|march|mar|april|apr|mei|may|juni|june|jun|juli|july|jul|agustus|august|agu|ags|aug|september|sept|sep|oktober|october|okt|oct|november|nov|desember|december|des|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i
  );
  if (monthFirstMatch) {
    const m = INDONESIAN_MONTHS[monthFirstMatch[1].toLowerCase()];
    const d = Number(monthFirstMatch[2]);
    const y = monthFirstMatch[3] ? Number(monthFirstMatch[3]) : referenceDate.getFullYear();
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Relative Indonesian words
  const lower = trimmed.toLowerCase();
  if (lower.includes('besok') || lower.includes('tomorrow')) {
    return addDaysISO(formatLocalDateISO(referenceDate), 1);
  }
  if (lower.includes('lusa')) {
    return addDaysISO(formatLocalDateISO(referenceDate), 2);
  }
  if (lower.includes('hari ini') || lower.includes('today')) {
    return formatLocalDateISO(referenceDate);
  }

  // Weekday fallback
  for (const key of Object.keys(INDONESIAN_DAYS)) {
    if (new RegExp(`\\b${key}\\b`, 'i').test(lower)) {
      return resolveNextWeekdayDate(key, referenceDate);
    }
  }

  return null;
}

export function inferCategory(text: string): EventCategory {
  const lower = text.toLowerCase();
  if (/\b(uts|uas|ujian|kuis|quiz|exam|sidang|responsi)\b/.test(lower)) return 'ujian';
  if (/\b(tugas|deadline|kumpul|submit|assignment|laporan|project|proyek)\b/.test(lower)) return 'tugas';
  if (/\b(rapat|bem|hima|hmif|ukm|panitia|organisasi|seminar|webinar|lomba)\b/.test(lower)) return 'organisasi';
  if (/\b(kuliah|kelas|praktikum|lab|algoritma|basis data|kalkulus|matematika|pemrograman|jaringan|sistem|dosen|sks|ruang)\b/.test(lower)) {
    return 'kuliah';
  }
  return 'kuliah';
}

function makeItemId(index: number): string {
  return `ai-item-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Parse JSON returned by a local Ollama LLM (vision or text) into clean ExtractedScheduleItem[].
 */
export function parseAiJsonResponse(
  rawResponse: string,
  referenceDate: Date = new Date(),
  options?: { ignoreCrossedOut?: boolean }
): ExtractedScheduleItem[] {
  if (!rawResponse || !rawResponse.trim()) return [];
  const ignoreCrossedOut = options?.ignoreCrossedOut ?? true;

  // Extract JSON block from markdown code fences or raw text
  let jsonCandidate = rawResponse.trim();
  const fencedMatch = jsonCandidate.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch) {
    jsonCandidate = fencedMatch[1].trim();
  } else {
    const firstArray = jsonCandidate.indexOf('[');
    const firstObj = jsonCandidate.indexOf('{');
    const startIdx =
      firstArray === -1
        ? firstObj
        : firstObj === -1
          ? firstArray
          : Math.min(firstArray, firstObj);
    if (startIdx >= 0) {
      const endArray = jsonCandidate.lastIndexOf(']');
      const endObj = jsonCandidate.lastIndexOf('}');
      const endIdx = Math.max(endArray, endObj);
      if (endIdx > startIdx) {
        jsonCandidate = jsonCandidate.slice(startIdx, endIdx + 1);
      }
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    return parseOcrTextToSchedules(rawResponse, referenceDate);
  }

  const rawList: Array<Record<string, unknown>> = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as Record<string, unknown>).events)
      ? ((parsed as Record<string, unknown>).events as Array<Record<string, unknown>>)
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as Record<string, unknown>).schedules)
        ? ((parsed as Record<string, unknown>).schedules as Array<Record<string, unknown>>)
        : typeof parsed === 'object' && parsed !== null
          ? [parsed as Record<string, unknown>]
          : [];

  const results: ExtractedScheduleItem[] = [];
  rawList.forEach((entry, idx) => {
    const isCrossedOut = Boolean(entry.isCrossedOut ?? entry.crossedOut ?? entry.tercoret ?? entry.dicoret);
    if (ignoreCrossedOut && isCrossedOut) {
      return;
    }

    const title = String(entry.title ?? entry.nama ?? entry.mata_kuliah ?? entry.subject ?? '').trim();
    if (!title) return;
    if (ignoreCrossedOut && /^\[?(?:coret|dicoret|strikethrough|cancelled)\]?/i.test(title)) {
      return;
    }

    const rawDay = String(entry.dayOfWeek ?? entry.day ?? entry.hari ?? '').trim();
    const rawDate = String(entry.date ?? entry.tanggal ?? '').trim();
    const parsedExplicitDate = parseDateExpression(rawDate, referenceDate);
    const parsedWeekdayDate = rawDay ? resolveNextWeekdayDate(rawDay, referenceDate) : null;
    const resolvedDate = parsedExplicitDate || parsedWeekdayDate || formatLocalDateISO(referenceDate);

    const startTime = normalizeTimeString(
      String(entry.startTime ?? entry.start_time ?? entry.jam_mulai ?? entry.mulai ?? '08:00'),
      '08:00'
    );
    const endRaw = String(entry.endTime ?? entry.end_time ?? entry.jam_selesai ?? entry.selesai ?? '');
    const endTime = endRaw ? normalizeTimeString(endRaw, addMinutesToTime(startTime, 90)) : addMinutesToTime(startTime, 90);

    const location = String(entry.location ?? entry.ruang ?? entry.room ?? entry.tempat ?? '').trim();
    const rawDescription = String(entry.description ?? entry.catatan ?? entry.dosen ?? entry.notes ?? '').trim();
    const description =
      !parsedExplicitDate && !parsedWeekdayDate
        ? [rawDescription, '(Tanggal belum tertulis di foto — silakan sesuaikan)'].filter(Boolean).join(' ')
        : rawDescription;

    const rawCategory = String(entry.category ?? entry.kategori ?? '').toLowerCase();
    const validCategories: EventCategory[] = ['kuliah', 'tugas', 'ujian', 'organisasi', 'pribadi'];
    const category: EventCategory = validCategories.includes(rawCategory as EventCategory)
      ? (rawCategory as EventCategory)
      : inferCategory(`${title} ${description}`);

    const rawRecurrence = String(entry.recurrence ?? entry.pengulangan ?? '').toLowerCase();
    const recurrence: RecurrenceRule =
      rawRecurrence === 'weekly' || rawRecurrence === 'mingguan' || (Boolean(rawDay) && !rawDate)
        ? 'weekly'
        : rawRecurrence === 'daily' || rawRecurrence === 'harian'
          ? 'daily'
          : 'none';

    const confidence =
      typeof entry.confidence === 'number'
        ? Math.min(1, Math.max(0.1, entry.confidence))
        : 0.9;

    const [y, m, d] = resolvedDate.split('-').map(Number);
    const computedDayLabel = rawDay || INDONESIAN_DAY_NAMES[new Date(y, m - 1, d).getDay()];

    results.push({
      id: makeItemId(idx),
      selected: true,
      title,
      date: resolvedDate,
      dayLabel: computedDayLabel,
      startTime,
      endTime,
      location,
      description,
      category,
      recurrence,
      recurrenceWeeks: recurrence === 'weekly' ? 14 : 1,
      confidence,
    });
  });

  return results;
}

/**
 * Deterministic offline schedule parser for Indonesian/English OCR output (KRS, timetables, posters, email text).
 */
export function parseOcrTextToSchedules(
  rawText: string,
  referenceDate: Date = new Date()
): ExtractedScheduleItem[] {
  if (!rawText || !rawText.trim()) return [];

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);

  const items: ExtractedScheduleItem[] = [];
  let activeDate: string | null = null;
  let activeDayLabel: string | undefined;
  let activeRecurrence: RecurrenceRule = 'none';

  const dayRegex = /\b(senin|selasa|rabu|kamis|jum['’]?at|jumat|sabtu|minggu|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
  const timeRangeRegex = /(\d{1,2}[:.]\d{2})\s*(?:-|–|—|s\/d|sd|sampai|to)\s*(\d{1,2}[:.]\d{2})/i;
  const singleTimeRegex = /\b(?:pukul|jam|at)?\s*(\d{1,2}[:.]\d{2})\s*(?:wib|wita|wit)?\b/i;
  const roomRegex = /\b((?:ruang|rg\.?|r\.|gedung|gd\.?|lab(?:oratorium)?|kelas|auditorium|zoom|meet)\s*[a-z0-9.\-/ ]{1,20})\b/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check if the line sets a date or weekday context
    const explicitDate = parseDateExpression(line, referenceDate);
    const dayMatch = line.match(dayRegex);

    if (dayMatch) {
      const normalizedDay = dayMatch[1].replace(/[’']/g, '');
      const resolved = resolveNextWeekdayDate(normalizedDay, referenceDate);
      if (resolved) {
        activeDayLabel = normalizedDay.charAt(0).toUpperCase() + normalizedDay.slice(1).toLowerCase();
        // If no explicit calendar date on the line, treat weekday header as weekly schedule
        if (!/\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(jan|feb|mar|apr|mei|may|jun|jul|agu|ags|aug|sep|okt|oct|nov|des|dec)/i.test(line)) {
          activeDate = resolved;
          activeRecurrence = 'weekly';
        } else if (explicitDate) {
          activeDate = explicitDate;
          activeRecurrence = 'none';
        }
      }
    } else if (explicitDate) {
      activeDate = explicitDate;
      activeRecurrence = 'none';
      const [y, m, d] = explicitDate.split('-').map(Number);
      activeDayLabel = INDONESIAN_DAY_NAMES[new Date(y, m - 1, d).getDay()];
    }

    const rangeMatch = line.match(timeRangeRegex);
    const singleMatch = !rangeMatch ? line.match(singleTimeRegex) : null;

    if (!rangeMatch && !singleMatch) {
      continue;
    }

    const startTime = normalizeTimeString(rangeMatch ? rangeMatch[1] : singleMatch![1], '08:00');
    const endTime = rangeMatch
      ? normalizeTimeString(rangeMatch[2], addMinutesToTime(startTime, 90))
      : addMinutesToTime(startTime, 90);

    const roomMatch = line.match(roomRegex);
    const location = roomMatch ? roomMatch[1].trim() : '';

    // Clean the line to derive the event title
    let titleCandidate = line
      .replace(timeRangeRegex, ' ')
      .replace(singleTimeRegex, ' ')
      .replace(dayRegex, ' ')
      .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, ' ')
      .replace(/\b(?:wib|wita|wit)\b/gi, ' ')
      .replace(roomRegex, ' ')
      .replace(/\b(?:pukul|jam)\s*(?=(?:di|pada|besok|hari|untuk|\s*$))/gi, ' ')
      .replace(/^[\s\-:|•.,]+|[\s\-:|•.,]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    // If title was on the previous or next non-time line (common in posters/cards)
    if (titleCandidate.length < 3) {
      const prevLine = i > 0 ? lines[i - 1] : '';
      const nextLine = i + 1 < lines.length ? lines[i + 1] : '';
      if (prevLine && !dayRegex.test(prevLine) && !timeRangeRegex.test(prevLine) && prevLine.length >= 3) {
        titleCandidate = prevLine;
      } else if (nextLine && !dayRegex.test(nextLine) && !timeRangeRegex.test(nextLine) && nextLine.length >= 3) {
        titleCandidate = nextLine;
      } else {
        titleCandidate = `Jadwal Terdeteksi #${items.length + 1}`;
      }
    }

    const eventDate = activeDate || formatLocalDateISO(referenceDate);
    const [y, m, d] = eventDate.split('-').map(Number);
    const dayLabel = activeDayLabel || INDONESIAN_DAY_NAMES[new Date(y, m - 1, d).getDay()];

    items.push({
      id: makeItemId(items.length),
      selected: true,
      title: titleCandidate,
      date: eventDate,
      dayLabel,
      startTime,
      endTime,
      location,
      description: `Diekstrak otomatis dari teks/foto jadwal: "${line}"`,
      category: inferCategory(`${titleCandidate} ${location}`),
      recurrence: activeRecurrence,
      recurrenceWeeks: activeRecurrence === 'weekly' ? 14 : 1,
      confidence: rangeMatch ? 0.82 : 0.68,
    });
  }

  return items;
}

export const OLLAMA_SCHEDULE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    transcription: {
      type: 'string',
      description:
        'Transkripsi lengkap setiap baris teks yang terlihat di gambar dari atas ke bawah. Beri awalan [CORET] pada baris yang dicoret/digaris tengah.',
    },
    events: {
      type: 'array',
      description: 'Daftar SEMUA jadwal/ujian/quiz/test/tugas/kuliah dari gambar (satu objek per baris jadwal).',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          date: { type: 'string' },
          dayOfWeek: { type: 'string' },
          startTime: { type: 'string' },
          endTime: { type: 'string' },
          location: { type: 'string' },
          description: { type: 'string' },
          category: { type: 'string', enum: ['kuliah', 'tugas', 'ujian', 'organisasi', 'pribadi'] },
          recurrence: { type: 'string', enum: ['none', 'weekly', 'daily'] },
          isCrossedOut: { type: 'boolean' },
        },
        required: ['title', 'date', 'startTime', 'endTime', 'category', 'recurrence', 'isCrossedOut'],
      },
    },
  },
  required: ['transcription', 'events'],
};

export function buildOllamaVisionPrompt(
  referenceDate: Date = new Date(),
  options?: { ignoreCrossedOut?: boolean; customHint?: string }
): string {
  const todayISO = formatLocalDateISO(referenceDate);
  const ignoreCrossedOut = options?.ignoreCrossedOut ?? true;
  const customHint = options?.customHint?.trim();

  return `Kamu adalah asisten ekstraksi jadwal kuliah, ujian, quiz, test, dan kegiatan kampus dari gambar (catatan tulisan tangan, papan tulis, screenshot KRS/SIAKAD, atau poster).
Tanggal hari ini: ${todayISO}.

TUGAS WAJIB (2 LANGKAH):
1. Pada field "transcription", baca dan tulis ulang SEMUA baris teks di gambar dari baris paling atas sampai baris paling bawah tanpa melewatkan satu pun. Perhatikan garis coretan (strikethrough): jika sebuah baris dicoret/digaris tengah, tandai dengan [CORET].
2. Pada field "events", masukkan SEMUA item jadwal/kuliah/ujian/quiz/test/tugas yang ada di gambar sebagai ARRAY lengkap (JANGAN hanya 1 item — masukkan setiap baris jadwal menjadi 1 elemen array!).

ATURAN PENTING:
- Periksa garis coretan (strikethrough) dengan sangat teliti: set "isCrossedOut": true untuk baris yang dicoret/sudah selesai, dan "isCrossedOut": false untuk baris yang TIDAK dicoret.${
    ignoreCrossedOut
      ? '\n- Fokuskan ekstraksi pada baris yang TIDAK dicoret ("isCrossedOut": false). Jangan mengambil baris yang dicoret sebagai jadwal aktif.'
      : ''
  }
- Jika sebuah baris jadwal (misalnya Quiz, Test, UTS, UAS, Final Exam) hanya mencantumkan tanggal tanpa jam, TETAP masukkan ke "events" dengan "startTime": "08:00", "endTime": "09:30", dan "category": "ujian".
- Jika sebuah baris jadwal belum memiliki tanggal maupun jam (misalnya "Quiz 3 Calculus" atau "Final Exam"), TETAP masukkan ke "events" dengan "date": "" agar tidak hilang.
- Format "date" wajib "YYYY-MM-DD" (jika ada tanggal) atau "" (jika tidak ada). Format jam "HH:mm" 24 jam.
- Gunakan "recurrence": "weekly" untuk jadwal kuliah rutin mingguan, dan "none" untuk ujian/quiz/test/deadline satu kali.${
    customHint ? `\n- Petunjuk tambahan dari pengguna: ${customHint}` : ''
  }

Keluarkan HANYA objek JSON valid dengan struktur {"transcription": "...", "events": [ ... ]}.`;
}

export const OLLAMA_VISION_SCHEDULE_PROMPT = buildOllamaVisionPrompt();
