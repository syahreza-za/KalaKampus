# KalaKampus

Aplikasi desktop (**Electron + React + TypeScript**) untuk manajemen jadwal kuliah dan kegiatan kampus yang menggabungkan:

1. **Kalender Terintegrasi Google Calendar (Sinkron 2 Arah)**
   - Tampilan **Bulan**, **Minggu**, dan **Agenda 14 Hari** lengkap dengan filter kategori (`Kuliah`, `Tugas`, `Ujian`, `Organisasi`, `Pribadi`), pencarian cepat, dan jadwal berulang mingguan (1 semester).
   - Autentikasi aman menggunakan **Google OAuth 2.0 Desktop Loopback** (`http://127.0.0.1`) untuk sinkronisasi 2 arah (tarik event dari Google Calendar & unggah jadwal lokal/hasil scan AI ke Google Calendar).
   - Mendukung **Impor & Ekspor `.ics` (iCalendar)** sebagai alternatif offline.

2. **AI Lokal Pembaca Foto Jadwal → Otomatis Isi Kalender (100% Privat)**
   - Unggah foto, drag-and-drop, atau tempel langsung dari clipboard (`Ctrl+V`) untuk foto papan tulis, screenshot KRS/SIAKAD, atau poster acara.
   - **Mesin Utama — Ollama Vision Lokal**: terhubung langsung ke Ollama di komputer Anda (`http://127.0.0.1:11434`), mendukung model lokal seperti `qwen2.5vl:7b`, `llama3.2-vision`, `llava`, `minicpm-v`, atau `gemma3`.
   - **Fallback Otomatis — OCR Offline (`Tesseract.js`)**: jika Ollama tidak sedang berjalan atau laptop tidak memiliki GPU besar, aplikasi otomatis mengekstrak teks foto secara offline lalu memetakan hari, tanggal, jam, ruangan, dan nama mata kuliah ke tabel pratinjau sebelum dimasukkan ke kalender.

3. **Notifikasi & Integrasi Email Outlook Kampus (Pantau Inbox + Kirim Pengingat)**
   - Mendukung dua metode koneksi agar kompatibel dengan kampus di Indonesia:
     - **Microsoft Graph API (OAuth2 Device Code)** — disarankan untuk akun Microsoft 365 kampus yang memakai MFA / Modern Auth.
     - **IMAP + SMTP Langsung** (`outlook.office365.com:993` & `smtp.office365.com:587`).
   - **Pantau Email Masuk**: memeriksa kotak masuk kampus secara berkala, menyorot kata kunci akademik penting (`ujian`, `tugas`, `deadline`, `dosen`, `beasiswa`, `krs`, dll.), dan menampilkan notifikasi desktop saat email baru tiba.
   - **Ekstrak Jadwal dari Email (AI Lokal)**: satu klik untuk mengubah isi email dosen (misalnya perubahan jadwal atau deadline tugas) menjadi agenda di kalender.
   - **Kirim Ringkasan ke Email Outlook**: mengirim daftar **Jadwal Hari Ini** dan **Jadwal Besok** berformat HTML rapi langsung ke alamat email Outlook kampus Anda.

4. **Notifikasi Otomatis Jadwal Hari Ini & Jadwal Besok + System Tray**
   - **Briefing Pagi ("Jadwal Hari Ini")** dan **Pratinjau Malam ("Jadwal Besok")** otomatis pada jam yang dapat diatur (default `07:00` dan `20:00`) lewat Notifikasi Desktop OS maupun Email Outlook Kampus.
   - **Pengingat Sebelum Acara**: notifikasi otomatis 15 / 30 / 60 menit sebelum kuliah atau deadline dimulai.
   - **System Tray**: tetap berjalan ringan di latar belakang dengan menu cepat melihat daftar agenda hari ini dan besok.

---

## Menjalankan Aplikasi

### Prasyarat
- **Node.js 20+** dan **npm**
- *(Opsional untuk AI Vision Lokal)* **[Ollama](https://ollama.com/)** dengan model Vision:
  ```bash
  ollama pull qwen2.5vl:7b
  # atau
  ollama pull llama3.2-vision
  ```

### Instalasi & Menjalankan Mode Pengembangan Desktop
```bash
npm install
npm run dev:electron
```

### Build & Paketkan Installer Desktop (Windows / macOS / Linux)
```bash
npm run build
npm run package
```

### Menjalankan Pengujian Otomatis
```bash
npm test
```

---

## Panduan Konfigurasi Integrasi

### 1. Google Calendar OAuth2 (Desktop)
1. Buka [Google Cloud Console](https://console.cloud.google.com/), buat proyek baru, lalu aktifkan **Google Calendar API**.
2. Di menu **APIs & Services → Credentials**, buat **OAuth 2.0 Client ID** dengan tipe **Desktop app**.
3. Salin **Client ID** dan **Client Secret** ke tab **Pengaturan → 1. Integrasi Google Calendar** di KalaKampus, lalu klik **Hubungkan Google Calendar**.

### 2. Email Outlook Kampus (Microsoft 365 / Office 365)
- **Cara A — Microsoft Graph Device Code (Disarankan untuk MFA Kampus)**:
  1. Buka [Microsoft Entra / Azure Portal](https://portal.azure.com/) → **App registrations → New registration**.
  2. Aktifkan **Allow public client flows = Yes** pada tab Authentication.
  3. Tambahkan izin delegated Microsoft Graph: `Mail.Read`, `Mail.Send`, `User.Read`, `offline_access`.
  4. Masukkan **Application (Client) ID** dan **Tenant ID** (`organizations` atau tenant kampus) di menu **Pengaturan → 3. Email Outlook Kampus**, lalu klik **Login Outlook Kampus (Device Code)**.
- **Cara B — IMAP + SMTP**:
  Pilih metode **IMAP + SMTP Langsung** di Pengaturan, lalu masukkan email kampus dan App Password Anda.

---

## Struktur Proyek
```text
KalaKampus/
├── electron/
│   ├── main.ts                      # Electron Main Process, System Tray, IPC
│   ├── preload.ts                   # ContextBridge aman ke Renderer
│   ├── shared/
│   │   ├── types.ts                 # Tipe domain bersama
│   │   ├── scheduleParser.ts        # Parser jadwal bahasa Indonesia/Inggris & JSON AI
│   │   └── digestBuilder.ts         # Pembentuk notifikasi & email HTML Hari Ini / Besok
│   └── services/
│       ├── storageService.ts        # Penyimpanan lokal atomik
│       ├── googleCalendar.ts        # Google Calendar OAuth2, sinkron 2 arah, .ics
│       ├── localAiService.ts        # Ollama Vision lokal + fallback Tesseract.js OCR
│       ├── outlookService.ts        # Microsoft Graph Device Code + IMAP/SMTP
│       └── notificationScheduler.ts # Penjadwal briefing harian, besok, pre-event & inbox
├── src/
│   ├── App.tsx                      # Kerangka aplikasi desktop utama
│   ├── index.css                    # Sistem desain Vanilla CSS (Tema Terang & Gelap)
│   └── components/                  # CalendarView, AiScanView, OutlookView, NotificationsView, SettingsView
└── tests/                           # Pengujian unit Vitest
```
