// Shared by the gates the built-in flows use. Not a gate itself: looprig only
// loads the .mjs files directly inside .looprig/gates/.
import * as fs from 'node:fs';
import * as path from 'node:path';

const NAME = /^[a-z][a-z0-9-]*$/;

/**
 * Where this run's documents live: docs/<area>/<slug>/.
 *
 * The slug is the run's own `slug` output, so a document left by an earlier
 * run can never satisfy this run's gates. The area is the gate's `area`
 * option ("features", "bugs", "migrations", "debt"), written in the loop file.
 *
 * @returns {{ok: true, dir: string, rel: string} | {ok: false, message: string}}
 */
export function workFolder(context, gate) {
  const area = gate?.options?.area ?? 'features';
  if (typeof area !== 'string' || !NAME.test(area)) {
    return {
      ok: false,
      message: `This gate's "area" option is ${JSON.stringify(area)}, which cannot name a folder. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const slug = context.outputs().slug;
  if (typeof slug !== 'string' || !NAME.test(slug)) {
    return {
      ok: false,
      message:
        'This run has no folder yet. The `slug` output names it and is set in the first phase; nothing in this phase can be checked without it.',
    };
  }
  return {
    ok: true,
    dir: path.join(context.root, 'docs', area, slug),
    rel: `docs/${area}/${slug}`,
  };
}

/**
 * Reads one of the run's documents.
 *
 * @returns {{ok: true, text: string, rel: string} | {ok: false, message: string}}
 */
export function readDoc(context, gate, doc) {
  const folder = workFolder(context, gate);
  if (!folder.ok) return folder;
  const rel = `${folder.rel}/${doc}.md`;
  const file = path.join(folder.dir, `${doc}.md`);
  if (!fs.existsSync(file)) {
    return {
      ok: false,
      missing: true,
      message: `${rel} does not exist. Write it.`,
    };
  }
  // Editors on Windows put a byte-order mark first. It is not part of the
  // document: left in, the first heading does not start its line.
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return {ok: true, text, rel};
}

/**
 * Whether `word` appears in `text` as a whole word: not as part of a longer
 * run of letters or digits. An underscore does not join it to anything: in
 * Markdown `_A01_` is A01 in italics.
 */
export function hasWord(text, word) {
  // An empty word is found at every position, for ever.
  if (word === '') return true;
  const inWord = character => /[A-Za-z0-9]/.test(character ?? '');
  for (
    let at = text.indexOf(word);
    at !== -1;
    at = text.indexOf(word, at + 1)
  ) {
    if (!inWord(text[at - 1]) && !inWord(text[at + word.length])) return true;
  }
  return false;
}

/** The distinct ids of one kind in a text, e.g. AC-1, AC-2, in number order. */
export function idsIn(text, prefix) {
  // One fixed pattern for every id, then keep this kind: no pattern is ever
  // built from text, so these files pass the scanners the flows run. An id
  // ends where letters and digits end, so `__AC-1__` (bold) is AC-1.
  const found = [
    ...text.matchAll(
      /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]*)-\d+(?![A-Za-z0-9])/g
    ),
  ]
    .filter(match => match[1] === prefix)
    .map(match => match[0]);
  return [...new Set(found)].sort(
    (a, b) => Number(a.split('-')[1]) - Number(b.split('-')[1])
  );
}

/** The start of a fenced code block: its indent, and the run that opens it. */
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * A document with fenced code blocks removed, so examples are not counted.
 *
 * A block opens with three or more backticks or tildes and closes with a
 * line of at least as many of the same character, so a block fenced with
 * four may show three inside it. A fence that is never closed removes
 * nothing: what follows it is judged as written, never hidden.
 */
export function withoutCode(text) {
  const lines = text.split('\n');
  const kept = [];
  for (let index = 0; index < lines.length; index++) {
    const open = FENCE.exec(lines[index]);
    // Backticks later on the line make it inline code, not a fence.
    if (
      open === null ||
      (open[1][0] === '`' && lines[index].slice(open[0].length).includes('`'))
    ) {
      kept.push(lines[index]);
      continue;
    }
    const [mark] = open[1];
    const close = lines.findIndex((line, at) => {
      if (at <= index) return false;
      const fence = FENCE.exec(line);
      return (
        fence !== null &&
        fence[1][0] === mark &&
        fence[1].length >= open[1].length &&
        line.slice(fence[0].length).trim() === ''
      );
    });
    if (close < 0) kept.push(lines[index]);
    else index = close;
  }
  return kept.join('\n');
}

// A bullet (-, * or +) or a number, a checkbox, then the task id, which may
// be set in bold, italics or code.
const TASK =
  /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[( |x|X)\]\s+(?:\*\*|__|\*|_|`)?(T-\d+)(?![A-Za-z0-9])(?:\*\*|__|\*|_|`)?(.*)$/;

/**
 * Reads one line as a task: a checkbox item that carries a task id.
 *
 *   - [ ] T-3 [AC-2] Add the export endpoint (src/api/export.ts)
 *   1. [x] **T-3** [AC-2] ...
 *
 * @returns {{id: string, done: boolean, text: string} | null}
 */
export function taskLine(line) {
  const match = TASK.exec(line);
  return match === null
    ? null
    : {id: match[2], done: match[1] !== ' ', text: match[3].trim()};
}

const LABELLED =
  /^\s*(?:[-*+]\s+)?(?:\*\*|__|\*|_)?([A-Za-z][A-Za-z ]*?)(?:\*\*|__|\*|_)?:(?:\*\*|__|\*|_)?\s*(.*)$/;

/**
 * The value of a "Label: value" line, or null when the line is not one. The
 * label may be a list item and may be emphasised: `- **Files:** ...`.
 */
export function labelled(line, label) {
  const match = LABELLED.exec(line);
  return match !== null && match[1].toLowerCase() === label.toLowerCase()
    ? match[2]
    : null;
}

/**
 * What a heading is called, however it is dressed: "## 2. **Summary**:" is
 * Summary. Numbering, emphasis and a closing colon are style, not the name.
 */
function headingName(raw) {
  return raw
    .trim()
    .replace(/^(?:\d+[.)])+\s+/, '')
    .replace(/^(?:\*\*|__|\*|_|`)/, '')
    .replace(/:$/, '')
    .replace(/(?:\*\*|__|\*|_|`)$/, '')
    .replace(/:$/, '')
    .trim()
    .toLowerCase();
}

/** A "# Heading" line, which Markdown lets be indented by up to three spaces. */
function atxHeading(line) {
  const match = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
  return match === null ? null : {level: match[1].length, name: match[2]};
}

/**
 * A heading written as a line of text underlined with = or -. Only a line
 * that stands alone counts: one that follows other text is the end of a
 * paragraph, and one that starts a list, quote or table is that.
 */
function setextHeading(lines, index) {
  const under = /^ {0,3}(=+|-+)\s*$/.exec(lines[index + 1] ?? '');
  const line = lines[index];
  if (
    under === null ||
    line.trim() === '' ||
    (index > 0 && lines[index - 1].trim() !== '') ||
    /^\s*(?:[-*+>|#`~]|\d+[.)]\s)/.test(line) ||
    /^ {4}/.test(line)
  ) {
    return null;
  }
  return {level: under[1][0] === '=' ? 1 : 2, name: line};
}

