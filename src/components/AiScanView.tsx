import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cpu,
  ImagePlus,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AiExtractionResult,
  EventCategory,
  ExtractedScheduleItem,
  OllamaStatus,
  RecurrenceRule,
  ScheduleEvent,
} from '../../electron/shared/types';
import { formatLocalDateISO } from '../../electron/shared/scheduleParser';
import { desktopApi } from '../lib/api';

interface AiScanViewProps {
  ollamaStatus: OllamaStatus | null;
  preferredVisionModel: string;
  googleConnected: boolean;
  onRefreshOllama: () => void;
  onSaveExtractedEvents: (events: ScheduleEvent[], syncToGoogle: boolean) => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

/**
 * Generates a realistic synthetic Indonesian KRS timetable image (PNG data URL)
 * so the user can test the 100% local OCR / Vision pipeline immediately with one click.
 */
function generateSampleKrsImageDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#0f766e';
  ctx.fillRect(0, 0, canvas.width, 72);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('JADWAL KULIAH SEMESTER GANJIL - KRS INFORMATIKA', 36, 46);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 22px monospace';
  const rows = [
    'Senin  08:00 - 09:40  Struktur Data  Ruang R.301',
    'Selasa 10:00 - 11:40  Jaringan Komputer  Lab Jaringan',
    'Rabu   13:00 - 15:00  Rekayasa Perangkat Lunak  Gedung FTI 204',
    'Kamis  08:30 - 10:10  Sistem Operasi  Ruang R.105',
    'Jumat  09:00 - 11:00  Etika Profesi TI  Auditorium B',
  ];

  rows.forEach((line, idx) => {
    const y = 140 + idx * 72;
    ctx.fillStyle = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
    ctx.fillRect(24, y - 34, canvas.width - 48, 56);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(24, y - 34, canvas.width - 48, 56);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(line, 44, y);
  });

  return canvas.toDataURL('image/png');
}

