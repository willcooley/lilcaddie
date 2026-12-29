import * as fs from 'node:fs';

import {
  PLANTED_REPOSITORY,
  PROJECT_DIR,
  findProjectRoot,
  inPlantedRepository,
  listGitWorktrees,
  loadProject,
  openRecord,
  resolveStoreFile,
  type GuardMode,
  type Project,
  type ProjectRecord,
} from '@lilcaddie/core';
import {
  claudePluginEnabled,
  detectHarnesses,
  findProgram,
  hasLilCaddieHooks,
  hasMcpEntry,
  hookConfig,
  installedHookCommand,
  outdatedHooks,
  launcherTarget,
  mcpEntry,
  readSandboxCopies,
  sandboxCopiesDirectory,
  shownBytes,
  shownPath,
  type InstallScope,
  type OutdatedHook,
} from '@lilcaddie/harness';
import {
  MARKS,
  assertNever,
  errorChain,
  firstLine,
  userDirectory,
  userHome,
  type HarnessId,
} from '@lilcaddie/shared';

import {EXIT_ERROR, EXIT_OK, type CliIo, type Command} from '../command.js';
import {printJson, wantsJson} from '../json.js';
import {driftFindings} from './note_drift.js';
import {awayFindings, printFindings, type Finding} from './readiness.js';
import {pluginCommand} from './wiring.js';

const NODE_MAJOR = 22;
const NODE_MINOR = 18;
const MAX_PROBLEM_CHARS = 400;

function nodeFinding(): Finding {
  const [major = 0, minor = 0] = process.versions.node
    .split('.')
    .map(part => Number.parseInt(part, 10));
  const enough =
    major > NODE_MAJOR || (major === NODE_MAJOR && minor >= NODE_MINOR);
  return enough
    ? {verdict: 'ok', text: `Node ${process.versions.node}.`}
    : {
        verdict: 'problem',
        text: `Node ${process.versions.node} is older than lilcaddie needs.`,
        fix: `Install Node ${NODE_MAJOR}.${NODE_MINOR} or newer.`,
      };
}

function programsOf(gate: unknown, found: Set<string>, depth = 0): void {
  if (typeof gate !== 'object' || gate === null || depth > 8) return;
  if (Array.isArray(gate)) {
    for (const item of gate) programsOf(item, found, depth + 1);
    return;
  }
  for (const [key, value] of Object.entries(
    gate as Readonly<Record<string, unknown>>
  )) {
    if ((key === 'run' || key === 'command') && typeof value === 'string') {
      const program = value.trim().split(/\s+/)[0] ?? '';
      if (/^[A-Za-z0-9_.-]+$/.test(program)) found.add(program);
    } else {
      programsOf(value, found, depth + 1);
    }
  }
}

function definitionFindings(project: Project): Finding[] {
  const findings: Finding[] = [
    {
      verdict: 'ok',
      text: `Definitions are valid: ${project.loops.size} loop(s), ${Object.keys(project.gates).length} custom gate(s).`,
    },
  ];
  const needed = new Map<string, string>();
  for (const loop of project.loops.values()) {
    for (const phase of loop.phases) {
      for (const gate of phase.gates) {
        if (
          gate.type === 'custom' &&
          !Object.hasOwn(project.gates, gate.name)
        ) {
          findings.push({
            verdict: 'problem',
            text: `Loop "${loop.name}", phase "${phase.id}": custom gate "${gate.name}" has no file, so it always fails.`,
            fix: `Create ${PROJECT_DIR}/gates/${gate.name}.mjs, or take the gate out of the loop.`,
          });
        }
        const programs = new Set<string>();
        programsOf(gate, programs);
        for (const program of programs) {
          if (!needed.has(program)) needed.set(program, loop.name);
        }
      }
    }
  }
  const approved = [...project.loops.values()]
    .filter(loop =>
      loop.phases.some(phase =>
        phase.gates.some(gate => gate.type === 'approval')
      )
    )
    .map(loop => loop.name)
    .sort();
  if (approved.length > 0 && project.approvers.length === 0) {
    findings.push({
      verdict: 'note',
      text: `${approved.length === 1 ? `The "${approved[0] ?? ''}" loop waits` : `${approved.length} loops (${approved.join(', ')}) wait`} for a person's approval, and no approver is enrolled, so an approval is recorded unsigned: nothing proves a person gave it.`,
      fix: 'lilcaddie key init, then lilcaddie key enroll  (a person runs them; give the key a passphrase)',
    });
  }
  const missing = [...needed].filter(
    ([program]) => findProgram(program) === null
  );
  if (needed.size > 0 && missing.length === 0) {
    findings.push({
      verdict: 'ok',
      text: `Every program the gates run is installed: ${[...needed.keys()].sort().join(', ')}.`,
    });
  }
  for (const [program, loop] of missing) {
    findings.push({
      verdict: 'problem',
      text: `\`${program}\` is not installed, and a gate of the "${loop}" loop runs it. That gate cannot be judged, so a run that reaches it stops and waits for you.`,
      fix: `Install ${program}, or change the command in ${PROJECT_DIR}/loops/ (a flow's: lilcaddie flow install ${loop} --force --set <setting>="").`,
    });
  }
  return findings;
}

