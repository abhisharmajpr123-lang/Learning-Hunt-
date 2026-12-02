// One client for the keyless text models behind both the chapter quizzes and the
// chapter assignments. There is no single provider that can be relied on: each free
// tier has its own per-IP quota, so a chapter is written by whichever provider answers
// first and the next one takes over when one is used up.
const OVH_URL = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions';

/**
 * The providers to try, in order, and what a chapter written by each one is credited
 * to. OVH counts its free lane per model, so each of its models is its own entry.
 */
export const MODEL_PROVIDERS = [
  {
    name: 'kilo',
    url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions',
    model: 'kilo-auto/free',
    source: 'https://kilo.ai/'
  },
  {
    name: 'pollinations',
    url: 'https://text.pollinations.ai/openai',
    model: 'openai',
    source: 'https://pollinations.ai/'
  },
  { name: 'ovh', url: OVH_URL, model: 'gpt-oss-120b', source: 'https://www.ovhcloud.com/' },
  {
    name: 'apiaifree',
    url: 'https://api.apiaifree.com/v1/chat/completions',
    model: 'free-ai',
    source: 'https://apiaifree.com/'
  },
  {
    name: 'blockrun',
    url: 'https://blockrun.ai/api/v1/chat/completions',
    model: 'nvidia/gpt-oss-120b',
    source: 'https://blockrun.ai/'
  },
  {
    name: 'ovh',
    url: OVH_URL,
    model: 'Meta-Llama-3_3-70B-Instruct',
    source: 'https://www.ovhcloud.com/'
  },
  { name: 'ovh', url: OVH_URL, model: 'gpt-oss-20b', source: 'https://www.ovhcloud.com/' }
];

// One reply is worth waiting a minute for; a whole chapter must not take longer.
const CALL_TIMEOUT = 30000;
const TOTAL_BUDGET = 80000;
// Waiting only makes sense when the provider names a short wait for this address.
const RATE_LIMIT_MAX_WAIT = 20000;
const RATE_WAIT = 45000;
const MAX_PASSES = 2;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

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
 * wait before it will answer; without one it failed for a reason a retry will not
 * change, so the next provider is asked at once.
 */
async function askOnce(provider, system, prompt, temperature) {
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
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(CALL_TIMEOUT)
    });
  } catch (error) {
    return { ok: false, name: provider.name, reason: `${provider.name} ${error?.name || 'failed'}` };
  }

  if (response.ok) {
    try {
      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content;
      return { ok: true, text: typeof text === 'string' ? text : '' };
    } catch {
      return { ok: false, name: provider.name, reason: `${provider.name} unreadable reply` };
    }
  }

  const body = await response.text().catch(() => '');
  const wait =
    response.status === 402 || response.status === 429
      ? waitFromHeader(response.headers.get('retry-after')) || waitFromBody(body) || RATE_WAIT
      : 0;

  return { ok: false, name: provider.name, reason: `${provider.name} ${response.status}`, wait };
}

/**
 * The model's reply and the provider that wrote it, or null when none could answer
 * within the budget.
 */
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
    for (const provider of MODEL_PROVIDERS) {
      if (Date.now() - started > TOTAL_BUDGET) break;
      const result = await askOnce(provider, system, prompt, temperature);
      if (result.ok) return { text: result.text, source: provider.source };

      failures.push(result.reason);
      if (result.wait && (!shortestWait || result.wait < shortestWait)) shortestWait = result.wait;
    }

    if (!shortestWait || shortestWait > RATE_LIMIT_MAX_WAIT) break;
    waitMs = shortestWait;
  }

  console.error('[model] no provider answered:', failures.join(', ') || 'none tried');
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
