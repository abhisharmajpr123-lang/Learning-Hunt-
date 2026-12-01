import Enrollment from '../models/Enrollment.js';

const isCoursePair = key =>
  Object.keys(key).length === 2 && key.student === 1 && key.course === 1;

/**
 * Day 10 shipped a unique index on { student, course } with no partial filter, and
 * restored databases can still carry it under the same name. Mongoose cannot create
 * the schema's partial index beside it, so drop the legacy variant first and let
 * Mongoose create the one the schema declares. Safe to run on every boot.
 */
export async function ensureEnrollmentIndexes() {
  const collection = Enrollment.collection;

  let indexes = [];
  try {
    indexes = await collection.indexes();
  } catch (error) {
    // A brand-new database has no collection to list yet.
    if (error?.codeName !== 'NamespaceNotFound') throw error;
  }

  const dropped = [];
  for (const index of indexes) {
    if (index.name === '_id_' || index.partialFilterExpression) continue;
    if (isCoursePair(index.key)) {
      await collection.dropIndex(index.name);
      dropped.push(index.name);
    }
  }

  await Enrollment.createIndexes();
  return dropped;
}
