import {desc, eq} from 'drizzle-orm';

import {LilCaddieError, canonicalJson, sha256} from '@lilcaddie/shared';

import {readGraph, type Graph} from '../architecture/graph.js';
import {brokenRules} from '../architecture/rule_output.js';
import {
  RULE_COMMANDS,
  readPackRules,
  readRules,
  type Rule,
  type RuleCommand,
} from '../architecture/rules.js';
import {
  checkedRulesSchema,
  type CheckedRules,
  type ProjectRules,
  type RuleCheck,
} from '../architecture/view.js';
import {refreshCodeMap} from '../codemap/codemap.js';
import {didRun, execCommand} from '../loop/gates.js';
import {readProfile, type AppProfile} from '../profile/profile.js';
import {parsePayload} from '../store/ledger.js';
import {events} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {assertTrusted, emit, type EngineContext} from './context.js';
import {signoffsInForce} from './standards.js';
import {INDEX_COMMAND} from './wording.js';

const COMMAND_TIMEOUT_MS = 10 * 60_000;
/** The most places a check records, past the first of each broken rule. */
const MAX_PLACES = 1_000;

export interface IndexedSource {
  readonly graph: Graph;
  readonly profile: AppProfile | null;
}

/** The indexed source with the profile of the application, or null where it was never indexed. */
export function readSource(conn: Conn): IndexedSource | null {
  const profile = readProfile(conn)?.profile ?? null;
  const graph = readGraph(conn, profile?.packages ?? []);
  return graph === null ? null : {graph, profile};
}

export function requireSource(conn: Conn): IndexedSource {
  const source = readSource(conn);
  if (source === null) {
    throw new LilCaddieError('The source has not been indexed yet.', {
      code: 'E_NOT_FOUND',
      hint: `Run \`${INDEX_COMMAND}\`, then try again.`,
    });
  }
  return source;
}

/** One hash over the content of indexed files; it changes when one of them changes, comes or goes. */
export function fingerprintOf(
  graph: Graph,
  files: Iterable<string> = graph.files.keys()
): string {
  return sha256(
    canonicalJson(
      [...new Set(files)]
        .sort()
        .map(file => [file, graph.files.get(file)?.sha256 ?? null])
    )
  );
}

export function projectRules(ctx: EngineContext): ProjectRules {
  const written = readRules(ctx.root);
  const packs = readPackRules(ctx.root, signoffsInForce(ctx));
  return {
    ...written,
    unread: [...written.unread, ...packs.unread],
    packRules: packs.rules,
  };
}

type BrokenPlace = CheckedRules['broken'][number];

/** The places to record: the first of each broken rule, then as many others as there is room for. */
function boundedPlaces(all: readonly BrokenPlace[]): BrokenPlace[] {
  const seen = new Set<string>();
  const first: BrokenPlace[] = [];
  const others: BrokenPlace[] = [];
  for (const place of all) {
    (seen.has(place.rule) ? others : first).push(place);
    seen.add(place.rule);
  }
  return [...first, ...others.slice(0, Math.max(0, MAX_PLACES - first.length))];
}

function commandsFor(
  rules: readonly Rule[],
  profile: AppProfile | null
): ReadonlyArray<{readonly kind: RuleCommand; readonly run: string}> {
  const named = new Set(rules.flatMap(rule => rule.enforcedBy));
  return RULE_COMMANDS.filter(kind => named.has(kind)).flatMap(kind =>
    (profile?.commands ?? [])
      .filter(({purpose}) => purpose === kind)
      .map(({run}) => ({kind, run}))
  );
}

/**
 * Runs the project's own commands that its rules name as what enforces them,
 * one after the other, and records what they found. In a checkout nobody
 * trusts it refuses before anything is read, run or recorded.
 */
export async function checkRules(ctx: EngineContext): Promise<RuleCheck> {
  assertTrusted(ctx);
  await refreshCodeMap(ctx);
  const {graph, profile} = requireSource(ctx.store.db);
  const {rules} = readRules(ctx.root);
  const known = {
    rules: new Set(rules.map(rule => rule.id)),
    files: new Set(graph.files.keys()),
    packages: profile?.packages ?? [],
  };
  const source = fingerprintOf(graph);

  const commands: CheckedRules['commands'] = [];
  const passed = new Set<RuleCommand>();
  const found: BrokenPlace[] = [];
  for (const {kind, run} of commandsFor(rules, profile)) {
    const result = await execCommand(ctx.root, run, {
      timeoutMs: COMMAND_TIMEOUT_MS,
    });
    commands.push({kind, run, code: result.code});
    if (result.code === 0 && !result.timedOut && didRun(result)) {
      passed.add(kind);
    }
    for (const place of brokenRules(result.output, known)) {
      found.push({...place, by: kind});
    }
  }

  const broken = new Set(found.map(place => place.rule));
  const met = rules
    .filter(
      ({id, enforcedBy}) =>
        enforcedBy.length > 0 &&
        enforcedBy.every(kind => passed.has(kind)) &&
        !broken.has(id)
    )
    .map(({id}) => id);
  const checked: CheckedRules = {
    commands,
    broken: boundedPlaces(found),
    met: [...new Set(met)],
    source,
  };
  const event = ctx.store.write(tx =>
    emit(ctx, tx, 'rules.checked', {...checked})
  );
  return {
    at: event.createdAt,
    commands,
    broken: checked.broken.map(({rule, file, line}) => ({rule, file, line})),
    met: checked.met,
  };
}

/** What the newest rule check recorded, or null where none has run. */
export function lastRuleCheck(
  conn: Conn
): (CheckedRules & {readonly at: string}) | null {
  const last = conn
    .select({payload: events.payload, at: events.createdAt})
    .from(events)
    .where(eq(events.kind, 'rules.checked'))
    .orderBy(desc(events.seq))
    .limit(1)
    .get();
  if (last === undefined) return null;
  const checked = checkedRulesSchema.safeParse(parsePayload(last.payload));
  if (!checked.success) {
    throw new LilCaddieError(
      `What the rule check of ${last.at} found cannot be read from the ledger.`,
      {
        code: 'E_INVARIANT',
        hint: 'Check the rules again with `lilcaddie map check`: the newest check is the one that counts.',
      }
    );
  }
  return {...checked.data, at: last.at};
}
