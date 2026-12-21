import * as fs from 'node:fs';
import * as path from 'node:path';

import {shown} from './lib/answers.mjs';
import {
  idsIn,
  notApplicableOutcome,
  readDoc,
  sectionBody,
  withoutCode,
  workFolder,
} from './lib/work.mjs';

const DEFAULT_MAX = 200;
const MAX_NAMED = 20;
const MAX_SAID = 80;
const KIND = /^[A-Za-z][A-Za-z0-9]*$/;
const DIVIDER = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/;
const CELL_EDGE = /(?<!\\)\|/;
const LEADING_MARKS = /^[^A-Za-z0-9]+/;
// "pass / fail", "pass or fail": the choice as a template gives it, not an answer.
const STILL_A_CHOICE = /^\w+\s*(?:\/|\||or\b)\s*\w+$/i;
const RECORD = /(?<![A-Za-z0-9/])#(\d+)(?![A-Za-z0-9])/g;
const CODE_SPAN = /`([^`]+)`/g;
const LINK_TARGET = /\]\(([^)\s]+)\)/g;
const LINE_SUFFIX = /:\d+(?:[-:,]\d+)*$/;
const SCREENSHOT = /^screenshots\/\S+\.\w+$/;

const text = (value, fallback) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;

const words = value =>
  Array.isArray(value)
    ? value
        .filter(item => typeof item === 'string' && item.trim() !== '')
        .map(item => item.trim().toLowerCase())
    : [];

function limit(value) {
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX;
}

function cellsOf(line) {
  const cells = line.trim().replace(/^\|/, '').split(CELL_EDGE);
  if (cells.at(-1).trim() === '') cells.pop();
  return cells.map(cell => cell.replaceAll('\\|', '|').trim());
}

const columnName = cell => cell.replace(/[*_`]/g, '').trim().toLowerCase();

/** The section's tables that have both columns, as rows of the criterion's cell, the answer and the evidence. */
function rowsIn(section, answer, evidence) {
  const lines = section.split(/\r?\n/);
  const rows = [];
  let tables = 0;
  for (let at = 0; at + 1 < lines.length; at++) {
    if (!lines[at].includes('|') || !DIVIDER.test(lines[at + 1].trim())) {
      continue;
    }
    const names = cellsOf(lines[at]).map(columnName);
    const answerAt = names.indexOf(answer.toLowerCase());
    const evidenceAt = names.indexOf(evidence.toLowerCase());
    at += 2;
    const complete = answerAt >= 0 && evidenceAt >= 0;
    if (complete) tables++;
    for (; at < lines.length && lines[at].includes('|'); at++) {
      if (!complete) continue;
      const cells = cellsOf(lines[at]);
      rows.push({
        criterion: cells[0] ?? '',
        answer: cells[answerAt] ?? '',
        evidence: cells[evidenceAt] ?? '',
        broken: cells.length > names.length,
      });
    }
    at--;
  }
  return {rows, tables};
}

function passed(answer, passes) {
  const said = answer.replace(LEADING_MARKS, '').toLowerCase();
  if (STILL_A_CHOICE.test(said)) return false;
  return passes.some(
    word => said.startsWith(word) && !/[a-z0-9]/.test(said[word.length] ?? '')
  );
}

