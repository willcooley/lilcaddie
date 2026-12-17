import {PROJECT_DIR} from '@lilcaddie/shared';

import type {Project} from './project.js';
import type {Definitions} from './trust.js';

/**
 * What a person is shown before agreeing to run a repository's definitions:
 * one line for each thing lilcaddie would run or copy because of them.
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
          lines.push(`${where}: runs \`${gate.run}\``);
        } else if (gate.type === 'evidence' && gate.observed === true) {
          for (const command of gate.commands ?? []) {
            lines.push(`${where}: runs \`${command}\` when asked to observe`);
          }
        } else if (gate.type === 'custom') {
          lines.push(
            `${where}: runs the code in ${PROJECT_DIR}/gates/${gate.name}.mjs`
          );
        }
      }
    }
  }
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
  if (lines.length === 0) {
    lines.push(
      'no command and no custom gate. Its loops check files, evidence and approvals only.'
    );
  }
  if (project.orchestrator !== null) {
    lines.push(
      `${PROJECT_DIR}/orchestrator.json: routes, which may run commands of their own to choose a loop`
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
  return lines;
}
