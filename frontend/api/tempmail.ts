interface VercelQueryValue {
  [key: string]: string | string[] | undefined;
}

interface ApiRequest {
  method?: string;
  query: VercelQueryValue;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  send: (body: string) => void;
  end: () => void;
}

const CATCHMAIL_API_BASE = 'https://api.catchmail.io/api/v1';
const VALID_ADDRESS_RE = /^[a-z0-9][a-z0-9._-]{0,62}@catchmail\.io$/;
const VALID_MESSAGE_ID_RE = /^[a-zA-Z0-9._=-]{1,160}$/;

function pickSingleParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0].trim() : '';
  }
  return typeof value === 'string' ? value.trim() : '';
}

function sendJson(res: ApiResponse, statusCode: number, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(statusCode).send(JSON.stringify(payload));
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const action = pickSingleParam(req.query.action).toLowerCase();

  let targetUrl = '';
  let upstreamMethod: 'GET' | 'DELETE' = 'GET';

  if (action === 'mailbox') {
    if (method !== 'GET') {
      res.setHeader('Allow', 'GET');
      sendJson(res, 405, { error: 'Method not allowed for mailbox action.' });
      return;
    }
    const address = pickSingleParam(req.query.address).toLowerCase();
    if (!VALID_ADDRESS_RE.test(address)) {
      sendJson(res, 400, { error: 'Invalid address. Only @catchmail.io addresses are allowed.' });
      return;
    }
    targetUrl = `${CATCHMAIL_API_BASE}/mailbox?address=${encodeURIComponent(address)}`;
  } else if (action === 'message' || action === 'delete') {
    const expectedMethod = action === 'delete' ? 'DELETE' : 'GET';
    if (method !== expectedMethod) {
      res.setHeader('Allow', expectedMethod);
      sendJson(res, 405, { error: `Method not allowed. Expected ${expectedMethod}.` });
      return;
    }
    const id = pickSingleParam(req.query.id);
    const mailbox = pickSingleParam(req.query.mailbox).toLowerCase();
    if (!VALID_MESSAGE_ID_RE.test(id) || !VALID_ADDRESS_RE.test(mailbox)) {
      sendJson(res, 400, { error: 'Invalid message id or @catchmail.io mailbox parameter.' });
      return;
    }
    upstreamMethod = expectedMethod;
    targetUrl = `${CATCHMAIL_API_BASE}/message/${encodeURIComponent(id)}?mailbox=${encodeURIComponent(mailbox)}`;
  } else {
    sendJson(res, 400, { error: 'Unknown action. Allowed: mailbox, message, delete.' });
    return;
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: upstreamMethod,
      headers: {
        Accept: 'application/json',
      },
    });

    res.setHeader('Cache-Control', 'no-store');
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) {
      res.setHeader('Retry-After', retryAfter);
    }

    if (upstream.status === 204) {
      res.status(204).end();
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    const rawBody = await upstream.text();
    res.setHeader('Content-Type', contentType);
    res.status(upstream.status).send(rawBody);
  } catch {
    sendJson(res, 502, { error: 'Failed to reach Catchmail upstream API.' });
  }
}
