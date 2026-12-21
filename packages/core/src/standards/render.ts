import {canonicalJson} from '@lilcaddie/shared';

import {citationLabel, citationsOf} from './library.js';
import type {Condition, Library} from './schema.js';
import type {ControlVerdict} from './checks.js';
import type {Manifest} from './resolve.js';

/** The obligations as the builder reads them: each control, why it is owed, where it comes from, how it is checked. */
export function manifestMarkdown(
  manifest: Manifest,
  problems: readonly string[] = []
): string {
  const lines = [
    '# Obligations',
    '',
    `Resolved from the library ${manifest.library.version} (${manifest.library.hash.slice(0, 12)}), manifest ${manifest.hash.slice(0, 12)}.`,
    '',
    `- Security level: ${manifest.levelBasis}.`,
    `- Capabilities tagged: ${manifest.capabilities.length === 0 ? 'none' : manifest.capabilities.join(', ')}.`,
    `- Patterns: ${manifest.patterns.length === 0 ? 'none' : manifest.patterns.join(', ')}.`,
    `- Packs: ${manifest.packs.length === 0 ? 'none' : manifest.packs.map(one => one.id).join(', ')}.`,
    '',
    'Each rule below is checked by lilcaddie when the work is verified, by a fixed check: build so that it holds. The checks are not yours to change, skip or mark passed; a rule that does not apply here is set aside only by a person.',
    '',
  ];
  if (problems.length > 0) {
    lines.push(
      '## To settle first',
      '',
      ...problems.map(one => `- ${one}`),
      ''
    );
  }
  lines.push('## Rules', '');
  if (manifest.obligations.length === 0) lines.push('None.', '');
  for (const one of manifest.obligations) {
    const cites = one.citations.map(citationLabel).join(', ');
    const checks = one.control.checks.map(check => {
      switch (check.type) {
        case 'grep':
          return `${check.absent ? 'absent from' : check.every ? 'in every file of' : 'found in'} ${check.files ?? check.paths?.join(', ') ?? ''}`;
        case 'cases':
          return `${check.cases.length} case(s) of ${check.operation} through the adapter`;
        case 'http':
          return `requests to ${check.steps.map(step => step.endpoint).join(', ')}`;
        case 'concept':
          return `the concept ${check.concept}, as the binding defines it`;
        case 'command':
          return `\`${check.run}\``;
        default:
          return 'a check';
      }
    });
    lines.push(
      `- **\`${one.control.id}\`**${one.control.level === undefined ? '' : ` (L${one.control.level})`}: ${one.control.title}.` +
        ` From ${one.from.join(', ')}.${cites === '' ? '' : ` Cites ${cites}.`} Checked by ${checks.join('; ')}.`
    );
  }
  lines.push('');
  if (manifest.notApplicable.length > 0) {
    lines.push('## Set aside by a person', '');
    for (const one of manifest.notApplicable) {
      lines.push(`- \`${one.control}\` (${one.signoff}): ${one.reason}`);
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

/** Each control's verdict, one line each, failures first. */
export function verdictLines(verdicts: readonly ControlVerdict[]): string[] {
  const order = {fail: 0, unjudged: 1, pass: 2} as const;
  return [...verdicts]
    .sort((a, b) => {
      const byStatus = order[a.status] - order[b.status];
      return byStatus === 0 ? a.control.localeCompare(b.control) : byStatus;
    })
    .map(verdict => {
      const mark =
        verdict.status === 'pass'
          ? 'pass'
          : verdict.status === 'fail'
            ? 'FAIL'
            : 'NOT JUDGED';
      const detail =
        verdict.status === 'pass'
          ? ''
          : `: ${verdict.checks
              .filter(one => one.status !== 'pass')
              .map(one => one.detail)
              .join(' | ')}`;
      return `${mark} ${verdict.control}${detail}`;
    });
}

function conditionText(condition: Condition | undefined): string {
  const all = condition?.all ?? [];
  const any = condition?.any;
  const parts = [
    ...(all.length === 0 ? [] : [all.join(' and ')]),
    ...(any === undefined ? [] : [`any of ${any.join(', ')}`]),
  ];
  return parts.length === 0 ? 'always' : parts.join('; ');
}

/** One control, pack, pattern or concept of the library, as lines a person or an agent reads; null when the id is none of them. */
export function explainStandard(library: Library, id: string): string[] | null {
  const control = library.controls.find(one => one.id === id);
  if (control !== undefined) {
    const cites = citationsOf(library.crosswalk, control.id).map(citationLabel);
    const packs = library.packs
      .filter(pack => pack.controls.includes(control.id))
      .map(pack => pack.id);
    const patterns = library.patterns
      .filter(pattern => pattern.requires.includes(control.id))
      .map(pattern => `pattern:${pattern.id}`);
    return [
      `${control.id}: ${control.title}`,
      `  ${control.domain}${control.level === undefined ? '' : `, ASVS level ${control.level} and up`}; applies ${conditionText(control.when)}.`,
      ...(cites.length === 0 ? [] : [`  Cites: ${cites.join(', ')}.`]),
      `  Asked for by: ${[...packs, ...patterns].join(', ') || 'nothing'}.`,
      '  Checked by:',
      ...control.checks.map(check => `    ${canonicalJson(check)}`),
    ];
  }
  const pack = library.packs.find(one => one.id === id);
  if (pack !== undefined) {
    return [
      `${pack.id}: ${pack.title} (${pack.kind}), applies ${conditionText(pack.when)}.`,
      ...(pack.description === undefined ? [] : [`  ${pack.description}`]),
      ...pack.controls.map(one => `  - ${one}`),
    ];
  }
  const pattern = library.patterns.find(one => one.id === id);
  if (pattern !== undefined) {
    return [
      `${pattern.id}: ${pattern.name}${pattern.auto ? ' (taken wherever its signals hold)' : ' (only when a specification tags it)'}`,
      `  Problem: ${pattern.problem}`,
      `  Solution: ${pattern.solution}`,
      `  Applies with: ${canonicalJson(pattern.appliesWhen)}`,
      `  Requires: ${pattern.requires.join(', ')}`,
      ...(pattern.leadsTo.length === 0
        ? []
        : [`  Leads to: ${pattern.leadsTo.join(', ')}`]),
    ];
  }
  const concept = library.concepts.find(one => one.id === id);
  if (concept !== undefined) {
    return [
      `${concept.id}: ${concept.meaning}`,
      ...Object.entries(concept.hints).map(
        ([framework, hint]) => `  ${framework}: ${hint}`
      ),
    ];
  }
  const capability = library.capabilities.find(one => one.id === id);
  if (capability !== undefined) {
    const packs = library.packs
      .filter(one =>
        [...(one.when.all ?? []), ...(one.when.any ?? [])].includes(id)
      )
      .map(one => one.id);
    return [
      `${capability.id}: ${capability.description}`,
      `  Pulls in: ${packs.join(', ') || 'no pack'}.`,
    ];
  }
  return null;
}
