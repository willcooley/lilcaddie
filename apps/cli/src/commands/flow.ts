import {assertHuman, findProjectRoot, loadProject} from '@lilcaddie/core';
import {
  SCANNER_VARIABLES,
  findFlow,
  installFlow,
  listFlows,
  missingPrograms,
  scaffoldFlow,
  type Flow,
  type FlowInstall,
  type MissingProgram,
} from '@lilcaddie/harness';
import {LilCaddieError, isLilCaddieError} from '@lilcaddie/shared';

import {
  EXIT_OK,
  UsageError,
  required,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {lastingCli, selfCommands} from '../self.js';

const SELF_VARIABLE = 'lilcaddie_command';

// What lilcaddie fills in for a flow by itself, wherever the flow is installed from.
export function selfVariables(
  flow: Flow,
  self: string = selfCommands().cli
): Record<string, string> {
  return Object.hasOwn(flow.manifest.variables, SELF_VARIABLE)
    ? {[SELF_VARIABLE]: self}
    : {};
}

export interface MissingScanner extends MissingProgram {
  readonly command: string;
}

export interface InstalledFlow {
  readonly flow: Flow;
  readonly variables: Readonly<Record<string, string>>;
}

export interface ScannerLeftOut extends MissingScanner {
  readonly flows: readonly InstalledFlow[];
}

function scannerDefaults(flow: Flow): Record<string, string> {
  return Object.fromEntries(
    Object.entries(flow.manifest.variables)
      .filter(([key]) => SCANNER_VARIABLES.includes(key))
      .map(([key, spec]) => [key, spec.default])
  );
}

export function emptied(variables: readonly string[]): Record<string, string> {
  return Object.fromEntries(variables.map(variable => [variable, '']));
}

export function missingScanners(flow: Flow, root: string): MissingScanner[] {
  const defaults = scannerDefaults(flow);
  return missingPrograms(defaults, undefined, root).map(tool => ({
    ...tool,
    command: defaults[tool.variable] ?? '',
  }));
}

export interface KeptInstall {
  readonly install: FlowInstall;
  // The programs of the scanners the installed copy does without.
  readonly without: readonly string[];
}

// Setup leaves a scanner that is not installed out of a flow, and a person
// may leave one out too. A copy that differs from the flow only in that is
// still this version of it, so the copy is compared with each set of scanners
// left out, fewest first, and installed as the first set it matches.
export function installKeepingScannersOut(
  root: string,
  flow: Flow,
  variables: Readonly<Record<string, string>>
): KeptInstall {
  const defaults = scannerDefaults(flow);
  const sets = Object.keys(defaults)
    .reduce<string[][]>(
      (found, variable) => [...found, ...found.map(set => [...set, variable])],
      [[]]
    )
    .sort((one, other) => one.length - other.length);
  let conflict: unknown = null;
  for (const leftOut of sets) {
    try {
      return {
        install: installFlow(root, flow, {
          variables: {...variables, ...emptied(leftOut)},
        }),
        without: leftOut.map(
          variable => defaults[variable]?.split(' ')[0] ?? variable
        ),
      };
    } catch (error) {
      if (!isLilCaddieError(error, 'E_SYNC_CONFLICT')) throw error;
      conflict ??= error;
    }
  }
  throw conflict;
}

function programList(tools: readonly MissingProgram[]): string {
  return tools.map(tool => `${tool.program} (${tool.variable})`).join(', ');
}

const forcedInstall = (flow: string): string =>
  `lilcaddie flow install ${flow} --force`;

const setting = (variable: string, value: string): string =>
  `--set ${variable}="${value}"`;

// A forced install gives a variable it is not given its default, so the
// command carries every variable that is installed as something else.
export function installAgain(
  installed: InstalledFlow,
  changed: Readonly<Record<string, string>>
): string {
  const declared = installed.flow.manifest.variables;
  const kept = Object.entries(installed.variables).filter(
    ([variable, value]) =>
      !Object.hasOwn(changed, variable) && value !== declared[variable]?.default
  );
  return [
    forcedInstall(installed.flow.manifest.name),
    ...[...Object.entries(changed), ...kept].map(([variable, value]) =>
      setting(variable, value)
    ),
  ].join(' ');
}

export function reportScannersLeftOut(
  io: CliIo,
  leftOut: readonly ScannerLeftOut[]
): void {
  const [first] = leftOut;
  if (first === undefined) return;
  io.out(
    `Left out, because they are not installed on this machine: ${programList(leftOut)}. The flows run without them.`
  );
  io.out(`To add ${first.program} once it is installed:`);
  for (const flow of first.flows) {
    io.out(`  ${installAgain(flow, {[first.variable]: first.command})}`);
  }
  if (leftOut.length > 1) {
    io.out(
      `Add another the same way: leave its ${setting('<variable>', '')} out, and a forced install gives it its default command.`
    );
  }
}

export function reportMissingPrograms(
  io: CliIo,
  flow: string,
  variables: Readonly<Record<string, string>>,
  root: string = io.cwd
): void {
  const missing = missingPrograms(variables, undefined, root);
  if (missing.length === 0) return;
  io.out(`Not installed on this machine: ${programList(missing)}.`);
  io.out(
    'The phases that run them will stop and say so until they are installed. lilcaddie does not install tools.'
  );
  const scanners = missing.filter(tool =>
    SCANNER_VARIABLES.includes(tool.variable)
  );
  if (scanners.length > 0) {
    io.out(
      `To do without the security scanners: ${forcedInstall(flow)} --no-scanners. To do without one: ${setting(scanners[0]?.variable ?? 'sast_command', '')}`
    );
  }
}

function variablesIn(args: Parsed): Record<string, string> {
  const given = args.values['set'];
  const variables: Record<string, string> = {};
  for (const pair of Array.isArray(given) ? given : []) {
    const at = pair.indexOf('=');
    if (at <= 0) {
      throw new UsageError(
        `--set takes key=value, got "${pair}". Example: --set test_command="pnpm test".`
      );
    }
    variables[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return variables;
}

export const FLOW_COMMANDS: Readonly<Record<string, Command>> = {
  'flow list': {
    usage: 'lilcaddie flow list',
    summary: 'List the flows that come with lilcaddie.',
    needs: 'nothing',
    run: ({io}) => {
      const flows = listFlows();
      if (flows.length === 0) {
        io.out('This installation has no built-in flows.');
        return EXIT_OK;
      }
      for (const flow of flows) {
        io.out(`${flow.manifest.name}  ${flow.manifest.description}`);
        for (const [key, spec] of Object.entries(flow.manifest.variables)) {
          io.out(
            `    --set ${key}=…  ${spec.description} Default: ${spec.default}`
          );
        }
      }
      io.out('');
      io.out('Install one with: lilcaddie flow install <name>');
      return EXIT_OK;
    },
  },

  'flow install': {
    usage:
      'lilcaddie flow install <name|folder> [--set <key>=<value>]... [--no-scanners] [--force]',
    summary:
      'Install a flow into this project: its loop, gates, skills, commands and templates.',
    options: {
      set: {type: 'string', multiple: true},
      force: {type: 'boolean'},
      'no-scanners': {type: 'boolean'},
    },
    needs: 'nothing',
    run: ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      if (args.values['force'] === true && io.attended !== true) {
        throw new LilCaddieError(
          '`lilcaddie flow install --force` replaces loops and gates that are already here, and only a person may do that. Nobody is at a terminal here.',
          {
            code: 'E_HUMAN_ONLY',
            hint: 'Say which files differ and end your turn: a person runs it from their own terminal. Without --force, a flow is installed only where it replaces nothing.',
          }
        );
      }
      if (args.values['force'] === true) {
        assertHuman('replace loops and gates that are already here');
      }
      const flow = findFlow(
        required(args, 0, 'the flow name or folder'),
        io.cwd
      );
      const given = variablesIn(args);
      const cleared =
        args.values['no-scanners'] === true
          ? emptied(Object.keys(scannerDefaults(flow)))
          : {};
      const result = installFlow(root, flow, {
        variables: {
          ...selfVariables(flow, lastingCli(io)),
          ...cleared,
          ...given,
        },
        force: args.values['force'] === true,
      });
      io.out(
        result.written.length === 0
          ? `Flow "${result.flow.name}" is already installed; nothing changed.`
          : `Installed flow "${result.flow.name}": ${result.written.length} file(s) written, ${result.unchanged.length} already in place.`
      );
      for (const [key, value] of Object.entries(result.variables)) {
        io.out(`  ${key} = ${value}`);
      }
      if (result.earlier.length > 0) {
        io.out(
          args.values['force'] === true
            ? `Removed ${result.earlier.length} file(s) an earlier lilcaddie installed under the names it used before skills and commands were named lilcaddie-<name>. \`lilcaddie sync\` takes their copies out of each harness.`
            : `${result.earlier.length} file(s) an earlier lilcaddie installed under the names it used before skills and commands were named lilcaddie-<name> are still here. --force takes them out.`
        );
      }
      reportMissingPrograms(io, result.flow.name, result.variables, root);
      const project = loadProject(root);
      io.out(
        `The project loads: ${project.loops.size} loop(s), ${Object.keys(project.gates).length} custom gate(s).`
      );
      io.out(
        'These files are now yours: edit them to change the flow. Installing again will not replace your edits.'
      );
      io.out(
        'Write its skills and commands out for your harness: lilcaddie sync'
      );
      if (result.flow.next !== undefined) io.out(result.flow.next);
      return EXIT_OK;
    },
  },

  'flow new': {
    usage: 'lilcaddie flow new <name>',
    summary:
      'Start a flow of your own: a three-phase loop, a skill and a command to edit.',
    needs: 'nothing',
    run: ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      const name = required(args, 0, 'a name for the flow');
      for (const file of scaffoldFlow(root, name)) io.out(`Created ${file}`);
      io.out(
        `Edit the loop to say what each phase needs and what must be true to leave it. \`lilcaddie validate\` checks it; \`lilcaddie start ${name}\` runs it.`
      );
      return EXIT_OK;
    },
  },
};