export const AiScanView: React.FC<AiScanViewProps> = ({
  ollamaStatus,
  preferredVisionModel,
  googleConnected,
  onRefreshOllama,
  onSaveExtractedEvents,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [engineChoice, setEngineChoice] = useState<'auto' | 'ollama' | 'tesseract'>('auto');
  const [selectedModel, setSelectedModel] = useState<string>(preferredVisionModel);
  const [isScanning, setIsScanning] = useState(false);
  const [result, setResult] = useState<AiExtractionResult | null>(null);
  const [items, setItems] = useState<ExtractedScheduleItem[]>([]);
  const [syncToGoogle, setSyncToGoogle] = useState(googleConnected);
  const [ignoreCrossedOut, setIgnoreCrossedOut] = useState(true);
  const [customHint, setCustomHint] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const visionModels = ollamaStatus?.models.filter((m) => m.isVision) || [];
    if (visionModels.length > 0 && !visionModels.some((m) => m.name === selectedModel)) {
      setSelectedModel(visionModels[0].name);
    }
  }, [ollamaStatus, selectedModel]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const clipItems = event.clipboardData?.items;
      if (!clipItems) return;
      for (const item of clipItems) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            handleFileSelected(file);
            onToast('Foto jadwal ditempel dari clipboard! Klik "Scan Jadwal dengan AI Lokal".');
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [onToast]);

  const handleFileSelected = (file: File) => {
    if (!file.type.startsWith('image/')) {
      onToast('Format file harus berupa gambar (PNG, JPG, WEBP).', true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageDataUrl(String(reader.result || ''));
      setFileName(file.name);
      setResult(null);
      setItems([]);
    };
    reader.readAsDataURL(file);
  };

  const handleUseSampleImage = () => {
    const sampleUrl = generateSampleKrsImageDataUrl();
    setImageDataUrl(sampleUrl);
    setFileName('contoh-jadwal-krs.png');
    setResult(null);
    setItems([]);
    onToast('Contoh foto KRS dimuat. Klik "Scan Jadwal dengan AI Lokal" untuk mencoba.');
  };

  const optimizeImageForLocalVision = (dataUrl: string, maxDim = 1536): Promise<string> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const largest = Math.max(img.width, img.height);
        if (largest <= maxDim) {
          resolve(dataUrl);
          return;
        }
        const scale = maxDim / largest;
        const targetW = Math.round(img.width * scale);
        const targetH = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.92));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });

  const handleRunScan = async () => {
    if (!imageDataUrl) {
      onToast('Pilih atau tempel foto jadwal terlebih dahulu.', true);
      return;
    }
    setIsScanning(true);
    try {
      const optimizedImage = await optimizeImageForLocalVision(imageDataUrl, 1536);
      const extraction = await desktopApi.extractScheduleFromImage({
        base64DataUrl: optimizedImage,
        preferredEngine: engineChoice,
        modelOverride: selectedModel || undefined,
        ignoreCrossedOut,
        customHint: customHint.trim() || undefined,
      });
      setResult(extraction);
      setItems(extraction.items);
      if (extraction.items.length > 0) {
        onToast(
          `Berhasil mendeteksi ${extraction.items.length} jadwal menggunakan ${extraction.modelUsed} (${(
            extraction.durationMs / 1000
          ).toFixed(1)} dtk).`
        );
      } else {
        onToast('Scan selesai, tetapi tidak ada baris jam yang terbaca otomatis. Anda bisa menambah baris manual.', true);
      }
    } catch (err) {
      onToast(`Gagal memindai foto: ${(err as Error).message}`, true);
    } finally {
      setIsScanning(false);
    }
  };

  const updateItem = (id: string, patch: Partial<ExtractedScheduleItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const addBlankRow = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `manual-ai-${Date.now()}`,
        selected: true,
        title: 'Mata Kuliah Baru',
        date: formatLocalDateISO(new Date()),
        startTime: '08:00',
        endTime: '09:40',
        location: '',
        description: '',
        category: 'kuliah',
        recurrence: 'weekly',
        recurrenceWeeks: 14,
        confidence: 1,
      },
    ]);
  };

  const handleSaveSelected = async () => {
    const selectedItems = items.filter((i) => i.selected && i.title.trim().length > 0);
    if (selectedItems.length === 0) {
      onToast('Pilih minimal satu baris jadwal untuk dimasukkan ke kalender.', true);
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const eventsToCreate: ScheduleEvent[] = selectedItems.map((it, idx) => ({
        id: `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        title: it.title.trim(),
        date: it.date,
        startTime: it.startTime,
        endTime: it.endTime,
        location: it.location.trim() || undefined,
        description: it.description.trim() || undefined,
        category: it.category,
        recurrence: it.recurrence,
        recurrenceWeeks: it.recurrence === 'weekly' ? it.recurrenceWeeks || 14 : undefined,
        source: 'ai-photo',
        reminderMinutes: 30,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));
      await onSaveExtractedEvents(eventsToCreate, syncToGoogle);
      setItems([]);
      setResult(null);
    } finally {
      setSaving(false);
    }
  };

  const visionModels = ollamaStatus?.models.filter((m) => m.isVision) || [];
  const selectedCount = items.filter((i) => i.selected).length;

  return (
    <div className="ai-scan-grid">
      <section className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Camera size={17} />
            <h2>Unggah Foto Jadwal</h2>
          </div>
          <button type="button" className="btn btn-sm" onClick={handleUseSampleImage} id="btn-sample-krs">
            Muat Contoh KRS
          </button>
        </div>

        <div className="panel-body form-stack">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileSelected(file);
            }}
          />

          <div
            id="ai-photo-dropzone"
            className={`dropzone ${isDragging ? 'dragging' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileSelected(file);
            }}
          >
            <ImagePlus size={28} style={{ color: 'var(--accent-primary)', marginBottom: 8 }} />
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              Klik, tarik foto ke sini, atau tekan <span className="code-inline">Ctrl+V</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
              Foto papan tulis, screenshot KRS/SIAKAD, poster seminar, atau jadwal ujian (PNG/JPG/WEBP)
            </div>
          </div>

          {imageDataUrl && (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                }}
              >
                <span>Pratinjau: {fileName}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setImageDataUrl('');
                    setFileName('');
                    setItems([]);
                    setResult(null);
                  }}
                >
                  Ganti Foto
                </button>
              </div>
              <img src={imageDataUrl} alt="Pratinjau foto jadwal" className="preview-image-frame" />
            </div>
          )}

          <div className="info-callout">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)' }}>
                <Cpu size={14} /> Status AI Lokal (100% Privat di Perangkat)
              </strong>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onRefreshOllama}>
                <RefreshCw size={12} /> Cek
              </button>
            </div>
            {ollamaStatus?.available ? (
              <div>
                Ollama aktif di <span className="code-inline">{ollamaStatus.endpoint}</span> ({ollamaStatus.models.length}{' '}
                model terpasang, {visionModels.length} model Vision).
              </div>
            ) : (
              <div>
                Ollama lokal belum berjalan. Aplikasi otomatis memakai <strong>OCR Offline (Tesseract.js)</strong>{' '}
                tanpa internet. Untuk akurasi tabel kompleks, jalankan{' '}
                <span className="code-inline">ollama pull qwen2.5vl:7b</span>.
              </div>
            )}
          </div>

          <div className="form-grid-2">
            <div>
              <label className="field-label" htmlFor="ai-engine-select">
                Mesin AI Lokal
              </label>
              <select
                id="ai-engine-select"
                className="select"
                value={engineChoice}
                onChange={(e) => setEngineChoice(e.target.value as 'auto' | 'ollama' | 'tesseract')}
              >
                <option value="auto">Otomatis (Ollama Vision → OCR)</option>
                <option value="ollama">Ollama Vision Lokal</option>
                <option value="tesseract">OCR Offline (Tesseract.js)</option>
              </select>
            </div>

            <div>
              <label className="field-label" htmlFor="ai-model-select">
                Model Ollama Vision
              </label>
              {visionModels.length > 0 ? (
                <select
                  id="ai-model-select"
                  className="select"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                >
                  {visionModels.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="ai-model-select"
                  className="input"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  placeholder="qwen2.5vl:7b / llama3.2-vision"
                />
              )}
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              id="ai-ignore-crossed"
              type="checkbox"
              checked={ignoreCrossedOut}
              onChange={(e) => setIgnoreCrossedOut(e.target.checked)}
            />
            <span>Abaikan baris yang dicoret / sudah selesai (strikethrough)</span>
          </label>

          <div>
            <label className="field-label" htmlFor="ai-custom-hint">
              Petunjuk Tambahan untuk AI (Opsional)
            </label>
            <input
              id="ai-custom-hint"
              className="input"
              placeholder="Contoh: Semua baris adalah jadwal ujian Calculus & OOAD"
              value={customHint}
              onChange={(e) => setCustomHint(e.target.value)}
            />
          </div>

          <button
            id="btn-run-ai-scan"
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 14px' }}
            disabled={!imageDataUrl || isScanning}
            onClick={handleRunScan}
          >
            <Sparkles size={16} />
            <span>{isScanning ? 'Sedang Membaca Foto Secara Lokal...' : 'Scan Jadwal dengan AI Lokal'}</span>
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Hasil Ekstraksi Jadwal</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {result
                ? `Mesin: ${result.modelUsed} • ${(result.durationMs / 1000).toFixed(1)} detik • ${items.length} baris`
                : 'Tinjau, edit, lalu simpan otomatis ke kalender Anda'}
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={addBlankRow}>
            <Plus size={14} /> Tambah Baris
          </button>
        </div>

        <div className="panel-body">
          {result?.warnings && result.warnings.length > 0 && (
            <div className="info-callout" style={{ marginBottom: 14, borderColor: 'var(--accent-amber)' }}>
              {result.warnings.map((w, idx) => (
                <div key={idx}>{w}</div>
              ))}
            </div>
          )}

          {items.length === 0 ? (
            <div className="empty-state">
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
                Belum ada jadwal yang diekstrak
              </div>
              <p style={{ maxWidth: 420, margin: '6px auto 0', fontSize: 13 }}>
                Unggah foto jadwal di panel sebelah kiri (atau klik &ldquo;Muat Contoh KRS&rdquo;), lalu klik{' '}
                <strong>Scan Jadwal dengan AI Lokal</strong>. Semua data diproses lokal di komputer Anda.
              </p>
            </div>
          ) : (
            <>
              <div style={{ overflowX: 'auto' }}>
                <table className="extracted-table">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}>Pilih</th>
                      <th>Mata Kuliah / Agenda</th>
                      <th style={{ width: 130 }}>Tanggal</th>
                      <th style={{ width: 175 }}>Jam</th>
                      <th style={{ width: 135 }}>Ruang</th>
                      <th style={{ width: 112 }}>Kategori</th>
                      <th style={{ width: 108 }}>Rutin</th>
                      <th style={{ width: 36 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={(e) => updateItem(item.id, { selected: e.target.checked })}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ padding: '5px 8px', fontSize: 12.5 }}
                            value={item.title}
                            onChange={(e) => updateItem(item.id, { title: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            type="date"
                            className="input"
                            style={{ padding: '5px 7px', fontSize: 12 }}
                            value={item.date}
                            onChange={(e) => updateItem(item.id, { date: e.target.value })}
                          />
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <input
                              type="time"
                              className="input"
                              style={{ padding: '5px 5px', fontSize: 12 }}
                              value={item.startTime}
                              onChange={(e) => updateItem(item.id, { startTime: e.target.value })}
                            />
                            <span>–</span>
                            <input
                              type="time"
                              className="input"
                              style={{ padding: '5px 5px', fontSize: 12 }}
                              value={item.endTime}
                              onChange={(e) => updateItem(item.id, { endTime: e.target.value })}
                            />
                          </div>
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ padding: '5px 8px', fontSize: 12 }}
                            placeholder="R.302"
                            value={item.location}
                            onChange={(e) => updateItem(item.id, { location: e.target.value })}
                          />
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ padding: '5px 6px', fontSize: 12 }}
                            value={item.category}
                            onChange={(e) => updateItem(item.id, { category: e.target.value as EventCategory })}
                          >
                            <option value="kuliah">Kuliah</option>
                            <option value="tugas">Tugas</option>
                            <option value="ujian">Ujian</option>
                            <option value="organisasi">Organisasi</option>
                            <option value="pribadi">Pribadi</option>
                          </select>
                        </td>
                        <td>
                          <select
                            className="select"
                            style={{ padding: '5px 6px', fontSize: 12 }}
                            value={item.recurrence}
                            onChange={(e) => updateItem(item.id, { recurrence: e.target.value as RecurrenceRule })}
                          >
                            <option value="weekly">Mingguan</option>
                            <option value="none">Sekali</option>
                            <option value="daily">Harian</option>
                          </select>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => removeItem(item.id)}
                            aria-label="Hapus baris"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginTop: 16,
                  flexWrap: 'wrap',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={syncToGoogle}
                    disabled={!googleConnected}
                    onChange={(e) => setSyncToGoogle(e.target.checked)}
                  />
                  <span>
                    {googleConnected
                      ? 'Sekaligus sinkronkan ke Google Calendar'
                      : 'Simpan ke kalender lokal (hubungkan Google Calendar di Pengaturan untuk auto-sync)'}
                  </span>
                </label>

                <button
                  id="btn-commit-ai-schedules"
                  type="button"
                  className="btn btn-primary"
                  disabled={selectedCount === 0 || saving}
                  onClick={handleSaveSelected}
                >
                  <CheckCircle2 size={16} />
                  <span>
                    {saving ? 'Menyimpan...' : `Masukkan ${selectedCount} Jadwal ke Kalender`}
                  </span>
                </button>
              </div>
            </>
          )}

          {result?.rawText && (
            <details style={{ marginTop: 16 }}>
              <summary style={{ cursor: 'pointer', fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                Lihat teks mentah hasil pembacaan AI lokal
              </summary>
              <pre
                style={{
                  marginTop: 8,
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--bg-subtle)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  overflowX: 'auto',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {result.rawText}
              </pre>
            </details>
          )}
        </div>
      </section>
    </div>
  );
};
