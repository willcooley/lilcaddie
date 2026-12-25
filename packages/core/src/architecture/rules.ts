import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  errorCode,
  leadsOutside,
  lf,
  realPathOf,
  stripBom,
  toPosix,
  whyUnread,
  withoutTrailing,
} from '@lilcaddie/shared';

import {bundledLibrary} from '../standards/library.js';
import {
  PROFILE_FILE,
  readProfile,
  readProjectPacks,
  type ReadDocument,
} from '../standards/project.js';
import type {Signoff} from '../standards/record.js';
import {approvedPacks} from '../standards/resolve.js';
import type {ProjectPack} from '../standards/schema.js';

/** The kinds of command a rule's text can name as what enforces it. */
export const RULE_COMMANDS = ['lint', 'typecheck'] as const;
export type RuleCommand = (typeof RULE_COMMANDS)[number];

/** A tool that a rule's text calls by its own name, with the kind of command that can run it. */
export interface NamedTool {
  readonly command: RuleCommand;
  /** In lower case, as `eslint`. */
  readonly name: string;
}

/** A rule a project has written, with where it stands. */
export interface Rule {
  readonly id: string;
  readonly title: string;
  readonly file: string;
  readonly line: number;
  readonly enforcedBy: readonly RuleCommand[];
  /** Whether its text names anything besides commands as what enforces it, or says that a command covers less than all of it. */
  readonly partly: boolean;
  /** The tools its text says enforce it. Only a command that runs them checks the rule. Absent where it names none. */
  readonly tools?: readonly NamedTool[] | undefined;
  /** The names of checks its text gives, as `no-any`, or as `[D1]` for the id of another rule. Absent where it gives none. */
  readonly checks?: readonly string[] | undefined;
  /** The ids of rules written elsewhere that this one repeats. */
  readonly restates: readonly string[];
}

interface UnreadFile {
  readonly file: string;
  readonly problem: string;
}

export interface RulesFiles {
  readonly files: readonly string[];
  readonly lookedFor: readonly string[];
  readonly unread: readonly UnreadFile[];
}

const INSTRUCTION_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  '.github/copilot-instructions.md',
  'CONTRIBUTING.md',
] as const;

const MAX_RULES_FILES = 20;
const MAX_RULES_FILE_KB = 512;
const MAX_RULES = 5_000;
/** How many documents are looked for that one instruction file names. */
const MAX_NAMED_DOCUMENTS = 200;
const BYTES_PER_KB = 1024;
const MAX_NAMED_PATH_CHARS = 1_000;
const MAX_TITLE_CHARS = 300;
const MAX_SLUG_CHARS = 80;
const TAB_WIDTH = 4;

/** Words in the name of a document that say it holds rules, as in `CODING_STANDARDS.md`. */
const STANDARDS_WORDS: ReadonlySet<string> = new Set([
  'convention',
  'conventions',
  'engineering',
  'guideline',
  'guidelines',
  'principles',
  'rules',
  'standard',
  'standards',
  'style',
  'styleguide',
]);

const RULE_ID = String.raw`[A-Z]{1,12}(?:-[A-Z]{1,12}){0,3}-?\d{1,5}(?:\.\d{1,3}){0,3}`;
const WHOLE_ID = new RegExp(`^${RULE_ID}$`);
/** What parts an id from its title. A full stop inside a word, as in `S3.js`, does not. */
const SEPARATOR = String.raw`(?:\s?[—–:]|\s?\.(?!\w)|\s-\s)`;
/** Brackets, bold or a separator set the id apart: `UTF-8 files` begins with no id. */
const HEADING_ID = new RegExp(
  String.raw`^(?:\*\*)?\[?(${RULE_ID})(?:\]|\*\*|${SEPARATOR})`
);
/** The id is all that is bold, or a separator parts it from a title in the same bold. */
const BOLD_ID = new RegExp(
  String.raw`^\*\*\[?(${RULE_ID})\]?(?:\*\*|${SEPARATOR})`
);
const AFTER_ID = /^[\s—–:.)*-]+/;

