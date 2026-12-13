import Tesseract from 'tesseract.js';
import { StorageService } from './storageService';
import { AiExtractionResult, OllamaStatus } from '../shared/types';
import {
  buildOllamaVisionPrompt,
  OLLAMA_SCHEDULE_JSON_SCHEMA,
  parseAiJsonResponse,
  parseOcrTextToSchedules,
} from '../shared/scheduleParser';

const VISION_MODEL_HINTS = [
  'vision',
  'vl',
  'llava',
  'minicpm-v',
  'bakllava',
  'moondream',
  'gemma3',
  'pixtral',
  'granite3.2-vision',
];

export class LocalAiService {
  private readonly storage: StorageService;

  constructor(storage: StorageService) {
    this.storage = storage;
  }

  async checkOllamaStatus(endpointOverride?: string): Promise<OllamaStatus> {
    const endpoint = (endpointOverride || this.storage.getSettings().localAi.ollamaEndpoint || 'http://127.0.0.1:11434').replace(
      /\/$/,
      ''
    );

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`${endpoint}/api/tags`, { signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok) {
        return {
          available: false,
          endpoint,
          models: [],
          error: `Ollama merespons HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as {
        models?: Array<{ name: string; size?: number }>;
      };
      const models = (data.models || []).map((m) => {
        const lower = m.name.toLowerCase();
        const isVision = VISION_MODEL_HINTS.some((hint) => lower.includes(hint));
        return {
          name: m.name,
          sizeBytes: m.size,
          isVision,
        };
      });

      return {
        available: true,
        endpoint,
        models,
      };
    } catch (err) {
      return {
        available: false,
        endpoint,
        models: [],
        error:
          (err as Error).name === 'AbortError'
            ? 'Ollama tidak merespons (timeout 3.5 detik).'
            : 'Ollama lokal belum berjalan di komputer ini. Fallback OCR Offline (Tesseract.js) tetap tersedia.',
      };
    }
  }

  /**
   * Extracts schedule entries from an uploaded image using 100% Local AI:
   * 1) Local Ollama Vision model (if available & preferred)
   * 2) Automatic offline Tesseract.js OCR + deterministic Indonesian/English timetable parser
   */
  async extractScheduleFromImage(params: {
    base64DataUrl: string;
    preferredEngine?: 'auto' | 'ollama' | 'tesseract';
    modelOverride?: string;
    ignoreCrossedOut?: boolean;
    customHint?: string;
  }): Promise<AiExtractionResult> {
    const started = Date.now();
    const settings = this.storage.getSettings().localAi;
    const engineChoice = params.preferredEngine || settings.enginePreference || 'auto';
    const ignoreCrossedOut = params.ignoreCrossedOut ?? true;
    const warnings: string[] = [];

    const rawBase64 = stripDataUrlPrefix(params.base64DataUrl);

    if (engineChoice === 'ollama' || engineChoice === 'auto') {
      const status = await this.checkOllamaStatus();
      if (status.available) {
        const chosenModel = this.pickVisionModel(status, params.modelOverride || settings.ollamaVisionModel);
        if (chosenModel) {
          try {
            const rawResponse = await this.callOllamaVision(status.endpoint, chosenModel, rawBase64, {
              ignoreCrossedOut,
              customHint: params.customHint,
            });
            const items = parseAiJsonResponse(rawResponse, new Date(), { ignoreCrossedOut });
            if (items.length > 0) {
              return {
                engine: 'ollama-vision',
                modelUsed: chosenModel,
                rawText: rawResponse,
                items,
                warnings,
                durationMs: Date.now() - started,
              };
            }
            warnings.push(
              `Model Ollama "${chosenModel}" tidak menemukan jadwal aktif (non-coretan); beralih ke OCR lokal (Tesseract.js).`
            );
          } catch (err) {
            warnings.push(`Ollama Vision gagal (${(err as Error).message}); beralih ke OCR lokal (Tesseract.js).`);
          }
        } else if (engineChoice === 'ollama') {
          warnings.push(
            'Tidak ditemukan model Vision terpasang di Ollama. Jalankan "ollama pull qwen2.5vl:7b" atau "ollama pull llama3.2-vision", sementara dialihkan ke OCR lokal.'
          );
        }
      } else if (engineChoice === 'ollama') {
        warnings.push(
          'Ollama tidak terdeteksi berjalan di lokal. Menggunakan mesin OCR offline lokal (Tesseract.js).'
        );
      }
    }

    // Offline local OCR fallback (Tesseract.js)
    const imageBuffer = Buffer.from(rawBase64, 'base64');
    const ocrText = await this.runLocalOcr(imageBuffer, settings.ocrLanguage || 'ind+eng');
    let items = parseOcrTextToSchedules(ocrText, new Date());

    // If Ollama text model is available, refine OCR text with local LLM for higher accuracy
    if (items.length === 0 && ocrText.trim().length > 10) {
      const status = await this.checkOllamaStatus();
      if (status.available && status.models.length > 0) {
        const textModel = settings.ollamaTextModel || status.models[0].name;
        try {
          const refined = await this.callOllamaTextExtraction(status.endpoint, textModel, ocrText);
          const refinedItems = parseAiJsonResponse(refined, new Date());
          if (refinedItems.length > 0) {
            return {
              engine: 'ollama-text',
              modelUsed: `tesseract + ${textModel}`,
              rawText: ocrText,
              items: refinedItems,
              warnings,
              durationMs: Date.now() - started,
            };
          }
        } catch {
          // Keep OCR result
        }
      }
    }

    if (items.length === 0) {
      warnings.push(
        'Tidak ada baris jam/jadwal yang terdeteksi otomatis. Anda dapat menyunting teks atau menambah baris manual di tabel hasil.'
      );
    }

    return {
      engine: 'tesseract-ocr',
      modelUsed: `Tesseract.js Local OCR (${settings.ocrLanguage || 'ind+eng'})`,
      rawText: ocrText,
      items,
      warnings,
      durationMs: Date.now() - started,
    };
  }

  /**
   * Extract schedules from a campus Outlook email text locally (Ollama text or rule parser).
   */
  async extractScheduleFromText(rawText: string): Promise<AiExtractionResult> {
    const started = Date.now();
    const settings = this.storage.getSettings().localAi;
    const warnings: string[] = [];

    const status = await this.checkOllamaStatus();
    if (status.available && status.models.length > 0) {
      const chosenModel =
        status.models.find((m) => m.name === settings.ollamaTextModel)?.name || status.models[0].name;
      try {
        const raw = await this.callOllamaTextExtraction(status.endpoint, chosenModel, rawText);
        const items = parseAiJsonResponse(raw, new Date());
        if (items.length > 0) {
          return {
            engine: 'ollama-text',
            modelUsed: chosenModel,
            rawText,
            items,
            warnings,
            durationMs: Date.now() - started,
          };
        }
      } catch (err) {
        warnings.push(`Ollama teks gagal (${(err as Error).message}), menggunakan parser lokal.`);
      }
    }

    const items = parseOcrTextToSchedules(rawText, new Date());
    return {
      engine: 'rule-parser',
      modelUsed: 'Parser Jadwal Lokal (Offline)',
      rawText,
      items,
      warnings,
      durationMs: Date.now() - started,
    };
  }

  private pickVisionModel(status: OllamaStatus, preferred: string): string | null {
    if (!status.models.length) return null;
    const exact = status.models.find((m) => m.name === preferred);
    if (exact) return exact.name;
    const visionModel = status.models.find((m) => m.isVision);
    return visionModel ? visionModel.name : null;
  }

  private async callOllamaVision(
    endpoint: string,
    model: string,
    rawBase64: string,
    promptOptions?: { ignoreCrossedOut?: boolean; customHint?: string }
  ): Promise<string> {
    const prompt = buildOllamaVisionPrompt(new Date(), promptOptions);
    const makeRequest = (formatValue: unknown) =>
      fetch(`${endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: formatValue,
          messages: [
            {
              role: 'user',
              content: prompt,
              images: [rawBase64],
            },
          ],
          options: {
            temperature: 0.1,
            num_ctx: 16384,
            num_predict: 3072,
          },
        }),
      });

