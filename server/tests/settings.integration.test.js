import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'integration-test-secret-that-is-long-enough';
process.env.JWT_EXPIRES_IN = '1h';

const PASSWORD = 'StrongPass123';
const SUBJECT = '6b088185e7fa72ef842e06e7';

let mongo;
let server;
let baseUrl;
let token;
let otherToken;

async function call(method, path, { token: authToken, body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (authToken) headers.authorization = `Bearer ${authToken}`;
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

async function signupAndLogin(name, email) {
  const signup = await call('POST', '/api/auth/signup', { body: { name, email, password: PASSWORD } });
  assert.equal(signup.status, 201);
  const login = await call('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(login.status, 200);
  return login.body.token;
}

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('learnhunt_settings_test'));
  const { default: app } = await import('../index.js');
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  token = await signupAndLogin('Settings Student', 'settings@example.com');
  otherToken = await signupAndLogin('Other Student', 'other-settings@example.com');
}, { timeout: 240000 });

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('PATCH /api/auth/me changes the name and email shown across the portal', async () => {
  const update = await call('PATCH', '/api/auth/me', {
    token,
    body: { name: 'Renamed Student', email: 'renamed@example.com' }
  });
  assert.equal(update.status, 200);
  assert.equal(update.body.user.name, 'Renamed Student');
  assert.equal(update.body.user.email, 'renamed@example.com');
  assert.equal(update.body.user.password, undefined);

  const me = await call('GET', '/api/auth/me', { token });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.name, 'Renamed Student');
  assert.equal(me.body.user.email, 'renamed@example.com');

  const duplicate = await call('PATCH', '/api/auth/me', {
    token,
    body: { name: 'Renamed Student', email: 'other-settings@example.com' }
  });
  assert.equal(duplicate.status, 409);

  const invalid = await call('PATCH', '/api/auth/me', {
    token,
    body: { name: 'A', email: 'not-an-email' }
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.errors.length, 2);

  const anonymous = await call('PATCH', '/api/auth/me', {
    body: { name: 'Nobody', email: 'nobody@example.com' }
  });
  assert.equal(anonymous.status, 401);
});

test('PATCH /api/auth/password needs the current password and stores only a hash', async () => {
  const wrongCurrent = await call('PATCH', '/api/auth/password', {
    token,
    body: { currentPassword: 'WrongPass123', newPassword: 'AnotherPass123' }
  });
  assert.equal(wrongCurrent.status, 400);
  assert.equal(wrongCurrent.body.message, 'Your current password is incorrect.');

  const weak = await call('PATCH', '/api/auth/password', {
    token,
    body: { currentPassword: PASSWORD, newPassword: 'short' }
  });
  assert.equal(weak.status, 400);
  assert.ok(weak.body.errors.some(line => line.includes('at least 8 characters')));

  const same = await call('PATCH', '/api/auth/password', {
    token,
    body: { currentPassword: PASSWORD, newPassword: PASSWORD }
  });
  assert.equal(same.status, 400);

  const changed = await call('PATCH', '/api/auth/password', {
    token,
    body: { currentPassword: PASSWORD, newPassword: 'NewStrongPass123' }
  });
  assert.equal(changed.status, 200);

  const stored = await mongoose.connection
    .collection('users')
    .findOne({ email: 'renamed@example.com' });
  assert.ok(stored.password.startsWith('$2'));
  assert.notEqual(stored.password, 'NewStrongPass123');

  const oldPassword = await call('POST', '/api/auth/login', {
    body: { email: 'renamed@example.com', password: PASSWORD }
  });
  assert.equal(oldPassword.status, 401);

  const newPassword = await call('POST', '/api/auth/login', {
    body: { email: 'renamed@example.com', password: 'NewStrongPass123' }
  });
  assert.equal(newPassword.status, 200);
});

test('DELETE /api/study clears only the signed-in account learning data', async () => {
  const seeded = await call('PUT', '/api/study', {
    token,
    body: {
      selected: [SUBJECT],
      classes: {},
      progress: {
        activities: [
          {
            id: 1,
            type: 'quiz',
            title: 'Algebra quiz',
            subject: 'Mathematics',
            detail: '8 of 10 correct',
            score: 80,
            date: 'Today',
            createdAt: 1764000000000
          }
        ],
        rewards: {
          xp: 120,
          streak: 4,
          lastActive: '2026-12-01',
          daily: { date: '2026-12-01', video: 1, quiz: 1, assignment: 0, test: 0, total: 2 }
        }
      }
    }
  });
  assert.equal(seeded.status, 200);

  const other = await call('PUT', '/api/study', {
    token: otherToken,
    body: { selected: [SUBJECT] }
  });
  assert.equal(other.status, 200);

  const reset = await call('DELETE', '/api/study', { token });
  assert.equal(reset.status, 200);
  assert.deepEqual(reset.body.study.selected, []);
  assert.deepEqual(reset.body.study.classes, {});
  assert.deepEqual(reset.body.study.activities, []);
  assert.equal(reset.body.study.rewards.xp, 0);
  assert.equal(reset.body.study.rewards.streak, 0);
  assert.equal(reset.body.study.rewards.daily.date, null);

  const after = await call('GET', '/api/study', { token });
  assert.equal(after.status, 200);
  assert.deepEqual(after.body.study.selected, []);
  assert.equal(after.body.study.rewards.xp, 0);

  // The other account's study was never touched.
  const untouched = await call('GET', '/api/study', { token: otherToken });
  assert.equal(untouched.status, 200);
  assert.deepEqual(untouched.body.study.selected, [SUBJECT]);

  const anonymous = await call('DELETE', '/api/study', {});
  assert.equal(anonymous.status, 401);
});
