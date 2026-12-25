import {posix} from 'node:path';

import {LilCaddieError, namedFew} from '@lilcaddie/shared';

import {compareText} from '../profile/profile.js';
import {
  connections,
  fileId,
  filesBeyond,
  filesOf,
  hiddenFrom,
  hiddenUses,
  importGroups,
  isInDoubt,
  moduleOf,
  nameOf,
  partWith,
  type FeatureFiles,
  type Graph,
} from './graph.js';
import {formatPart, type PartRef} from './parts.js';
import {jvmPackageOf} from './reach.js';

export const ADVICE_CHECKS = [
  'circle',
  'hub',
  'long-file',
  'untested',
] as const;
export type AdviceCheck = (typeof ADVICE_CHECKS)[number];

export interface Advice {
  readonly check: AdviceCheck;
  readonly part: string;
  readonly measured: string;
  readonly action: string;
  /** How many files outside the part import from it. */
  readonly dependents: number;
}

const HUB_IMPORTERS = 20;
const HUB_PERCENT = 20;
const LONG_FILE_LINES = 800;
const MAX_NAMED_MODULES = 10;
const NO_TEST_FOUND =
  'No file recognised as a test was found to import from it.';

const ENTRY_FILE = /^(?:index\.[^./]+|lib\.rs|mod\.rs|__init__\.py)$/;
const SOURCE_FOLDER = 'src';
const ENTRY_FILE_ACTION =
  "It is its package's entry file, so many files import it. Keep in it only what other packages use.";

/** The checks that judge modules, and so no single file. */
const MODULE_CHECKS: ReadonlySet<AdviceCheck> = new Set(['circle', 'untested']);

const CONFIGURATION_FILE = /\.config\.[^./]+$|\.gradle\.kts$/;

const ACTIONS: Readonly<Record<AdviceCheck, string>> = {
  circle:
    'Break the circle: move what both need into a module that imports neither.',
  hub: 'Reduce what depends on it: split it, so that each file imports only what it uses.',
  'long-file': 'Split it by what changes together.',
  untested: 'Test it: write a test file that imports from it.',
};

interface Subject {
  readonly graph: Graph;
  readonly files: readonly string[];
  /** The ids of the modules the open part is or holds. */
  readonly modules: readonly string[];
  readonly lines: ReadonlyMap<string, number>;
  /** False where something could hide that a file uses the part. */
  readonly usersKnown: boolean;
  /** False where something could hide that the part uses a file outside it. */
  readonly usesKnown: boolean;
}

interface Finding {
  readonly part: string;
  readonly measured: string;
  /** What to do, where it is not what the check always says. */
  readonly action?: string;
}

interface Checked {
  readonly found: readonly Finding[];
  /** False where something could not be judged, so finding nothing proves nothing. */
  readonly complete: boolean;
}

/** Whether one of `modules` shares a Java or Kotlin package with another module, so that they can use each other with no import. */
function sharePackage(graph: Graph, modules: ReadonlySet<string>): boolean {
  const modulesOf = new Map<string, Set<string>>();
  for (const file of graph.files.keys()) {
    const jvmPackage = graph.tests.has(file) ? null : jvmPackageOf(graph, file);
    if (jvmPackage === null) continue;
    const known = modulesOf.get(jvmPackage) ?? new Set<string>();
    modulesOf.set(jvmPackage, known.add(moduleOf(file)));
  }
  return [...modulesOf.values()].some(
    sharing => sharing.size > 1 && [...sharing].some(id => modules.has(id))
  );
}

function circles({graph, modules, usersKnown, usesKnown}: Subject): Checked {
  const held = new Set(modules);
  const between = connections(
    {imports: graph.uses},
    graph.files.keys(),
    file => (graph.tests.has(file) ? null : moduleOf(file))
  );
  const found = importGroups(between).flatMap(group => {
    const part = group.find(id => held.has(id));
    if (group.length < 2 || part === undefined) return [];
    const names = group.map(id => nameOf(graph, partWith(id)));
    return [
      {
        part,
        measured: `${group.length} modules import each other: ${namedFew(names, MAX_NAMED_MODULES)}.`,
      },
    ];
  });
  const complete =
    modules.length > 0 && usersKnown && usesKnown && !sharePackage(graph, held);
  return {found, complete};
}

function isEntryFile(graph: Graph, file: string): boolean {
  const dir = graph.packageOf.get(file);
  if (dir === undefined || !graph.declared.has(dir)) return false;
  const folder = posix.dirname(file);
  return (
    ENTRY_FILE.test(posix.basename(file)) &&
    (folder === dir || folder === posix.join(dir, SOURCE_FOLDER))
  );
}

/** How many files each Java or Kotlin package holds. */
function packageSizes(graph: Graph): ReadonlyMap<string, number> {
  const sizes = new Map<string, number>();
  for (const file of graph.files.keys()) {
    const jvmPackage = jvmPackageOf(graph, file);
    if (jvmPackage === null) continue;
    sizes.set(jvmPackage, (sizes.get(jvmPackage) ?? 0) + 1);
  }
  return sizes;
}

