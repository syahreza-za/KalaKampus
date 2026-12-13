import { ScheduleEvent } from './types';
import { addDaysISO, formatLocalDateISO } from './scheduleParser';

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTH_NAMES_ID = [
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

export function formatIndonesianLongDate(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAY_NAMES_ID[dt.getDay()]}, ${d} ${MONTH_NAMES_ID[m - 1]} ${y}`;
}

export function getEventsForDate(events: ScheduleEvent[], targetDateISO: string): ScheduleEvent[] {
  const [ty, tm, td] = targetDateISO.split('-').map(Number);
  const targetDate = new Date(ty, tm - 1, td);
  const targetDow = targetDate.getDay();

  return events
    .filter((ev) => {
      if (ev.date === targetDateISO) return true;
      if (ev.recurrence === 'none') return false;

      const [sy, sm, sd] = ev.date.split('-').map(Number);
      const startDate = new Date(sy, sm - 1, sd);
      if (targetDate < startDate) return false;

      if (ev.recurrence === 'daily') return true;

      if (ev.recurrence === 'weekly') {
        if (startDate.getDay() !== targetDow) return false;
        const maxWeeks = ev.recurrenceWeeks && ev.recurrenceWeeks > 0 ? ev.recurrenceWeeks : 16;
        const diffDays = Math.round((targetDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
        const weekIndex = Math.floor(diffDays / 7);
        return weekIndex >= 0 && weekIndex < maxWeeks;
      }

      return false;
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export interface DigestPayload {
  kind: 'today-briefing' | 'tomorrow-briefing';
  targetDateISO: string;
  formattedDate: string;
  events: ScheduleEvent[];
  desktopTitle: string;
  desktopBody: string;
  emailSubject: string;
  emailText: string;
  emailHtml: string;
}

export function buildScheduleDigest(
  events: ScheduleEvent[],
  kind: 'today-briefing' | 'tomorrow-briefing',
  referenceDate: Date = new Date(),
  userName = 'Mahasiswa'
): DigestPayload {
  const todayISO = formatLocalDateISO(referenceDate);
  const targetDateISO = kind === 'today-briefing' ? todayISO : addDaysISO(todayISO, 1);
  const formattedDate = formatIndonesianLongDate(targetDateISO);
  const dayEvents = getEventsForDate(events, targetDateISO);

  const label = kind === 'today-briefing' ? 'Jadwal Hari Ini' : 'Jadwal Besok';
  const desktopTitle =
    dayEvents.length > 0
      ? `${label} (${dayEvents.length} agenda) — ${formattedDate}`
      : `${label}: Tidak ada agenda terjadwal`;

  const desktopBody =
    dayEvents.length > 0
      ? dayEvents
          .slice(0, 5)
          .map((ev) => `• ${ev.startTime}-${ev.endTime} ${ev.title}${ev.location ? ` (${ev.location})` : ''}`)
          .join('\n') + (dayEvents.length > 5 ? `\n+${dayEvents.length - 5} agenda lainnya...` : '')
      : kind === 'today-briefing'
        ? `Hari ini (${formattedDate}) kalendermu kosong. Selamat beristirahat atau mengejar proyek!`
        : `Besok (${formattedDate}) belum ada agenda terjadwal di kalendermu.`;

  const emailSubject = `[KalaKampus] ${label}: ${dayEvents.length} Agenda (${formattedDate})`;

  const emailTextLines = [
    `Halo ${userName},`,
    '',
    `Berikut ringkasan ${label.toLowerCase()} untuk ${formattedDate}:`,
    '',
    ...(dayEvents.length > 0
      ? dayEvents.map(
          (ev, idx) =>
            `${idx + 1}. ${ev.startTime} - ${ev.endTime} | ${ev.title}${ev.location ? ` @ ${ev.location}` : ''}${ev.description ? ` — ${ev.description}` : ''}`
        )
      : ['Tidak ada jadwal tercatat untuk hari tersebut.']),
    '',
    'Dikirim otomatis oleh KalaKampus Desktop.',
  ];

  const rowsHtml =
    dayEvents.length > 0
      ? dayEvents
          .map(
            (ev) => `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e3dc;font-family:monospace;font-size:13px;color:#0f766e;white-space:nowrap;">${ev.startTime} - ${ev.endTime}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e3dc;font-weight:600;color:#1c1e21;">${escapeHtml(ev.title)}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e3dc;color:#4b5563;">${escapeHtml(ev.location || '-')}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e3dc;text-transform:capitalize;color:#6b7280;">${escapeHtml(ev.category)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="4" style="padding:16px;text-align:center;color:#6b7280;">Tidak ada jadwal tercatat untuk ${escapeHtml(formattedDate)}.</td></tr>`;

  const emailHtml = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;background:#faf9f6;padding:24px;border-radius:12px;border:1px solid #e5e3dc;">
      <div style="margin-bottom:16px;">
        <span style="display:inline-block;background:#0f766e;color:#fff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:99px;letter-spacing:0.04em;">KALAKAMPUS BRIEFING</span>
        <h2 style="margin:10px 0 4px;color:#1c1e21;font-size:20px;">${escapeHtml(label)}</h2>
        <p style="margin:0;color:#6b7280;font-size:14px;">${escapeHtml(formattedDate)} • Halo ${escapeHtml(userName)}</p>
      </div>
      <table style="width:100%;border-collapse:collapse;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e5e3dc;">
        <thead>
          <tr style="background:#f3f1ec;text-align:left;font-size:12px;color:#4b5563;">
            <th style="padding:10px 12px;">Waktu</th>
            <th style="padding:10px 12px;">Agenda</th>
            <th style="padding:10px 12px;">Lokasi</th>
            <th style="padding:10px 12px;">Kategori</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <p style="margin-top:16px;font-size:12px;color:#9ca3af;">Notifikasi otomatis dari KalaKampus Desktop (sinkron Google Calendar & Outlook Kampus).</p>
    </div>
  `.trim();

  return {
    kind,
    targetDateISO,
    formattedDate,
    events: dayEvents,
    desktopTitle,
    desktopBody,
    emailSubject,
    emailText: emailTextLines.join('\n'),
    emailHtml,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
