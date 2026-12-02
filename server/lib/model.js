// One client for the keyless text model behind both the chapter quizzes and the
// chapter assignments, so the rate-limit handling lives in one place.
const GENERATE_URL = 'https://text.pollinations.ai/openai';
const REQUEST_TIMEOUT = 60000;
// The free endpoint allows one reply every 45 seconds per address. When it says how
// long to wait, waiting for the reply beats failing the request.
const RATE_LIMIT_BUFFER = 2000;
const RATE_LIMIT_MAX_WAIT = 55000;
// Said nothing useful about the wait? The endpoint's own rule is 45 seconds.
const RATE_WAIT = 45000;
// A dropped connection or a 5xx is worth another try, but only briefly.
const TRANSIENT_WAIT = 3000;
const MAX_ATTEMPTS = 3;
// No request may sit on the line longer than this, however many retries it gets.
const TOTAL_BUDGET = 75000;

// Why the last reply failed, so a 502 can name the cause instead of guessing.
let lastFailure = null;

/** A short, ASCII-only description of the last model failure. */
export function modelFailure() {
  if (!lastFailure) return '';
  const { status, error, detail } = lastFailure;
  return String([status ? `status ${status}` : '', error || '', detail || ''].join(' '))
    .replace(/[^\x20-\x7E]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function note(failure) {
  lastFailure = { ...failure, at: new Date().toISOString() };
  console.error(
    '[model]',
    lastFailure.status || lastFailure.error || 'no reply',
    String(lastFailure.detail || '').slice(0, 300)
  );
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** How long a Retry-After header asks for, in ms; 0 when it is missing or unusable. */
function waitFromHeader(value) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000 + RATE_LIMIT_BUFFER;
  const when = Date.parse(value);
  if (Number.isFinite(when)) return Math.max(0, when - Date.now()) + RATE_LIMIT_BUFFER;
  return 0;
}

/**
 * How long the body asks for. "Please wait 36 seconds" and "1 reply every 45 seconds"
 * are both answers; the first number in either is the wait.
 */
function waitFromBody(body) {
  const text = String(body || '');
  const said = [
    /(?:wait|retry|again|try)\D{0,24}?(\d{1,3})\s*(?:ms|s|sec|seconds?)\b/i,
    /(?:every|within|in)\s+(\d{1,3})\s*(?:s|sec|seconds?)\b/i,
    /(\d{1,3})\s*(?:s|sec|seconds?)\b/i
  ];
  for (const pattern of said) {
    const match = text.match(pattern);
    if (match) {
      const seconds = Number(match[1]);
      if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000 + RATE_LIMIT_BUFFER;
    }
  }
  return 0;
}

/**
 * One request to the model. `retryAfter` is how long to wait before the next attempt;
 * `dropModel` means the endpoint refused the model name, so try its default.
 */
async function askOnce(system, prompt, temperature, model) {
  const payload = {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: prompt }
    ],
    temperature
  };
  if (model) payload.model = model;

  let response;
  try {
    response = await fetch(GENERATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT)
    });
  } catch (error) {
    note({ error: error?.name || 'request failed', detail: error?.message, model });
    return { ok: false, retryAfter: TRANSIENT_WAIT };
  }

  if (response.ok) {
    try {
      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      return { ok: true, content: typeof content === 'string' ? content : '' };
    } catch (error) {
      note({ status: response.status, error: 'unreadable reply', detail: error?.message, model });
      return { ok: false, retryAfter: TRANSIENT_WAIT };
    }
  }

  const body = await response.text().catch(() => '');
  const status = response.status;

  if (status === 402 || status === 429) {
    const wait =
      waitFromHeader(response.headers.get('retry-after')) || waitFromBody(body) || RATE_WAIT;
    note({ status, detail: body, model, waitMs: wait });
    return { ok: false, retryAfter: wait };
  }

  // The model name was refused; the endpoint has a default worth one more try.
  if ((status === 400 || status === 404) && model) {
    note({ status, detail: body, model, dropModel: true });
    return { ok: false, retryAfter: 0, dropModel: true };
  }

  note({ status, detail: body, model });
  return { ok: false, retryAfter: status >= 500 ? TRANSIENT_WAIT : 0 };
}

/** The model's reply text, or null when it could not answer within the budget. */
export async function askModel(system, prompt, { temperature = 0.8 } = {}) {
  const started = Date.now();
  let waitMs = 0;
  let model = 'openai';

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    if (waitMs) {
      if (Date.now() - started + waitMs > TOTAL_BUDGET) return null;
      await sleep(waitMs);
    }
    const result = await askOnce(system, prompt, temperature, model);
    if (result.ok) return result.content;
    if (result.dropModel) {
      model = undefined;
      waitMs = 0;
      continue;
    }
    if (!result.retryAfter || result.retryAfter > RATE_LIMIT_MAX_WAIT) return null;
    waitMs = result.retryAfter;
  }
  return null;
}

/** The JSON object inside a model reply. Surrounding prose or a ```json fence is fine. */
export function parseJson(content) {
  const text = String(content || '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}
