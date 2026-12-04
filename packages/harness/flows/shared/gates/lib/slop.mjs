import * as path from 'node:path';

export const CATEGORIES = [
  'duplicated',
  'dead',
  'filler',
  'leftover',
  'noise-comment',
];

const STRING_LITERAL =
  /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const TRAILING_COMMENT = /\/\/.*$/;

const SWITCHED_OFF = /@ts-ignore|@ts-nocheck|eslint-disable|oxlint-disable/;
const UNOWNED_MARKER = /\b(?:TODO|FIXME|XXX|HACK)\b(?!\s*\()/;
const HAS_REFERENCE = /#\d+|https?:\/\//;
const PLACEHOLDER =
  /\bin a real (?:app|application|implementation|project|world)\b|\bnot implemented yet\b|\bimplement (?:this|me) later\b|\byour (?:code|logic) (?:goes )?here\b/i;
const NARRATION = [
  /^(?:added|updated|changed|removed|fixed|modified|refactored|renamed|moved|replaced|improved)\b/i,
  /^(?:now|here|first|next|then|finally),? (?:we|i|let's)\b/i,
  /^(?:this|the|below) (?:function|method|class|component|hook|code|block|line|variable|helper) (?:is|was|will|does|handles|returns|takes|checks)\b/i,
  /\bas (?:requested|discussed|mentioned)\b/i,
  /^step \d+\b/i,
  /^(?:new|old|previous|original|updated) (?:implementation|version|code|logic|approach)\b/i,
];

const DEBUG_OUTPUT = /\bconsole\.(?:log|debug|trace)\s*\(|^\s*debugger\b/;
const UNTYPED = /\bas any\b|:\s*any\b(?!\s*=>)|<any>/;
const CATCH_ONE_LINE =
  /\bcatch\s*(?:\(\s*(\w+)[^)]*\))?\s*\{\s*(?:throw\s+(\w+)\s*;?\s*)?\}/;
const CATCH_OPENS = /\bcatch\s*(?:\(\s*(\w+)[^)]*\))?\s*\{\s*$/;
const RETHROW = /^throw\s+(\w+)\s*;?$/;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'this',
  'that',
  'then',
  'our',
  'its',
]);
const MAX_RESTATING_WORDS = 6;
const MIN_PREFIX = 4;

function words(text) {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(word => word.length >= 3 && !STOP_WORDS.has(word));
}

function sameWord(a, b) {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= MIN_PREFIX && long.startsWith(short);
}

function restates(comment, code) {
  const said = words(comment);
  if (said.length === 0 || said.length > MAX_RESTATING_WORDS) return false;
  const named = words(code);
  return said.every(word => named.some(name => sameWord(word, name)));
}

function classify(lines) {
  const kinds = [];
  let inBlock = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (inBlock) {
      kinds.push({kind: 'block', text: line.replace(/^\*+\s?|\*\/\s*$/g, '')});
      if (line.includes('*/')) inBlock = false;
    } else if (line.startsWith('//')) {
      kinds.push({kind: 'line', text: line.replace(/^\/+\s*/, '')});
    } else if (line.startsWith('/*')) {
      kinds.push({
        kind: 'block',
        text: line.replace(/^\/\*+\s?|\*\/\s*$/g, ''),
      });
      inBlock = !line.includes('*/');
    } else {
      kinds.push({kind: line === '' ? 'blank' : 'code', text: line});
    }
  }
  return kinds;
}

function commentCategory(entry, nextCode) {
  const text = entry.text.trim();
  if (SWITCHED_OFF.test(text)) return 'filler';
  if (UNOWNED_MARKER.test(text) && !HAS_REFERENCE.test(text)) return 'leftover';
  if (PLACEHOLDER.test(text)) return 'leftover';
  if (NARRATION.some(pattern => pattern.test(text))) return 'noise-comment';
  if (entry.kind === 'line' && nextCode !== null && restates(text, nextCode)) {
    return 'noise-comment';
  }
  return null;
}

function catchIsFiller(kinds, index, code) {
  const whole = CATCH_ONE_LINE.exec(code);
  if (whole !== null) return whole[2] === undefined || whole[2] === whole[1];
  const opens = CATCH_OPENS.exec(code);
  if (opens === null) return false;
  const body = [];
  for (let at = index + 1; at < kinds.length && body.length <= 1; at++) {
    if (kinds[at].kind === 'blank') continue;
    if (kinds[at].kind !== 'code') return false;
    if (kinds[at].text.startsWith('}')) {
      if (body.length === 0) return true;
      const thrown = RETHROW.exec(body[0]);
      return thrown !== null && thrown[1] === opens[1];
    }
    body.push(kinds[at].text);
  }
  return false;
}