function hubs({graph, files, usersKnown}: Subject): Checked {
  const total = graph.files.size;
  const isHub = (importing: number): boolean =>
    importing >= HUB_IMPORTERS && importing * 100 > total * HUB_PERCENT;
  const found = files.flatMap(file => {
    const importing = graph.importers.get(file)?.size ?? 0;
    return isHub(importing)
      ? [
          {
            part: fileId(file),
            measured: `${importing} of ${total} source files import it.`,
            ...(isEntryFile(graph, file) ? {action: ENTRY_FILE_ACTION} : {}),
          },
        ]
      : [];
  });
  // The other files of its Java or Kotlin package can use a file with no import.
  const sizes = packageSizes(graph);
  const couldBeHidden = files.some(file => {
    const others = (sizes.get(jvmPackageOf(graph, file) ?? '') ?? 1) - 1;
    return others > 0 && isHub((graph.importers.get(file)?.size ?? 0) + others);
  });
  return {found, complete: usersKnown && !couldBeHidden};
}

function longFiles({files, lines}: Subject): Checked {
  const found = files.flatMap(file => {
    const length = lines.get(file) ?? 0;
    return length > LONG_FILE_LINES
      ? [{part: fileId(file), measured: `${length} lines.`}]
      : [];
  });
  return {found, complete: true};
}

function canBeTested(graph: Graph, file: string): boolean {
  return (
    graph.files.get(file)?.language !== 'html' && !CONFIGURATION_FILE.test(file)
  );
}

function untestedModules({graph, modules}: Subject): Checked {
  // A test in the same Java or Kotlin package needs no import to use it.
  const testedPackages = new Set(
    [...graph.tests]
      .map(file => jvmPackageOf(graph, file))
      .filter(name => name !== null)
  );
  const found: Finding[] = [];
  let complete = modules.length > 0;
  for (const part of modules) {
    const sources = (graph.held.get(part) ?? []).filter(
      file => !graph.tests.has(file)
    );
    if (!sources.some(file => canBeTested(graph, file))) continue;
    const importers = sources.flatMap(file => [
      ...(graph.importers.get(file) ?? []),
    ]);
    const tested =
      importers.some(file => graph.tests.has(file)) ||
      sources.some(file => {
        const jvmPackage = jvmPackageOf(graph, file);
        return jvmPackage !== null && testedPackages.has(jvmPackage);
      });
    if (tested) continue;
    const isUnsure =
      importers.some(file => graph.perhapsTests.has(file)) ||
      isInDoubt(hiddenFrom(graph, sources, 'tests'));
    if (isUnsure) complete = false;
    else found.push({part, measured: NO_TEST_FOUND});
  }
  return {found, complete};
}

const CHECKS: Readonly<Record<AdviceCheck, (subject: Subject) => Checked>> = {
  circle: circles,
  hub: hubs,
  'long-file': longFiles,
  untested: untestedModules,
};

function modulesIn(part: PartRef, files: readonly string[]): readonly string[] {
  return part.kind === 'file' || part.kind === 'feature'
    ? []
    : [...new Set(files.map(moduleOf))];
}

/**
 * The checks that could not be judged, for a part that `adviceFor` gave
 * `found` on. `measured` is false where the length of a file is not known:
 * that is said also where another file was found to be long.
 */
export function checksInDoubt(
  part: PartRef,
  files: readonly string[],
  {advice, clear}: ReturnType<typeof adviceFor>,
  measured: boolean
): readonly AdviceCheck[] {
  const holdsModules = modulesIn(part, files).length > 0;
  return ADVICE_CHECKS.filter(check =>
    check === 'long-file'
      ? !measured
      : (holdsModules || !MODULE_CHECKS.has(check)) &&
        !clear.includes(check) &&
        !advice.some(one => one.check === check)
  );
}

/**
 * What to improve in a part and what it holds, with the checks that found
 * nothing. A check that could not judge everything is in neither. `lines` is
 * the length of each file; `features` is needed where the part is a feature.
 */
export function adviceFor(
  graph: Graph,
  part: PartRef,
  lines: ReadonlyMap<string, number>,
  features: readonly FeatureFiles[] = []
): {
  readonly advice: readonly Advice[];
  readonly clear: readonly AdviceCheck[];
} {
  const files = filesOf(graph, part, features);
  if (files === null) {
    throw new LilCaddieError(
      `There is no part "${formatPart(part)}" to advise on.`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Name a part of the application, and pass the features where the part is one of them.',
      }
    );
  }
  const modules = modulesIn(part, files);
  const usersKnown = !isInDoubt(hiddenFrom(graph, files));
  const usesKnown = !isInDoubt(hiddenUses(graph, files));
  const checked = ADVICE_CHECKS.map(check => ({
    check,
    ...CHECKS[check]({graph, files, modules, lines, usersKnown, usesKnown}),
  }));
  const dependentsOf = (id: string): number =>
    filesBeyond(graph.importers, new Set(filesOf(graph, partWith(id)) ?? []))
      .size;
  return {
    advice: checked
      .flatMap(({check, found}) =>
        found.map(({part: id, measured, action = ACTIONS[check]}) => ({
          check,
          part: id,
          measured,
          action,
          dependents: dependentsOf(id),
        }))
      )
      .sort((a, b) =>
        a.dependents === b.dependents
          ? compareText(a.part, b.part)
          : b.dependents - a.dependents
      ),
    clear: checked
      .filter(({found, complete}) => found.length === 0 && complete)
      .map(({check}) => check),
  };
}
