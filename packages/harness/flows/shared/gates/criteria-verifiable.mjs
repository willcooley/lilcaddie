import {
  hasWord,
  notApplicable,
  readDoc,
  sectionBody,
  withoutCode,
} from './lib/work.mjs';

const DOC = 'spec';
const SECTION = 'Acceptance criteria';
const DEFAULT_MAX = 200;
const BY_HAND = 'hand';

const CRITERION =
  /^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\*\*|__|\*|_|`)?(AC-\d+)(?![A-Za-z0-9])/;
const VERIFICATION =
  /^\s*(?:[-*+]\s+)?(?:\*\*|__|\*|_)?verified by\b(?:\*\*|__|\*|_)?\s*(.*)$/i;
const QUOTED = /"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g;

const strings = value =>
  Array.isArray(value)
    ? value
        .filter(item => typeof item === 'string' && item.trim() !== '')
        .map(item => item.trim().toLowerCase())
    : [];

function limit(value) {
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX;
}

function parseVerification(rest) {
  const colon = rest.indexOf(':');
  const kind = (colon < 0 ? rest : rest.slice(0, colon))
    .replace(/(?:\*\*|__|\*|_)/g, '')
    .trim()
    .toLowerCase();
  const says = colon < 0 ? '' : rest.slice(colon + 1);
  return {
    kind,
    says: says
      .replace(/^(?:\*\*|__|\*|_)+/, '')
      .trim()
      .replace(/[.!]+$/, '')
      .trim(),
  };
}

function criteriaIn(section) {
  const criteria = [];
  let current = null;
  for (const line of section.split(/\r?\n/)) {
    const start = CRITERION.exec(line);
    if (start !== null) {
      current = {id: start[1], lines: [line], verification: null};
      criteria.push(current);
      continue;
    }
    if (current === null) continue;
    const verified = VERIFICATION.exec(line);
    if (verified !== null) {
      current.verification ??= parseVerification(verified[1]);
      continue;
    }
    if (current.verification === null) current.lines.push(line);
  }
  return criteria;
}

function wordsIn(text, words) {
  const found = words.filter(word => hasWord(text, word));
  return found.filter(
    word => !found.some(other => other !== word && hasWord(other, word))
  );
}

function judge(criterion, lists, forms) {
  const problems = [];
  const text = criterion.lines.join(' ').replace(QUOTED, ' ').toLowerCase();
  for (const word of wordsIn(text, lists.taste)) {
    problems.push(
      `${criterion.id} says "${word}", a word of taste: say what a person would observe instead, with a number where there is one, or put the word in quotation marks if it is text the system shows`
    );
  }
  const {verification} = criterion;
  if (verification === null) {
    problems.push(
      `${criterion.id} has no verification: add a line under it that begins ${forms}`
    );
    return problems;
  }
  if (!lists.kinds.includes(verification.kind)) {
    problems.push(
      `${criterion.id} is verified by "${verification.kind}", which is not a kind: begin the line ${forms}`
    );
    return problems;
  }
  const said = verification.says.toLowerCase();
  if (said === '') {
    problems.push(
      `${criterion.id} has a verification nobody can carry out: nothing follows its kind. Name the test, the command, or the steps a person takes`
    );
  } else if (lists.empty.includes(said)) {
    problems.push(
      `${criterion.id} has a verification nobody can carry out: "${said}" names nothing to run or do. Name the test, the command, or the steps a person takes`
    );
  }
  if (verification.kind === BY_HAND) {
    for (const word of wordsIn(text, lists.claims)) {
      problems.push(
        `${criterion.id} claims "${word}" and is verified by hand: a person looking cannot prove it. Name a test or a command that does`
      );
    }
  }
  return problems;
}

export default (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
  const doc = readDoc(context, gate, DOC);
  if (!doc.ok) return {pass: false, message: doc.message};
  const options = gate.options ?? {};
  const lists = {
    kinds: strings(options.kinds),
    taste: strings(options.taste),
    claims: strings(options.claims),
    empty: strings(options.empty),
  };
  const max = limit(options.max);
  const section = sectionBody(withoutCode(doc.text), SECTION);
  const criteria = section === null ? [] : criteriaIn(section);
  if (criteria.length === 0) {
    return {
      pass: true,
      message: `${doc.rel}: no acceptance criteria to judge.`,
      evidence: {criteria: 0},
    };
  }
  if (criteria.length > max) {
    return {
      pass: false,
      message: `${doc.rel} has ${criteria.length} acceptance criteria, and at most ${max} are judged. This is more than one feature: split it, and specify one part.`,
      evidence: {criteria: criteria.length, max},
    };
  }
  const written = lists.kinds.map(kind => `"Verified by ${kind}:"`);
  const forms =
    written.length > 1
      ? `${written.slice(0, -1).join(', ')} or ${written.at(-1)}`
      : (written[0] ?? '"Verified by"');
  const problems = criteria.flatMap(criterion =>
    judge(criterion, lists, forms)
  );
  const counted = `${criteria.length} acceptance ${criteria.length === 1 ? 'criterion' : 'criteria'}`;
  return problems.length === 0
    ? {
        pass: true,
        message: `${doc.rel}: ${counted}, each one verifiable.`,
        evidence: {criteria: criteria.length},
      }
    : {
        pass: false,
        message: `${doc.rel} has acceptance criteria nobody can judge: ${problems.join('; ')}.`,
        evidence: {criteria: criteria.length, problems},
      };
};
