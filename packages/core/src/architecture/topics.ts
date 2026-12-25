import {counted} from '@lilcaddie/shared';

import {compareText, type AppProfile} from '../profile/profile.js';
import {
  connections,
  importGroups,
  isConnectedForCertain,
  nameOf,
  packageOf,
  partWith,
  type Graph,
} from './graph.js';
import {formatPart} from './parts.js';

export const TOPICS = [
  'entry-points',
  'layers',
  'most-depended-on',
  'stored-data',
  'outside-services',
  'trust-boundaries',
  'tests',
  'rules',
] as const;
export type TopicName = (typeof TOPICS)[number];

export interface Topic {
  readonly topic: TopicName;
  /** What was measured, one statement each; none where nothing is known. */
  readonly facts: readonly string[];
}

interface TopicInput {
  readonly graph: Graph;
  readonly profile: AppProfile | null;
  /** Each rule is counted once: in `broken`, `met` or `read`, or in none of them. */
  readonly rules: {
    readonly total: number;
    /** Those a command or a gate found broken. */
    readonly broken: number;
    readonly met: number;
    /** Those only an agent's reading found broken. */
    readonly read?: number;
    /** Whether a command or a gate has judged any rule yet. */
    readonly checked: boolean;
  };
}

const MAX_DEPENDED_ON = 8;

/** Libraries that keep data, by the name an import of them begins with. */
const DATA_LIBRARIES: ReadonlySet<string> = new Set([
  '@prisma/client',
  'better-sqlite3',
  'drizzle-orm',
  'ioredis',
  'knex',
  'mongodb',
  'mongoose',
  'mysql',
  'mysql2',
  'node:sqlite',
  'pg',
  'redis',
  'sequelize',
  'sqlite3',
  'typeorm',
  'django.db',
  'psycopg',
  'psycopg2',
  'pymongo',
  'sqlalchemy',
  'jakarta.persistence',
  'java.sql',
  'javax.persistence',
  'org.hibernate',
  'Microsoft.EntityFrameworkCore',
  'System.Data',
  'diesel',
  'rusqlite',
  'sqlx',
  'database/sql',
  'gorm.io/gorm',
]);

/** Libraries that call a service over the network, named in the same way. */
const SERVICE_LIBRARIES: ReadonlySet<string> = new Set([
  '@anthropic-ai/sdk',
  '@aws-sdk',
  '@azure',
  '@google-cloud',
  '@octokit',
  '@sendgrid/mail',
  '@sentry/node',
  '@slack/web-api',
  'aws-sdk',
  'axios',
  'nodemailer',
  'openai',
  'stripe',
  'twilio',
  'anthropic',
  'boto3',
  'google.cloud',
  'httpx',
  'requests',
  'com.amazonaws',
  'com.google.cloud',
  'com.stripe',
  'java.net.http',
  'okhttp3',
  'software.amazon.awssdk',
  'Amazon',
  'Azure',
  'System.Net.Http',
  'aws_sdk_s3',
  'reqwest',
  'cloud.google.com/go',
  'github.com/aws/aws-sdk-go',
  'github.com/aws/aws-sdk-go-v2',
  'github.com/stripe/stripe-go',
]);

const NAME_END = /[/.:\s]|$/g;

function libraryIn(
  target: string,
  libraries: ReadonlySet<string>
): string | null {
  for (const {index} of target.matchAll(NAME_END)) {
    const name = target.slice(0, index);
    if (libraries.has(name)) return name;
  }
  return null;
}

function importedBy(name: string, files: number): string {
  return `${name}: ${counted(files, 'file imports it', 'files import it')}`;
}

function entryPoints(profile: AppProfile | null): readonly string[] {
  return (profile?.packages ?? []).flatMap(({name, entries}) =>
    entries.map(entry => `${name}: ${entry}`)
  );
}

/**
 * The packages from those nothing imports down, each below all that import it,
 * then those with no connection, apart from any that something could connect.
 */
