import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { clearQuizCache } from '../lib/quiz.js';
import { MODEL_PROVIDERS } from '../lib/model.js';

process.env.JWT_SECRET = 'integration-test-secret-that-is-long-enough';
process.env.JWT_EXPIRES_IN = '1h';

const PASSWORD = 'StrongPass123';
// Every provider is answered here, so a fallback never reaches the internet.
const PROVIDER_HOSTS = new Set(MODEL_PROVIDERS.map(provider => new URL(provider.url).host));
const isProvider = input => {
  try {
    return PROVIDER_HOSTS.has(new URL(String(input)).host);
  } catch {
    return false;
  }
};

let mongo;
let server;
let baseUrl;
let studentToken;
let realFetch;
let providerCalls = 0;
const prompts = [];
// Queued replies take precedence over the default one; each is used once.
let queue = [];
let reply = { questions: [] };

/** The reply shape the model endpoint uses: an OpenAI-style chat completion. */
const completion = content =>
  new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });

const replyWith = questions => {
  queue = [];
  reply = { questions };
};

const question = (text, options, answer) => ({ question: text, options, answer });

/** Distinct questions, so a reply can fill a bank without repeating itself. */
const fillers = (from, count) =>
  Array.from({ length: count }, (_, index) => {
    const n = from + index;
    return question(
      `Which detail belongs to this chapter (part ${n})?`,
      [`Right ${n}`, `Wrong ${n}`, `Other ${n}`, `Last ${n}`],
      0
    );
  });

async function call(method, path, { token, body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, body: json };
}

const quizPath = (subject, topic) =>
  `/api/quizzes?subject=${encodeURIComponent(subject)}&topic=${encodeURIComponent(topic)}`;

before(async () => {
  realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (isProvider(input)) {
      providerCalls += 1;
      prompts.push(JSON.parse(init.body).messages.at(-1).content);
      const next = queue.shift();
      if (next) return next();
      return completion(JSON.stringify(reply));
    }
    return realFetch(input, init);
  };

  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('learnhunt_quiz_test'));
  const { default: app } = await import('../index.js');
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const signup = await call('POST', '/api/auth/signup', {
    body: { name: 'Quiz Student', email: 'quiz@example.com', password: PASSWORD }
  });
  assert.equal(signup.status, 201);
  const login = await call('POST', '/api/auth/login', {
    body: { email: 'quiz@example.com', password: PASSWORD }
  });
  studentToken = login.body.token;
}, { timeout: 240000 });

