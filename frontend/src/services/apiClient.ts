import type {
  DownloadRequest,
  DownloadResponse,
  HealthResponse,
  InspectRequest,
  InspectResponse,
  JobStatusResponse,
} from '../types/api';
import { getSettings, normalizeBackendUrl } from './historyStore';

export type ApiErrorCode =
  | 'UNCONFIGURED'
  | 'NETWORK'
  | 'UNAUTHORIZED'
  | 'VALIDATION'
  | 'NOT_IMPLEMENTED'
  | 'TIMEOUT'
  | 'SERVER';

export class ApiError extends Error {
  readonly status: number | null;
  readonly code: ApiErrorCode;

  constructor(message: string, status: number | null, code: ApiErrorCode) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface ConnectionOverride {
  backendUrl?: string;
  apiKey?: string;
}

export interface FileStreamProgress {
  loaded: number;
  total: number | null;
  percent: number | null;
}

function resolveConnection(override?: ConnectionOverride): {
  baseUrl: string;
  apiKey: string;
} {
  const stored = getSettings();
  const baseUrl = normalizeBackendUrl(override?.backendUrl ?? stored.backendUrl);
  const apiKey = (override?.apiKey ?? stored.apiKey).trim();
  if (!baseUrl) {
    throw new ApiError(
      'Backend Base URL belum diatur. Buka Pengaturan lalu tempel URL tunnel Colab atau server lokal.',
      null,
      'UNCONFIGURED',
    );
  }
  return { baseUrl, apiKey };
}

export function hasConfiguredApiKey(): boolean {
  return getSettings().apiKey.trim().length > 0;
}

export function getDirectFileDownloadUrl(jobId: string): string {
  const { baseUrl } = resolveConnection();
  return `${baseUrl}/api/file/${encodeURIComponent(jobId)}`;
}

function buildHeaders(apiKey: string, isJson: boolean): HeadersInit {
  const headers: Record<string, string> = {};
  if (isJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (apiKey) {
    headers['X-API-Key'] = apiKey;
  }
  return headers;
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data.detail === 'string' && data.detail.trim()) {
        return data.detail.trim();
      }
      if (Array.isArray(data.detail) && data.detail.length > 0) {
        const first = data.detail[0] as { msg?: string };
        if (typeof first?.msg === 'string') {
          return first.msg;
        }
      }
    }
    const text = (await response.text()).trim();
    if (text) {
      return text.slice(0, 220);
    }
  } catch {
    // Fall back to status-based message below.
  }

  if (response.status === 401) {
    return 'Header X-API-Key tidak cocok atau belum diisi di Pengaturan.';
  }
  if (response.status === 404) {
    return 'Data atau tugas unduhan tidak ditemukan di backend.';
  }
  if (response.status === 504) {
    return 'Waktu tunggu backend habis saat memproses tautan.';
  }
  return `Permintaan ke backend gagal (HTTP ${response.status}).`;
}

function classifyStatus(status: number): ApiErrorCode {
  if (status === 401 || status === 403) return 'UNAUTHORIZED';
  if (status === 400 || status === 422) return 'VALIDATION';
  if (status === 501) return 'NOT_IMPLEMENTED';
  if (status === 408 || status === 504) return 'TIMEOUT';
  return 'SERVER';
}

async function requestJson<T>(
  path: string,
  options: {
    method: 'GET' | 'POST';
    body?: unknown;
    timeoutMs?: number;
    override?: ConnectionOverride;
  },
): Promise<T> {
  const { baseUrl, apiKey } = resolveConnection(options.override);
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 20_000);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method,
      headers: buildHeaders(apiKey, options.body !== undefined),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await parseErrorDetail(response);
      throw new ApiError(detail, response.status, classifyStatus(response.status));
    }

    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'Koneksi ke backend melebihi batas waktu. Pastikan sesi Colab masih aktif.',
        null,
        'TIMEOUT',
      );
    }
    throw new ApiError(
      'Backend tidak dapat dijangkau. Cek apakah server Colab sedang menyala atau perbarui URL tunnel di Pengaturan.',
      null,
      'NETWORK',
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function extractFilenameFromDisposition(
  headerValue: string | null,
  fallback = 'download',
): string {
  if (!headerValue) {
    return fallback;
  }
  const utf8Match = headerValue.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim());
      if (decoded) {
        return decoded;
      }
    } catch {
      // Fallback to ASCII filename below.
    }
  }
  const plainMatch = headerValue.match(/filename\s*=\s*"?([^";\r\n]+)"?/i);
  if (plainMatch?.[1]?.trim()) {
    return plainMatch[1].trim();
  }
  return fallback;
}

export function checkHealth(override?: ConnectionOverride): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health', {
    method: 'GET',
    timeoutMs: 10_000,
    override,
  });
}

export function inspectUrl(payload: InspectRequest): Promise<InspectResponse> {
  return requestJson<InspectResponse>('/api/inspect', {
    method: 'POST',
    body: payload,
    timeoutMs: 50_000,
  });
}

export function startDownload(payload: DownloadRequest): Promise<DownloadResponse> {
  return requestJson<DownloadResponse>('/api/download', {
    method: 'POST',
    body: payload,
    timeoutMs: 20_000,
  });
}

export function getJobStatus(jobId: string): Promise<JobStatusResponse> {
  return requestJson<JobStatusResponse>(`/api/status/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    timeoutMs: 15_000,
  });
}

export function triggerNativeBrowserDownload(
  fileUrl: string,
  filename?: string,
  options?: { newTab?: boolean },
): void {
  const anchor = document.createElement('a');
  anchor.href = fileUrl;
  if (options?.newTab) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  } else {
    anchor.rel = 'noopener';
  }
  if (filename) {
    anchor.download = filename;
  }
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export async function downloadJobFile(
  jobId: string,
  fallbackFilename = 'download',
  onProgress?: (progress: FileStreamProgress) => void,
): Promise<{ blob: Blob; filename: string }> {
  const { baseUrl, apiKey } = resolveConnection();
  try {
    const response = await fetch(`${baseUrl}/api/file/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      headers: buildHeaders(apiKey, false),
    });

    if (!response.ok) {
      const detail = await parseErrorDetail(response);
      throw new ApiError(detail, response.status, classifyStatus(response.status));
    }

    const filename = extractFilenameFromDisposition(
      response.headers.get('content-disposition'),
      fallbackFilename,
    );

    const rawLength = response.headers.get('content-length');
    const total = rawLength && /^\d+$/.test(rawLength) ? Number(rawLength) : null;
    const contentType = response.headers.get('content-type') || 'application/octet-stream';

    if (!response.body || typeof response.body.getReader !== 'function') {
      const blob = await response.blob();
      onProgress?.({ loaded: blob.size, total: total ?? blob.size, percent: 100 });
      return { blob, filename };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        const percent =
          total && total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : null;
        onProgress?.({ loaded, total, percent });
      }
    }

    const blob = new Blob(chunks as BlobPart[], { type: contentType });
    onProgress?.({ loaded, total: total ?? loaded, percent: 100 });
    return { blob, filename };
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(
      'Gagal mengunduh file dari backend. Periksa koneksi lalu coba lagi.',
      null,
      'NETWORK',
    );
  }
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename || 'download';
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
}