const LINK = /\[([^[\]]*)\]\(([^()]*)\)/g;
const HEADING = /^ {0,3}(#{1,6})\s+(\S.*)$/;
const LIST_ITEM = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?(\S.*)$/;
/** Takes all the marks or none: trying each shorter fence takes time that grows with the square of a long one. */
const FENCE = /^[\s>]*(`{3,}(?!`)|~{3,}(?!~))(.*)$/;
const COMMENT_START = '<!--';
const COMMENT_END = '-->';
/** How much of its start a comment cannot end in: `<!-->` is a whole comment. */
const COMMENT_OPENING = '<!';
const CODE_MARKS = /`+/g;
const CODE_OR_COMMENT = new RegExp(
  `${CODE_MARKS.source}|${COMMENT_START}`,
  'g'
);

const REQUIRES =
  /\b(?:must|never|always|shall|should|do not|don['’]t|may not|avoid|prefer|make sure|ensure)\b/i;
const RULES_HEADING =
  /\b(?:rules?|conventions?|guidelines?|standards?|principles?|practices|style|must|never|always|do not|don['’]ts?)\b/i;
const LETTER = /\p{L}/u;

const ENFORCED_BY = /\b(?:enforced|checked|caught|verified) by\b/i;
const ENFORCES = /\benforces?\b/i;
/** All that may stand before "enforced by" where a command counts alone. Any other word may limit what it covers. */
const PLAIN_SUBJECT =
  /^(?:(?:this|that|it|these|those|they|(?:this|the|these) rules?) (?:is|are))?$/i;
/** All that may follow "enforces" where a command counts alone. */
const PLAIN_OBJECT = /^(?:this|that|it|these|those|them)(?: rules?)?$/i;
/** Ends the words before "enforced by" or "enforce" that deny it outright: "not fully" only limits it. */
const DENIED =
  /(?:\b(?:not|cannot|never|no)|n['’]t)(?: (?:be|been|yet|longer))*$/i;
/** What besides a command a clause can be about, as in "a review of what lint says". */
const OTHER_ENFORCER =
  /\b(?:tests?|review(?:ed|er|ers|s)?|hand|person|people|humans?)\b/;
const TOOLS: Readonly<Record<RuleCommand, readonly string[]>> = {
  lint: [
    'biome',
    'clippy',
    'eslint',
    'oxlint',
    'pylint',
    'rubocop',
    'ruff',
    'stylelint',
    'tslint',
  ],
  typecheck: ['mypy', 'pyright', 'tsc'],
};
/** The general words, which stand for whatever command of that kind the project has. */
const COMMAND_WORDS: Readonly<Record<RuleCommand, string>> = {
  lint: String.raw`lint(?:er|ing)?`,
  typecheck: String.raw`type-?\s?check(?:er|ing|s)?|compiler`,
};
const COMMAND = new RegExp(
  String.raw`\b(?:${RULE_COMMANDS.map(
    kind => `(?<${kind}>${[COMMAND_WORDS[kind], ...TOOLS[kind]].join('|')})`
  ).join('|')})\b`,
  'gi'
);
const WHOLE_COMMAND = new RegExp(`^${COMMAND.source}$`, 'i');
const ENFORCER = new RegExp(`${COMMAND.source}|${OTHER_ENFORCER.source}`, 'gi');
/** Says, beside the sentence that names a command, that the command does not cover the whole rule. */
const LIMITS = new RegExp(
  String.raw`${OTHER_ENFORCER.source}|\b(?:only|half|parts?|partly|some|most|rest|except|unless)\b`,
  'i'
);
/** The plugins whose lint rules are written `plugin/name`. Any other name before a slash could be a folder. */
const LINT_PLUGINS = [
  'eslint',
  'import',
  'jest',
  'jsdoc',
  'jsx-a11y',
  'n',
  'oxc',
  'promise',
  'react',
  'react-hooks',
  'typescript',
  'unicorn',
  'vitest',
  'vue',
] as const;
/** The name of a check of a command: `no-any`, `typescript/no-any`, `@scope/x`, or an id in brackets, as `[D1]`. */
const CHECK_NAME = new RegExp(
  String.raw`^(?:\[${RULE_ID}\]|(?:@[\w-]+/|(?:${LINT_PLUGINS.join('|')})/)?\w[\w-]*)$`
);
/** What a text calls a check of a command, as in "the lint rule". */
const CHECK = /\b(?:checks?|rules?)\b/i;
/** Inline code. Where its end is missing it is the rest of the text. */
const INLINE_CODE = /`([^`]*)(?:`|$)/g;
const STRUCK_OUT = /(?<!~)~~(?=[^\s~])(?:[^~]|~(?!~))*(?<=\S)~~(?!~)/g;
/** Words beside a command that name nothing. */
const FILLER = /\b(?:an?|the|by)\b/gi;
const WORD = /[\p{L}\p{N}]/u;
const BEFORE_WORDS = /^[^\p{L}\p{N}]+/u;
/** Found from the end of the text: a pattern for what follows the words would try each mark of a long run as its start. */
const TO_LAST_WORD = new RegExp(`^.*${WORD.source}`, 'su');
/** Ends a part of what is said to enforce a rule. A part joined by "or" shares the "not" before it. */
const CLAUSE_END = /[;,()[\]]|[.!?](?=\s|$)|\band\b/i;
const ALTERNATIVE = /\bor\b/i;
/** The end of "lint cannot fully", which limits what enforces a rule, or of "review, not lint", which leaves one out. */
const NEGATED_END = /(?:\b(?:not|cannot|never)|n['’]t) [\p{L}\p{N}-]+$/iu;
/** A word that a hyphen joins to another is part of a name, as in the lint rule `no-any`. */
const NEGATED = /(?<!\w-)\b(?:not|cannot|never|no|nothing)\b(?!-\w)|n['’]t\b/i;
const PARENTHESES = /\(([^()]*)\)/g;
const SENTENCE_END = /(?<!\b(?:e\.g|i\.e|etc|vs))[.!?](?=\s|$)/;
/** Begins a part of a rule that explains it, as `**Why:**` does. */
const EXPLANATION = /\*\*[^*]{1,40}:\*\*/;
/** Begins the reason for a rule, which limits nothing. */
const WHY = /\*\*Why:\*\*/i;

/** A heading, a list item or a paragraph, its lines joined. */
interface Block {
  readonly kind: 'heading' | 'item' | 'paragraph';
  /** The level of a heading; how far anything else is indented. */
  readonly depth: number;
  readonly line: number;
  readonly text: string;
}

function indentOf(line: string): number {
  let width = 0;
  for (const char of line) {
    if (char === '\t') width += TAB_WIDTH;
    else if (char === ' ') width += 1;
    else break;
  }
  return width;
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Where the inline code that `marks` opened ends in a line, or -1 where it does not. */
function codeEnd(line: string, from: number, marks: string): number {
  const runs = new RegExp(CODE_MARKS);
  runs.lastIndex = from;
  for (let run = runs.exec(line); run !== null; run = runs.exec(line))
    if (run[0] === marks) return runs.lastIndex;
  return -1;
}

/** Where runs of backticks, by their lengths, stand last. */
type LastRuns = ReadonlyMap<number, number>;

interface CodeMarks {
  /** The place in a line where the last run of each length begins. */
  readonly runsOf: (line: string) => LastRuns;
  /** Whether inline code opened by a run of `length` ends in the lines from `from` on, before another block begins. */
  readonly endsBelow: (from: number, length: number) => boolean;
}

/** The runs of backticks of each line and paragraph, collected once however many of them are asked for. */
function codeMarksOf(lines: readonly string[]): CodeMarks {
  let read: {readonly line: string; readonly runs: LastRuns} | null = null;
  const runsOf = (line: string): LastRuns => {
    if (read?.line === line) return read.runs;
    const runs = new Map<number, number>();
    for (const {0: run, index} of line.matchAll(CODE_MARKS)) {
      runs.set(run.length, index);
    }
    read = {line, runs};
    return runs;
  };
  /** The lines from `start` up to `end`, with the last line that holds a run of each length. */
  let part = {start: -1, end: -1, lineOf: new Map<number, number>()};
  const collect = (start: number): void => {
    const lineOf = new Map<number, number>();
    let end = start;
    for (; end < lines.length; end += 1) {
      const line = lines[end] ?? '';
      const isOtherBlock =
        line.trim() === '' ||
        [HEADING, LIST_ITEM, FENCE].some(block => block.test(line));
      if (isOtherBlock) break;
      for (const {0: run} of line.matchAll(CODE_MARKS)) {
        lineOf.set(run.length, end);
      }
    }
    part = {start, end, lineOf};
  };
  return {
    runsOf,
    endsBelow: (from, length) => {
      const isCollected =
        from === part.start || (from > part.start && from < part.end);
      if (!isCollected) collect(from);
      return (part.lineOf.get(length) ?? -1) >= from;
    },
  };
}

/** The lines of a Markdown text as a reader sees them: those of code blocks are empty, and comments are taken out. */
function proseLines(text: string): readonly string[] {
  let fence: string | null = null;
  let inComment = false;
  /** The marks that opened the inline code being read. */
  let code: string | null = null;
  const lines = lf(stripBom(text)).split('\n');
  const {runsOf, endsBelow} = codeMarksOf(lines);
  return lines.map((line, index) => {
    if (!inComment && code === null) {
      const [, marks = '', info = ''] = FENCE.exec(line) ?? [];
      if (fence !== null) {
        if (marks.startsWith(fence) && info.trim() === '') fence = null;
        return '';
      }
      if (marks !== '' && !(marks.startsWith('`') && info.includes('`'))) {
        fence = marks;
        return '';
      }
    }
    let prose = '';
    let at = 0;
    while (at < line.length) {
      if (inComment) {
        const end = line.indexOf(COMMENT_END, at);
        if (end === -1) break;
        inComment = false;
        at = end + COMMENT_END.length;
      } else if (code !== null) {
        const end = codeEnd(line, at, code);
        const to = end === -1 ? line.length : end;
        prose += line.slice(at, to);
        if (end !== -1) code = null;
        at = to;
      } else {
        CODE_OR_COMMENT.lastIndex = at;
        const next = CODE_OR_COMMENT.exec(line);
        if (next === null) return prose + line.slice(at);
        const [found] = next;
        prose += line.slice(at, next.index);
        if (found === COMMENT_START) {
          inComment = true;
          at = next.index + COMMENT_OPENING.length;
        } else {
          prose += found;
          at = next.index + found.length;
          if (
            (runsOf(line).get(found.length) ?? -1) >= at ||
            endsBelow(index + 1, found.length)
          )
            code = found;
        }
      }
    }
    return prose;
  });
}

function blocksOf(text: string): readonly Block[] {
  const blocks: Block[] = [];
  let open: (Omit<Block, 'text'> & {readonly lines: string[]}) | null = null;
  const close = (): void => {
    if (open === null) return;
    const {lines, ...block} = open;
    blocks.push({...block, text: squash(lines.join(' '))});
    open = null;
  };
  for (const [index, line] of proseLines(text).entries()) {
    const at = index + 1;
    if (line.trim() === '') {
      close();
      continue;
    }
    const [, marks, heading] = HEADING.exec(line) ?? [];
    if (marks !== undefined && heading !== undefined) {
      close();
      blocks.push({
        kind: 'heading',
        depth: marks.length,
        line: at,
        text: squash(heading.replace(/\s#+\s*$/, '')),
      });
      continue;
    }
    const item = LIST_ITEM.exec(line)?.[2];
    if (item !== undefined) {
      close();
      open = {kind: 'item', depth: indentOf(line), line: at, lines: [item]};
    } else if (open === null) {
      open = {
        kind: 'paragraph',
        depth: indentOf(line),
        line: at,
        lines: [line],
      };
    } else {
      open.lines.push(line);
    }
  }
  close();
  return blocks;
}

/** Applies `change` to the text outside inline code, and `code` to the text inside it. */
function outsideCode(
  text: string,
  change: (prose: string) => string,
  code: (span: string) => string = span => span
): string {
  return text
    .split('`')
    .map((part, index) => (index % 2 === 0 ? change(part) : code(part)))
    .join('`');
}

/** The text with its inline code hidden, at the same length: a place found in one is that place in the other. */
function codeMasked(text: string): string {
  return outsideCode(
    text,
    prose => prose,
    span => '_'.repeat(span.length)
  );
}

function withoutStruckOut(text: string): string {
  let kept = '';
  let from = 0;
  for (const struck of codeMasked(text).matchAll(STRUCK_OUT)) {
    kept += text.slice(from, struck.index);
    from = struck.index + struck[0].length;
  }
  return kept + text.slice(from);
}

/** The first sentence of a rule, without its emphasis and with its links as their words. */
function titleOf(text: string): string {
  const plain = outsideCode(text.replace(LINK, '$1'), prose =>
    prose.replaceAll('**', '')
  );
  const end = SENTENCE_END.exec(codeMasked(plain));
  const sentence = (
    end === null ? plain : plain.slice(0, end.index + 1)
  ).trim();
  return sentence.length <= MAX_TITLE_CHARS
    ? sentence
    : `${sentence.slice(0, MAX_TITLE_CHARS - 1)}…`;
}

function slugOf(title: string): string {
  const words = title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  let slug = '';
  for (const word of words) {
    const longer = slug === '' ? word : `${slug}-${word}`;
    if (slug !== '' && longer.length > MAX_SLUG_CHARS) break;
    slug = longer;
  }
  return slug.slice(0, MAX_SLUG_CHARS);
}

/** The ids in the brackets that hold nothing else, as `(N1, R-5)`, before the rule is explained. */
function restatedIn(text: string, own: string | null): readonly string[] {
  const statement = text.slice(0, EXPLANATION.exec(text)?.index);
  const ids = new Set<string>();
  for (const [, inside = ''] of statement.matchAll(PARENTHESES)) {
    const named = inside.split(/[,;]/).map(one => one.trim());
    if (!named.every(one => WHOLE_ID.test(one))) continue;
    for (const id of named) if (id !== own) ids.add(id);
  }
  return [...ids];
}

/** Inline code as one word, which ends or denies nothing. */
function asWord(span: string): string {
  return span.replace(/[^\p{L}\p{N}]+/gu, '-');
}

/** The sentences of a text without its marks. Only the names of checks are left as inline code; any other is a word. */
function sentencesOf(text: string): readonly string[] {
  const named = text
    .replace(LINK, '$1')
    .replace(INLINE_CODE, (code, span: string) =>
      CHECK_NAME.test(span) && !WHOLE_COMMAND.test(span) ? code : asWord(span)
    );
  return outsideCode(named, prose => prose.replace(/[*_]/g, '')).split(
    SENTENCE_END
  );
}

/** How deep in brackets a text ends that begins `depth` deep. */
function bracketsAfter(prose: string, depth: number): number {
  let open = depth;
  for (const char of prose) {
    if (char === '(') open += 1;
    else if (char === ')') open = Math.max(0, open - 1);
  }
  return open;
}

/** The sentences of a text in words alone, without the names of checks that stand in brackets. */
function plainSentences(text: string): readonly string[] {
  let depth = 0;
  // In brackets, the name of a check says no more than the command before it; a folder or a file limits it.
  return sentencesOf(text).map(sentence =>
    outsideCode(
      sentence,
      prose => {
        depth = bracketsAfter(prose, depth);
        return prose;
      },
      name => (depth > 0 ? '' : asWord(name))
    ).replaceAll('`', '')
  );
}

/**
 * The names of checks that a rule's text gives. One of a single word, or the id of a rule, counts only where it stands
 * alone, or in a sentence on a command that has it in brackets or speaks of a check: elsewhere it can be a word of the
 * language, as `any`, or a reference.
 */
function checksIn(text: string, own: string): readonly string[] {
  return sentencesOf(text).flatMap(sentence => {
    const names: Array<{readonly name: string; readonly inBrackets: boolean}> =
      [];
    let depth = 0;
    const words = outsideCode(
      sentence,
      prose => {
        depth = bracketsAfter(prose, depth);
        return prose;
      },
      name => {
        names.push({name, inBrackets: depth > 0});
        return '';
      }
    );
    const alone = !WORD.test(words);
    const onCommand = words.search(COMMAND) !== -1;
    const onCheck = onCommand && CHECK.test(words);
    return names
      .filter(({name, inBrackets}) => {
        const id = name.replace(/^\[|\]$/g, '');
        if (id === own) return false;
        const isPlain = !/[-/]/.test(id) || WHOLE_ID.test(id);
        return !isPlain || alone || onCheck || (onCommand && inBrackets);
      })
      .map(({name}) => name);
  });
}

/** Words without the spaces and punctuation around them. */
function trimmed(words: string): string {
  return TO_LAST_WORD.exec(words.replace(BEFORE_WORDS, ''))?.[0] ?? '';
}

interface Enforcers extends Pick<Rule, 'enforcedBy' | 'partly'> {
  readonly tools: readonly NamedTool[];
}

/** Names no command, and keeps those named elsewhere from counting alone. */
const LIMIT: Enforcers = {enforcedBy: [], partly: true, tools: []};

function joined(all: readonly Enforcers[]): Enforcers {
  return {
    enforcedBy: RULE_COMMANDS.filter(command =>
      all.some(one => one.enforcedBy.includes(command))
    ),
    partly: all.some(one => one.partly),
    tools: [
      ...new Map(
        all.flatMap(one => one.tools).map(tool => [tool.name, tool])
      ).values(),
    ],
  };
}

/** What a list of enforcers names, without the parts that say what does not enforce the rule. */
function enforcersNamed(list: string): Enforcers {
  const clauses = list.split(CLAUSE_END);
  const affirmed = clauses.filter(clause => !NEGATED.test(clause));
  const found = new Set<RuleCommand>();
  const tools: NamedTool[] = [];
  let other = affirmed.length < clauses.length;
  for (const clause of affirmed.flatMap(one => one.split(ALTERNATIVE))) {
    other ||= WORD.test(clause.replace(COMMAND, '').replace(FILLER, ''));
    for (const {0: word, groups} of clause.matchAll(ENFORCER)) {
      const command = RULE_COMMANDS.find(one => groups?.[one] !== undefined);
      if (command === undefined) break;
      found.add(command);
      const name = word.toLowerCase();
      if (TOOLS[command].includes(name)) tools.push({command, name});
    }
  }
  return {enforcedBy: [...found], partly: other, tools};
}

/** What a sentence says enforces its rule; null where it does not speak of enforcing. */
function enforcersInSentence(sentence: string): Enforcers | null {
  const [before = '', ...lists] = sentence.split(ENFORCED_BY);
  if (lists.length > 0) {
    const subject = trimmed(before);
    if (DENIED.test(subject)) return LIMIT;
    const named = joined(lists.map(enforcersNamed));
    return {...named, partly: named.partly || !PLAIN_SUBJECT.test(subject)};
  }
  const [enforcers = '', ...objects] = sentence.split(ENFORCES);
  if (objects.length === 0) return null;
  const subject = trimmed(enforcers);
  if (DENIED.test(subject)) return LIMIT;
  const affirmed = subject.replace(NEGATED_END, '');
  const named = enforcersNamed(affirmed);
  const plain =
    affirmed === subject &&
    objects.every(one => PLAIN_OBJECT.test(trimmed(one)));
  return {...named, partly: named.partly || !plain};
}

/** What one block of a rule says enforces it. `follows` is whether a block before it said so already. */
function enforcersInBlock(
  text: string,
  follows: boolean
): readonly Enforcers[] {
  const said: Enforcers[] = [];
  let limited = false;
  for (const [index, part] of text.split(WHY).entries()) {
    let isReason = index > 0;
    for (const sentence of plainSentences(part)) {
      const enforcers = enforcersInSentence(sentence);
      if (enforcers !== null) {
        said.push(enforcers);
        isReason = false;
      } else if (!isReason) {
        // Right after "Enforced by lint." any words may limit it, as in "Then CI."
        limited ||=
          LIMITS.test(sentence) || (said.length > 0 && WORD.test(sentence));
      }
    }
  }
  return limited && (follows || said.length > 0) ? [...said, LIMIT] : said;
}

/**
 * What the blocks of a rule say enforces it: "Enforced by: **lint**; **review**." Whatever is not plainly a command
 * alone makes it `partly`, so that a clean run of the command never counts as proof. A block before the first that says
 * so states the rule, and limits nothing. Text that is struck out says nothing.
 */
function enforcersIn(
  blocks: readonly string[],
  own: string
): Pick<Rule, 'enforcedBy' | 'partly' | 'tools' | 'checks'> {
  const texts = blocks.map(withoutStruckOut);
  const said: Enforcers[] = [];
  for (const text of texts)
    said.push(...enforcersInBlock(text, said.length > 0));
  const {enforcedBy, partly, tools} = joined(said);
  if (enforcedBy.length === 0) return {enforcedBy, partly: false};
  const checks = [...new Set(texts.flatMap(text => checksIn(text, own)))];
  return {
    enforcedBy,
    partly,
    ...(tools.length === 0 ? {} : {tools}),
    ...(checks.length === 0 ? {} : {checks}),
  };
}

/** The id a block begins with, and the text after it. */
function idOf(
  block: Block
): {readonly id: string; readonly rest: string} | null {
  const isHeading = block.kind === 'heading';
  // The brackets of a link are not brackets around an id.
  const text = isHeading ? block.text.replace(LINK, '$1') : block.text;
  const match = (isHeading ? HEADING_ID : BOLD_ID).exec(text);
  const id = match?.[1];
  if (match === null || id === undefined) return null;
  // What closes the bold of the id is cut with it, so what is left opens and closes its own.
  const rest = text.slice(match[0].length).replace(AFTER_ID, '');
  return {id, rest: rest === '' ? id : rest};
}

/** Whether a block is part of the rule that `start` begins, and so no rule of its own. */
function isPartOf(start: Block, block: Block): boolean {
  if (start.kind === 'item')
    return block.kind !== 'heading' && block.depth > start.depth;
  return (
    block.kind !== 'heading' ||
    (start.kind === 'heading' && block.depth > start.depth)
  );
}

/**
 * The rules written in a Markdown text, in order: headings and bold words that begin with an id, and list items that
 * require something, repeat a rule of another file or stand under a heading that names rules, at any depth below it.
 * Those list items have no id of their own and get one from the file and their words. Tables, plain paragraphs and
 * underlined headings are not read.
 */
export function parseRules(file: string, text: string): readonly Rule[] {
  const rules: Rule[] = [];
  const slugs = new Map<string, number>();
  /** The level of the heading that names rules, while what is read stands under it. */
  let rulesLevel: number | null = null;
  let open: {
    readonly start: Block;
    readonly rule: Omit<Rule, 'enforcedBy' | 'partly' | 'tools' | 'checks'>;
    readonly texts: string[];
  } | null = null;
  const close = (): void => {
    if (open === null) return;
    rules.push({...open.rule, ...enforcersIn(open.texts, open.rule.id)});
    open = null;
  };
  const ownId = (title: string): string => {
    const slug = slugOf(title);
    const count = (slugs.get(slug) ?? 0) + 1;
    slugs.set(slug, count);
    return `${file}#${slug}${count === 1 ? '' : `-${count}`}`;
  };
  const blocks = blocksOf(text);
  const written = new Set(blocks.flatMap(block => idOf(block)?.id ?? []));
  for (const block of blocks) {
    if (
      block.kind === 'heading' &&
      (rulesLevel === null || block.depth <= rulesLevel)
    ) {
      // The title of a document that numbers its rules covers its introduction, which is not one of them.
      const isTitle = block.depth === 1 && written.size > 0;
      rulesLevel =
        !isTitle && RULES_HEADING.test(block.text) ? block.depth : null;
    }
    const named = idOf(block);
    if (named === null && open !== null && isPartOf(open.start, block)) {
      open.texts.push(block.text);
      continue;
    }
    close();
    const words = outsideCode(
      block.text,
      prose => prose,
      () => ''
    );
    const restates = restatedIn(block.text, named?.id ?? null);
    const requires =
      block.kind === 'item' &&
      LETTER.test(block.text) &&
      (rulesLevel !== null ||
        REQUIRES.test(words) ||
        restates.some(id => !written.has(id)));
    if (named === null && !requires) continue;
    const title = titleOf(named?.rest ?? block.text);
    open = {
      start: block,
      rule: {
        id: named?.id ?? ownId(title),
        title,
        file,
        line: block.line,
        restates,
      },
      texts: [block.text],
    };
  }
  close();
  return rules;
}

/** Whether a path's file name says that it is a document of rules. */
function isStandardsDocument(file: string): boolean {
  const name = path.posix.basename(file).toLowerCase();
  return (
    name.endsWith('.md') &&
    name
      .slice(0, -'.md'.length)
      .split(/[^a-z]+/)
      .some(word => STANDARDS_WORDS.has(word))
  );
}

/** The paths of standards documents a text names, as written: the target of a link, or a path in prose or inline code. */
function standardsNamedIn(text: string): readonly string[] {
  const prose = proseLines(text).join('\n').replace(LINK, ' $2 ');
  const named = new Set<string>();
  for (const word of prose.split(/[\s`"'()[\]<>,;|]+/)) {
    if (word.length > MAX_NAMED_PATH_CHARS || word.includes(':')) continue;
    const file = toPosix(
      withoutTrailing(word.split('#')[0] ?? '', /[.!?*]/).replace(
        /^(?:\*\*(?!\/))?@?/,
        ''
      )
    );
    // An absolute path is none of the project's, and on Windows it can name another machine.
    if (!file.startsWith('/') && isStandardsDocument(file)) named.add(file);
  }
  return [...named];
}

/** A path the project's root or the folder of the file naming it leads to, relative to the root; null where neither has it. */
function existingFile(
  root: string,
  from: string,
  named: string
): string | null {
  for (const folder of [path.posix.dirname(from), '.']) {
    const relative = path.posix.join(folder, named);
    if (relative.startsWith('../') || leadsOutside(root, relative)) continue;
    if (fs.existsSync(path.join(root, relative))) return relative;
  }
  return null;
}

type ReadText =
  | {readonly ok: true; readonly text: string}
  | {readonly ok: false; readonly problem: string}
  | {readonly ok: false; readonly problem: null};

/** The text of a file of the project; no problem is given where there is no such file. */
function readRulesFile(root: string, file: string): ReadText {
  const absolute = path.join(root, file);
  try {
    if (leadsOutside(root, file))
      return {ok: false, problem: 'it leads outside the project'};
    const stat = fs.statSync(absolute);
    if (!stat.isFile()) return {ok: false, problem: 'it is not a file'};
    if (stat.size > MAX_RULES_FILE_KB * BYTES_PER_KB) {
      return {
        ok: false,
        problem: `it is larger than the ${MAX_RULES_FILE_KB} KB that are read`,
      };
    }
    return {ok: true, text: fs.readFileSync(absolute, 'utf8')};
  } catch (error) {
    const missing = errorCode(error) === 'ENOENT';
    return {ok: false, problem: missing ? null : whyUnread(error)};
  }
}

/** The same for two names of one file, whatever the letter case and by whichever links. */
function identityOf(root: string, file: string): string {
  // Nothing outside the project is asked for, so there the name is all there is.
  if (leadsOutside(root, file)) return file;
  const absolute = path.join(root, file);
  try {
    const {dev, ino} = fs.statSync(absolute, {bigint: true});
    // Some file systems number no file.
    if (ino !== 0n) return `${dev}:${ino}`;
  } catch {
    // Not there, or not to be looked at, which is said where it is read.
  }
  return realPathOf(absolute, root);
}

interface RulesDocuments {
  readonly documents: ReadonlyArray<{
    readonly file: string;
    readonly text: string;
  }>;
  readonly unread: readonly UnreadFile[];
}

function readDocuments(root: string): RulesDocuments {
  const documents: Array<{file: string; text: string}> = [];
  const unread: UnreadFile[] = [];
  // A project may link CLAUDE.md to AGENTS.md, or name it in other letter case, which is one file of rules.
  const seen = new Set<string>();
  const read = (file: string): void => {
    const identity = identityOf(root, file);
    if (seen.has(identity)) return;
    const found = readRulesFile(root, file);
    if (!found.ok && found.problem === null) return;
    seen.add(identity);
    if (!found.ok) {
      unread.push({file, problem: found.problem});
    } else if (documents.length >= MAX_RULES_FILES) {
      unread.push({
        file,
        problem: `only the first ${MAX_RULES_FILES} rules files are read`,
      });
    } else {
      documents.push({file, text: found.text});
    }
  };
  for (const file of INSTRUCTION_FILES) read(file);
  for (const {file, text} of [...documents]) {
    const allNamed = standardsNamedIn(text);
    if (allNamed.length > MAX_NAMED_DOCUMENTS) {
      unread.push({
        file,
        problem: `only the first ${MAX_NAMED_DOCUMENTS} documents it names are looked for`,
      });
    }
    for (const named of allNamed.slice(0, MAX_NAMED_DOCUMENTS)) {
      const standards = existingFile(root, file, named);
      if (standards !== null) read(standards);
    }
  }
  return {documents, unread};
}

/** The agent instruction files of a project and the standards documents they name, with every rule written in them. */
export function readRules(
  root: string
): RulesFiles & {readonly rules: readonly Rule[]} {
  const {documents, unread: unreadFiles} = readDocuments(root);
  const unread = [...unreadFiles];
  const rules: Rule[] = [];
  for (const {file, text} of documents) {
    const found = parseRules(file, text);
    const left = MAX_RULES - rules.length;
    if (found.length > left) {
      unread.push({
        file,
        problem: `only the first ${MAX_RULES} rules are read`,
      });
    }
    rules.push(...found.slice(0, left));
  }
  return {
    files: documents.map(one => one.file),
    lookedFor: INSTRUCTION_FILES,
    unread,
    rules,
  };
}

/** A control of a rule pack, as a rule. A control of the bundled library stands in no file of the project: it has no line. */
export interface PackRule extends Omit<Rule, 'line'> {
  readonly line: number | null;
}

/** The line on which each `"id": "…"` of a JSON text stands, the first where an id stands on several. */
function idLines(json: string): ReadonlyMap<string, number> {
  const lines = new Map<string, number>();
  let line = 1;
  let from = 0;
  for (const match of json.matchAll(/"id"\s*:\s*"([^"]*)"/g)) {
    for (;;) {
      const next = json.indexOf('\n', from);
      if (next === -1 || next >= match.index) break;
      line += 1;
      from = next + 1;
    }
    const id = match[1] ?? '';
    if (!lines.has(id)) lines.set(id, line);
  }
  return lines;
}

/**
 * The controls of the rule packs a project has taken up, as rules: those of the packs a person approved as they now
 * stand and, where the project has a standards profile, those of the bundled library, under that profile. `signoffs`
 * are the sign-offs in force. A pack or profile that cannot be read is named in `unread`.
 */
export function readPackRules(
  root: string,
  signoffs: readonly Signoff[],
  packs: ReadonlyArray<ReadDocument<ProjectPack>> = readProjectPacks(root)
): {
  readonly rules: readonly PackRule[];
  readonly unread: readonly UnreadFile[];
} {
  const profile = readProfile(root);
  const ruleOf = (
    control: {readonly id: string; readonly title: string},
    file: string,
    line: number | null
  ): PackRule => ({
    id: control.id,
    title: control.title,
    file,
    line,
    enforcedBy: [],
    partly: false,
    restates: [],
  });
  const bodies = new Map(
    packs.flatMap(one => (one.ok ? [[one.path, one.body] as const] : []))
  );
  const fromPacks = approvedPacks(packs, signoffs).approved.flatMap(one => {
    const lines = idLines(bodies.get(one.path) ?? '');
    return one.pack.controls.map(control =>
      ruleOf(control, one.path, lines.get(control.id) ?? null)
    );
  });
  const fromLibrary = profile.found
    ? bundledLibrary().library.controls.map(control =>
        ruleOf(control, PROFILE_FILE, null)
      )
    : [];
  const documents = profile.found ? [...packs, profile.document] : packs;
  return {
    rules: [...fromPacks, ...fromLibrary],
    unread: documents.flatMap(one =>
      one.ok ? [] : [{file: one.path, problem: one.problem}]
    ),
  };
}
