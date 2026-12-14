import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

/** The largest report a gate reads. */
const MAX_SARIF_BYTES = 20 * 1024 * 1024;
/** The longest rule id, file or message a finding carries: the engine refuses a longer one. */
const MAX_FIELD_CHARS = 500;
const SARIF_VERSION = '2.1.0';
/** The mark some tools, on Windows above all, put at the start of a file. It is not part of the JSON. */
const BYTE_ORDER_MARK = 0xfeff;
const LEVELS = ['none', 'note', 'warning', 'error'];
const DEFAULT_LEVEL = 'warning';
const NOT_SUPPRESSING = new Set(['underReview', 'rejected']);
const NO_RULE = '(no rule)';
const NO_TOOL = 'detector';

const isObject = value =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = value => typeof value === 'string' && value !== '';

const cut = text => text.slice(0, MAX_FIELD_CHARS);

/** On one line, with no control character: the text comes from outside and is shown to an agent and in a terminal. */
const oneLine = text =>
  text
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function parseJson(text) {
  try {
    const body = text.charCodeAt(0) === BYTE_ORDER_MARK ? text.slice(1) : text;
    return {ok: true, value: JSON.parse(body)};
  } catch {
    return {ok: false};
  }
}

/**
 * Whether the file is a report this reader could have been given before: empty, or JSON holding a list of runs.
 * A gate deletes only such a file to make room for a new report.
 */
export function looksLikeSarif(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile()) return false;
  if (stat.size === 0) return true;
  if (stat.size > MAX_SARIF_BYTES) return false;
  const parsed = parseJson(fs.readFileSync(file, 'utf8'));
  return (
    parsed.ok && isObject(parsed.value) && Array.isArray(parsed.value.runs)
  );
}

function inside(root, absolute) {
  const relative = path.relative(root, absolute);
  if (
    relative === '' ||
    relative.startsWith('..') ||
    path.isAbsolute(relative)
  ) {
    return null;
  }
  return relative.replaceAll('\\', '/');
}

function decoded(uri) {
  try {
    return decodeURI(uri);
  } catch {
    return uri;
  }
}

/** The file a result names, as a path from the repository's root where it is inside it, and as given where not. */
function fileOf(result, root, tool) {
  const location = Array.isArray(result.locations)
    ? result.locations[0]
    : undefined;
  const uri = location?.physicalLocation?.artifactLocation?.uri;
  if (!isText(uri)) return tool;
  if (/^file:/i.test(uri)) {
    try {
      return inside(root, fileURLToPath(uri)) ?? uri;
    } catch {
      return uri;
    }
  }
  const plain = decoded(uri).replaceAll('\\', '/');
  if (path.isAbsolute(plain)) return inside(root, plain) ?? plain;
  return plain.replace(/^(?:\.\/)+/, '') || tool;
}

function lineOf(result) {
  const location = Array.isArray(result.locations)
    ? result.locations[0]
    : undefined;
  const line = location?.physicalLocation?.region?.startLine;
  return Number.isInteger(line) && line > 0 ? line : undefined;
}

/** A run's rules as the report lists them, and by id, so that a result finds its rule without a search. */
function rulesOf(run) {
  const listed = run.tool?.driver?.rules;
  const list = Array.isArray(listed) ? listed : [];
  const byId = new Map();
  for (const rule of list) {
    if (isObject(rule) && isText(rule.id) && !byId.has(rule.id)) {
      byId.set(rule.id, rule);
    }
  }
  return {list, byId};
}

/** The rule a result names: by its index into the run's rules, or by its id. */
function ruleOf(result, rules) {
  const index = Number.isInteger(result.ruleIndex)
    ? result.ruleIndex
    : result.rule?.index;
  if (Number.isInteger(index) && isObject(rules.list[index])) {
    return rules.list[index];
  }
  const id = isText(result.ruleId) ? result.ruleId : result.rule?.id;
  return isText(id) ? rules.byId.get(id) : undefined;
}

