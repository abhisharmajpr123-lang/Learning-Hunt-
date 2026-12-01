import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongo;
let Enrollment;
let ensureEnrollmentIndexes;

before(async () => {
  mongo = await MongoMemoryServer.create();
  // The migration is what creates the indexes in this test, so model auto-indexing stays off.
  mongoose.set('autoIndex', false);
  await mongoose.connect(mongo.getUri('learnhunt_indexes_test'));

  // Reproduce the Day 10 database: the unique index shipped without a partial filter.
  await mongoose.connection.db
    .collection('enrollments')
    .createIndex({ student: 1, course: 1 }, { unique: true, name: 'student_1_course_1' });

  ({ default: Enrollment } = await import('../models/Enrollment.js'));
  ({ ensureEnrollmentIndexes } = await import('../db/indexes.js'));
}, { timeout: 240000 });

after(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('the migration replaces the legacy unique course index', async () => {
  const dropped = await ensureEnrollmentIndexes();
  assert.deepEqual(dropped, ['student_1_course_1']);

  const indexes = await Enrollment.collection.indexes();
  const courseIndex = indexes.find(index => index.name === 'student_1_course_1');
  assert.ok(courseIndex?.unique, 'the course index still exists');
  assert.ok(
    courseIndex.partialFilterExpression?.course,
    'the course index only covers rows that have a course'
  );

  const student = new mongoose.Types.ObjectId();
  const course = new mongoose.Types.ObjectId();
  await Enrollment.create({ student, course });
  await assert.rejects(
    Enrollment.create({ student, course }),
    error => error.code === 11000,
    'the same course still cannot be enrolled twice'
  );
  await Enrollment.deleteMany({ student });
});

test('running the migration again changes nothing', async () => {
  const dropped = await ensureEnrollmentIndexes();
  assert.deepEqual(dropped, []);
});
