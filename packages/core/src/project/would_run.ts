import {
  PROJECT_DIR,
  canonicalJson,
  seenLine,
  withoutTrailing,
} from '@lilcaddie/shared';

import {RULE_COMMANDS} from '../architecture/rules.js';
import {listSourceTree} from '../codemap/codemap.js';
import {buildProfile} from '../profile/profile.js';
import type {Condition} from '../orchestrator/routes.js';
import {readBindings, readProjectPacks} from '../standards/project.js';
import {listGateCases, readGateCase, type GateCase} from './gate_test.js';
import type {Project} from './project.js';
import type {Definitions} from './trust.js';

/** A command, with the folder it runs in where that is not the project's own. */
function runsIn(command: string, cwd = '.'): string {
  const folder = withoutTrailing(cwd, /\//);
  return folder === '.'
    ? `runs \`${command}\``
    : `runs \`${command}\` in ${folder}/`;
}

/** What a route runs to see whether its condition holds, each as `runsIn` has it. */
function commandsIn(condition: Condition): string[] {
  if (typeof condition === 'boolean') return [];
  if ('all' in condition) return condition.all.flatMap(commandsIn);
  if ('any' in condition) return condition.any.flatMap(commandsIn);
  if ('not' in condition) return commandsIn(condition.not);
  return 'gate' in condition && condition.gate.type === 'command'
    ? [runsIn(condition.gate.run, condition.gate.cwd)]
    : [];
}

function withOptions(options: Readonly<Record<string, unknown>>): string {
  return Object.keys(options).length === 0
    ? ''
    : ` with ${canonicalJson(options)}`;
}

function caseLine(
  definitions: Definitions,
  gate: string,
  file: string
): string {
  let stated: GateCase;
  try {
    stated = readGateCase(definitions, file);
  } catch {
    // Nothing is run for it: `testGate` refuses it too.
    return `${file}: could not be read as a case`;
  }
  const runs = `${file}: \`lilcaddie gate test\` runs the gate ${gate}`;
  try {
    return `${runs}${withOptions(stated.options)}`;
  } catch {
    // A number past what JSON can hold, as 1e999, which a loop is refused for: what stands beside it is shown all the same.
    return `${runs} with the options in ${definitions.text(file) ?? ''}`;
  }
}

/** The commands the repository's rule-pack files name, each with its file. */
function standardsCommands(root: string): string[] {
  const named: Array<readonly [file: string, command: string]> = [];
  for (const document of readBindings(root)) {
    if (!document.ok) continue;
    const {adapter, concepts} = document.value;
    if (adapter !== undefined) named.push([document.path, adapter.command]);
    for (const {check} of Object.values(concepts)) {
      if (check.type === 'command') named.push([document.path, check.run]);
    }
  }
  for (const document of readProjectPacks(root)) {
    if (!document.ok) continue;
    for (const check of document.value.controls.flatMap(one => one.checks)) {
      if (check.type === 'command') named.push([document.path, check.run]);
    }
  }
  return named.map(
    ([file, command]) =>
      `${file}: runs \`${command}\` in a standards gate, once a person approves the file`
  );
}

/**
 * What a person is shown before agreeing to run a repository's definitions
 * and its own commands: one line for each thing lilcaddie would run or copy
 * once they have, whole, with each character a reader would not see taken out
 * or shown as its code.
 */
export function whatWouldRun(
  project: Project,
  definitions: Definitions
): string[] {
  const lines: string[] = [];
  for (const loop of project.loops.values()) {
    for (const phase of loop.phases) {
      for (const gate of phase.gates) {
        const where = `${loop.name} / ${phase.id}`;
        if (gate.type === 'command') {
          lines.push(`${where}: ${runsIn(gate.run, gate.cwd)}`);
        } else if (gate.type === 'evidence' && gate.observed === true) {
          for (const command of gate.commands ?? []) {
            lines.push(
              `${where}: ${runsIn(command, gate.cwd)} when asked to observe`
            );
          }
        } else if (gate.type === 'custom') {
          lines.push(
            `${where}: runs the code in ${PROJECT_DIR}/gates/${gate.name}.mjs${withOptions(gate.options)}`
          );
        } else if (
          gate.type === 'standards' &&
          (gate.stage === 'enforce' || gate.stage === 'approved')
        ) {
          lines.push(
            `${where}: runs the commands of approved rule packs (approved separately)`
          );
        }
      }
    }
  }
  lines.push(...standardsCommands(project.root));
  for (const command of project.preparation.setup) {
    lines.push(
      `${PROJECT_DIR}/config.json: runs \`${command}\` in each new checkout lilcaddie makes`
    );
  }
  for (const file of project.preparation.copy) {
    lines.push(
      `${PROJECT_DIR}/config.json: copies ${file} from this checkout into each new checkout lilcaddie makes`
    );
  }
  const {commands} = buildProfile(project.root, listSourceTree(project.root));
  for (const {purpose, run} of commands) {
    if (!RULE_COMMANDS.some(kind => kind === purpose)) continue;
    lines.push(
      `\`lilcaddie map check\`: runs \`${run}\` where a rule says that ${purpose} enforces it`
    );
  }
  for (const {when} of project.orchestrator?.routes ?? []) {
    for (const runs of commandsIn(when)) {
      lines.push(`${PROJECT_DIR}/orchestrator.json: ${runs} to choose a loop`);
    }
  }
  for (const [gate, cases] of listGateCases(definitions)) {
    for (const file of cases.values()) {
      lines.push(caseLine(definitions, gate, file));
    }
  }
  if (lines.length === 0) {
    lines.push(
      'no command and no custom gate. Its loops check files, evidence and approvals only.'
    );
  }
  const told = definitions.files.filter(
    file =>
      file.startsWith(`${PROJECT_DIR}/skills/`) ||
      file.startsWith(`${PROJECT_DIR}/commands/`)
  );
  if (told.length > 0) {
    lines.push(
      `${told.length} skill and command file(s), which \`lilcaddie sync\` copies into each harness: they become what every session there is told, and a command may carry lines a harness runs`
    );
  }
  return lines.map(seenLine);
}
