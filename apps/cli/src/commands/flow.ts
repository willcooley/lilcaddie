/** Flows: ready-made loops with their gates, skills and commands. */
import {findProjectRoot, loadProject} from '@looprig/core';
import {
  SCANNER_VARIABLES,
  findFlow,
  installFlow,
  listFlows,
  missingPrograms,
  scaffoldFlow,
} from '@looprig/harness';
import {LooprigError} from '@looprig/shared';

import {
  EXIT_OK,
  UsageError,
  required,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';

/**
 * Says which programs a flow's gates will run that are not installed, so a
 * person finds out now and not when a gate first stops the work.
 */
export function reportMissingPrograms(
  io: CliIo,
  flow: string,
  variables: Readonly<Record<string, string>>,
  root: string = io.cwd
): void {
  const missing = missingPrograms(variables, undefined, root);
  if (missing.length === 0) return;
  io.out(
    `Not installed on this machine: ${missing.map(tool => `${tool.program} (${tool.variable})`).join(', ')}.`
  );
  io.out(
    'The phases that run them will stop and say so until they are installed. looprig does not install tools.'
  );
  const scanners = missing.filter(tool =>
    SCANNER_VARIABLES.includes(tool.variable)
  );
  if (scanners.length > 0) {
    io.out(
      `To do without the security scanners: looprig flow install ${flow} --force --no-scanners. To do without one: --set ${scanners[0]?.variable ?? 'sast_command'}=""`
    );
  }
}

/** `--set key=value` options, as a record. */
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
    usage: 'looprig flow list',
    summary: 'List the flows that come with looprig.',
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
      io.out('Install one with: looprig flow install <name>');
      return EXIT_OK;
    },
  },

  'flow install': {
    usage:
      'looprig flow install <name|folder> [--set <key>=<value>]... [--no-scanners] [--force]',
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
        // Replacing the loops and gates that are here is how an agent would
        // give itself easier ones between runs.
        throw new LooprigError(
          '`looprig flow install --force` replaces loops and gates that are already here, and only a person may do that. Nobody is at a terminal here.',
          {
            code: 'E_HUMAN_ONLY',
            hint: 'Say which files differ and end your turn: a person runs it from their own terminal. Without --force, a flow is installed only where it replaces nothing.',
          }
        );
      }
      const flow = findFlow(
        required(args, 0, 'the flow name or folder'),
        io.cwd
      );
      const given = variablesIn(args);
      // A person's explicit choice to run no scanner, in one word.
      const cleared =
        args.values['no-scanners'] === true
          ? Object.fromEntries(
              SCANNER_VARIABLES.filter(key =>
                Object.hasOwn(flow.manifest.variables, key)
              ).map(key => [key, ''])
            )
          : {};
      const result = installFlow(root, flow, {
        variables: {...cleared, ...given},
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
            ? `Removed ${result.earlier.length} file(s) an earlier looprig installed under the names it used before skills and commands were named looprig-<name>. \`looprig sync\` takes their copies out of each harness.`
            : `${result.earlier.length} file(s) an earlier looprig installed under the names it used before skills and commands were named looprig-<name> are still here. --force takes them out.`
        );
      }
      reportMissingPrograms(io, result.flow.name, result.variables, root);
      // A flow that does not load is worse than no flow: say so now.
      const project = loadProject(root);
      io.out(
        `The project loads: ${project.loops.size} loop(s), ${Object.keys(project.gates).length} custom gate(s).`
      );
      io.out(
        'These files are now yours: edit them to change the flow. Installing again will not replace your edits.'
      );
      io.out(
        'Write its skills and commands out for your harness: looprig sync'
      );
      if (result.flow.next !== undefined) io.out(result.flow.next);
      return EXIT_OK;
    },
  },

  'flow new': {
    usage: 'looprig flow new <name>',
    summary:
      'Start a flow of your own: a three-phase loop, a skill and a command to edit.',
    needs: 'nothing',
    run: ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      const name = required(args, 0, 'a name for the flow');
      for (const file of scaffoldFlow(root, name)) io.out(`Created ${file}`);
      io.out(
        `Edit the loop to say what each phase needs and what must be true to leave it. \`looprig validate\` checks it; \`looprig start ${name}\` runs it.`
      );
      return EXIT_OK;
    },
  },
};
