import {notApplicable, readDoc, sectionBody} from './lib/work.mjs';

const SECTION = 'Clarifications';
const WORDS = ['clear', 'asked', 'assumed'];
const ONE_OF_WORDS = 'clear, asked or assumed';
const NOTHING_ASKED = 'Nothing needed asking.';
const BULLET = /^\s*[-*+]\s+/;
const QUESTION = /^Q\b\s*(?:\([^)]*\))?\s*:?\s*(.*)$/;
const ANSWER = /(?:→|->)?\s*Answer:\s*(\S.*)?$/;

const plain = text => text.replace(/\*\*|__|`/g, '').trim();

function wordFor(lines, category) {
  const start = `${category.toLowerCase()}:`;
  const line = lines.find(found => found.toLowerCase().startsWith(start));
  if (line === undefined) return null;
  return (
    /^[A-Za-z]+/.exec(line.slice(start.length).trim())?.[0].toLowerCase() ??
    null
  );
}

function questionsIn(lines) {
  return lines.flatMap(line => {
    const question = QUESTION.exec(line);
    if (question === null) return [];
    const answer = ANSWER.exec(question[1]);
    return [
      {
        text: (answer === null
          ? question[1]
          : question[1].slice(0, answer.index)
        ).trim(),
        answered: answer !== null && answer[1] !== undefined,
      },
    ];
  });
}

export default (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
  const categories = gate.options?.categories;
  if (
    !Array.isArray(categories) ||
    categories.length === 0 ||
    categories.some(name => typeof name !== 'string' || name.trim() === '')
  ) {
    return {
      pass: false,
      message: `This gate's "categories" option is ${JSON.stringify(categories)}, which is not a list of names. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const doc = readDoc(context, gate, 'spec');
  if (!doc.ok) return {pass: false, message: doc.message};
  const body = sectionBody(doc.text, SECTION);
  if (body === null) {
    return {
      pass: false,
      message: `${doc.rel} has no clarification record: add a "## ${SECTION}" section.`,
    };
  }

  const text = body.split(/\r?\n/).map(plain);
  const lines = text.map(line => line.replace(BULLET, ''));
  const questions = questionsIn(lines);
  const problems = [
    ...categories
      .filter(name => !WORDS.includes(wordFor(lines, name)))
      .map(name => `say for "${name}" whether it is ${ONE_OF_WORDS}`),
    ...questions
      .filter(question => !question.answered)
      .map(question => `answer the question "${question.text}"`),
    ...(questions.length === 0 &&
    !body.toLowerCase().includes(NOTHING_ASKED.toLowerCase())
      ? [`it asks no question, so write "${NOTHING_ASKED}"`]
      : []),
  ];
  return problems.length === 0
    ? {
        pass: true,
        message: `${doc.rel} has its clarification record: ${categories.length} categories, ${questions.length} question(s).`,
      }
    : {
        pass: false,
        message: `${doc.rel} has a clarification record that is not finished: ${problems.join('; ')}.`,
        evidence: {problems},
      };
};