function recordFinding(root: string): Finding {
  if (!fs.existsSync(resolveStoreFile(root))) {
    return {
      verdict: 'note',
      text: 'Nothing has been run here yet, so there is no record.',
    };
  }
  try {
    const record = openRecord(root);
    try {
      return {
        verdict: 'ok',
        text: `The record opens: ${record.ledgerHead()} entries.`,
      };
    } finally {
      record.close();
    }
  } catch (error) {
    return {
      verdict: 'problem',
      text: `The record cannot be opened: ${firstLine(errorChain(error), MAX_PROBLEM_CHARS)}`,
      fix: 'Close whatever else has it open and try again. `lilcaddie ledger verify` checks it once it opens.',
    };
  }
}

/**
 * The notes checked against the code, where there is a record to hold any.
 * It only reads. A record that cannot be opened is `recordFinding`'s to
 * report, so this then says nothing; a check that fails once the record is
 * open says so and leaves the other findings standing.
 */
function noteFindings(root: string): Finding[] {
  if (!fs.existsSync(resolveStoreFile(root))) return [];
  let record: ProjectRecord;
  try {
    record = openRecord(root);
  } catch {
    return [];
  }
  try {
    return driftFindings(record.noteDrift());
  } catch (error) {
    return [
      {
        verdict: 'note',
        text: `The notes could not be checked against the code: ${firstLine(errorChain(error), MAX_PROBLEM_CHARS)}`,
      },
    ];
  } finally {
    record.close();
  }
}

function holds(check: () => boolean): boolean {
  try {
    return check();
  } catch {
    return false;
  }
}

function mcpFile(harness: HarnessId, scope: InstallScope): string {
  return shownPath(scope, mcpEntry(harness, 'lilcaddie-mcp', [], scope).file);
}

/** `plugin`: Claude Code has lilcaddie from its plugin, so `lilcaddie install` would connect it a second time. */
function launcherFinding(plugin: boolean): Finding {
  const target = launcherTarget(userDirectory());
  if (target !== null && !fs.existsSync(target)) {
    return {
      verdict: 'problem',
      text: `The \`lilcaddie\` launcher starts ${target}, which is no longer there.`,
      fix: plugin
        ? `${pluginCommand('update')} in Claude Code  (it points the launcher at the installed version of the plugin)`
        : 'Run `install` again from the lilcaddie you have now.',
    };
  }
  return findProgram('lilcaddie') === null
    ? {
        verdict: 'note',
        text: '`lilcaddie` is not on your PATH, so it does not run by name. Settings that name it by its full path still work.',
        fix: plugin
          ? 'Add ~/.lilcaddie/bin to your PATH yourself. Not `lilcaddie install`: the plugin already connects Claude Code.'
          : 'lilcaddie install --add-to-path  (writes launchers to ~/.lilcaddie/bin and puts that folder on your PATH; a person runs it, not an agent)',
      }
    : {verdict: 'ok', text: '`lilcaddie` is on your PATH.'};
}

/** Claude Code's connection where the lilcaddie plugin makes it. */
function pluginFindings(root: string): Finding[] {
  const home = userHome();
  const places = (
    [
      ['user', home],
      ['project', root],
    ] as const
  ).filter(
    ([scope, base]) =>
      holds(() => hasMcpEntry(base, 'claude', scope)) ||
      holds(() => hasLilCaddieHooks(base, 'claude'))
  );
  return [
    {
      verdict: 'ok',
      text: 'claude: the lilcaddie plugin gives it the MCP server and the hooks.',
    },
    ...places.map(([scope]): Finding => ({
      verdict: 'note',
      text: `claude: lilcaddie is also in ${scope === 'user' ? 'your own settings' : 'this repository’s settings'}. The plugin's hooks stand aside for the ones there, and a server there is listed beside the plugin's.`,
      fix:
        scope === 'user'
          ? 'lilcaddie uninstall --harness claude  (a person runs it, not an agent; it leaves the plugin)'
          : `lilcaddie hooks uninstall claude --project  (a person runs it, not an agent), and take the lilcaddie entry out of ${mcpFile('claude', 'project')}`,
    })),
  ];
}

