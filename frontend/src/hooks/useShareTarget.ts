import { useEffect, useRef } from 'react';

const HTTP_URL_IN_TEXT_RE = /https?:\/\/[^\s"'<>]+/i;
const TRAILING_PUNCT_RE = /[),.;!?\]}>]+$/;

function parseFirstHttpUrl(raw: string | null): string | null {
  if (!raw) {
    return null;
  }
  const match = raw.match(HTTP_URL_IN_TEXT_RE);
  if (!match) {
    return null;
  }
  const cleaned = match[0].replace(TRAILING_PUNCT_RE, '').trim();
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function extractShareTargetUrl(search: string): string | null {
  const params = new URLSearchParams(search);
  const candidates = [params.get('url'), params.get('text'), params.get('title')];

  for (const raw of candidates) {
    const valid = parseFirstHttpUrl(raw);
    if (valid) {
      return valid;
    }
  }

  return null;
}

export function extractHashUrl(hash: string): string | null {
  if (!hash || hash === '#') {
    return null;
  }
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const candidates = [rawHash];
  try {
    const decoded = decodeURIComponent(rawHash);
    if (decoded !== rawHash) {
      candidates.push(decoded);
    }
  } catch {
    // Ignore malformed percent encoding in hash.
  }

  if (rawHash.includes('url=') || rawHash.includes('text=')) {
    const hashParams = new URLSearchParams(rawHash);
    candidates.unshift(hashParams.get('url') || '', hashParams.get('text') || '');
  }

  for (const candidate of candidates) {
    const valid = parseFirstHttpUrl(candidate);
    if (valid) {
      return valid;
    }
  }
  return null;
}

export function stripShareTargetParams(
  href: string,
  options?: { clearHash?: boolean },
): string {
  const clearHash = options?.clearHash ?? false;
  const current = new URL(href);
  current.searchParams.delete('url');
  current.searchParams.delete('text');
  current.searchParams.delete('title');
  const query = current.searchParams.toString();
  const nextHash = clearHash ? '' : current.hash;
  return `${current.pathname}${query ? `?${query}` : ''}${nextHash}`;
}

export function useShareTarget(onShareUrl: (sharedUrl: string) => void): void {
  const callbackRef = useRef(onShareUrl);
  callbackRef.current = onShareUrl;

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const processCurrentLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const hasShareParams = params.has('url') || params.has('text') || params.has('title');
      const queryUrl = hasShareParams ? extractShareTargetUrl(window.location.search) : null;
      const hashUrl = extractHashUrl(window.location.hash);

      if (!hasShareParams && !hashUrl) {
        return;
      }

      const extracted = queryUrl || hashUrl;
      const cleanedLocation = stripShareTargetParams(window.location.href, {
        clearHash: Boolean(hashUrl),
      });
      window.history.replaceState(null, '', cleanedLocation);

      if (extracted) {
        callbackRef.current(extracted);
      }
    };

    processCurrentLocation();
    window.addEventListener('hashchange', processCurrentLocation);
    return () => window.removeEventListener('hashchange', processCurrentLocation);
  }, []);
}
