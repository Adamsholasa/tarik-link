export type TempMailProvider = 'mail.tm' | 'mail.gw';

export interface TempMailSession {
  provider: TempMailProvider;
  address: string;
  password: string;
  token: string;
  accountId: string;
  createdAt: number;
}

export interface TempMailMessageSummary {
  id: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  intro: string;
  seen: boolean;
  createdAt: string;
  hasAttachments: boolean;
}

export interface TempMailMessageDetail extends TempMailMessageSummary {
  text: string;
  html: string;
}

const SESSION_STORAGE_KEY = 'sholix_tempmail_session_v1';

const PROVIDER_BASE_URL: Record<TempMailProvider, string> = {
  'mail.tm': 'https://api.mail.tm',
  'mail.gw': 'https://api.mail.gw',
};

function getJsonHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function extractCollection(payload: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(payload)) {
    return payload.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
  }
  if (payload && typeof payload === 'object') {
    const member = (payload as Record<string, unknown>)['hydra:member'];
    if (Array.isArray(member)) {
      return member.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    }
  }
  return [];
}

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

  // Priority 1: numeric 4-8 digit codes close to verification/OTP keywords.
  const keywordRegex =
    /(?:\b(?:otp|kode|code|pin|verifikasi|verification|verify|token|passcode|sandi|security)\b[^\d\n]{0,36})(\b\d{4,8}\b)/gi;
  let kwMatch: RegExpExecArray | null;
  while ((kwMatch = keywordRegex.exec(sourceText)) !== null) {
    pushUnique(kwMatch[1]);
  }

  // Priority 2: standalone 4-8 digit numbers if keyword context wasn't explicit.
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
      (parsed.provider === 'mail.tm' || parsed.provider === 'mail.gw') &&
      typeof parsed.address === 'string' &&
      parsed.address.includes('@') &&
      typeof parsed.password === 'string' &&
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      typeof parsed.accountId === 'string'
    ) {
      return {
        provider: parsed.provider,
        address: parsed.address,
        password: parsed.password,
        token: parsed.token,
        accountId: parsed.accountId,
        createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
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

async function fetchDomainsFromProvider(provider: TempMailProvider): Promise<string[]> {
  const baseUrl = PROVIDER_BASE_URL[provider];
  const res = await fetch(`${baseUrl}/domains`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Provider ${provider} mengembalikan status ${res.status}`);
  }
  const json = (await res.json()) as unknown;
  const rows = extractCollection(json);
  return rows
    .filter((row) => row.isActive !== false && row.isPrivate !== true)
    .map((row) => (typeof row.domain === 'string' ? row.domain.trim() : ''))
    .filter((d) => d.length > 0);
}

async function resolveProviderAndDomains(): Promise<{
  provider: TempMailProvider;
  domains: string[];
}> {
  try {
    const tmDomains = await fetchDomainsFromProvider('mail.tm');
    if (tmDomains.length > 0) {
      return { provider: 'mail.tm', domains: tmDomains };
    }
  } catch {
    // Fallback cleanly to mail.gw below.
  }

  try {
    const gwDomains = await fetchDomainsFromProvider('mail.gw');
    if (gwDomains.length > 0) {
      return { provider: 'mail.gw', domains: gwDomains };
    }
  } catch {
    // Both providers failed or blocked.
  }

  throw new Error(
    'Layanan domain email sementara (mail.tm / mail.gw) sedang sibuk atau diblokir jaringan.',
  );
}

async function requestToken(
  provider: TempMailProvider,
  address: string,
  password: string,
): Promise<{ token: string; id: string }> {
  const baseUrl = PROVIDER_BASE_URL[provider];
  const res = await fetch(`${baseUrl}/token`, {
    method: 'POST',
    headers: getJsonHeaders(),
    body: JSON.stringify({ address, password }),
  });
  if (!res.ok) {
    throw new Error(`Gagal membuat token sesi email (${res.status}).`);
  }
  const data = (await res.json()) as { token?: string; id?: string };
  if (!data.token) {
    throw new Error('Server tidak mengembalikan token otentikasi.');
  }
  return { token: data.token, id: data.id || '' };
}

export async function createTempMailSession(customPrefix?: string): Promise<TempMailSession> {
  const { provider, domains } = await resolveProviderAndDomains();
  const baseUrl = PROVIDER_BASE_URL[provider];
  const chosenDomain = domains[0];

  const cleanCustom = customPrefix ? sanitizePrefix(customPrefix) : '';
  const localPart = cleanCustom || `sholix${randomAlphaNum(7)}`;
  const address = `${localPart}@${chosenDomain}`;
  const password = `Shx!${randomAlphaNum(14)}`;

  const accountRes = await fetch(`${baseUrl}/accounts`, {
    method: 'POST',
    headers: getJsonHeaders(),
    body: JSON.stringify({ address, password }),
  });

  if (accountRes.status === 422) {
    throw new Error('Nama alamat tersebut sudah terpakai. Coba nama lain atau kosongkan untuk acak.');
  }
  if (!accountRes.ok) {
    throw new Error(`Gagal membuat akun email sementara (HTTP ${accountRes.status}).`);
  }

  const accountData = (await accountRes.json()) as { id?: string; address?: string };
  const tokenData = await requestToken(provider, address, password);

  const session: TempMailSession = {
    provider,
    address: accountData.address || address,
    password,
    token: tokenData.token,
    accountId: accountData.id || tokenData.id || '',
    createdAt: Date.now(),
  };

  saveTempMailSession(session);
  return session;
}

async function fetchWithAutoReauth(
  session: TempMailSession,
  path: string,
  init: RequestInit,
): Promise<{ response: Response; updatedSession: TempMailSession }> {
  const baseUrl = PROVIDER_BASE_URL[session.provider];
  let current = session;

  let response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: getJsonHeaders(current.token),
  });

  if (response.status === 401 && current.password) {
    const refreshed = await requestToken(current.provider, current.address, current.password);
    current = { ...current, token: refreshed.token };
    saveTempMailSession(current);

    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: getJsonHeaders(current.token),
    });
  }

  return { response, updatedSession: current };
}

function mapSummary(raw: Record<string, unknown>): TempMailMessageSummary {
  const fromObj = raw.from && typeof raw.from === 'object' ? (raw.from as Record<string, unknown>) : {};
  return {
    id: String(raw.id || ''),
    fromName: typeof fromObj.name === 'string' && fromObj.name.trim() ? fromObj.name.trim() : '',
    fromAddress: typeof fromObj.address === 'string' ? fromObj.address : 'pengirim@tidak-diketahui',
    subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject : '(Tanpa Subjek)',
    intro: typeof raw.intro === 'string' ? raw.intro : '',
    seen: Boolean(raw.seen),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    hasAttachments: Boolean(raw.hasAttachments),
  };
}

export async function fetchInboxMessages(session: TempMailSession): Promise<{
  messages: TempMailMessageSummary[];
  updatedSession: TempMailSession;
}> {
  const { response, updatedSession } = await fetchWithAutoReauth(session, '/messages', {
    method: 'GET',
  });

  if (!response.ok) {
    throw new Error(`Gagal memuat kotak masuk (HTTP ${response.status}).`);
  }

  const json = (await response.json()) as unknown;
  const messages = extractCollection(json)
    .map(mapSummary)
    .filter((item) => item.id.length > 0);

  return { messages, updatedSession };
}

export async function fetchMessageDetail(
  session: TempMailSession,
  messageId: string,
): Promise<{ detail: TempMailMessageDetail; updatedSession: TempMailSession }> {
  const { response, updatedSession } = await fetchWithAutoReauth(
    session,
    `/messages/${encodeURIComponent(messageId)}`,
    { method: 'GET' },
  );

  if (!response.ok) {
    throw new Error(`Gagal membaca isi pesan (HTTP ${response.status}).`);
  }

  const raw = (await response.json()) as Record<string, unknown>;
  const summary = mapSummary(raw);

  let htmlContent = '';
  if (Array.isArray(raw.html)) {
    htmlContent = raw.html.filter((part): part is string => typeof part === 'string').join('\n');
  } else if (typeof raw.html === 'string') {
    htmlContent = raw.html;
  }

  const textRaw = typeof raw.text === 'string' ? raw.text : '';
  const plainText = textRaw.trim() ? textRaw : htmlContent ? stripHtmlForPlainFallback(htmlContent) : summary.intro;

  return {
    detail: {
      ...summary,
      seen: true,
      text: plainText,
      html: htmlContent,
    },
    updatedSession,
  };
}

export async function deleteMessageById(
  session: TempMailSession,
  messageId: string,
): Promise<TempMailSession> {
  const { response, updatedSession } = await fetchWithAutoReauth(
    session,
    `/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
  );

  if (!response.ok && response.status !== 204 && response.status !== 404) {
    throw new Error(`Gagal menghapus pesan (HTTP ${response.status}).`);
  }

  return updatedSession;
}