function layers(graph: Graph): readonly string[] {
  const between = connections(graph, graph.files.keys(), file =>
    graph.tests.has(file) ? null : packageOf(graph, file)
  );
  const withTests = connections(graph, graph.files.keys(), file =>
    packageOf(graph, file)
  );
  const onlyByTests = withTests.length > between.length;
  const importingFirst = [...importGroups(between)].reverse();
  const groupOf = new Map(
    importingFirst.flatMap((group, at) => group.map(id => [id, at] as const))
  );
  const importersOf = new Map<number, Set<number>>();
  for (const {from, to} of between) {
    const [importing, imported] = [groupOf.get(from), groupOf.get(to)];
    if (importing === undefined || imported === undefined) continue;
    if (importing === imported) continue;
    const known = importersOf.get(imported) ?? new Set<number>();
    importersOf.set(imported, known.add(importing));
  }
  const depths: number[] = [];
  const byDepth: string[][] = [];
  for (const [at, group] of importingFirst.entries()) {
    let depth = 0;
    for (const importer of importersOf.get(at) ?? []) {
      depth = Math.max(depth, (depths[importer] ?? 0) + 1);
    }
    depths.push(depth);
    const layer = byDepth[depth] ?? [];
    byDepth[depth] = layer;
    layer.push(group.map(id => nameOf(graph, partWith(id))).join(' ↔ '));
  }
  const unconnected: string[] = [];
  const unjudged: string[] = [];
  if (graph.packages.size > 1) {
    for (const [dir, name] of graph.packages) {
      const id = formatPart({kind: 'package', name: dir});
      if (groupOf.has(id)) continue;
      const files = graph.held.get(id) ?? [];
      const isCertain = isConnectedForCertain(graph, files);
      (isCertain ? unconnected : unjudged).push(name);
    }
  }
  const named = (label: string, names: string[]): readonly string[] =>
    names.length === 0
      ? []
      : [`${label}: ${names.sort(compareText).join(', ')}`];
  return [
    ...(byDepth.length > 0 || onlyByTests
      ? ['Imports by test files are left out.']
      : []),
    ...byDepth.map(
      (layer, at) => `${at + 1}. ${layer.sort(compareText).join(', ')}`
    ),
    ...named(
      onlyByTests ? 'No connection found outside tests' : 'No connection found',
      unconnected
    ),
    ...named('Not judged', unjudged),
  ];
}

function mostDependedOn(graph: Graph): readonly string[] {
  return [...graph.importers]
    .map(([file, importers]) => ({file, count: importers.size}))
    .sort((a, b) =>
      a.count === b.count ? compareText(a.file, b.file) : b.count - a.count
    )
    .slice(0, MAX_DEPENDED_ON)
    .map(({file, count}) => importedBy(file, count));
}

function librariesUsed(
  graph: Graph,
  libraries: ReadonlySet<string>
): readonly string[] {
  const users = new Map<string, number>();
  for (const [file, targets] of graph.outside) {
    if (graph.tests.has(file)) continue;
    const used = new Set(
      targets
        .map(target => libraryIn(target, libraries))
        .filter(library => library !== null)
    );
    for (const library of used) {
      users.set(library, (users.get(library) ?? 0) + 1);
    }
  }
  return [...users]
    .sort(([a], [b]) => compareText(a, b))
    .map(([library, count]) => importedBy(library, count));
}

function tests(graph: Graph, profile: AppProfile | null): readonly string[] {
  const count = graph.tests.size;
  const commands = (profile?.commands ?? []).filter(
    ({purpose}) => purpose === 'test'
  );
  return [
    ...(count === 0 ? [] : [counted(count, 'test file')]),
    ...commands.map(({run}) => `Run with: ${run}`),
  ];
}

function rulesFound(rules: TopicInput['rules']): readonly string[] {
  const {total, broken, met, read = 0, checked} = rules;
  if (total === 0) return [];
  const found = counted(total, 'rule');
  if (!checked) return [`${found}, none checked yet`];
  const unchecked = total - broken - met - read;
  return [`${found}: ${broken} broken, ${met} met, ${unchecked} not checked`];
}

/** What is measured on each topic, in the order of `TOPICS`. */
export function topicsOf(input: TopicInput): readonly Topic[] {
  const {graph, profile, rules} = input;
  const facts: Readonly<Record<TopicName, readonly string[]>> = {
    'entry-points': entryPoints(profile),
    layers: layers(graph),
    'most-depended-on': mostDependedOn(graph),
    'stored-data': librariesUsed(graph, DATA_LIBRARIES),
    'outside-services': librariesUsed(graph, SERVICE_LIBRARIES),
    // Nothing in the index tells where trust changes: only a person can write it.
    'trust-boundaries': [],
    tests: tests(graph, profile),
    rules: rulesFound(rules),
  };
  return TOPICS.map(topic => ({topic, facts: facts[topic]}));
}
