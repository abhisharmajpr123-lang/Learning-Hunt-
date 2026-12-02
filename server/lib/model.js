// One client for the keyless text model behind both the chapter quizzes and the
// chapter assignments, so the rate-limit handling lives in one place.
const GENERATE_URL = 'https://text.pollinations.ai/openai';
const REQUEST_TIMEOUT = 60000;
// The free endpoint allows one reply every 45 seconds per address. When it says how
// long to wait, waiting for the reply beats failing the request.
const RATE_LIMIT_BUFFER = 2000;
const RATE_LIMIT_MAX_WAIT = 55000;

/** One request to the model. A missing `retryAfter` means "do not try again". */
async function askOnce(system, prompt, temperature) {
  let response;
  try {
    response = await fetch(GENERATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt }
        ],
        temperature
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT)
    });
  } catch {
    return { ok: false, retryAfter: 0 };
  }

  if (response.ok) {
    try {
      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      return { ok: true, content: typeof content === 'string' ? content : '' };
    } catch {
      return { ok: false, retryAfter: 0 };
    }
  }

  const body = await response.text().catch(() => '');
  if (response.status === 402 || response.status === 429) {
    const header = Number(response.headers.get('retry-after'));
    // "Please wait 36 seconds" is the wait; "1 reply every 45 seconds" is the rule.
    const said =
      body.match(/wait\s+(\d+)\s*s(?:ec(?:onds?)?)?\b/i) ||
      body.match(/every\s+(\d+)\s*s(?:ec(?:onds?)?)?\b/i);
    const seconds = header > 0 ? header : said ? Number(said[1]) : 0;
    const waitMs = seconds ? seconds * 1000 + RATE_LIMIT_BUFFER : 0;
    return { ok: false, retryAfter: waitMs > 0 && waitMs <= RATE_LIMIT_MAX_WAIT ? waitMs : 0 };
  }
  return { ok: false, retryAfter: 0 };
}

/** The model's reply text, or null when it could not answer. */
export async function askModel(system, prompt, { temperature = 0.8 } = {}) {
  let waitMs = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
    const result = await askOnce(system, prompt, temperature);
    if (result.ok) return result.content;
    if (!result.retryAfter) return null;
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