function codeCategory(kinds, index) {
  const code = kinds[index].text
    .replace(STRING_LITERAL, "''")
    .replace(TRAILING_COMMENT, '');
  if (DEBUG_OUTPUT.test(code)) return 'leftover';
  if (UNTYPED.test(code)) return 'filler';
  if (catchIsFiller(kinds, index, code)) return 'filler';
  return null;
}

export function scanText(text) {
  const kinds = classify(text.split(/\r?\n/));
  const found = new Map();
  for (let index = 0; index < kinds.length; index++) {
    const entry = kinds[index];
    if (entry.kind === 'blank') continue;
    let category;
    if (entry.kind === 'code') {
      category = codeCategory(kinds, index);
    } else {
      const next = kinds.slice(index + 1).find(later => later.kind === 'code');
      category = commentCategory(entry, next?.text ?? null);
    }
    if (category !== null) found.set(index + 1, category);
  }
  return found;
}

export function nonBlankLines(text) {
  const numbers = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    if (lines[index].trim() !== '') numbers.push(index + 1);
  }
  return numbers;
}

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

export function addedLines(diff) {
  const numbers = [];
  for (const line of diff.split(/\r?\n/)) {
    const hunk = HUNK.exec(line);
    if (hunk === null) continue;
    const start = Number(hunk[1]);
    const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
    for (let at = start; at < start + count; at++) numbers.push(at);
  }
  return numbers;
}

const WINDOWS_LONG_PATH = /^[\\/]{2}\?[\\/]/;

function relativeTo(root, raw) {
  const name = raw.replace(WINDOWS_LONG_PATH, '');
  const file = path.isAbsolute(name) ? path.relative(root, name) : name;
  return file.replaceAll('\\', '/').replace(/^\.\//, '');
}

const isRecord = value =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function fromJscpd(root, report) {
  if (!Array.isArray(report.duplicates)) return null;
  const ranges = [];
  for (const clone of report.duplicates) {
    for (const side of [clone?.firstFile, clone?.secondFile]) {
      if (
        isRecord(side) &&
        typeof side.name === 'string' &&
        Number.isInteger(side.start) &&
        Number.isInteger(side.end)
      ) {
        ranges.push({
          file: relativeTo(root, side.name),
          start: side.start,
          end: side.end,
        });
      }
    }
  }
  return ranges;
}

const KNIP_NOT_SOURCE = new Set([
  'dependencies',
  'devDependencies',
  'optionalPeerDependencies',
  'unlisted',
  'binaries',
  'unresolved',
  'duplicates',
  'catalog',
  'catalogReferences',
  'owners',
]);
const MAX_DEPTH = 4;

function linesWithin(value, depth, into) {
  if (depth > MAX_DEPTH) return;
  if (Array.isArray(value)) {
    for (const item of value) linesWithin(item, depth + 1, into);
  } else if (isRecord(value)) {
    if (Number.isInteger(value.line)) into.push(value.line);
    else
      for (const inner of Object.values(value))
        linesWithin(inner, depth + 1, into);
  }
}

function fromKnip(root, report) {
  if (!Array.isArray(report.issues)) return null;
  const ranges = [];
  const whole = name =>
    ranges.push({file: relativeTo(root, name), start: 1, end: Infinity});
  for (const name of Array.isArray(report.files) ? report.files : []) {
    if (typeof name === 'string') whole(name);
  }
  for (const issue of report.issues) {
    if (!isRecord(issue) || typeof issue.file !== 'string') continue;
    if (Array.isArray(issue.files) && issue.files.length > 0) whole(issue.file);
    for (const [key, value] of Object.entries(issue)) {
      if (KNIP_NOT_SOURCE.has(key) || key === 'files') continue;
      const lines = [];
      linesWithin(value, 0, lines);
      for (const line of lines) {
        ranges.push({
          file: relativeTo(root, issue.file),
          start: line,
          end: line,
        });
      }
    }
  }
  return ranges;
}

export const REPORT_FORMATS = {
  jscpd: {category: 'duplicated', read: fromJscpd},
  knip: {category: 'dead', read: fromKnip},
};

export function readToolReport(root, format, text) {
  const body = text.replace(/^﻿/, '');
  const start = body.indexOf('{');
  if (start < 0) return null;
  let report;
  try {
    report = JSON.parse(body.slice(start));
  } catch {
    return null;
  }
  return isRecord(report) ? REPORT_FORMATS[format].read(root, report) : null;
}
