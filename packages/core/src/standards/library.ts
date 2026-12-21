import {z} from 'zod';

import {EXAMPLE_BINDINGS, LIBRARY_SOURCE} from '@lilcaddie/standards';
import {LilCaddieError, canonicalJson, sha256} from '@lilcaddie/shared';

import {
  bindingSchema,
  catalogueSchema,
  librarySchema,
  type Binding,
  type Catalogue,
  type Check,
  type Condition,
  type Control,
  type CrosswalkRow,
  type Library,
  type ProjectPack,
  type SignalCondition,
} from './schema.js';

/** A library as read, with the hash of the exact data it was read from. */
export interface HashedLibrary {
  readonly library: Library;
  readonly hash: string;
}

/** The catalogue name a crosswalk row is checked against: `asvs` `5.0.0` is `asvs-5.0.0`. */
export function catalogueName(standard: string, version: string): string {
  return `${standard}-${version}`;
}

/** Reads a library from data. Its hash is of the data as given, so the same files always hash the same. */
export function parseLibrary(source: unknown): HashedLibrary {
  const parsed = librarySchema.safeParse(source);
  if (!parsed.success) {
    throw new LilCaddieError(
      `The rule-pack library is not valid:\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Fix the fields listed above. If this is the library lilcaddie ships, it is a bug in lilcaddie: report it.',
      }
    );
  }
  return {library: parsed.data, hash: sha256(canonicalJson(source))};
}

let bundled: HashedLibrary | undefined;

/** The library this build of lilcaddie ships, read once. */
export function bundledLibrary(): HashedLibrary {
  bundled ??= parseLibrary(LIBRARY_SOURCE);
  return bundled;
}

/** The citations of each control: its crosswalk rows, the library's and a project pack's. */
export function citationsOf(
  rows: readonly CrosswalkRow[],
  control: string
): readonly CrosswalkRow[] {
  return rows.filter(row => row.control === control);
}

/** A citation as a person reads it: `ASVS 5.0.0 6.2.1`, `CWE-521`. */
export function citationLabel(row: CrosswalkRow): string {
  const standards: Readonly<Record<string, string>> = {
    asvs: 'ASVS',
    'nist-sp-800-63b': 'NIST SP 800-63B rev.',
    cwe: 'CWE-',
    'twelve-factor': 'Twelve-Factor',
    'microservices.io': 'microservices.io',
    'azure-architecture': 'Azure Architecture Center',
    'aws-builders-library': 'Amazon Builders’ Library',
    'fowler-poeaa': 'Fowler, PoEAA',
    ietf: 'IETF',
    'microsoft-api-guidelines': 'Microsoft REST API Guidelines',
    clig: 'Command Line Interface Guidelines',
    posix: 'POSIX.1',
    'gnu-coding-standards': 'GNU Coding Standards',
    'no-color': 'NO_COLOR',
    'xdg-basedir': 'XDG Base Directory',
  };
  const label = standards[row.standard] ?? row.standard;
  if (row.standard === 'cwe') return `${label}${row.ref}`;
  if (row.standard === 'nist-sp-800-63b') {
    return `${label}${row.version ?? '?'} §${row.ref}`;
  }
  return [label, row.version, row.ref]
    .filter(part => part !== undefined)
    .join(' ');
}

function duplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) twice.add(id);
    seen.add(id);
  }
  return [...twice].sort();
}

function conditionIds(condition: Condition | undefined): string[] {
  return [...(condition?.all ?? []), ...(condition?.any ?? [])];
}

/** What the checks of a set of controls refer to by name, so each can be looked up. */
interface Referenced {
  readonly concepts: ReadonlySet<string>;
  readonly operations: ReadonlySet<string>;
  readonly endpoints: ReadonlySet<string>;
  readonly fileSets: ReadonlySet<string>;
}

function referencedBy(checks: readonly Check[]): Referenced {
  const concepts = new Set<string>();
  const operations = new Set<string>();
  const endpoints = new Set<string>();
  const fileSets = new Set<string>();
  for (const check of checks) {
    switch (check.type) {
      case 'grep':
        if (check.files !== undefined) fileSets.add(check.files);
        break;
      case 'cases':
        operations.add(check.operation);
        break;
      case 'http':
        if (check.session !== undefined) endpoints.add(check.session);
        for (const step of check.steps) endpoints.add(step.endpoint);
        break;
      case 'concept':
        concepts.add(check.concept);
        break;
      case 'command':
        break;
      default:
        break;
    }
  }
  return {concepts, operations, endpoints, fileSets};
}

function controlProblems(
  library: Library,
  controls: readonly Control[],
  where: string,
  capabilities: ReadonlySet<string>
): string[] {
  const problems: string[] = [];
  const concepts = new Set(library.concepts.map(one => one.id));
  const operations = new Set(library.interfaces.operations.map(one => one.id));
  const endpoints = new Set(library.interfaces.endpoints.map(one => one.id));
  const fileSets = new Set(Object.keys(library.fileSets));
  for (const control of controls) {
    const used = referencedBy(control.checks);
    for (const concept of used.concepts) {
      if (!concepts.has(concept)) {
        problems.push(
          `${where}: control ${control.id} uses the concept "${concept}", which the library does not define.`
        );
      }
    }
    for (const operation of used.operations) {
      if (!operations.has(operation)) {
        problems.push(
          `${where}: control ${control.id} sends cases to "${operation}", which is not an adapter operation the library defines.`
        );
      }
    }
    for (const endpoint of used.endpoints) {
      if (!endpoints.has(endpoint)) {
        problems.push(
          `${where}: control ${control.id} calls the endpoint "${endpoint}", which the library does not define.`
        );
      }
    }
    for (const set of used.fileSets) {
      if (!fileSets.has(set)) {
        problems.push(
          `${where}: control ${control.id} reads the file set "${set}", which the library does not define.`
        );
      }
    }
    for (const tag of conditionIds(control.when)) {
      if (!capabilities.has(tag)) {
        problems.push(
          `${where}: control ${control.id} applies when "${tag}", which is not a capability.`
        );
      }
    }
  }
  return problems;
}

/** The ASVS levels a control's crosswalk rows cite, checked against the catalogue for their version. */
function crosswalkProblems(
  rows: readonly CrosswalkRow[],
  controls: ReadonlyMap<string, Control>,
  catalogues: Readonly<Record<string, Catalogue>>,
  where: string
): string[] {
  const problems: string[] = [];
  const levels = new Map<string, number[]>();
  for (const row of rows) {
    const control = controls.get(row.control);
    if (control === undefined) {
      problems.push(
        `${where}: a crosswalk row names ${row.control}, which is not a control.`
      );
      continue;
    }
    if (row.standard !== 'asvs') continue;
    if (row.version === undefined) {
      problems.push(
        `${where}: the ASVS row for ${row.control} names no version.`
      );
      continue;
    }
    const catalogue = catalogues[catalogueName(row.standard, row.version)];
    if (catalogue === undefined) {
      problems.push(
        `${where}: ${row.control} cites ASVS ${row.version}, and there is no catalogue for that version.`
      );
      continue;
    }
    const requirement = catalogue.requirements.find(one => one.id === row.ref);
    if (requirement === undefined) {
      problems.push(
        `${where}: ${row.control} cites ASVS ${row.version} ${row.ref}, which the catalogue does not have. ASVS may have renumbered it: map the control to the new id.`
      );
      continue;
    }
    levels.set(row.control, [
      ...(levels.get(row.control) ?? []),
      requirement.level,
    ]);
  }
  for (const [id, cited] of levels) {
    const control = controls.get(id);
    const lowest = Math.min(...cited);
    if (control?.domain === 'security' && control.level !== lowest) {
      problems.push(
        `${where}: ${id} is at level ${control.level ?? '?'}, and the lowest ASVS level it cites is ${lowest}. A control applies from the lowest level of what it cites.`
      );
    }
  }
  return problems;
}

/**
 * Everything wrong with a library, or none: names that do not resolve, controls nothing uses, security controls that
 * cite nothing, and crosswalk rows the catalogues do not bear out. `catalogues` replaces the library's own, as when a
 * person has imported a full catalogue: an upgrade of ASVS is checked this way before it is used.
 */
export function checkLibrary(
  library: Library,
  catalogues: Readonly<Record<string, Catalogue>> = library.catalogues
): readonly string[] {
  const problems: string[] = [];
  for (const [what, ids] of [
    ['control', library.controls.map(one => one.id)],
    ['pack', library.packs.map(one => one.id)],
    ['pattern', library.patterns.map(one => one.id)],
    ['concept', library.concepts.map(one => one.id)],
    ['capability', library.capabilities.map(one => one.id)],
  ] as const) {
    for (const id of duplicates(ids))
      problems.push(`Two ${what}s have the id ${id}.`);
  }
  const controls = new Map(library.controls.map(one => [one.id, one]));
  const capabilities = new Set(library.capabilities.map(one => one.id));
  const used = new Set<string>();
  for (const pack of library.packs) {
    for (const id of pack.controls) {
      used.add(id);
      if (!controls.has(id))
        problems.push(
          `The pack ${pack.id} lists ${id}, which is not a control.`
        );
    }
    for (const tag of conditionIds(pack.when)) {
      if (!capabilities.has(tag))
        problems.push(
          `The pack ${pack.id} applies when "${tag}", which is not a capability.`
        );
    }
  }
  const patterns = new Set(library.patterns.map(one => one.id));
  for (const pattern of library.patterns) {
    for (const id of pattern.requires) {
      used.add(id);
      if (!controls.has(id))
        problems.push(
          `The pattern ${pattern.id} requires ${id}, which is not a control.`
        );
    }
    for (const next of pattern.leadsTo) {
      if (!patterns.has(next))
        problems.push(
          `The pattern ${pattern.id} leads to ${next}, which is not a pattern.`
        );
    }
  }
  for (const control of library.controls) {
    if (!used.has(control.id))
      problems.push(
        `The control ${control.id} is in no pack and no pattern, so nothing ever asks for it.`
      );
    if (
      control.domain === 'security' &&
      citationsOf(library.crosswalk, control.id).length === 0
    ) {
      problems.push(
        `The security control ${control.id} cites nothing: every security control names where its rule comes from.`
      );
    }
  }
  problems.push(
    ...controlProblems(library, library.controls, 'library', capabilities)
  );
  problems.push(
    ...crosswalkProblems(library.crosswalk, controls, catalogues, 'library')
  );
  return problems;
}

/** Everything wrong with a project's own pack, read beside the library it adds to. */
export function checkProjectPack(
  library: Library,
  pack: ProjectPack,
  where: string
): readonly string[] {
  const problems: string[] = [];
  const libraryControls = new Set(library.controls.map(one => one.id));
  for (const control of pack.controls) {
    if (libraryControls.has(control.id)) {
      problems.push(
        `${where}: the control ${control.id} has the id of one of the library's. A project's control takes an id of its own.`
      );
    }
  }
  for (const id of duplicates(pack.controls.map(one => one.id))) {
    problems.push(`${where}: two controls have the id ${id}.`);
  }
  const capabilities = new Set([
    ...library.capabilities.map(one => one.id),
    ...pack.capabilities.map(one => one.id),
  ]);
  for (const tag of conditionIds(pack.when)) {
    if (!capabilities.has(tag))
      problems.push(
        `${where}: the pack applies when "${tag}", which is not a capability.`
      );
  }
  problems.push(
    ...controlProblems(library, pack.controls, where, capabilities)
  );
  problems.push(
    ...crosswalkProblems(
      pack.crosswalk,
      new Map(pack.controls.map(one => [one.id, one])),
      library.catalogues,
      where
    )
  );
  return problems;
}

const asvsExportSchema = z.object({
  ShortName: z.string().optional(),
  Version: z.string().min(1),
  Requirements: z
    .array(
      z.object({
        Shortcode: z.string(),
        Name: z.string(),
        Items: z.array(
          z.object({
            Shortcode: z.string(),
            Items: z.array(
              z.object({
                Shortcode: z.string(),
                L: z.union([z.string(), z.number()]),
              })
            ),
          })
        ),
      })
    )
    .min(1),
});

/**
 * A catalogue made from OWASP’s JSON export of ASVS (`OWASP_Application_Security_Verification_Standard_<v>_en.json`):
 * each requirement's id and level, and each chapter's name. The requirements' text is not kept.
 */
export function catalogueFromAsvsExport(
  raw: unknown,
  source: string
): Catalogue {
  const parsed = asvsExportSchema.safeParse(raw);
  if (!parsed.success) {
    throw new LilCaddieError(
      `That is not OWASP’s JSON export of ASVS:\n${z.prettifyError(parsed.error)}`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give the file named OWASP_Application_Security_Verification_Standard_<version>_en.json from the ASVS repository or its release (not the .flat.json, .cdx.json or CSV). Nothing was written.',
      }
    );
  }
  const requirements: Array<{id: string; level: 1 | 2 | 3}> = [];
  for (const chapter of parsed.data.Requirements) {
    for (const section of chapter.Items) {
      for (const item of section.Items) {
        const level = Number(item.L);
        if (level !== 1 && level !== 2 && level !== 3) {
          throw new LilCaddieError(
            `${item.Shortcode} has the level ${JSON.stringify(item.L)}, not 1, 2 or 3.`,
            {
              code: 'E_INVALID_INPUT',
              hint: 'Check that the file is the export as OWASP publishes it. Nothing was written.',
            }
          );
        }
        requirements.push({id: item.Shortcode.replace(/^V/, ''), level});
      }
    }
  }
  const catalogue = {
    standard: 'asvs',
    version: parsed.data.Version,
    title: `OWASP Application Security Verification Standard ${parsed.data.Version}`,
    source,
    license:
      'CC BY-SA 4.0. The ids, levels and chapter names are taken from it; the requirements’ text is not copied here.',
    complete: true,
    chapters: parsed.data.Requirements.map(chapter => ({
      id: chapter.Shortcode,
      name: chapter.Name,
    })),
    requirements,
  };
  return catalogueSchema.parse(catalogue);
}

/** The project signals a pattern goes by, in words: "services at least 2, a front end". Empty when it names none. */
export function describeSignals(condition: SignalCondition): string {
  const parts: string[] = [];
  const range = (
    what: string,
    value:
      | {readonly min?: number | undefined; readonly max?: number | undefined}
      | undefined
  ): void => {
    if (value === undefined) return;
    if (value.min !== undefined) parts.push(`${what} at least ${value.min}`);
    if (value.max !== undefined) parts.push(`${what} at most ${value.max}`);
  };
  range('services', condition.services);
  range('team size', condition.teamSize);
  if (condition.frontend !== undefined)
    parts.push(condition.frontend ? 'a front end' : 'no front end');
  if (condition.cli !== undefined)
    parts.push(
      condition.cli ? 'a command-line program' : 'no command-line program'
    );
  if (condition.scale !== undefined)
    parts.push(`scale ${condition.scale.join(' or ')}`);
  return parts.join(', ');
}

/** The example bindings that ship with the library, parsed: starting points for a bind run, never a project's own. */
export function exampleBindings(): Readonly<Record<string, Binding>> {
  return Object.fromEntries(
    Object.entries(EXAMPLE_BINDINGS).map(([framework, raw]) => [
      framework,
      bindingSchema.parse(raw),
    ])
  );
}

/**
 * The library as Markdown, for people: JSON is the truth, and this is generated from it. With bindings, each
 * concept says which frameworks have one.
 */
export function libraryMarkdown(
  library: Library,
  bindings: Readonly<Record<string, Binding>> = {}
): string {
  const controls = new Map(library.controls.map(one => [one.id, one]));
  const lines = [
    `# ${library.name} ${library.version}`,
    '',
    library.description,
    '',
    '## Packs',
    '',
  ];
  for (const pack of library.packs) {
    const tags = conditionIds(pack.when);
    lines.push(
      `### ${pack.title} (\`${pack.id}\`)`,
      '',
      ...(pack.description === undefined ? [] : [pack.description, '']),
      tags.length === 0
        ? 'Applies to every project.'
        : `Pulled in by: ${tags.map(tag => `\`${tag}\``).join(pack.when.any === undefined ? ' and ' : ' or ')}.`,
      '',
      '| Control | Level | Rule | Cites |',
      '| --- | --- | --- | --- |'
    );
    for (const id of pack.controls) {
      const control = controls.get(id);
      if (control === undefined) continue;
      const cites = citationsOf(library.crosswalk, id)
        .map(citationLabel)
        .join(', ');
      lines.push(
        `| \`${id}\` | ${control.level ?? ''} | ${control.title} | ${cites} |`
      );
    }
    lines.push('');
  }
  lines.push(
    '## Patterns',
    '',
    'A pattern is taken only where the project’s signals, in `.lilcaddie/standards/profile.json`, bear it out: a small application is not given what a large one needs.',
    ''
  );
  for (const pattern of library.patterns) {
    const signals = describeSignals(pattern.appliesWhen);
    lines.push(
      `### ${pattern.name} (\`${pattern.id}\`)`,
      '',
      pattern.auto
        ? `**Applies** to every project with ${signals === '' ? 'any signals' : signals}.`
        : `**Applies** only when a specification tags \`pattern:${pattern.id}\`, and the project has ${signals === '' ? 'any signals' : signals}.`,
      '',
      `**Problem.** ${pattern.problem}`,
      '',
      `**Context.** ${pattern.context}`,
      '',
      ...(pattern.forces.length === 0
        ? []
        : [
            '**Forces.**',
            '',
            ...pattern.forces.map(force => `- ${force}`),
            '',
          ]),
      `**Solution.** ${pattern.solution}`,
      '',
      `Requires: ${pattern.requires.map(id => `\`${id}\``).join(', ')}.` +
        (pattern.leadsTo.length === 0
          ? ''
          : ` Leads to: ${pattern.leadsTo.map(id => `\`${id}\``).join(', ')}.`),
      ''
    );
  }
  const frameworks = Object.keys(bindings).sort();
  lines.push(
    '## Concepts',
    '',
    'A pattern’s checks name concepts, never a framework. A binding, approved by a person, says what each concept is in one framework and how it is found; a concept no approved binding defines fails its check.',
    '',
    ...(frameworks.length === 0
      ? ['| Concept | Means |', '| --- | --- |']
      : ['| Concept | Means | Example bindings |', '| --- | --- | --- |'])
  );
  for (const concept of library.concepts) {
    const bound = frameworks.filter(
      framework => bindings[framework]?.concepts[concept.id] !== undefined
    );
    lines.push(
      frameworks.length === 0
        ? `| \`${concept.id}\` | ${concept.meaning} |`
        : `| \`${concept.id}\` | ${concept.meaning} | ${bound.join(', ') || 'none yet'} |`
    );
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}