function levelOf(result, rule) {
  if (LEVELS.includes(result.level)) return result.level;
  const fallback = rule?.defaultConfiguration?.level;
  return LEVELS.includes(fallback) ? fallback : DEFAULT_LEVEL;
}

function suppressed(result) {
  const list = result.suppressions;
  return (
    Array.isArray(list) &&
    list.length > 0 &&
    !list.some(one => isObject(one) && NOT_SUPPRESSING.has(one.status))
  );
}

function ruleIdOf(result, rule) {
  if (isText(result.ruleId)) return result.ruleId;
  if (isText(result.rule?.id)) return result.rule.id;
  return isText(rule?.id) ? rule.id : NO_RULE;
}

function toolOf(run) {
  const name = run.tool?.driver?.name;
  return isText(name) ? oneLine(name) || NO_TOOL : NO_TOOL;
}

function failedRun(run) {
  return (
    Array.isArray(run.invocations) &&
    run.invocations.some(
      one => isObject(one) && one.executionSuccessful === false
    )
  );
}

/**
 * Reads a SARIF 2.1.0 report a detector wrote.
 *
 * Gives every result that is a problem found and is not suppressed, with its level, as
 * `{rule, file, line?, text, level}`; `tool`, the detector's name; and `failed`, whether the report says a run did
 * not succeed. A report that is missing, too large or not SARIF 2.1.0 gives `{ok: false, message}` and, where the
 * file does not exist, `missing: true`. Every shape is checked here, because the report comes from outside.
 */
export function readSarif(file, rel, root) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return {ok: false, missing: true, message: `did not write ${rel}`};
  }
  if (fs.statSync(file).size > MAX_SARIF_BYTES) {
    return {
      ok: false,
      message: `${rel} is too large to read: more than ${MAX_SARIF_BYTES / (1024 * 1024)} MB`,
    };
  }
  const not = why => ({
    ok: false,
    message: `${rel} is not a SARIF ${SARIF_VERSION} report: ${why}`,
  });
  const parsed = parseJson(fs.readFileSync(file, 'utf8'));
  if (!parsed.ok) return not('it is not JSON');
  const report = parsed.value;
  if (!isObject(report)) return not('it is not a JSON object');
  if (report.version !== SARIF_VERSION) {
    return not(`its version is ${JSON.stringify(report.version ?? null)}`);
  }
  if (!Array.isArray(report.runs)) return not('it has no list of runs');
  if (report.runs.length === 0) {
    return {
      ok: false,
      message: `${rel} lists no run, so nothing in it says a detector scanned anything`,
    };
  }
  const results = [];
  let failed = false;
  let tool = NO_TOOL;
  for (const [index, run] of report.runs.entries()) {
    if (!isObject(run)) return not(`run ${index + 1} is not an object`);
    const name = toolOf(run);
    if (index === 0) tool = name;
    if (failedRun(run)) failed = true;
    if (run.results === undefined || run.results === null) continue;
    if (!Array.isArray(run.results)) {
      return not(`the results of run ${index + 1} are not a list`);
    }
    const rules = rulesOf(run);
    for (const result of run.results) {
      if (!isObject(result)) {
        return not(`a result of run ${index + 1} is not an object`);
      }
      if (typeof result.kind === 'string' && result.kind !== 'fail') continue;
      if (suppressed(result)) continue;
      const rule = ruleOf(result, rules);
      const text = result.message?.text;
      const line = lineOf(result);
      results.push({
        rule: cut(oneLine(ruleIdOf(result, rule)) || NO_RULE),
        file: cut(oneLine(fileOf(result, root, name)) || name),
        ...(line === undefined ? {} : {line}),
        text: cut(oneLine(typeof text === 'string' ? text : '')),
        level: levelOf(result, rule),
      });
    }
  }
  return {ok: true, tool, failed, results};
}
