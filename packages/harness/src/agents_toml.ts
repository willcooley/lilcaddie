/**
 * Reading `agents.toml`, the file dotagents (github.com/getsentry/dotagents)
 * keeps at the repository root.
 *
 * looprig shares the file rather than inventing a second one. It reads three
 * things dotagents defines — `agents`, `defaultRepositorySource` and
 * `[trust]` — and two tables of its own:
 *
 *   [looprig]
 *   harnesses = ["claude", "gemini"]     which harnesses looprig writes for
 *
 *   [[commands]]                         a command to install
 *   name = "fix-issue"
 *   source = "myorg/agent-commands"      same forms as a dotagents skill source
 *   ref = "v1.2.0"                       optional: tag, branch or commit
 *   path = "prompts/fix.md"              optional: where it is in the source
 *
 * WHY THIS IS SAFE TO SHARE: dotagents parses the file with a schema that
 * drops top-level tables it does not know, and its commands edit the text in
 * place instead of rewriting it, so `[looprig]` and `[[commands]]` survive
 * `dotagents add`, `remove` and `install`. (Checked against dotagents 3.5.0.)
 * looprig, for its part, never rewrites the file: it creates it when absent
 * and appends its own table when that is missing.
 *
 * FAILURE DIRECTION: closed. A file that cannot be parsed, or a `[[commands]]`
 * entry that is malformed, stops with an error naming the problem. Everything
 * else in the file belongs to dotagents and is not judged here.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {parse as parseToml} from 'smol-toml';
import {z} from 'zod';

import {
  HARNESS_IDS,
  LooprigError,
  NAME_PATTERN,
  errorChain,
  isHarnessId,
  stripBom,
  type HarnessId,
} from '@looprig/shared';

export const AGENTS_TOML = 'agents.toml';

/** Hosts a shorthand `owner/repo` source may resolve to, as dotagents has them. */
export const REPOSITORY_HOSTS = ['github', 'gitlab'] as const;
export type RepositoryHost = (typeof REPOSITORY_HOSTS)[number];

const HOST_DOMAIN: Readonly<Record<RepositoryHost, string>> = {
  github: 'github.com',
  gitlab: 'gitlab.com',
};

/**
 * The dotagents agent id for each looprig harness. Gemini CLI has none:
 * dotagents does not support it, so it is named only in `[looprig]`.
 */
const DOTAGENTS_ID: Readonly<Record<HarnessId, string | null>> = {
  claude: 'claude',
  codex: 'codex',
  gemini: null,
  opencode: 'opencode',
};

const commandSchema = z.strictObject({
  name: z
    .string()
    .regex(NAME_PATTERN, 'must be lower case, digits and hyphens'),
  source: z.string().min(1),
  ref: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, 'must be a tag, branch or commit')
    .optional(),
  path: z.string().min(1).optional(),
});
export type CommandDeclaration = Readonly<z.infer<typeof commandSchema>>;

/** Only what looprig reads. The rest of the file is dotagents' and is kept loose. */
const agentsTomlSchema = z.looseObject({
  agents: z.array(z.string()).optional(),
  defaultRepositorySource: z.enum(REPOSITORY_HOSTS).optional(),
  trust: z
    .looseObject({
      allow_all: z.boolean().optional(),
      github_orgs: z.array(z.string()).optional(),
      github_repos: z.array(z.string()).optional(),
      git_domains: z.array(z.string()).optional(),
    })
    .optional(),
  looprig: z
    .strictObject({
      harnesses: z.array(z.enum(HARNESS_IDS)).min(1).optional(),
    })
    .optional(),
  commands: z.array(commandSchema).optional(),
});

/** Which sources may be fetched. Absent in the file means every source may. */
export interface TrustRules {
  readonly allowAll: boolean;
  readonly githubOrgs: readonly string[];
  readonly githubRepos: readonly string[];
  readonly gitDomains: readonly string[];
}

export interface AgentsToml {
  /** False when there is no `agents.toml`; every other field is then a default. */
  readonly exists: boolean;
  /**
   * The harnesses looprig should write for: `[looprig].harnesses`, else the
   * ones in `agents` that looprig knows, else null for "not stated".
   */
  readonly harnesses: readonly HarnessId[] | null;
  readonly defaultHost: RepositoryHost;
  /** Null when the file has no `[trust]` table: nothing is restricted. */
  readonly trust: TrustRules | null;
  readonly commands: readonly CommandDeclaration[];
  /** True when the file already has a `[looprig]` table. */
  readonly hasLooprigTable: boolean;
}

