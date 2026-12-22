import {LilCaddieError, namedFew} from '@lilcaddie/shared';

import {compareText} from '../profile/profile.js';
import type {CodeLanguage} from '../store/schema.js';
import {
  connections,
  fileId,
  filesBeyond,
  filesOf,
  importGroups,
  isTestFile,
  moduleOf,
  nameOf,
  partWith,
  type FeatureFiles,
  type Graph,
} from './graph.js';
import {formatPart, type PartRef} from './parts.js';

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
}

interface Finding {
  readonly part: string;
  readonly measured: string;
}

interface Checked {
  readonly found: readonly Finding[];
  /** False where something could not be judged, so finding nothing proves nothing. */
  readonly complete: boolean;
}

function circles({graph, modules}: Subject): Checked {
  const held = new Set(modules);
  const between = connections(graph, graph.files.keys(), file =>
    isTestFile(file) ? null : moduleOf(file)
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
  return {found, complete: modules.length > 0};
}

function hubs({graph, files}: Subject): Checked {
  const total = graph.files.size;
  const found = files.flatMap(file => {
    const importing = graph.importers.get(file)?.size ?? 0;
    return importing >= HUB_IMPORTERS && importing * 100 > total * HUB_PERCENT
      ? [
          {
            part: fileId(file),
            measured: `${importing} of ${total} source files import it.`,
          },
        ]
      : [];
  });
  return {found, complete: true};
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

/** The languages here whose imports were written but none was resolved to a file. */
function unfollowedLanguages(graph: Graph): ReadonlySet<CodeLanguage> {
  const unfollowed = new Set<CodeLanguage>();
  const followed = new Set<CodeLanguage>();
  for (const [file, {language}] of graph.files) {
    if (graph.imports.has(file)) followed.add(language);
    else if (graph.unresolved.has(file)) unfollowed.add(language);
  }
  for (const language of followed) unfollowed.delete(language);
  return unfollowed;
}

function untestedModules({graph, modules}: Subject): Checked {
  const unfollowed = unfollowedLanguages(graph);
  const found: Finding[] = [];
  let complete = modules.length > 0;
  for (const part of modules) {
    const sources = (graph.held.get(part) ?? []).filter(
      file => !isTestFile(file)
    );
    if (sources.length === 0) continue;
    const tested = sources.some(file =>
      [...(graph.importers.get(file) ?? [])].some(isTestFile)
    );
    if (tested) continue;
    const judged = sources.every(file => {
      const language = graph.files.get(file)?.language;
      return language !== undefined && !unfollowed.has(language);
    });
    if (judged) found.push({part, measured: 'No test file imports from it.'});
    else complete = false;
  }
  return {found, complete};
}

const CHECKS: Readonly<Record<AdviceCheck, (subject: Subject) => Checked>> = {
  circle: circles,
  hub: hubs,
  'long-file': longFiles,
  untested: untestedModules,
};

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
  const holdsModules = part.kind !== 'file' && part.kind !== 'feature';
  const modules = holdsModules ? [...new Set(files.map(moduleOf))] : [];
  const checked = ADVICE_CHECKS.map(check => ({
    check,
    ...CHECKS[check]({graph, files, modules, lines}),
  }));
  const dependentsOf = (id: string): number =>
    filesBeyond(graph.importers, new Set(filesOf(graph, partWith(id)) ?? []))
      .size;
  return {
    advice: checked
      .flatMap(({check, found}) =>
        found.map(({part: id, measured}) => ({
          check,
          part: id,
          measured,
          action: ACTIONS[check],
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
