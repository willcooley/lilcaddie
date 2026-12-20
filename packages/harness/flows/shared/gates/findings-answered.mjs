import {
  notApplicableOutcome,
  readDoc,
  sectionBody,
  withoutCode,
} from './lib/work.mjs';

const DEFAULT_MAX = 200;
const MAX_NAMED = 20;
/** The longest id the engine keeps. A longer one would make it leave the whole review out. */
const MAX_ID = 20;
const MAX_PROBLEM = 300;
const MAX_VERDICT = 40;
const MAX_ANSWERS = 1000;
const SEVERITIES = ['Critical', 'Important', 'Minor'];
const SERIOUS = new Set(['Critical', 'Important']);
const KIND = /^[A-Za-z][A-Za-z0-9]*$/;
const ID = /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]*)-\d+(?![A-Za-z0-9])/g;
// The id a table cell starts with; what follows it in the cell is a remark.
const LEADING_ID = /^(([A-Za-z][A-Za-z0-9]*)-\d+)(?![A-Za-z0-9-])/;
const EMPHASIS = /[*_`~]/g;
const DIVIDER = /^:?-+:?$/;
const WORD = /[A-Za-z0-9]+/;
const SAYS_SOMETHING = /[A-Za-z0-9]/;

const text = (value, fallback) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;

/** The most findings a review may hold: what the loop file sets, and never more than the engine keeps. */
function limit(value) {
  return Number.isInteger(value) && value > 0
    ? Math.min(value, DEFAULT_MAX)
    : DEFAULT_MAX;
}

/**
 * The rows the engine can keep: a known severity, an id short enough, each id
 * once, up to the most a review may hold. A review that fails for the rest is
 * still kept by these, so that sending the work back never leaves nothing for
 * the next review to answer.
 */
function keepable(rows, max) {
  const seen = new Set();
  const kept = [];
  for (const row of rows) {
    if (row.severity === null || row.id.length > MAX_ID) continue;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    kept.push({id: row.id, severity: row.severity, problem: row.problem});
    if (kept.length >= max) break;
  }
  return kept;
}

/** The cells of a table row, or null for a line that is not one. A bar after a backslash is part of its cell. */
function cells(line) {
  const row = line.trim();
  if (!row.startsWith('|')) return null;
  const found = [];
  let cell = '';
  for (let at = 1; at < row.length; at++) {
    if (row[at] === '\\' && row[at + 1] === '|') {
      cell += '|';
      at++;
    } else if (row[at] === '|') {
      found.push(cell.trim());
      cell = '';
    } else {
      cell += row[at];
    }
  }
  if (cell.trim() !== '') found.push(cell.trim());
  return found;
}

const plain = cell => cell.replace(EMPHASIS, '').trim();

/**
 * The findings of a review: each table row of the section whose first cell
 * starts with an id of the kind asked for. Rows in a code block are examples, not findings.
 */
function findingsIn(section, kind) {
  const rows = [];
  let problemAt = -1;
  for (const line of withoutCode(section).split(/\r?\n/)) {
    const row = cells(line);
    if (row === null || row.length === 0) continue;
    if (row.every(cell => DIVIDER.test(cell))) continue;
    const leading = LEADING_ID.exec(plain(row[0]));
    if (leading === null) {
      const heading = row.findIndex(
        cell => plain(cell).toLowerCase() === 'problem'
      );
      if (heading >= 0) problemAt = heading;
      continue;
    }
    const [, id, itsKind] = leading;
    if (itsKind !== kind) continue;
    const said = plain(row[1] ?? '');
    const severity =
      SEVERITIES.find(each => each.toLowerCase() === said.toLowerCase()) ??
      null;
    const problem =
      problemAt >= 2 && row[problemAt] !== undefined
        ? row[problemAt]
        : row.slice(2).join(' — ');
    rows.push({id, severity, said, problem: problem.slice(0, MAX_PROBLEM)});
  }
  return rows;
}

/**
 * The answers a review gives to earlier findings: a line's first id of the
 * kind, then `closed` or `open` as the very next word, then an explanation.
 * A finding answered both ways counts as open.
 */
function answersIn(section, kind) {
  const answers = new Map();
  for (const line of withoutCode(section).split(/\r?\n/)) {
    let first = null;
    for (const match of line.matchAll(ID)) {
      if (match[1] === kind) {
        first = match;
        break;
      }
    }
    if (first === null) continue;
    const after = line.slice(first.index + first[0].length);
    const word = WORD.exec(after);
    if (word === null) continue;
    const status = word[0].toLowerCase();
    if (status !== 'closed' && status !== 'open') continue;
    const explanation = after.slice(word.index + word[0].length);
    if (!SAYS_SOMETHING.test(explanation)) continue;
    if (first[0].length > MAX_ID) continue;
    if (answers.get(first[0]) !== 'open') answers.set(first[0], status);
  }
  return answers;
}

function named(ids) {
  const shown = ids.slice(0, MAX_NAMED).join(', ');
  return ids.length > MAX_NAMED
    ? `${shown} and ${ids.length - MAX_NAMED} more (${ids.length} in all)`
    : shown;
}

export default (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const options = gate.options ?? {};
  const kind = String(options.ids ?? 'R');
  if (!KIND.test(kind)) {
    return {
      pass: false,
      message: `This gate's "ids" option is ${JSON.stringify(options.ids)}, which cannot name a kind of id. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const findingsHeading = text(options.section, 'Findings');
  const answersHeading = text(options.answers, 'Earlier findings');
  const key = text(options.key, 'review_verdict');
  const approving = text(options.approve, 'approve');
  const max = limit(options.max);

  const doc = readDoc(context, gate, String(options.doc ?? 'review'));
  if (!doc.ok) return {pass: false, message: doc.message};
  const section = sectionBody(doc.text, findingsHeading);
  if (section === null) {
    return {
      pass: false,
      message: `${doc.rel} has no "## ${findingsHeading}" section, so its findings cannot be read. Add it.`,
    };
  }

  const rows = findingsIn(section, kind);
  const outputs = context.outputs();
  const set = Object.hasOwn(outputs, key) && typeof outputs[key] === 'string';
  const verdict = set ? outputs[key].slice(0, MAX_VERDICT) : '';
  const approved = set && outputs[key] === approving;
  const answersSection = sectionBody(doc.text, answersHeading);
  const answers = answersIn(answersSection ?? '', kind);
  // Kept whatever else is wrong with the table: see `keepable`.
  const review = {
    verdict,
    approved,
    findings: keepable(rows, max),
    answers: [...answers]
      .slice(0, MAX_ANSWERS)
      .map(([id, status]) => ({id, status})),
  };

  if (rows.length > max) {
    return {
      pass: false,
      message: `${doc.rel} lists ${rows.length} findings under "## ${findingsHeading}", and ${max} is the most one review may hold. Join findings that are one problem, or review the work in smaller pieces.`,
      review,
    };
  }
  const long = rows.filter(row => row.id.length > MAX_ID);
  if (long.length > 0) {
    return {
      pass: false,
      message: `${doc.rel}: ${long.length} finding(s) under "## ${findingsHeading}" have an id of more than ${MAX_ID} characters, which is the longest that is kept: ${named(long.map(row => row.id.slice(0, 40)))}. Number them shortly, as in ${kind}-1.`,
      review,
    };
  }
  const unknown = rows.filter(row => row.severity === null);
  if (unknown.length > 0) {
    return {
      pass: false,
      message: `${doc.rel}: ${unknown.length} finding(s) under "## ${findingsHeading}" have a severity that is not Critical, Important or Minor: ${named(unknown.map(row => `${row.id} (${JSON.stringify(row.said.slice(0, 40))})`))}. Give each one of the three in its second column.`,
      review,
    };
  }
  const seen = new Set();
  const twice = new Set();
  for (const row of rows) (seen.has(row.id) ? twice : seen).add(row.id);
  if (twice.size > 0) {
    return {
      pass: false,
      message: `${doc.rel} gives one id to more than one finding under "## ${findingsHeading}": ${named([...twice])}. Give every finding an id of its own, so a later review can answer it.`,
      review,
    };
  }

  const problems = [];
  if (set && !approved && rows.length === 0) {
    problems.push(
      `${key} is ${JSON.stringify(verdict)}, and no finding could be read under "## ${findingsHeading}" in ${doc.rel}. A review that sends the work back writes each finding as a row of the table there, with its id first and its severity second, for example: | ${kind}-1 | Important | where | what is wrong | what to do |. Findings written any other way are not kept, and the next review would not be asked about them.`
    );
  }

  const earlier = context.earlierFindings?.() ?? [];
  const unanswered = earlier
    .filter(finding => !answers.has(finding.id))
    .map(finding => finding.id);
  if (unanswered.length > 0) {
    const where =
      answersSection === null
        ? `${doc.rel} has no "## ${answersHeading}" section. Add it, with`
        : `Under "## ${answersHeading}" in ${doc.rel}, write`;
    problems.push(
      `Earlier reviews of this work kept ${earlier.length} finding(s), and this review does not answer: ${named(unanswered)}. ${where} one line for each: the id, then closed or open, then what closed it or why it is still open. For example: "- ${unanswered[0]} closed — what was changed, and where". Read the code before answering; an answer is your judgement, on the record.`
    );
  }

  if (approved) {
    const open = earlier.filter(
      finding =>
        SERIOUS.has(finding.severity) && answers.get(finding.id) === 'open'
    );
    if (open.length > 0) {
      problems.push(
        `${key} is ${JSON.stringify(verdict)}, and this review answers as open: ${named(open.map(finding => `${finding.id} (${finding.severity})`))}. A finding is judged by the severity it was first given, and a review does not approve while a Critical or Important one is open. Set ${key} to send the work back, or answer the finding closed once it is.`
      );
    }
  }

  if (problems.length > 0) {
    return {pass: false, message: problems.join('\n'), review};
  }
  return {
    pass: true,
    message:
      earlier.length === 0
        ? `${doc.rel} keeps ${rows.length} finding(s); no earlier review left any to answer.`
        : `${doc.rel} answers all ${earlier.length} finding(s) of earlier reviews, and keeps ${rows.length} of its own.`,
    evidence: {
      findings: rows.length,
      earlier: earlier.length,
      answered: earlier.length - unanswered.length,
    },
    review,
  };
};
