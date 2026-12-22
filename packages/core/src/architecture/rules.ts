import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  errorCode,
  isInside,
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
} from '../standards/project.js';
import type {Signoff} from '../standards/record.js';
import {approvedPacks} from '../standards/resolve.js';

/** The kinds of command a rule's text can name as what enforces it. */
export const RULE_COMMANDS = ['lint', 'typecheck'] as const;
export type RuleCommand = (typeof RULE_COMMANDS)[number];

/** A rule a project has written, with where it stands. */
export interface Rule {
  readonly id: string;
  readonly title: string;
  readonly file: string;
  readonly line: number;
  readonly enforcedBy: readonly RuleCommand[];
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
const HEADING_ID = new RegExp(String.raw`^(?:\*\*)?\[?(${RULE_ID})(?!\w)\]?`);
/** The id is all that is bold, or a separator parts it from a title in the same bold. */
const BOLD_ID = new RegExp(
  String.raw`^\*\*\[?(${RULE_ID})\]?(?:\*\*|\s?[—–:.]|\s-\s)`
);
const AFTER_ID = /^[\s—–:.)*-]+/;

const LINK = /\[([^[\]]*)\]\(([^()]*)\)/g;
const HEADING = /^ {0,3}(#{1,6})\s+(\S.*)$/;
const LIST_ITEM = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?(\S.*)$/;
const FENCE = /^[\s>]*(`{3,}|~{3,})(.*)$/;
const COMMENT_START = '<!--';
const COMMENT_END = '-->';

const REQUIRES =
  /\b(?:must|never|always|shall|should|do not|don['’]t|may not|avoid|prefer|make sure|ensure)\b/i;
const RULES_HEADING =
  /\b(?:rules?|conventions?|guidelines?|standards?|principles?|practices|style|must|never|always|do not|don['’]ts?)\b/i;
const LETTER = /\p{L}/u;

const ENFORCED_BY =
  /(?<!\b(?:not|never) )\b(?:enforced|checked|caught|verified) by\b/gi;
/** What can enforce a rule. The first one a clause names is the one it is about. */
const ENFORCER =
  /\b(?:(?<lint>(?:es|ox|py|style|ts)?lint(?:er|ing)?|biome|clippy|rubocop|ruff)|(?<typecheck>tsc|type-?\s?check(?:er|ing|s)?|compiler|mypy|pyright)|tests?|review(?:er|ers|s)?|hand|person|people)\b/i;
const NEGATED = /\b(?:not|cannot|never|no|nothing)\b|n['’]t\b/i;
const PARENTHESES = /\(([^()]*)\)/g;
const SENTENCE_END = /(?<!\b(?:e\.g|i\.e|etc|vs))[.!?](?=\s|$)/;
/** Begins a part of a rule that explains it, as `**Why:**` does. */
const EXPLANATION = /\*\*[^*]{1,40}:\*\*/;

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

/** The lines of a Markdown text that a reader sees as prose: those of code blocks and comments are empty. */
function proseLines(text: string): readonly string[] {
  let fence: string | null = null;
  let inComment = false;
  return lf(stripBom(text))
    .split('\n')
    .map(line => {
      if (inComment) {
        inComment = !line.includes(COMMENT_END);
        return '';
      }
      const [, marks = '', info = ''] = FENCE.exec(line) ?? [];
      if (fence !== null) {
        if (marks.startsWith(fence) && info.trim() === '') fence = null;
        return '';
      }
      if (marks !== '' && !(marks.startsWith('`') && info.includes('`'))) {
        fence = marks;
        return '';
      }
      if (line.trimStart().startsWith(COMMENT_START)) {
        inComment = !line.includes(COMMENT_END);
        return '';
      }
      return line;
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

/** The first sentence of a rule, without its emphasis and with its links as their words. */
function titleOf(text: string): string {
  const plain = outsideCode(text.replace(LINK, '$1'), prose =>
    prose.replaceAll('**', '')
  );
  // The same length, so that a place found in one is that place in the other.
  const masked = outsideCode(
    plain,
    prose => prose,
    span => '_'.repeat(span.length)
  );
  const end = SENTENCE_END.exec(masked);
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

/** The commands the blocks of a rule say enforce it: "Enforced by: **lint**; **review**." */
function enforcersIn(texts: readonly string[]): readonly RuleCommand[] {
  const found = new Set<RuleCommand>();
  for (const text of texts) {
    const plain = text.replace(PARENTHESES, '').replace(/[*_`]/g, '');
    for (const phrase of plain.split(ENFORCED_BY).slice(1)) {
      const statement = phrase.slice(0, SENTENCE_END.exec(phrase)?.index);
      for (const clause of statement.split(/[;,]|\band\b/)) {
        if (NEGATED.test(clause)) continue;
        const named = ENFORCER.exec(clause)?.groups;
        for (const command of RULE_COMMANDS)
          if (named?.[command] !== undefined) found.add(command);
      }
    }
  }
  return RULE_COMMANDS.filter(command => found.has(command));
}