function outdatedWords({event, hook, fault}: OutdatedHook): string {
  switch (fault) {
    case 'missing':
      return `${event} (${hook}) is missing`;
    case 'hears too little':
      return `${event} (${hook}) hears fewer tools than it should`;
    default:
      return assertNever(fault, 'hook fault');
  }
}

function harnessFindings(root: string, plugin: boolean): Finding[] {
  const home = userHome();
  const harnesses = detectHarnesses(root);
  if (harnesses.length === 0) {
    return [
      {
        verdict: 'note',
        text: 'No agent harness was found, in this repository or installed.',
        fix: 'Install one (Claude Code, Codex, Gemini CLI, OpenCode or Copilot CLI), then run `lilcaddie setup`.',
      },
    ];
  }
  return harnesses.flatMap(({harness, because}): Finding[] => {
    if (harness === 'claude' && plugin) return pluginFindings(root);
    const usedHere = because.endsWith('is in this repository');
    const mine = holds(() => hasMcpEntry(home, harness, 'user'));
    const here = holds(() => hasMcpEntry(root, harness, 'project'));
    const files = `${mcpFile(harness, 'user')} or ${mcpFile(harness, 'project')}`;
    const myHooks = holds(() => hasLilCaddieHooks(home, harness));
    const hooksHere = holds(() => hasLilCaddieHooks(root, harness));
    const outdated = (
      [
        ['user', home, myHooks],
        ['project', root, hooksHere],
      ] as const
    )
      .filter(([, , installed]) => installed)
      .map(([where, base]) => ({
        where,
        hooks: outdatedHooks(base, harness),
      }))
      .find(({hooks}) => hooks.length > 0);
    const byName = (base: string): boolean =>
      holds(() => installedHookCommand(base, harness) === 'lilcaddie');
    const unrunnable =
      findProgram('lilcaddie') === null
        ? (
            [
              ['user', home],
              ['project', root],
            ] as const
          ).filter(([, base]) => byName(base))
        : [];
    return [
      mine || here
        ? {
            verdict: 'ok',
            text: `${harness}: lilcaddie's MCP server is in ${
              here
                ? mcpFile(harness, 'project')
                : `${mcpFile(harness, 'user')}, for every repository`
            }.`,
          }
        : usedHere
          ? {
              verdict: 'problem',
              text: `${harness}: lilcaddie's MCP server is not in ${files}, so an agent there has none of its tools.`,
              fix: 'lilcaddie setup',
            }
          : {
              verdict: 'note',
              text: `${harness} is installed, and is not connected to lilcaddie: its MCP server is not in ${files}.`,
              // Without a name it would connect every harness, Claude Code a second time.
              fix: plugin
                ? `lilcaddie install --harness ${harness}`
                : 'lilcaddie install',
            },
      unrunnable[0] !== undefined
        ? {
            verdict: 'problem',
            text: `${harness}: lilcaddie's hooks are in ${shownPath(unrunnable[0][0], hookConfig(harness, 'lilcaddie')?.file ?? 'its settings')} and call \`lilcaddie\` by name, which is not on your PATH. None of them runs: nothing sends an agent back when it stops early, and no prompt or token is recorded.`,
            fix: `lilcaddie hooks install ${harness}${unrunnable[0][0] === 'project' ? ' --project' : ''}  (a person runs it, not an agent; it rewrites them to run lilcaddie by its full path)`,
          }
        : outdated !== undefined
          ? {
              verdict: 'problem',
              text: `${harness}: lilcaddie's hooks in ${shownPath(outdated.where, hookConfig(harness, 'lilcaddie')?.file ?? 'its settings')} are from an older version: ${outdated.hooks.map(outdatedWords).join(', ')}. What they do not hear is neither checked nor recorded.`,
              fix: `lilcaddie hooks install ${harness}${outdated.where === 'project' ? ' --project' : ''}  (a person runs it, not an agent)`,
            }
          : myHooks && hooksHere
            ? {
                verdict: 'note',
                text: `${harness}: lilcaddie's hooks are in your own settings and in this repository's, so each runs twice here.`,
                fix: `lilcaddie hooks uninstall ${harness} --project  (a person runs it, not an agent)`,
              }
            : myHooks || hooksHere
              ? {
                  verdict: 'ok',
                  text: `${harness}: lilcaddie's hooks are installed${hooksHere ? '' : ', in your own settings'}.`,
                }
              : {
                  verdict: 'note',
                  text: `${harness}: lilcaddie's hooks are not installed. Without them nothing stops an agent that stops early; the MCP tools still work.`,
                  fix: `lilcaddie hooks install ${harness}  (a person runs it, not an agent)`,
                },
    ];
  });
}

