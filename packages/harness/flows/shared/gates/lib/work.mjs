import * as fs from 'node:fs';
import * as path from 'node:path';

const NAME = /^[a-z][a-z0-9-]*$/;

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
    // Tells lilcaddie a file here was written by the gate itself: such a change does not stop a pass being recorded.
    wrote: file => context.wrote?.(file),
  };
}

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
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return {ok: true, text, rel};
}

export function hasWord(text, word) {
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

export function idsIn(text, prefix) {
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

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

export function withoutCode(text) {
  const lines = text.split('\n');
  const kept = [];
  for (let index = 0; index < lines.length; index++) {
    const open = FENCE.exec(lines[index]);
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

const TASK =
  /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[( |x|X)\]\s+(?:\*\*|__|\*|_|`)?(T-\d+)(?![A-Za-z0-9])(?:\*\*|__|\*|_|`)?(.*)$/;

export function taskLine(line) {
  const match = TASK.exec(line);
  return match === null
    ? null
    : {id: match[2], done: match[1] !== ' ', text: match[3].trim()};
}

const LABELLED =
  /^\s*(?:[-*+]\s+)?(?:\*\*|__|\*|_)?([A-Za-z][A-Za-z ]*?)(?:\*\*|__|\*|_)?:(?:\*\*|__|\*|_)?\s*(.*)$/;

export function labelled(line, label) {
  const match = LABELLED.exec(line);
  return match !== null && match[1].toLowerCase() === label.toLowerCase()
    ? match[2]
    : null;
}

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

function atxHeading(line) {
  const match = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
  return match === null ? null : {level: match[1].length, name: match[2]};
}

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

export function sectionBody(text, heading) {
  const lines = text.split(/\r?\n/);
  const wanted = headingName(heading);
  const named = found => found !== null && headingName(found.name) === wanted;
  let start = lines.findIndex(line => named(atxHeading(line)));
  let level;
  let underlined = false;
  if (start >= 0) {
    level = atxHeading(lines[start]).level;
  } else {
    start = lines.findIndex((_, index) => named(setextHeading(lines, index)));
    if (start < 0) return null;
    level = setextHeading(lines, start).level;
    underlined = true;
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

export function returnVisit(context, gate) {
  const outputs = context.outputs();
  return (
    [gate?.options?.unlessSet ?? []]
      .flat()
      .find(key => typeof key === 'string' && Object.hasOwn(outputs, key)) ??
    null
  );
}

export function notApplicable(context, gate) {
  const outputs = context.outputs();
  const set = returnVisit(context, gate);
  if (set !== null) {
    return `Does not apply on a return visit: ${set} is already set, so the work has been further on and came back.`;
  }
  if (
    gate?.options?.afterApproval === true &&
    context.approvals().length === 0
  ) {
    return 'Not judged yet: a person has not approved this phase, and what this gate looks at is only done after they have.';
  }
  const onlyIf = gate?.options?.onlyIf;
  if (onlyIf === undefined || onlyIf === null) return null;
  if (!Object.hasOwn(outputs, onlyIf.key)) return null;
  return outputs[onlyIf.key] === onlyIf.equals
    ? null
    : `Does not apply to this run: ${onlyIf.key} is ${JSON.stringify(outputs[onlyIf.key])}.`;
}
