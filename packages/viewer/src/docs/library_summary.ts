import {
  citationLabel,
  citationsOf,
  describeSignals,
  type Binding,
  type StandardsControl,
  type StandardsLibrary,
} from '@lilcaddie/core';

interface Described {
  readonly id: string;
  readonly description: string;
}

interface RuleSummary {
  readonly id: string;
  readonly title: string;
  readonly level: number;
  readonly cites: readonly string[];
}

interface PackSummary extends Described {
  readonly title: string;
  /** The capability tags that pull it in; empty when every project owes it. */
  readonly tags: readonly string[];
  readonly rules: readonly RuleSummary[];
}

interface PatternSummary {
  readonly id: string;
  readonly name: string;
  /** Taken wherever its signals hold, without a tag. */
  readonly auto: boolean;
  readonly signals: string;
  readonly problem: string;
  readonly solution: string;
  /** What is checked, as the titles of the controls it requires. */
  readonly checked: readonly string[];
  /** Where it comes from; empty when the library names no page. */
  readonly url: string;
}

export interface LibrarySummary {
  readonly version: string;
  readonly concepts: number;
  readonly frameworks: readonly string[];
  readonly capabilities: readonly Described[];
  readonly operations: ReadonlyArray<{
    readonly id: string;
    readonly input: string;
    readonly output: string;
  }>;
  readonly endpoints: readonly Described[];
  readonly packs: readonly PackSummary[];
  readonly patterns: readonly PatternSummary[];
}

/**
 * What the guide shows of the rule library. `scripts/library_summary.mjs` writes it to `library.json`: the guide is
 * bundled for the browser, which cannot read the library through core, so nothing the browser loads imports this.
 */
export function librarySummary(
  library: StandardsLibrary,
  bindings: Readonly<Record<string, Binding>>
): LibrarySummary {
  const controls = new Map(library.controls.map(one => [one.id, one]));
  const controlsOf = (ids: readonly string[]): readonly StandardsControl[] =>
    ids.flatMap(id => controls.get(id) ?? []);
  return {
    version: library.version,
    concepts: library.concepts.length,
    frameworks: Object.keys(bindings).sort(),
    capabilities: library.capabilities.map(({id, description}) => ({
      id,
      description,
    })),
    operations: library.interfaces.operations,
    endpoints: library.interfaces.endpoints,
    packs: library.packs.map(pack => ({
      id: pack.id,
      title: pack.title,
      description: pack.description ?? '',
      tags: [...(pack.when.all ?? []), ...(pack.when.any ?? [])],
      rules: controlsOf(pack.controls).map(control => ({
        id: control.id,
        title: control.title,
        level: control.level ?? 1,
        cites: citationsOf(library.crosswalk, control.id).map(citationLabel),
      })),
    })),
    patterns: library.patterns.map(pattern => ({
      id: pattern.id,
      name: pattern.name,
      auto: pattern.auto,
      signals: describeSignals(pattern.appliesWhen),
      problem: pattern.problem,
      solution: pattern.solution,
      checked: controlsOf(pattern.requires).map(control => control.title),
      url: pattern.reference?.url ?? '',
    })),
  };
}