/** The id a block begins with, and the text after it. */
function idOf(
  block: Block
): {readonly id: string; readonly rest: string} | null {
  const match = (block.kind === 'heading' ? HEADING_ID : BOLD_ID).exec(
    block.text
  );
  const id = match?.[1];
  if (match === null || id === undefined) return null;
  // What closes the bold of the id is cut with it, so what is left opens and closes its own.
  const rest = block.text.slice(match[0].length).replace(AFTER_ID, '');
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
 * The rules written in a Markdown text, in order: headings and bold words that begin with an id, then list items that
 * require something, repeat a rule of another file or stand under a heading that names rules. The last have no id of their own and get one from the
 * file and their words.
 */
export function parseRules(file: string, text: string): readonly Rule[] {
  const rules: Rule[] = [];
  const slugs = new Map<string, number>();
  let underRules = false;
  let open: {
    readonly start: Block;
    readonly rule: Omit<Rule, 'enforcedBy'>;
    readonly texts: string[];
  } | null = null;
  const close = (): void => {
    if (open === null) return;
    rules.push({...open.rule, enforcedBy: enforcersIn(open.texts)});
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
    if (block.kind === 'heading') {
      // The title of a document that numbers its rules covers its introduction, which is not one of them.
      const isTitle = block.depth === 1 && written.size > 0;
      underRules = !isTitle && RULES_HEADING.test(block.text);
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
      (underRules ||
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
    if (isStandardsDocument(file)) named.add(file);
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
    const absolute = path.resolve(root, folder, named);
    if (isInside(root, absolute) && fs.existsSync(absolute))
      return toPosix(path.relative(root, absolute));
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
    if (!isInside(root, absolute))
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
  // By real path: a project may link CLAUDE.md to AGENTS.md, which is one file of rules.
  const seen = new Set<string>();
  const read = (file: string): void => {
    const real = realPathOf(path.join(root, file));
    if (seen.has(real)) return;
    const found = readRulesFile(root, file);
    if (!found.ok && found.problem === null) return;
    seen.add(real);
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
    for (const named of standardsNamedIn(text)) {
      const standards = existingFile(root, file, named);
      if (standards !== null) read(standards);
    }
  }
  return {documents, unread};
}

function rulesFilesOf(found: RulesDocuments): RulesFiles {
  return {
    files: found.documents.map(one => one.file),
    lookedFor: INSTRUCTION_FILES,
    unread: found.unread,
  };
}

/** The agent instruction files of a project, with the standards documents they name. */
export function findRulesFiles(root: string): RulesFiles {
  return rulesFilesOf(readDocuments(root));
}

/** The rules files of a project, with every rule written in them. */
export function readRules(
  root: string
): RulesFiles & {readonly rules: readonly Rule[]} {
  const found = readDocuments(root);
  return {
    ...rulesFilesOf(found),
    rules: found.documents.flatMap(one => parseRules(one.file, one.text)),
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
  signoffs: readonly Signoff[]
): {
  readonly rules: readonly PackRule[];
  readonly unread: readonly UnreadFile[];
} {
  const packs = readProjectPacks(root);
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