after(async () => {
  globalThis.fetch = realFetch;
  await clearQuizCache();
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('the quiz asks about the watched chapter, not general knowledge', async () => {
  prompts.length = 0;
  replyWith([
    question('Who wrote a letter to God in the chapter?', ['Lencho', 'The postmaster', 'Anne Frank', 'Nelson Mandela'], 0),
    question('What destroyed Lencho’s crop?', ['Hail', 'Flood', 'Locusts', 'Fire'], 0),
    question('How much money did Lencho ask God for?', ['A hundred pesos', 'Ten pesos', 'A thousand pesos', 'Fifty pesos'], 0),
    ...fillers(4, 7)
  ]);

  const { status, body } = await call('GET', quizPath('English', 'A Letter to God'), {
    token: studentToken
  });

  assert.equal(status, 200);
  assert.equal(body.topic, 'A Letter to God');
  assert.equal(body.subject, 'English');
  assert.equal(body.source, MODEL_PROVIDERS[0].source);
  // The chapter, not a subject theme, is what the model was asked about.
  assert.match(prompts[0], /A Letter to God/);
  assert.match(prompts[0], /English/);

  // Always a full quiz, dealt in a random order.
  assert.equal(body.questions.length, 10);
  const byText = text => body.questions.find(item => item.question === text);
  const writer = byText('Who wrote a letter to God in the chapter?');
  const storm = byText('What destroyed Lencho’s crop?');
  assert.ok(writer && storm);
  assert.equal(writer.answers[writer.correctIndex], 'Lencho');
  assert.equal(storm.answers[storm.correctIndex], 'Hail');
  // Four distinct options with the correct one marked, whatever the shuffle did.
  assert.equal(new Set(writer.answers).size, 4);
});

test('a lesson with no syllabus subject is not described as one', async () => {
  replyWith(fillers(0, 10));

  const { status } = await call('GET', quizPath('YouTube lesson', 'Photo Editing'), {
    token: studentToken
  });
  assert.equal(status, 200);
  assert.doesNotMatch(prompts.at(-1), /YouTube lesson/);
  assert.match(prompts.at(-1), /Subject: General/);
});

test('a chapter quiz is cached and another chapter is written separately', async () => {
  const before = providerCalls;
  const first = await call('GET', quizPath('English', 'A Letter to God'), { token: studentToken });
  assert.equal(first.status, 200);
  assert.equal(providerCalls, before, 'the chapter quiz should come from the cache');

  replyWith(fillers(20, 10));
  const other = await call('GET', quizPath('English', 'Dust of Snow'), { token: studentToken });
  assert.equal(other.status, 200);
  assert.equal(providerCalls, before + 1, 'a new chapter needs its own questions');
  assert.match(prompts.at(-1), /Dust of Snow/);
});

test('a short reply is topped up until the quiz has ten questions', async () => {
  replyWith([]);
  queue = [
    () => completion(JSON.stringify({ questions: fillers(40, 4) })),
    () => completion(JSON.stringify({ questions: fillers(100, 6) }))
  ];

  const before = providerCalls;
  const { status, body } = await call('GET', quizPath('Mathematics', 'Real Numbers'), {
    token: studentToken
  });
  assert.equal(status, 200);
  assert.equal(body.questions.length, 10);
  assert.equal(providerCalls, before + 2, 'the missing questions are asked for');
  // Only the shortfall is requested the second time.
  assert.match(prompts.at(-1), /Write 6 different multiple-choice questions/);
});

test('a retake deals a fresh set from the chapter bank', async () => {
  // A chapter bank keeps more questions than one attempt uses.
  replyWith(fillers(200, 12));

  const first = await call('GET', quizPath('Science', 'Heredity and Evolution'), {
    token: studentToken
  });
  assert.equal(first.status, 200);
  assert.equal(first.body.questions.length, 10);
  assert.match(prompts.at(-1), /Write 12 different multiple-choice questions/);
  assert.equal(new Set(first.body.questions.map(q => q.question)).size, 10);

  const before = providerCalls;
  const second = await call('GET', quizPath('Science', 'Heredity and Evolution'), {
    token: studentToken
  });
  assert.equal(second.status, 200);
  assert.equal(second.body.questions.length, 10);
  assert.equal(providerCalls, before, 'a retake must reuse the chapter bank');
  const one = first.body.questions.map(q => q.question).sort().join('|');
  const two = second.body.questions.map(q => q.question).sort().join('|');
  assert.notEqual(one, two, 'a retake should not show the same questions');
  for (const item of second.body.questions) {
    // Shuffled options still point at the one correct answer.
    assert.ok(item.correctIndex >= 0 && item.correctIndex < item.answers.length);
    assert.equal(new Set(item.answers).size, item.answers.length);
  }
});

test('the finished video title helps name the chapter', async () => {
  replyWith(fillers(300, 10));

  const { status } = await call(
    'GET',
    quizPath('English', 'Unit I · First Flight') +
      '&video=' + encodeURIComponent('A Letter to God | Class 10 English | First Flight Chapter 1'),
    { token: studentToken }
  );
  assert.equal(status, 200);
  // The unit heading is not a chapter, so the video's own title names it for the model.
  assert.match(prompts.at(-1), /A Letter to God \| Class 10 English/);
  assert.match(prompts.at(-1), /identify the chapter/);
});

test('questions are rescued from a fenced JSON reply with prose around it', async () => {
  replyWith([]);
  queue = [
    () =>
      completion(
        'Here are the questions you asked for:\n```json\n' +
          JSON.stringify({ questions: fillers(400, 10) }) +
          '\n```\nGood luck with the class!'
      )
  ];

  const { status, body } = await call('GET', quizPath('English', 'A Letter to God (fenced)'), {
    token: studentToken
  });
  assert.equal(status, 200);
  assert.equal(body.questions.length, 10);
});

test('a model that cannot reach ten questions answers 502 and is retried, not stored', async () => {
  replyWith(fillers(500, 3));

  const failed = await call('GET', quizPath('Science', 'Life Processes'), { token: studentToken });
  assert.equal(failed.status, 502);
  assert.match(failed.body.message, /unavailable/i);

  replyWith(fillers(510, 10));
  const retried = await call('GET', quizPath('Science', 'Life Processes'), {
    token: studentToken
  });
  assert.equal(retried.status, 200);
  assert.equal(retried.body.questions.length, 10);
});

test('a rate-limited model is waited out and asked once more', async () => {
  replyWith(fillers(600, 10));
  queue = [
    () =>
      new Response('Free limit reached: 1 reply every 45 seconds per IP. Please wait 1 seconds.', {
        status: 402,
        headers: { 'content-type': 'text/plain' }
      })
  ];

  const before = providerCalls;
  const { status, body } = await call('GET', quizPath('Social Science', 'The French Revolution'), {
    token: studentToken
  });
  assert.equal(status, 200);
  assert.equal(body.questions.length, 10);
  assert.equal(providerCalls, before + 2, 'the throttled request should be retried once');
});

test('a broken model answers 502 rather than unrelated questions', async () => {
  replyWith([]);
  queue = [
    () => new Response('boom', { status: 500 }),
    () => new Response('boom', { status: 500 }),
    () => new Response('boom', { status: 500 })
  ];

  const { status, body } = await call('GET', quizPath('Physics', 'Optics'), {
    token: studentToken
  });
  assert.equal(status, 502);
  assert.match(body.message, /unavailable/i);
});

test('opening a lesson starts its chapter before the quiz is opened', async () => {
  replyWith(fillers(700, 12));
  const video = 'Fire and Ice | Class 10 English | First Flight Chapter 2';

  const before = providerCalls;
  const warm = await call('POST', '/api/quizzes/warm', {
    token: studentToken,
    body: { subject: 'English', topic: 'Fire and Ice', video }
  });
  assert.equal(warm.status, 202);

  // The quiz opened afterwards joins that warm-up instead of asking the model again.
  const { status, body } = await call(
    'GET',
    quizPath('English', 'Fire and Ice') + '&video=' + encodeURIComponent(video),
    { token: studentToken }
  );
  assert.equal(status, 200);
  assert.equal(body.questions.length, 10);
  assert.equal(providerCalls, before + 1, 'opening the lesson already wrote the quiz');
  assert.match(prompts.at(-1), /Fire and Ice/);
});

test('a warm-up needs a token and a chapter', async () => {
  assert.equal(
    (await call('POST', '/api/quizzes/warm', { body: { topic: 'Fire and Ice' } })).status,
    401
  );
  assert.equal(
    (await call('POST', '/api/quizzes/warm', { token: studentToken, body: { topic: ' ' } })).status,
    400
  );
});

test('a quiz needs a token and the watched chapter', async () => {
  assert.equal((await call('GET', quizPath('Physics', 'Optics'))).status, 401);
  assert.equal((await call('GET', '/api/quizzes?subject=Physics', { token: studentToken })).status, 400);
  assert.equal(
    (await call('GET', '/api/quizzes?subject=Physics&topic=%20', { token: studentToken })).status,
    400
  );
});
