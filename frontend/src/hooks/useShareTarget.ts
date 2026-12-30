import { useEffect, useRef } from 'react';

const HTTP_URL_IN_TEXT_RE = /https?:\/\/[^\s"'<>]+/i;
const TRAILING_PUNCT_RE = /[),.;!?\]}>]+$/;

export function extractShareTargetUrl(search: string): string | null {
  const params = new URLSearchParams(search);
  const candidates = [params.get('url'), params.get('text'), params.get('title')];

  for (const raw of candidates) {
    if (!raw) {
      continue;
    }
    const match = raw.match(HTTP_URL_IN_TEXT_RE);
    if (!match) {
      continue;
    }
    const cleaned = match[0].replace(TRAILING_PUNCT_RE, '').trim();
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      // Ignore invalid URL candidate and try the next parameter.
    }
  }

  return null;
}

export function stripShareTargetParams(href: string): string {
  const current = new URL(href);
  current.searchParams.delete('url');
  current.searchParams.delete('text');
  current.searchParams.delete('title');
  const query = current.searchParams.toString();
  return `${current.pathname}${query ? `?${query}` : ''}${current.hash}`;
}

export function useShareTarget(onShareUrl: (sharedUrl: string) => void): void {
  const callbackRef = useRef(onShareUrl);
  callbackRef.current = onShareUrl;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const hasShareParams = params.has('url') || params.has('text') || params.has('title');
    if (!hasShareParams) {
      return;
    }

    const extracted = extractShareTargetUrl(window.location.search);
    const cleanedLocation = stripShareTargetParams(window.location.href);
    window.history.replaceState(null, '', cleanedLocation);

    if (extracted) {
      callbackRef.current(extracted);
    }
  }, []);
}
