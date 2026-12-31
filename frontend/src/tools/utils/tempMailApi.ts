export type TempMailProvider = 'catchmail.io';

export interface TempMailSession {
  provider: TempMailProvider;
  address: string;
  createdAt: number;
  seenIds: string[];
}

export interface TempMailMessageSummary {
  id: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  intro: string;
  seen: boolean;
  createdAt: string;
  sizeBytes?: number;
}

export interface TempMailMessageDetail extends TempMailMessageSummary {
  text: string;
  html: string;
}

export class TempMailRateLimitError extends Error {
  retryAfterSec: number;

  constructor(retryAfterSec: number, message?: string) {
    super(
      message ||
        `Batas permintaan Catchmail tercapai. Tunggu ${retryAfterSec} detik sebelum mencoba lagi.`,
    );
    this.name = 'TempMailRateLimitError';
    this.retryAfterSec = retryAfterSec;
  }
}

const SESSION_STORAGE_KEY = 'sholix_tempmail_session_v1';
const CATCHMAIL_DOMAIN = 'catchmail.io';
const PROXY_ENDPOINT = '/api/tempmail';

function randomAlphaNum(length: number): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function sanitizePrefix(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32);
}

function stripHtmlForPlainFallback(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractOtpCodes(sourceText: string): string[] {
  if (!sourceText) return [];
  const results: string[] = [];
  const pushUnique = (code: string) => {
    if (!results.includes(code) && results.length < 4) {
      results.push(code);
    }
  };

  const keywordRegex =
    /(?:\b(?:otp|kode|code|pin|verifikasi|verification|verify|token|passcode|sandi|security)\b[^\d\n]{0,36})(\b\d{4,8}\b)/gi;
  let kwMatch: RegExpExecArray | null;
  while ((kwMatch = keywordRegex.exec(sourceText)) !== null) {
    pushUnique(kwMatch[1]);
  }

  const standaloneRegex = /\b(\d{4,8})\b/g;
  let numMatch: RegExpExecArray | null;
  while ((numMatch = standaloneRegex.exec(sourceText)) !== null) {
    const candidate = numMatch[1];
    if (results.length > 0 && /^(19|20)\d{2}$/.test(candidate)) {
      continue;
    }
    pushUnique(candidate);
  }

  return results;
}

export function loadTempMailSession(): TempMailSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TempMailSession>;
    if (
      parsed.provider === 'catchmail.io' &&
      typeof parsed.address === 'string' &&
      parsed.address.toLowerCase().endsWith(`@${CATCHMAIL_DOMAIN}`)
    ) {
      return {
        provider: 'catchmail.io',
        address: parsed.address.toLowerCase(),
        createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
        seenIds: Array.isArray(parsed.seenIds)
          ? parsed.seenIds.filter((id): id is string => typeof id === 'string')
          : [],
      };
    }
  } catch {
    // Ignore corrupt localStorage data safely.
  }
  return null;
}

export function saveTempMailSession(session: TempMailSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore quota errors safely.
  }
}

export function clearTempMailSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors cleanly.
  }
}

export function createTempMailSession(customPrefix?: string): TempMailSession {
  const cleanCustom = customPrefix ? sanitizePrefix(customPrefix) : '';
  const localPart = cleanCustom || `sholix.${randomAlphaNum(6)}`;
  const session: TempMailSession = {
    provider: 'catchmail.io',
    address: `${localPart}@${CATCHMAIL_DOMAIN}`,
    createdAt: Date.now(),
    seenIds: [],
  };
  saveTempMailSession(session);
  return session;
}

function parseRetryAfterSeconds(res: Response): number {
  const header = res.headers.get('Retry-After');
  if (header) {
    const parsed = Number.parseInt(header.trim(), 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(120, parsed);
    }
  }
  return 20;
}