function sandboxDiskFindings(): Finding[] {
  const copies = readSandboxCopies();
  if (copies.length === 0) return [];
  const bytes = copies.reduce((sum, copy) => sum + copy.bytes, 0);
  return [
    {
      verdict: 'note',
      text: `${copies.length} copy(ies) of sandbox runs are kept in ${sandboxCopiesDirectory()} (${shownBytes(bytes)}): each is a run whose work was not brought back, or that did not end.`,
      fix: 'lilcaddie sandbox usage  (what the sandbox takes on this disk; `lilcaddie sandbox clear` lists what a person can remove)',
    },
  ];
}

interface Examination {
  readonly findings: readonly Finding[];
  readonly guardMode: GuardMode | null;
}

function examine(io: CliIo, away: boolean): Examination {
  let root: string | null;
  try {
    root = findProjectRoot(io.cwd);
  } catch {
    root = null;
  }
  const plugin =
    io.fromPlugin === true ||
    claudePluginEnabled(userHome(), root ?? undefined);
  const findings: Finding[] = [nodeFinding(), launcherFinding(plugin)];
  if (root === null) {
    return {
      findings: [
        ...findings,
        {
          verdict: 'problem',
          text: 'There is no lilcaddie project here, or in any folder above.',
          fix: plugin
            ? `${pluginCommand('setup')} in Claude Code`
            : 'lilcaddie setup',
        },
        ...(away ? awayFindings(null) : []),
      ],
      guardMode: null,
    };
  }
  findings.push({verdict: 'ok', text: `Project at ${root}.`});
  let guardMode: GuardMode | null = null;
  try {
    const project = loadProject(root);
    guardMode = project.guardMode;
    findings.push(...definitionFindings(project));
    if (guardMode === 'monitor') {
      findings.push({
        verdict: 'note',
        text: 'The guard refuses nothing: guard.mode is "monitor", so an agent’s write to a protected or reserved file goes through and is only recorded.',
        fix: 'lilcaddie guard  (lists what would have been refused; set "guard": {"mode": "enforce"} in .lilcaddie/config.json to refuse again)',
      });
    }
  } catch (error) {
    findings.push({
      verdict: 'problem',
      text: `A definition is invalid, and nothing can start until it is fixed: ${firstLine(errorChain(error), MAX_PROBLEM_CHARS)}`,
      fix: 'lilcaddie validate  (lists every problem, with the line it is on)',
    });
  }
  findings.push(recordFinding(root));
  findings.push(...noteFindings(root));
  if (inPlantedRepository(root)) {
    findings.push({
      verdict: 'problem',
      text: PLANTED_REPOSITORY,
      fix: 'work in a checkout with a `.git` of its own  (if you did not put a repository’s files there, do not trust this folder)',
    });
  } else if (listGitWorktrees(root) === null) {
    findings.push({
      verdict: 'note',
      text: 'This is not a git repository. Gates that ask what changed (`allow`, `protect`, evidence lilcaddie saw "since your last edit") cannot be judged without one.',
      fix: 'git init',
    });
  }
  findings.push(...harnessFindings(root, plugin));
  findings.push(...sandboxDiskFindings());
  if (away) findings.push(...awayFindings(root));
  return {findings, guardMode};
}

export const DOCTOR_COMMANDS: Readonly<Record<string, Command>> = {
  doctor: {
    usage: 'lilcaddie doctor [--away]',
    summary:
      'Check this repository is set up to work, and say what to do about anything that is not. --away also checks what working from a phone rests on: notices, the viewer, a heartbeat, a way to approve.',
    options: {away: {type: 'boolean'}},
    needs: 'nothing',
    unrecorded: true,
    json: true,
    run: ({io, args}) => {
      const {findings, guardMode} = examine(io, args.values['away'] === true);
      if (wantsJson(args)) {
        const ok = findings.every(finding => finding.verdict !== 'problem');
        printJson(io, 'doctor', {
          ok,
          guardMode,
          findings: findings.map(finding => ({
            verdict: finding.verdict,
            text: finding.text,
            fix: finding.fix ?? null,
          })),
        });
        return ok ? EXIT_OK : EXIT_ERROR;
      }
      printFindings(io, findings);
      const problems = findings.filter(
        finding => finding.verdict === 'problem'
      ).length;
      io.out('');
      io.out(
        problems === 0
          ? 'Nothing needs fixing.'
          : `${problems} thing(s) to fix, marked ${MARKS.fail} above.`
      );
      return problems === 0 ? EXIT_OK : EXIT_ERROR;
    },
  },
};
