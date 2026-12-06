import {asc, desc, isNotNull, sql} from 'drizzle-orm';

import {applicationLanguages, type CodeMapStats} from '../codemap/codemap.js';
import {recallByKeyPrefix, type Memory} from '../memory/memory.js';
import {codeRefs} from '../store/schema.js';
import type {Conn} from '../store/store.js';
import {
  compareText,
  readProfile,
  type AppPackage,
  type AppProfile,
} from './profile.js';

export const APP_MEMORY_PREFIX = 'app-';

export function isAppNote(memory: Memory): boolean {
  return (
    memory.scope === 'repo' &&
    memory.key?.startsWith(APP_MEMORY_PREFIX) === true
  );
}

export const APP_NOTE_KEYS = [
  'app-purpose',
  'app-architecture',
  'app-conventions',
  'app-workflow',
  'app-pitfalls',
] as const;
export const APP_PURPOSE_KEY = APP_NOTE_KEYS[0];

export const KNOWLEDGE_STATES = ['missing', 'stale', 'current'] as const;
export type KnowledgeState = (typeof KNOWLEDGE_STATES)[number];

const MAX_NOTES = 12;
const MAX_HUBS = 8;
const MAX_LINKS = 40;
const MAX_LINK_ROWS = 50_000;

export interface PackageLink {
  readonly from: string;
  readonly to: string;
  readonly files: number;
}

export interface HubFile {
  readonly file: string;
  readonly importers: number;
}

export interface AppContext {
  readonly profile: AppProfile;
  readonly builtAt: string;
  readonly shapeChangedAt: string;
  readonly languages: CodeMapStats['byLanguage'];
  readonly links: readonly PackageLink[];
  readonly hubs: readonly HubFile[];
  readonly notes: readonly Memory[];
  readonly knowledge: KnowledgeState;
}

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

export function readAppContext(conn: Conn): AppContext | null {
  const stored = readProfile(conn);
  if (stored === null) return null;
  const notes = recallByKeyPrefix(conn, APP_MEMORY_PREFIX, MAX_NOTES);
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
    languages: applicationLanguages(conn),
    links: packageLinks(conn, stored.profile),
    hubs: hubFiles(conn),
    notes,
    knowledge,
  };
}
