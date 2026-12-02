// One client for the keyless text models behind both the chapter quizzes and the
// chapter assignments. There is no single provider that can be relied on: each free
// tier has its own per-IP quota, so a chapter is written by whichever provider answers
// first and the next one takes over when one is used up.
const OVH = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions';
// Each free tier counts against the caller's address, and OVH counts per model, so a
// busy model on a shared host still leaves the others free.
const PROVIDERS = [
  { name: 'pollinations', url: 'https://text.pollinations.ai/openai', model: 'openai' },
  { name: 'ovh', url: OVH, model: 'gpt-oss-120b' },
  { name: 'ovh', url: OVH, model: 'Meta-Llama-3_3-70B-Instruct' },
  { name: 'ovh', url: OVH, model: 'gpt-oss-20b' },
  { name: 'kilo', url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', model: 'kilo-auto/free' },
  {
    name: 'blockrun',
    url: 'https://blockrun.ai/api/v1/chat/completions',
    model: 'nvidia/gpt-oss-120b'
  },
  { name: 'apiaifree', url: 'https://api.apiaifree.com/v1/chat/completions', model: 'free-ai' }
];

// A provider of your own goes first. Any OpenAI-compatible endpoint works; its key is
// optional because the free providers above need none.
const CUSTOM = {
  name: 'configured',
  url: process.env.MODEL_PROVIDER_URL || '',
  model: process.env.MODEL_PROVIDER_MODEL || '',
  key: process.env.MODEL_PROVIDER_KEY || ''
};

// A Pollinations secret key lifts that provider's per-IP free cap when one is set.
const POLLINATIONS_KEY = process.env.POLLINATIONS_TOKEN || process.env.POLLINATIONS_API_KEY || '';

// One reply is worth waiting a minute for; a whole chapter must not take longer.
const CALL_TIMEOUT = 22000;
const TOTAL_BUDGET = 70000;
// Waiting only makes sense when the provider names a short wait for this address.
const RATE_LIMIT_MAX_WAIT = 20000;
const RATE_WAIT = 45000;
const TRANSIENT_WAIT = 3000;
const MAX_PASSES = 2;

// Why the last reply failed, so the caller can say something true about it.
let lastFailure = null;

/** A short, ASCII-only description of the last model failure. */
export function modelFailure() {
  if (!lastFailure) return '';
  return String(lastFailure.detail || lastFailure.error || '')
    .replace(/[^\x20-\x7E]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

function note(failure) {
  lastFailure = { ...failure, at: new Date().toISOString() };
  console.error('[model]', String(lastFailure.detail || lastFailure.error || '').slice(0, 300));
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * The providers to try, in order. MODEL_PROVIDERS names the ones to use, so a test can
 * pin the list to the one it stubs instead of reaching the internet.
 */
function providerList() {
  const chosen = String(process.env.MODEL_PROVIDERS || '')
    .split(',')
    .map(name => name.trim().toLowerCase())
    .filter(Boolean);

  const list = CUSTOM.url ? [CUSTOM, ...PROVIDERS] : [...PROVIDERS];
  if (!chosen.length) return list;
  return list.filter(provider => chosen.includes(provider.name));
}

/** How long a Retry-After header asks for, in ms; 0 when it is missing or unusable. */
function waitFromHeader(value) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const when = Date.parse(value);
  if (Number.isFinite(when)) return Math.max(0, when - Date.now());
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
      if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
    }
  }
  return 0;
}

/**
 * One request to one provider. `wait` is how long that provider asks this address to
 * wait before it will answer; `broken` means it failed for a reason a retry will not
 * change, so the next provider should be tried at once.
 */
async function askOnce(provider, system, prompt, temperature) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const key = provider.key || (provider.name === 'pollinations' ? POLLINATIONS_KEY : '');
  if (key) headers.Authorization = `Bearer ${key}`;

  const payload = {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: prompt }
    ],
    temperature
  };
  if (provider.model) payload.model = provider.model;

  let response;
  try {
    response = await fetch(provider.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(CALL_TIMEOUT)
    });
  } catch (error) {
    return { ok: false, name: provider.name, error: error?.name, detail: error?.message };
  }

  if (response.ok) {
    try {
      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      return { ok: true, content: typeof content === 'string' ? content : '' };
    } catch (error) {
      return { ok: false, name: provider.name, status: response.status, error: 'unreadable reply' };
    }
  }

  const body = await response.text().catch(() => '');
  const status = response.status;
  const wait =
    status === 402 || status === 429
      ? waitFromHeader(response.headers.get('retry-after')) || waitFromBody(body) || RATE_WAIT
      : 0;

  return {
    ok: false,
    name: provider.name,
    status,
    detail: `${provider.name} ${status}`,
    body: body.slice(0, 200),
    wait
  };
}

/** The model's reply text, or null when no provider could answer within the budget. */
/** One tiny request per provider, so a failing chain can be seen provider by provider. */
export async function probeProviders() {
  return Promise.all(
    providerList().map(async provider => {
      const started = Date.now();
      const result = await askOnce(provider, 'Reply in one word.', 'Say ready.', 0);
      return {
        provider: provider.name,
        model: provider.model || '(default)',
        status: result.ok ? 'ok' : result.status || result.error || 'failed',
        ms: Date.now() - started
      };
    })
  );
}

export async function askModel(system, prompt, { temperature = 0.8 } = {}) {
  const started = Date.now();
  const failures = [];
  let waitMs = 0;

  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    if (waitMs) {
      if (Date.now() - started + waitMs > TOTAL_BUDGET) break;
      await sleep(waitMs);
      waitMs = 0;
    }

    let shortestWait = 0;
    for (const provider of providerList()) {
      if (Date.now() - started > TOTAL_BUDGET) break;
      const result = await askOnce(provider, system, prompt, temperature);
      if (result.ok) return result.content;

      failures.push(result.detail || `${provider.name} ${result.error || 'failed'}`);
      if (result.wait && (!shortestWait || result.wait < shortestWait)) shortestWait = result.wait;
    }

    if (!shortestWait || shortestWait > RATE_LIMIT_MAX_WAIT) break;
    waitMs = shortestWait;
  }

  note({ error: 'every provider failed', detail: failures.join(', ') || 'no provider answered' });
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
