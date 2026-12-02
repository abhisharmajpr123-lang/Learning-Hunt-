import test from 'node:test';
import assert from 'node:assert/strict';

// Only these two providers are exercised, so nothing here reaches the internet.
process.env.MODEL_PROVIDERS = 'pollinations,ovh';

const { askModel, modelFailure } = await import('../lib/model.js');

const POLLINATIONS = 'text.pollinations.ai';
const OVH = 'oai.endpoints.kepler.ai.cloud.ovh.net';

const completion = content =>
  new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });

/** Replace fetch with the given per-host replies and count the calls. */
function stubFetch(replies) {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const host = url.includes(POLLINATIONS) ? 'pollinations' : url.includes(OVH) ? 'ovh' : null;
    calls.push(host || url);
    const reply = host ? replies[host] : null;
    if (!reply) throw new Error(`unexpected request to ${url}`);
    return reply();
  };
  return { calls, restore: () => { globalThis.fetch = realFetch; } };
}

test('a provider that is out of free replies hands the chapter to the next one', async () => {
  const stub = stubFetch({
    pollinations: () =>
      new Response(
        'Free limit reached: 100 replies a day per IP. It resets at 00:00 UTC, in 4 hours.',
        { status: 402, headers: { 'content-type': 'text/plain' } }
      ),
    ovh: () => completion('{"assignment":{"title":"Motion in a Straight Line"}}')
  });

  try {
    const reply = await askModel('Reply with JSON only.', 'Write the chapter assignment.');
    assert.equal(reply, '{"assignment":{"title":"Motion in a Straight Line"}}');
    assert.deepEqual(stub.calls, ['pollinations', 'ovh'], 'the used-up provider is not retried');
  } finally {
    stub.restore();
  }
});

test('every provider failing returns null and says which ones failed', async () => {
  const stub = stubFetch({
    pollinations: () => new Response('boom', { status: 500 }),
    ovh: () => new Response('too large', { status: 413 })
  });

  try {
    const reply = await askModel('Reply with JSON only.', 'Write the chapter assignment.');
    assert.equal(reply, null);
    assert.match(modelFailure(), /pollinations 500/);
    assert.match(modelFailure(), /ovh 413/);
  } finally {
    stub.restore();
  }
});

test('a short named wait is honoured once before giving up', async () => {
  let pollinationsCalls = 0;
  const stub = stubFetch({
    pollinations: () => {
      pollinationsCalls += 1;
      return pollinationsCalls === 1
        ? new Response('Please wait 1 seconds.', { status: 402 })
        : completion('{"questions":[]}');
    },
    ovh: () => new Response('boom', { status: 500 })
  });

  try {
    const reply = await askModel('Reply with JSON only.', 'Write the chapter quiz.');
    assert.equal(reply, '{"questions":[]}');
    assert.equal(pollinationsCalls, 2);
  } finally {
    stub.restore();
  }
});