function parseFromField(rawFrom: unknown): { fromName: string; fromAddress: string } {
  if (rawFrom && typeof rawFrom === 'object') {
    const obj = rawFrom as Record<string, unknown>;
    return {
      fromName: typeof obj.name === 'string' ? obj.name.trim() : '',
      fromAddress: typeof obj.address === 'string' ? obj.address.trim() : 'pengirim@tidak-diketahui',
    };
  }
  if (typeof rawFrom === 'string') {
    const trimmed = rawFrom.trim();
    const angleMatch = /^(.*)<([^>]+)>$/.exec(trimmed);
    if (angleMatch) {
      return {
        fromName: angleMatch[1].replace(/^["']|["']$/g, '').trim(),
        fromAddress: angleMatch[2].trim(),
      };
    }
    return {
      fromName: '',
      fromAddress: trimmed || 'pengirim@tidak-diketahui',
    };
  }
  return { fromName: '', fromAddress: 'pengirim@tidak-diketahui' };
}

function extractMessageRows(payload: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(payload)) {
    return payload.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'));
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const list = obj.messages ?? obj.data ?? obj.items ?? obj['hydra:member'];
    if (Array.isArray(list)) {
      return list.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'));
    }
  }
  return [];
}

function mapSummary(raw: Record<string, unknown>, seenSet: Set<string>): TempMailMessageSummary {
  const id = String(raw.id || '');
  const { fromName, fromAddress } = parseFromField(raw.from);
  const subject =
    typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject.trim() : '(Tanpa Subjek)';
  const createdAt =
    typeof raw.date === 'string'
      ? raw.date
      : typeof raw.createdAt === 'string'
        ? raw.createdAt
        : typeof raw.received_at === 'string'
          ? raw.received_at
          : '';
  const intro =
    typeof raw.intro === 'string'
      ? raw.intro
      : typeof raw.snippet === 'string'
        ? raw.snippet
        : '';

  return {
    id,
    fromName,
    fromAddress,
    subject,
    intro,
    seen: Boolean(raw.seen) || seenSet.has(id),
    createdAt,
    sizeBytes: typeof raw.size === 'number' ? raw.size : undefined,
  };
}

export async function fetchInboxMessages(
  session: TempMailSession,
): Promise<TempMailMessageSummary[]> {
  const url = `${PROXY_ENDPOINT}?action=mailbox&address=${encodeURIComponent(session.address)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (res.status === 429) {
    throw new TempMailRateLimitError(parseRetryAfterSeconds(res));
  }
  if (res.status === 404) {
    return [];
  }
  if (!res.ok) {
    throw new Error(`Gagal memuat kotak masuk (HTTP ${res.status}).`);
  }

  const payload = (await res.json()) as unknown;
  const seenSet = new Set(session.seenIds);
  return extractMessageRows(payload)
    .map((row) => mapSummary(row, seenSet))
    .filter((item) => item.id.length > 0);
}

function readBodyTextAndHtml(raw: Record<string, unknown>, fallbackIntro: string): {
  text: string;
  html: string;
} {
  const bodyObj =
    raw.body && typeof raw.body === 'object' ? (raw.body as Record<string, unknown>) : null;

  let htmlContent = '';
  const rawHtml = bodyObj?.html ?? raw.html ?? raw.body_html;
  if (Array.isArray(rawHtml)) {
    htmlContent = rawHtml.filter((part): part is string => typeof part === 'string').join('\n');
  } else if (typeof rawHtml === 'string') {
    htmlContent = rawHtml;
  }

  const rawText = bodyObj?.text ?? raw.text ?? raw.body_text ?? raw.plain;
  const textString = typeof rawText === 'string' ? rawText : '';
  const plainText = textString.trim()
    ? textString
    : htmlContent
      ? stripHtmlForPlainFallback(htmlContent)
      : fallbackIntro;

  return { text: plainText, html: htmlContent };
}

export async function fetchMessageDetail(
  session: TempMailSession,
  messageId: string,
): Promise<{ detail: TempMailMessageDetail; updatedSession: TempMailSession }> {
  const url = `${PROXY_ENDPOINT}?action=message&id=${encodeURIComponent(messageId)}&mailbox=${encodeURIComponent(session.address)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (res.status === 429) {
    throw new TempMailRateLimitError(parseRetryAfterSeconds(res));
  }
  if (!res.ok) {
    throw new Error(`Gagal membaca isi pesan (HTTP ${res.status}).`);
  }

  const raw = (await res.json()) as Record<string, unknown>;
  const nextSeen = session.seenIds.includes(messageId)
    ? session.seenIds
    : [...session.seenIds, messageId];
  const updatedSession: TempMailSession = {
    ...session,
    seenIds: nextSeen,
  };
  saveTempMailSession(updatedSession);

  const summary = mapSummary(raw, new Set(nextSeen));
  const { text, html } = readBodyTextAndHtml(raw, summary.intro);

  return {
    detail: {
      ...summary,
      seen: true,
      text,
      html,
    },
    updatedSession,
  };
}

export async function deleteMessageById(
  session: TempMailSession,
  messageId: string,
): Promise<void> {
  const url = `${PROXY_ENDPOINT}?action=delete&id=${encodeURIComponent(messageId)}&mailbox=${encodeURIComponent(session.address)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });

  if (res.status === 429) {
    throw new TempMailRateLimitError(parseRetryAfterSeconds(res));
  }
  if (!res.ok && res.status !== 204 && res.status !== 404) {
    throw new Error(`Gagal menghapus pesan (HTTP ${res.status}).`);
  }
}
