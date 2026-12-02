// Deterministic grading for an assessment paper. Every mark here is calculated from
// the teacher's answer key and the stored answers; nothing is trusted from the client.

export function shuffle(list, random = Math.random) {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

const sameSet = (a, b) =>
  a.length === b.length && [...a].sort((x, y) => x - y).every((value, index) => value === [...b].sort((x, y) => x - y)[index]);

/**
 * Build the paper handed to a student: options removed of correctness, question order
 * shuffled when asked. The answer key stays on the server.
 */
export function buildPaper(questions, { shuffleQuestions = true } = {}) {
  const ordered = shuffleQuestions ? shuffle(questions) : questions;
  return ordered.map(question => {
    const optionOrder = question.type === 'truefalse' ? [0, 1] : question.options.map((_, index) => index);
    const order = question.type === 'short' ? optionOrder : shuffle(optionOrder);
    return {
      _id: String(question._id),
      prompt: question.prompt,
      type: question.type,
      marks: question.marks,
      negativeMarks: question.negativeMarks || 0,
      explanation: '',
      options: order.map(index => ({ text: question.options[index], sourceIndex: index }))
    };
  });
}

function isCorrect(question, selected) {
  if (question.type === 'single' || question.type === 'truefalse') {
    return selected.length === 1 && selected[0] === question.correct[0];
  }
  if (question.type === 'multiple') {
    return selected.length > 0 && sameSet(selected, question.correct);
  }
  return null;
}

/**
 * Grade one paper. `paper` holds the questions handed out and their option order,
 * `submitted` maps question id to { selected, text }.
 *
 * Returns per-question marks plus whether any question still needs a teacher:
 * a short answer, or an answer to a question the student never saw.
 */
export function gradePaper(paper, questions, submitted = []) {
  const byId = new Map(questions.map(question => [String(question.id), question]));
  const answers = paper.map(item => {
    const source = byId.get(item._id);
    const given = submitted.find(answer => String(answer.question) === item._id) || {};
    const selected = Array.isArray(given.selected)
      ? [...new Set(given.selected.map(Number).filter(index => Number.isInteger(index) && index >= 0 && index < item.options.length))]
      : [];
    const text = typeof given.text === 'string' ? given.text.slice(0, 20000) : '';

    if (!source) {
      return { question: item._id, selected, text, awarded: 0, correct: null };
    }

    if (source.type === 'short') {
      const needsReview = text.trim().length > 0;
      return { question: item._id, selected: [], text, awarded: null, correct: null, needsReview };
    }

    // The paper shuffled options, so indices map back through the presented order.
    const mapped = selected.map(index => item.options[index]?.sourceIndex).filter(Number.isInteger);
    const correct = isCorrect(source, mapped);
    const awarded = correct ? source.marks : -(source.negativeMarks || 0);
    return { question: item._id, selected, text: '', awarded, correct };
  });

  const objective = answers.filter(answer => answer.correct !== null);
  const autoMarks = objective.reduce((sum, answer) => sum + (answer.awarded || 0), 0);
  const needsReview = answers.some(answer => answer.awarded === null && answer.needsReview);

  return { answers, autoMarks: Math.round(autoMarks * 100) / 100, needsReview };
}
