/**
 * The application context: everything looprig can tell a session about the
 * application before it reads a file. Three sources, joined when asked for:
 *
 *   the profile   packages, commands and documents, from the manifests
 *   the code map  languages, which package imports which, the files most
 *                 others depend on
 *   memory        what the application is for and how it is worked on, as
 *                 written by an agent under keys that start with `app-`
 *
 * The first two are derived and always current as of the last refresh. The
 * third is judged, so it can go out of date: when the packages or commands
 * change after it was written, it is reported as stale, never silently
 * trusted.
 */
import {asc, desc, isNotNull, sql} from 'drizzle-orm';

import {codeMapStats, type CodeMapStats} from '../codemap/codemap.js';
import {recallByKeyPrefix, type Memory} from '../memory/memory.js';
import {codeRefs} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {
  compareText,
  readProfile,
  type AppPackage,
  type AppProfile,
} from './profile.js';

/**
 * Keys of the memories that describe the application. A memory written under
 * such a key, in the `repo` scope, is part of the application context.
 */
export const APP_MEMORY_PREFIX = 'app-';

/**
 * Whether a memory is one of the notes that describe the application. Those
 * are shown as part of the application context, and so are left out wherever
 * memories are listed beside it.
 */
export function isAppNote(memory: Memory): boolean {
  return (
    memory.scope === 'repo' &&
    memory.key?.startsWith(APP_MEMORY_PREFIX) === true
  );
}

/**
 * The notes a full description of the application has, by key. The `onboard`
 * flow writes these; any other `app-` key is shown with them.
 */
export const APP_NOTE_KEYS = [
  'app-purpose',
  'app-architecture',
  'app-conventions',
  'app-workflow',
  'app-pitfalls',
] as const;
/** The one note short and central enough to show with every status. */
export const APP_PURPOSE_KEY = APP_NOTE_KEYS[0];

/**
 * Whether what was written about the application can be relied on: `missing`
 * when nothing was written, `stale` when the packages or commands changed
 * after some of it was.
 */
export const KNOWLEDGE_STATES = ['missing', 'stale', 'current'] as const;
export type KnowledgeState = (typeof KNOWLEDGE_STATES)[number];

/** Bounds (ENGINEERING.md D10). */
const MAX_NOTES = 12;
const MAX_HUBS = 8;
const MAX_LINKS = 40;
/** Resolved imports read to count links between packages. */
const MAX_LINK_ROWS = 50_000;

/** One package importing another, and from how many of its files. */
export interface PackageLink {
  readonly from: string;
  readonly to: string;
  readonly files: number;
}

/** A file and how many other files import it. */
export interface HubFile {
  readonly file: string;
  readonly importers: number;
}

export interface AppContext {
  readonly profile: AppProfile;
  readonly builtAt: string;
  /** When the packages or commands last changed. */
  readonly shapeChangedAt: string;
  readonly languages: CodeMapStats['byLanguage'];
  /** Imports between packages, the most used first. From resolved imports. */
  readonly links: readonly PackageLink[];
  /** The files most other files import. */
  readonly hubs: readonly HubFile[];
  /** What was written about the application, ordered by key. */
  readonly notes: readonly Memory[];
  readonly knowledge: KnowledgeState;
}

/** The package a file belongs to: the one whose folder is the deepest match. */
function packageOf(
  file: string,
  deepestFirst: readonly AppPackage[]
): AppPackage | undefined {
  return deepestFirst.find(
    found => found.dir === '.' || file.startsWith(`${found.dir}/`)
  );
}

function packageLinks(conn: Conn, profile: AppProfile): PackageLink[] {
  if (profile.packages.length < 2) return [];
  const deepestFirst = [...profile.packages].sort(
    (a, b) => b.dir.length - a.dir.length
  );
  const rows = conn
    .selectDistinct({file: codeRefs.file, targetFile: codeRefs.targetFile})
    .from(codeRefs)
    .where(isNotNull(codeRefs.targetFile))
    .limit(MAX_LINK_ROWS)
    .all();
  // from → to → the importing files, each counted once.
  const importing = new Map<string, Map<string, Set<string>>>();
  for (const row of rows) {
    if (row.targetFile === null) continue;
    const from = packageOf(row.file, deepestFirst);
    const to = packageOf(row.targetFile, deepestFirst);
    if (from === undefined || to === undefined || from === to) continue;
    const targets = importing.get(from.name) ?? new Map<string, Set<string>>();
    importing.set(from.name, targets);
    const files = targets.get(to.name) ?? new Set<string>();
    targets.set(to.name, files);
    files.add(row.file);
  }
  return [...importing]
    .flatMap(([from, targets]) =>
      [...targets].map(([to, files]) => ({from, to, files: files.size}))
    )
    .sort((a, b) =>
      a.files === b.files
        ? compareText(
            `${a.from}
${a.to}`,
            `${b.from}
${b.to}`
          )
        : b.files - a.files
    )
    .slice(0, MAX_LINKS);
}

function hubFiles(conn: Conn): HubFile[] {
  const importers = sql<number>`count(DISTINCT ${codeRefs.file})`;
  return conn
    .select({file: codeRefs.targetFile, importers})
    .from(codeRefs)
    .where(isNotNull(codeRefs.targetFile))
    .groupBy(codeRefs.targetFile)
    .orderBy(desc(importers), asc(codeRefs.targetFile))
    .limit(MAX_HUBS)
    .all()
    .flatMap(row =>
      row.file === null ? [] : [{file: row.file, importers: row.importers}]
    );
}

/**
 * Reads the application context as it stands. Changes nothing and reads no
 * file: refresh the code map first to bring it up to date.
 *
 * @returns null when no profile has been built yet.
 */
export function readAppContext(conn: Conn): AppContext | null {
  const stored = readProfile(conn);
  if (stored === null) return null;
  const notes = recallByKeyPrefix(conn, APP_MEMORY_PREFIX, MAX_NOTES);
  // ISO instants from one clock compare as text. One note older than the
  // change is enough: it may describe packages that are no longer there.
  const knowledge: KnowledgeState =
    notes.length === 0
      ? 'missing'
      : notes.some(note => note.createdAt < stored.shapeChangedAt)
        ? 'stale'
        : 'current';
  return {
    profile: stored.profile,
    builtAt: stored.builtAt,
    shapeChangedAt: stored.shapeChangedAt,
    languages: codeMapStats(conn).byLanguage,
    links: packageLinks(conn, stored.profile),
    hubs: hubFiles(conn),
    notes,
    knowledge,
  };
}