const ABSENT: AgentsToml = {
  exists: false,
  harnesses: null,
  defaultHost: 'github',
  trust: null,
  commands: [],
  hasLooprigTable: false,
};

function invalid(problem: string, hint: string, cause?: unknown): never {
  throw new LooprigError(`${AGENTS_TOML}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
    cause,
  });
}

/**
 * Reads the parts of `agents.toml` looprig uses.
 *
 * @param root The repository root.
 * @throws LooprigError `E_INVALID_DEFINITION` if the file is not TOML, or its
 *     looprig tables are malformed, or two commands share a name.
 */
export function readAgentsToml(root: string): AgentsToml {
  const file = path.join(root, AGENTS_TOML);
  if (!fs.existsSync(file)) return ABSENT;
  let raw: unknown;
  try {
    raw = parseToml(stripBom(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    invalid(
      `is not valid TOML (${errorChain(error)}).`,
      'Fix the syntax. Nothing was changed.',
      error
    );
  }
  const parsed = agentsTomlSchema.safeParse(raw);
  if (!parsed.success) {
    invalid(
      `cannot be used.\n${z.prettifyError(parsed.error)}`,
      'A command is [[commands]] with name = "fix-issue" and source = "owner/repo"; ref and path are optional. [looprig] takes harnesses = ["claude", ...].'
    );
  }
  const data = parsed.data;
  const commands = data.commands ?? [];
  const seen = new Set<string>();
  for (const command of commands) {
    if (seen.has(command.name)) {
      invalid(
        `two [[commands]] entries are named "${command.name}".`,
        'Command names must be unique: each becomes one file.'
      );
    }
    seen.add(command.name);
  }
  const fromAgents = (data.agents ?? []).filter(isHarnessId);
  return {
    exists: true,
    harnesses:
      data.looprig?.harnesses ??
      (fromAgents.length > 0 ? [...new Set(fromAgents)] : null),
    defaultHost: data.defaultRepositorySource ?? 'github',
    trust:
      data.trust === undefined
        ? null
        : {
            allowAll: data.trust.allow_all === true,
            githubOrgs: data.trust.github_orgs ?? [],
            githubRepos: data.trust.github_repos ?? [],
            gitDomains: data.trust.git_domains ?? [],
          },
    commands,
    hasLooprigTable: data.looprig !== undefined,
  };
}

const tomlList = (values: readonly string[]): string =>
  `[${values.map(value => JSON.stringify(value)).join(', ')}]`;

function looprigTable(harnesses: readonly HarnessId[]): string {
  return [
    '# Read by looprig only; dotagents ignores this table.',
    '[looprig]',
    `harnesses = ${tomlList(harnesses)}`,
    '',
  ].join('\n');
}

/** What `ensureAgentsToml` did to the file. */
export type AgentsTomlChange = 'created' | 'extended' | 'unchanged';

/**
 * Makes sure `agents.toml` exists and says which harnesses looprig writes
 * for. An existing file is never rewritten: looprig's table is appended when
 * it is missing, and a table that is already there is left as the user has it.
 *
 * @throws LooprigError as `readAgentsToml` does, before anything is written.
 */
export function ensureAgentsToml(
  root: string,
  harnesses: readonly HarnessId[]
): AgentsTomlChange {
  const file = path.join(root, AGENTS_TOML);
  const current = readAgentsToml(root);
  if (!current.exists) {
    const agents = harnesses.flatMap(harness => {
      const id = DOTAGENTS_ID[harness];
      return id === null ? [] : [id];
    });
    fs.writeFileSync(
      file,
      [
        '# Agent configuration. dotagents (github.com/getsentry/dotagents) reads',
        '# this file too; looprig adds [looprig] and [[commands]], which it ignores.',
        'version = 1',
        `agents = ${tomlList(agents)}`,
        '',
        looprigTable(harnesses),
      ].join('\n')
    );
    return 'created';
  }
  if (current.hasLooprigTable) return 'unchanged';
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, `${text.trimEnd()}\n\n${looprigTable(harnesses)}`);
  return 'extended';
}

/** Where a command comes from, once its `source` string is understood. */
export type CommandSource =
  | {readonly kind: 'path'; readonly path: string}
  | {
      readonly kind: 'git';
      /** What git is given to fetch from. */
      readonly url: string;
      /** A ref written inline as `owner/repo@ref`. */
      readonly ref: string | null;
      /** `host/owner/repo`, lower case, for trust rules. Null for a local repository. */
      readonly location: string | null;
    };

/** The transports a `git:` source may name: the ones dotagents accepts. */
const GIT_URL = /^(https:\/\/|git:\/\/|ssh:\/\/|git@|file:\/\/|\/)/;
const SHORTHAND =
  /^([A-Za-z0-9][\w.-]*)\/([\w.-]+?)(?:@([A-Za-z0-9][\w./-]*))?$/;

/** `host/owner/repo` from a git URL, or null for one on this machine. */
function locationOf(url: string): string | null {
  const scp = /^git@([^:/]+):(.+)$/.exec(url);
  const rest = scp
    ? `${scp[1] ?? ''}/${scp[2] ?? ''}`
    : /^(?:https|git|ssh):\/\/(?:[^@/]+@)?(.+)$/.exec(url)?.[1];
  if (rest === undefined) return null;
  return rest
    .replace(/\.git$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
}

/**
 * Understands a command's `source`, in the forms dotagents uses for skills.
 *
 * @throws LooprigError `E_INVALID_DEFINITION` for a form looprig does not
 *     fetch, naming the forms it does.
 */
export function parseCommandSource(
  source: string,
  defaultHost: RepositoryHost
): CommandSource {
  if (source.startsWith('path:')) {
    const relative = source.slice('path:'.length);
    if (relative === '')
      invalid(
        'a path: source names no path.',
        'Write path:../shared-commands.'
      );
    return {kind: 'path', path: relative};
  }
  if (source.startsWith('git:')) {
    const url = source.slice('git:'.length);
    if (!GIT_URL.test(url)) {
      invalid(
        `"${source}" is not a git source looprig can fetch.`,
        'After git: write an https://, ssh://, git://, git@ or file:// URL.'
      );
    }
    return {kind: 'git', url, ref: null, location: locationOf(url)};
  }
  if (/^(https:\/\/|git@)/.test(source)) {
    // dotagents also reads a bare https://<domain> as a skill index. A command
    // has no such index, so a URL here must be a repository.
    if (/^https:\/\/[^/]+\/?$/.test(source)) {
      invalid(
        `"${source}" names a site, not a repository.`,
        'Use owner/repo, a repository URL, git:<url> or path:<dir>.'
      );
    }
    return {kind: 'git', url: source, ref: null, location: locationOf(source)};
  }
  const shorthand = SHORTHAND.exec(source);
  if (shorthand === null) {
    invalid(
      `"${source}" is not a source looprig understands.`,
      'Use owner/repo, owner/repo@ref, a repository URL, git:<url> or path:<dir>.'
    );
  }
  const [, owner = '', repository = '', ref] = shorthand;
  const domain = HOST_DOMAIN[defaultHost];
  return {
    kind: 'git',
    url: `https://${domain}/${owner}/${repository}.git`,
    ref: ref ?? null,
    location: `${domain}/${owner}/${repository}`.toLowerCase(),
  };
}

/**
 * Decides whether a source may be fetched, by dotagents' rules: a source
 * passes if any rule matches, a local source always passes, and with no
 * `[trust]` table everything passes.
 *
 * @returns null when the source is allowed, else why it is not.
 */
export function distrust(
  source: CommandSource,
  trust: TrustRules | null
): string | null {
  if (trust === null || trust.allowAll) return null;
  if (source.kind === 'path' || source.location === null) return null;
  const location = source.location;
  const [host, owner = '', repository = ''] = location.split('/');
  if (host === HOST_DOMAIN.github) {
    const lower = (values: readonly string[]): string[] =>
      values.map(value => value.toLowerCase());
    if (lower(trust.githubOrgs).includes(owner)) return null;
    if (lower(trust.githubRepos).includes(`${owner}/${repository}`))
      return null;
  }
  const allowed = trust.gitDomains.some(entry => {
    const prefix = entry.toLowerCase().replace(/\/+$/, '');
    return location === prefix || location.startsWith(`${prefix}/`);
  });
  return allowed
    ? null
    : `${location} matches no rule in [trust] (github_orgs, github_repos, git_domains)`;
}