    let res = await makeRequest(OLLAMA_SCHEDULE_JSON_SCHEMA);
    // Fallback for older Ollama versions that only support format: "json"
    if (res.status === 400) {
      const errPreview = await res.text().catch(() => '');
      if (/format|schema|unmarshal/i.test(errPreview)) {
        res = await makeRequest('json');
      } else {
        throw new Error(`HTTP 400 ${errPreview.slice(0, 180)}`);
      }
    }

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} ${errBody.slice(0, 180)}`);
    }

    const payload = (await res.json()) as { message?: { content?: string } };
    return payload.message?.content || '';
  }

  private async callOllamaTextExtraction(endpoint: string, model: string, text: string): Promise<string> {
    const res = await fetch(`${endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: OLLAMA_SCHEDULE_JSON_SCHEMA,
        messages: [
          {
            role: 'user',
            content: `${buildOllamaVisionPrompt(new Date())}\n\nBerikut teks jadwal / email kampus yang perlu diekstrak:\n"""\n${text}\n"""`,
          },
        ],
        options: {
          temperature: 0.1,
          num_ctx: 8192,
          num_predict: 2048,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const payload = (await res.json()) as { message?: { content?: string } };
    return payload.message?.content || '';
  }

  private async runLocalOcr(imageBuffer: Buffer, lang: string): Promise<string> {
    try {
      const result = await Tesseract.recognize(imageBuffer, lang);
      return result.data.text || '';
    } catch {
      // Fallback to English-only model if Indonesian language pack download is blocked offline
      const fallbackResult = await Tesseract.recognize(imageBuffer, 'eng');
      return fallbackResult.data.text || '';
    }
  }
}

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf('base64,');
  return idx >= 0 ? input.slice(idx + 'base64,'.length) : input;
}