/** What a cell may mean by a file: each code span and link target whole, then each word. */
function filesNamed(cell) {
  const spans = [...cell.matchAll(CODE_SPAN)].map(match => match[1]);
  const links = [...cell.matchAll(LINK_TARGET)].map(match => match[1]);
  const loose = cell.replace(/[`()[\],;"'*]/g, ' ').split(/\s+/);
  const named = [...spans, ...links, ...loose]
    .map(each =>
      path.posix.normalize(
        each.trim().replaceAll('\\', '/').replace(LINE_SUFFIX, '')
      )
    )
    .filter(
      each => each !== '.' && !/^(?:\/|~|[A-Za-z]:|\.\.(?:\/|$))/.test(each)
    );
  return [...new Set(named)];
}

function isFile(file) {
  return fs.statSync(file, {throwIfNoEntry: false})?.isFile() === true;
}

/** Whether the name is a file that can show something: in the repository or the run's folder, but not one of the run's own documents. */
function showsSomething(root, folder, name) {
  return [root, folder.dir]
    .map(base => path.join(base, name))
    .some(
      file =>
        isFile(file) &&
        !(path.dirname(file) === folder.dir && path.extname(file) === '.md')
    );
}

/** What is wrong with the evidence a passing row names; null when nothing is. */
function evidenceProblem(cell, records, root, folder) {
  const numbers = [...cell.matchAll(RECORD)].map(match => Number(match[1]));
  const unknown = numbers.find(number => !records.has(number));
  if (unknown !== undefined) {
    return `names evidence #${unknown}, which was not recorded in this phase: name a record made since the phase began, by the number lilcaddie gave it.`;
  }
  const files = filesNamed(cell);
  const lost = files.find(
    file => SCREENSHOT.test(file) && !showsSomething(root, folder, file)
  );
  if (lost !== undefined) {
    return `names ${lost}, which is not in ${folder.rel}/.`;
  }
  return numbers.length > 0 ||
    files.some(file => showsSomething(root, folder, file))
    ? null
    : 'names no evidence that is there: name an evidence record of this phase (#<number>), a screenshot (`screenshots/<name>.png`) or a test file by its path.';
}

export default (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const options = gate.options ?? {};
  const kind = String(options.ids ?? 'AC');
  const passes = words(options.passes ?? ['pass']);
  const kinds = words(options.kinds ?? ['verification']);
  if (!KIND.test(kind) || passes.length === 0) {
    return {
      pass: false,
      message: `This gate's "${KIND.test(kind) ? 'passes' : 'ids'}" option cannot be read. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const section = text(options.section, 'Functional checks');
  const answer = text(options.answer, 'Result');
  const evidence = text(options.evidence, 'Evidence');
  const max = limit(options.max);

  const source = readDoc(context, gate, String(options.from ?? 'spec'));
  if (!source.ok) return {pass: false, message: source.message};
  const wanted = idsIn(withoutCode(source.text), kind);
  if (wanted.length === 0) {
    return {
      pass: true,
      message: `${source.rel} has no ${kind} criteria, so there is nothing to verify.`,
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

  const doc = readDoc(context, gate, 'verification');
  if (!doc.ok) return {pass: false, message: doc.message};
  const body = sectionBody(withoutCode(doc.text), section);
  const found = body === null ? null : rowsIn(body, answer, evidence);
  if (found === null || found.tables === 0) {
    return {
      pass: false,
      message: `${doc.rel} needs a table under "${section}" with a column "${evidence}" and a column "${answer}": one row for each criterion of ${source.rel}, its id in the first cell.`,
      evidence: {criteria: wanted.length},
    };
  }

  const folder = workFolder(context, gate);
  const records = new Set(
    kinds.flatMap(each => context.evidence(each, 'phase').map(({id}) => id))
  );
  const problems = wanted.flatMap(id => {
    const rows = found.rows.filter(row =>
      idsIn(row.criterion, kind).includes(id)
    );
    if (rows.length === 0) {
      return [`${id} has no row: add one, with ${id} in its first cell.`];
    }
    if (rows.some(row => row.broken)) {
      return [
        `${id} has a row with more cells than its table has columns: write each | that belongs to a cell's text as \\|.`,
      ];
    }
    const failed = rows.find(row => !passed(row.answer, passes));
    if (failed !== undefined) {
      const said = shown(failed.answer, MAX_SAID);
      return [
        said === ''
          ? `${id} has an empty "${answer}" cell: write "${passes[0]}" only if you saw it hold.`
          : `${id} did not pass: its row says "${said}", and only "${passes[0]}" passes.`,
      ];
    }
    const wrong = rows
      .map(row => evidenceProblem(row.evidence, records, context.root, folder))
      .find(problem => problem !== null);
    return wrong === undefined ? [] : [`${id} ${wrong}`];
  });

  if (problems.length > 0) {
    const rest = problems.length - MAX_NAMED;
    return {
      pass: false,
      message: `${doc.rel}: ${problems.slice(0, MAX_NAMED).join(' ')}${rest > 0 ? ` And ${rest} more.` : ''} Never change a result to get past this: a criterion that does not hold goes back to be built.`,
      evidence: {criteria: wanted.length, problems},
    };
  }
  const counted =
    wanted.length === 1
      ? `1 criterion of ${source.rel}, with a passing row that names`
      : `${wanted.length} criteria of ${source.rel}, each with a passing row that names`;
  return {
    pass: true,
    message: `${doc.rel}: ${counted} evidence that is there.`,
    evidence: {criteria: wanted.length},
  };
};
