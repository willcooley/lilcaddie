import {
  idsIn,
  notApplicable,
  readDoc,
  sectionBody,
  withoutCode,
} from './lib/work.mjs';

const DEFAULT_MAX = 200;
const KIND = /^[A-Za-z][A-Za-z0-9]*$/;
const ANSWER = /(?<![A-Za-z0-9])(not[\s-]+met|met)(?![A-Za-z0-9])/i;
const ID = /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]*)-\d+(?![A-Za-z0-9])/g;
const LEADING_MARKS = /^[\s*_>#-]+/;

function limit(value) {
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX;
}

const text = (value, fallback) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;

function firstId(line, kind) {
  for (const match of line.matchAll(ID)) {
    if (match[1] === kind) return {id: match[0], index: match.index};
  }
  return null;
}

function answersIn(section, kind) {
  const answers = new Map();
  for (const line of section.split(/\r?\n/)) {
    const found = firstId(line, kind);
    if (found === null) continue;
    const {id} = found;
    const answer = ANSWER.exec(line.slice(found.index + id.length));
    const said =
      answer === null ? null : /^not/i.test(answer[1]) ? 'not met' : 'met';
    const before = answers.get(id) ?? null;
    if (before === 'not met' || said === null) {
      if (!answers.has(id)) answers.set(id, null);
      continue;
    }
    answers.set(id, said);
  }
  return answers;
}

function skipped(body, words) {
  const opening = body.replace(LEADING_MARKS, '').toLowerCase();
  const lead = words.toLowerCase();
  return (
    opening.startsWith(lead) && !/[A-Za-z0-9]/.test(opening[lead.length] ?? '')
  );
}

export default (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
  const options = gate.options ?? {};
  const kind = String(options.ids ?? 'AC');
  if (!KIND.test(kind)) {
    return {
      pass: false,
      message: `This gate's "ids" option is ${JSON.stringify(options.ids)}, which cannot name a kind of id. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const compliance = text(options.section, 'Spec compliance');
  const quality = text(options.quality, 'Code quality');
  const skippedWords = text(options.skipped, 'Not reviewed');
  const max = limit(options.max);

  const source = readDoc(context, gate, String(options.from ?? 'spec'));
  if (!source.ok) return {pass: false, message: source.message};
  const wanted = idsIn(withoutCode(source.text), kind);
  if (wanted.length === 0) {
    return {
      pass: true,
      message: `${source.rel} has no ${kind} criteria, so there is nothing to answer.`,
      evidence: {criteria: 0},
    };
  }
  if (wanted.length > max) {
    return {
      pass: false,
      message: `${source.rel} has ${wanted.length} criteria, and at most ${max} are judged. Split the work into smaller runs.`,
      evidence: {criteria: wanted.length, max},
    };
  }

  const review = readDoc(context, gate, 'review');
  if (!review.ok) return {pass: false, message: review.message};
  const body = withoutCode(review.text);
  const answeredSection = sectionBody(body, compliance);
  const qualitySection = sectionBody(body, quality);
  const missing = [];
  if (answeredSection === null) {
    missing.push(
      `${review.rel} has no "${compliance}" section. Add it: one line for each criterion of ${source.rel}, its id, then "met" or "not met", then where in the code.`
    );
  }
  if (qualitySection === null) {
    missing.push(
      `${review.rel} has no "${quality}" section. Add it after "${compliance}".`
    );
  }
  if (missing.length > 0) {
    return {pass: false, message: missing.join(' '), evidence: {missing}};
  }

  const answers = answersIn(answeredSection, kind);
  const problems = [];
  for (const id of wanted) {
    if (!answers.has(id)) {
      problems.push(
        `${id} is not answered: add a line under "${compliance}" that begins with ${id}, then "met" or "not met", then where in the code.`
      );
    } else if (answers.get(id) === null) {
      problems.push(`${id} has no answer: write "met" or "not met" after it.`);
    } else if (answers.get(id) === 'not met') {
      problems.push(`${id} is not met: the work goes back to meet it.`);
    }
  }
  const allMet = problems.length === 0;
  const known = new Set(wanted);
  for (const id of answers.keys()) {
    if (!known.has(id)) {
      problems.push(
        `${id} is no criterion of this run: ${source.rel} has no ${id}.`
      );
    }
  }
  if (allMet && skipped(qualitySection, skippedWords)) {
    problems.push(
      `Every criterion is met, so code quality must be reviewed: "${quality}" begins with "${skippedWords}". Review it, and write what you found.`
    );
  }

  if (problems.length > 0) {
    return {
      pass: false,
      message: `${review.rel}: ${problems.join(' ')}`,
      evidence: {criteria: wanted.length, problems},
    };
  }
  const counted =
    wanted.length === 1
      ? `1 criterion of ${source.rel}, met.`
      : `${wanted.length} criteria of ${source.rel}, each one met.`;
  return {
    pass: true,
    message: `${review.rel}: ${counted}`,
    evidence: {criteria: wanted.length},
  };
};
