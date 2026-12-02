import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { clearAssignmentCache } from '../lib/assignments.js';
import { MODEL_PROVIDERS } from '../lib/model.js';
import Submission from '../models/Submission.js';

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
const VIDEO = "Newton's Laws of Motion — Class 9 Physics";

let mongo;
let server;
let baseUrl;
let studentToken;
let otherToken;
let realFetch;
let providerCalls = 0;
const prompts = [];
// Queued replies take precedence over the defaults; each is used once.
let queue = [];

const completion = content =>
  new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });

const BRIEF = {
  title: 'Assignment 1 · Laws of Motion',
  reading:
    'Newton’s laws of motion describe how a body moves when forces act on it. The first law says a body keeps its state of rest or uniform motion unless an outside force acts. The second law says force equals mass times acceleration. The third law says every action has an equal and opposite reaction, which is why a rocket pushes gas down and moves up.',
  task: 'Explain Newton’s three laws of motion in your own words and give one everyday example of each.'
};

let briefReply = BRIEF;
let markReply = {
  marks: 8,
  feedback: 'You explained the second law clearly. Add an everyday example of the third law.'
};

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

const assignmentPath = (subject, topic, video = VIDEO) =>
  `/api/assignments?subject=${encodeURIComponent(subject)}&topic=${encodeURIComponent(
    topic
  )}&video=${encodeURIComponent(video)}`;

/** Distinct questions, so a reply can fill a whole quiz. */
const questions = count =>
  Array.from({ length: count }, (_, index) => ({
    question: `Which detail belongs to the chapter (part ${index + 1})?`,
    options: [`Right ${index + 1}`, `Wrong ${index + 1}`, `Other ${index + 1}`, `Last ${index + 1}`],
    answer: 0
  }));

const submitBody = overrides => ({
  subject: 'Physics',
  topic: 'Laws of Motion',
  lessonTitle: VIDEO,
  answer: 'The first law says a body keeps moving unless a force acts on it, and the third law pairs every action with an equal and opposite reaction, like a rocket pushing gas down.',
  ...overrides
});

before(async () => {
  realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (isProvider(input)) {
      providerCalls += 1;
      const prompt = JSON.parse(init.body).messages.at(-1).content;
      prompts.push(prompt);
      const next = queue.shift();
      if (next) return next();
      // The marking prompt is the one that asks for a mark out of ten.
      if (prompt.includes('out of 10')) return completion(JSON.stringify(markReply));
      return completion(JSON.stringify(briefReply));
    }
    return realFetch(input, init);
  };

  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('learnhunt_assignment_test'));
  const { default: app } = await import('../index.js');
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  for (const [email, assign] of [
    ['assignments@example.com', token => (studentToken = token)],
    ['other-assignments@example.com', token => (otherToken = token)]
  ]) {
    const signup = await call('POST', '/api/auth/signup', {
      body: { name: 'Assignment Student', email, password: PASSWORD }
    });
    assert.equal(signup.status, 201);
    const login = await call('POST', '/api/auth/login', {
      body: { email, password: PASSWORD }
    });
    assign(login.body.token);
  }
}, { timeout: 240000 });

