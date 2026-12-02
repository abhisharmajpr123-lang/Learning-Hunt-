import test from 'node:test';
import assert from 'node:assert/strict';
import { askModel, MODEL_PROVIDERS } from '../lib/model.js';

// Only the providers stubbed below are ever asked, so nothing here reaches the internet.
const [first, second] = MODEL_PROVIDERS;
const hostOf = provider => new URL(provider.url).host;

const completion = content =>
  new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });

const failure = status => () => new Response('boom', { status });

/** Replace fetch with the reply given for each provider host, and record the calls. */
function stubFetch(replies) {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async input => {
    const host = (() => {
      try {
        return new URL(String(input)).host;
      } catch {
        return String(input);
      }
    })();
    calls.push(MODEL_PROVIDERS.find(provider => hostOf(provider) === host)?.name || host);
    const reply = replies[host];
    if (!reply) throw new Error(`unexpected request to ${input}`);
    return reply();
  };
  return {
    calls,
    restore: () => {
      globalThis.fetch = realFetch;
    }
  };
}

test('a provider that is out of free replies hands the chapter to the next one', async () => {
  const stub = stubFetch({
    [hostOf(first)]: () =>
      new Response(
        'Free limit reached: 100 replies a day per IP. It resets at 00:00 UTC, in 4 hours.',
        { status: 402, headers: { 'content-type': 'text/plain' } }
      ),
    [hostOf(second)]: () => completion('{"assignment":{"title":"Motion in a Straight Line"}}')
  });

  try {
    const reply = await askModel('Reply with JSON only.', 'Write the chapter assignment.');
    assert.equal(reply.text, '{"assignment":{"title":"Motion in a Straight Line"}}');
    // The chapter is credited to the provider that actually wrote it.
    assert.equal(reply.source, second.source);
    assert.deepEqual(stub.calls, [first.name, second.name], 'the used-up provider is not retried');
  } finally {
    stub.restore();
  }
});

test('every provider failing returns null rather than content', async () => {
  const replies = Object.fromEntries(
    MODEL_PROVIDERS.map(provider => [hostOf(provider), failure(500)])
  );
  const stub = stubFetch(replies);

  try {
    assert.equal(await askModel('Reply with JSON only.', 'Write the chapter assignment.'), null);
    assert.equal(stub.calls.length, MODEL_PROVIDERS.length, 'each provider was tried once');
  } finally {
    stub.restore();
  }
});

test('a short named wait is honoured once before giving up', async () => {
  let firstCalls = 0;
  const replies = Object.fromEntries(
    MODEL_PROVIDERS.map(provider => [hostOf(provider), failure(500)])
  );
  replies[hostOf(first)] = () => {
    firstCalls += 1;
    return firstCalls === 1
      ? new Response('Please wait 1 seconds.', { status: 402 })
      : completion('{"questions":[]}');
  };
  const stub = stubFetch(replies);

  try {
    const reply = await askModel('Reply with JSON only.', 'Write the chapter quiz.');
    assert.equal(reply.text, '{"questions":[]}');
    assert.equal(firstCalls, 2);
  } finally {
    stub.restore();
  }
});
