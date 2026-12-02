// Marks a student's written assignment answer against the chapter it was set on.
import { askModel, parseJson } from './model.js';

const SYSTEM = 'You are a strict but fair CBSE teacher marking homework. Reply with JSON only.';
export const MARKS_OUT_OF = 10;

const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();

/**
 * { marks, outOf, feedback } for an answer, or null when the model could not mark it.
 */
export async function markAnswer(assignment, answer) {
  const prompt = [
    `Subject: ${assignment.subject || 'General'}`,
    `Chapter: ${assignment.topic}`,
    `Assignment: ${assignment.title}`,
    `Task the student was set: ${assignment.task}`,
    `Reading the task is based on: ${assignment.reading}`,
    `The student's answer: """${answer}"""`,
    `Give the answer a mark out of ${MARKS_OUT_OF}: 0 for blank or off-topic work, 5 for a partial or partly wrong answer, 8 for a correct answer, 10 for a complete and accurate one.`,
    'Write two sentences of feedback: one thing the answer gets right and one thing to improve.',
    'Reply with JSON only, in exactly this shape:',
    '{"marks":8,"feedback":"..."}'
  ].join('\n');

  const reply = await askModel(SYSTEM, prompt, { temperature: 0.2 });
  const data = parseJson(reply?.text);
  const marks = Number(data?.marks);
  if (!Number.isFinite(marks)) return null;

  return {
    marks: Math.min(MARKS_OUT_OF, Math.max(0, Math.round(marks))),
    outOf: MARKS_OUT_OF,
    feedback: clean(data?.feedback).slice(0, 600)
  };
}