after(async () => {
  globalThis.fetch = realFetch;
  clearAssignmentCache();
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('the assignment is written for the watched chapter and subject', async () => {
  prompts.length = 0;
  const { status, body } = await call('GET', assignmentPath('Physics', 'Laws of Motion'), {
    token: studentToken
  });

  assert.equal(status, 200);
  assert.equal(body.subject, 'Physics');
  assert.equal(body.topic, 'Laws of Motion');
  assert.equal(body.lessonTitle, VIDEO);
  assert.equal(body.title, BRIEF.title);
  assert.equal(body.reading, BRIEF.reading);
  assert.equal(body.task, BRIEF.task);
  assert.equal(body.source, MODEL_PROVIDERS[0].source);

  // The chapter, its subject and the finished video all reach the model.
  assert.match(prompts[0], /Chapter: Laws of Motion/);
  assert.match(prompts[0], /Subject: Physics/);
  assert.match(prompts[0], /Class 9 Physics/);
});

test('a second request for the same video is served from the cache', async () => {
  const before = providerCalls;
  const { status, body } = await call('GET', assignmentPath('physics', 'laws of motion'), {
    token: studentToken
  });

  assert.equal(status, 200);
  assert.equal(body.title, BRIEF.title);
  assert.equal(providerCalls, before);
});

test('the quiz and the assignment come from one model reply', async () => {
  const before = providerCalls;
  queue = [
    () =>
      completion(
        JSON.stringify({
          questions: questions(12),
          assignment: { title: 'Combined chapter work', reading: BRIEF.reading, task: BRIEF.task }
        })
      )
  ];

  const quiz = await call(
    'GET',
    '/api/quizzes?subject=English&topic=' +
      encodeURIComponent('Combined Chapter') +
      '&video=' +
      encodeURIComponent('Combined video'),
    { token: studentToken }
  );
  assert.equal(quiz.status, 200);
  assert.equal(quiz.body.questions.length, 10);

  const brief = await call(
    'GET',
    assignmentPath('English', 'Combined Chapter', 'Combined video'),
    { token: studentToken }
  );
  assert.equal(brief.status, 200);
  assert.equal(brief.body.title, 'Combined chapter work');
  assert.equal(providerCalls, before + 1, 'the assignment must not need a second reply');
});

test('another chapter is written separately', async () => {
  const before = providerCalls;
  const { status } = await call('GET', assignmentPath('Physics', 'Work and Energy', 'Work and Energy video'), {
    token: studentToken
  });

  assert.equal(status, 200);
  assert.equal(providerCalls, before + 1);
  assert.match(prompts.at(-1), /Chapter: Work and Energy/);
});

test('a brief without a reading answers 502 and is retried, not stored', async () => {
  queue = [() => completion('Sorry, no assignment today.')];

  const failed = await call('GET', assignmentPath('Science', 'Life Processes', 'Life video'), {
    token: studentToken
  });
  assert.equal(failed.status, 502);
  assert.match(failed.body.message, /could not be loaded/i);

  const retried = await call('GET', assignmentPath('Science', 'Life Processes', 'Life video'), {
    token: studentToken
  });
  assert.equal(retried.status, 200);
  assert.equal(retried.body.title, BRIEF.title);
});

test('submitting an answer returns its marks and keeps them for the chapter', async () => {
  const { status, body } = await call('POST', '/api/assignments/submit', {
    token: studentToken,
    body: submitBody()
  });

  assert.equal(status, 201);
  assert.equal(body.submission.marks, 8);
  assert.equal(body.submission.outOf, 10);
  assert.match(body.submission.feedback, /second law/);
  assert.ok(body.submission.id);

  // The marks are found again when the brief is reopened.
  const again = await call(
    'GET',
    `/api/assignments/submission?topic=${encodeURIComponent('Laws of Motion')}`,
    { token: studentToken }
  );
  assert.equal(again.status, 200);
  assert.equal(again.body.submission.marks, 8);

  const stored = await Submission.findById(body.submission.id).lean();
  assert.equal(stored.marks, 8);
  assert.match(stored.answer, /first law says a body keeps moving/);
});

test('another student does not see those marks', async () => {
  const { status, body } = await call(
    'GET',
    `/api/assignments/submission?topic=${encodeURIComponent('Laws of Motion')}`,
    { token: otherToken }
  );
  assert.equal(status, 200);
  assert.equal(body.submission, null);
});

test('an answer too short to mark is rejected before the model is called', async () => {
  const before = providerCalls;
  const { status, body } = await call('POST', '/api/assignments/submit', {
    token: studentToken,
    body: submitBody({ answer: 'Too short.' })
  });

  assert.equal(status, 400);
  assert.match(body.message, /at least a sentence/i);
  assert.equal(providerCalls, before);
});

test('a marking failure answers 502 instead of inventing marks', async () => {
  queue = [() => completion('I cannot mark this right now.')];

  const { status, body } = await call('POST', '/api/assignments/submit', {
    token: studentToken,
    body: submitBody({ topic: 'Work and Energy', lessonTitle: 'Work and Energy video' })
  });
  assert.equal(status, 502);
  assert.match(body.message, /could not be marked/i);
});

test('assignments need a token, a topic and an answer', async () => {
  assert.equal((await call('GET', assignmentPath('Physics', 'Optics'))).status, 401);
  assert.equal((await call('GET', '/api/assignments', { token: studentToken })).status, 400);
  assert.equal(
    (await call('GET', '/api/assignments?topic=%20', { token: studentToken })).status,
    400
  );
  assert.equal(
    (await call('POST', '/api/assignments/submit', { body: submitBody() })).status,
    401
  );
  assert.equal(
    (await call('POST', '/api/assignments/submit', { token: studentToken, body: { answer: 'x' } }))
      .status,
    400
  );
});
