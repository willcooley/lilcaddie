import * as fs from 'node:fs';
import * as path from 'node:path';
import {parse as parseToml} from 'smol-toml';
import {z} from 'zod';

import {
  HARNESS_IDS,
  LilCaddieError,
  NAME_PATTERN,
  errorChain,
  isHarnessId,
  stripBom,
  withoutTrailing,
  type HarnessId,
} from '@lilcaddie/shared';

export const AGENTS_TOML = 'agents.toml';

export const REPOSITORY_HOSTS = ['github', 'gitlab'] as const;
export type RepositoryHost = (typeof REPOSITORY_HOSTS)[number];

const HOST_DOMAIN: Readonly<Record<RepositoryHost, string>> = {
  github: 'github.com',
  gitlab: 'gitlab.com',
};

const DOTAGENTS_ID: Readonly<Record<HarnessId, string | null>> = {
  claude: 'claude',
  codex: 'codex',
  gemini: null,
  opencode: 'opencode',
  copilot: null,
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
  lilcaddie: z
    .strictObject({
      harnesses: z.array(z.enum(HARNESS_IDS)).min(1).optional(),
    })
    .optional(),
  commands: z.array(commandSchema).optional(),
});

export interface TrustRules {
  readonly allowAll: boolean;
  readonly githubOrgs: readonly string[];
  readonly githubRepos: readonly string[];
  readonly gitDomains: readonly string[];
}

export interface AgentsToml {
  readonly exists: boolean;
  readonly harnesses: readonly HarnessId[] | null;
  readonly defaultHost: RepositoryHost;
  readonly trust: TrustRules | null;
  readonly commands: readonly CommandDeclaration[];
  readonly hasLilCaddieTable: boolean;
}

const ABSENT: AgentsToml = {
  exists: false,
  harnesses: null,
  defaultHost: 'github',
  trust: null,
  commands: [],
  hasLilCaddieTable: false,
};

function invalid(problem: string, hint: string, cause?: unknown): never {
  throw new LilCaddieError(`${AGENTS_TOML}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint,
    cause,
  });
}

export function readAgentsToml(root: string): AgentsToml {
  const file = path.join(root, AGENTS_TOML);
  if (!fs.existsSync(file)) return ABSENT;
  // What a link leads to counts: a device or a pipe there could be read without end.
  if (!fs.statSync(file).isFile()) {
    invalid(
      'is not an ordinary file.',
      'Put the file itself there. Nothing was changed.'
    );
  }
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
      'A command is [[commands]] with name = "fix-issue" and source = "owner/repo"; ref and path are optional. [lilcaddie] takes harnesses = ["claude", ...].'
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
      data.lilcaddie?.harnesses ??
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
    hasLilCaddieTable: data.lilcaddie !== undefined,
  };
}

const tomlList = (values: readonly string[]): string =>
  `[${values.map(value => JSON.stringify(value)).join(', ')}]`;

function lilcaddieTable(harnesses: readonly HarnessId[]): string {
  return [
    '# Read by lilcaddie only; dotagents ignores this table.',
    '[lilcaddie]',
    `harnesses = ${tomlList(harnesses)}`,
    '',
  ].join('\n');
}

export type AgentsTomlChange = 'created' | 'extended' | 'unchanged';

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
        '# this file too; lilcaddie adds [lilcaddie] and [[commands]], which it ignores.',
        'version = 1',
        `agents = ${tomlList(agents)}`,
        '',
        lilcaddieTable(harnesses),
      ].join('\n')
    );
    return 'created';
  }
  if (current.hasLilCaddieTable) return 'unchanged';
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, `${text.trimEnd()}\n\n${lilcaddieTable(harnesses)}`);
  return 'extended';
}

export type CommandSource =
  | {readonly kind: 'path'; readonly path: string}
  | {
      readonly kind: 'git';
      readonly url: string;
      readonly ref: string | null;
      readonly location: string | null;
    };

const GIT_URL = /^(https:\/\/|git:\/\/|ssh:\/\/|git@|file:\/\/|\/)/;
const SHORTHAND =
  /^([A-Za-z0-9][\w.-]*)\/([\w.-]+?)(?:@([A-Za-z0-9][\w./-]*))?$/;

function locationOf(url: string): string | null {
  const scp = /^git@([^:/]+):(.+)$/.exec(url);
  const rest = scp
    ? `${scp[1] ?? ''}/${scp[2] ?? ''}`
    : /^(?:https|git|ssh):\/\/(?:[^@/]+@)?(.+)$/.exec(url)?.[1];
  if (rest === undefined) return null;
  return withoutTrailing(rest.replace(/\.git$/, ''), /\//).toLowerCase();
}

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
        `"${source}" is not a git source lilcaddie can fetch.`,
        'After git: write an https://, ssh://, git://, git@ or file:// URL.'
      );
    }
    return {kind: 'git', url, ref: null, location: locationOf(url)};
  }
  if (/^(https:\/\/|git@)/.test(source)) {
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
      `"${source}" is not a source lilcaddie understands.`,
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
    const prefix = withoutTrailing(entry.toLowerCase(), /\//);
    return location === prefix || location.startsWith(`${prefix}/`);
  });
  return allowed
    ? null
    : `${location} matches no rule in [trust] (github_orgs, github_repos, git_domains)`;
}