/** Text under a heading, up to the next heading of the same or a higher level; null if absent. */
export function sectionBody(text, heading) {
  const lines = text.split(/\r?\n/);
  const wanted = headingName(heading);
  const named = found => found !== null && headingName(found.name) === wanted;
  let start = lines.findIndex(line => named(atxHeading(line)));
  let level;
  // A document that underlines its headings ends its sections the same way.
  let underlined = false;
  if (start >= 0) {
    level = atxHeading(lines[start]).level;
  } else {
    start = lines.findIndex((_, index) => named(setextHeading(lines, index)));
    if (start < 0) return null;
    level = setextHeading(lines, start).level;
    underlined = true;
    // The underline is part of the heading, not of what is under it.
    start++;
  }
  const body = [];
  for (let index = start + 1; index < lines.length; index++) {
    const next =
      atxHeading(lines[index]) ??
      (underlined ? setextHeading(lines, index) : null);
    if (next !== null && next.level <= level) break;
    body.push(lines[index]);
  }
  return body.join('\n').trim();
}

/**
 * The output that shows this is a return visit to the gate's phase, or null
 * on a first visit.
 *
 *   "unlessSet": ["review_verdict", "summary"]
 *
 * It names outputs that only exist once a later phase has run. The review
 * sets `review_verdict`, so a gate that needs failing tests stands down when
 * the review has sent the work back. An agent cannot fake this: looprig only
 * lets a phase set its own outputs.
 */
export function returnVisit(context, gate) {
  const outputs = context.outputs();
  return (
    [gate?.options?.unlessSet ?? []]
      .flat()
      .find(key => typeof key === 'string' && Object.hasOwn(outputs, key)) ??
    null
  );
}

/**
 * Why this gate does not apply to this visit or this run, or null when it
 * does. See {@link returnVisit} for "unlessSet".
 *
 *   "onlyIf": {"key": "has_findings", "equals": true}
 *
 * A phase that only matters in some runs (fixing findings, when there are
 * findings) names the output that decides it. The output must be set: an
 * unset output never makes a gate pass.
 */
export function notApplicable(context, gate) {
  const outputs = context.outputs();
  const set = returnVisit(context, gate);
  if (set !== null) {
    return `Does not apply on a return visit: ${set} is already set, so the work has been further on and came back.`;
  }
  const onlyIf = gate?.options?.onlyIf;
  if (onlyIf === undefined || onlyIf === null) return null;
  if (!Object.hasOwn(outputs, onlyIf.key)) return null;
  return outputs[onlyIf.key] === onlyIf.equals
    ? null
    : `Does not apply to this run: ${onlyIf.key} is ${JSON.stringify(outputs[onlyIf.key])}.`;
}
