/**
 * `doctor`: is this repository set up to work?
 *
 * One command that looks at everything a first run or an upgrade can leave
 * half done, and says what to do about each thing it finds: the project and
 * its definitions, the record, each harness's MCP entry and hooks, and the
 * programs the gates will try to run. It reads; it changes nothing.
 *
 * A harness is connected by its own settings in the home directory, which
 * serve every repository, or by this repository's files. Either is enough.
 */
import * as fs from 'node:fs';

import {
  PROJECT_DIR,
  findProjectRoot,
  listGitWorktrees,
  loadProject,
  openRecord,
  resolveStoreFile,
  type Project,
} from '@looprig/core';
import {
  detectHarnesses,
  findProgram,
  hasLooprigHooks,
  hasMcpEntry,
  mcpEntry,
  shownPath,
  type InstallScope,
} from '@looprig/harness';
import {
  MARKS,
  errorChain,
  firstLine,
  userHome,
  type HarnessId,
} from '@looprig/shared';

import {EXIT_ERROR, EXIT_OK, type CliIo, type Command} from '../command.js';

/** The oldest Node this is built for, as `package.json` states it. */
const NODE_MAJOR = 22;
const NODE_MINOR = 18;
/** How much of an error one finding holds. */
const MAX_PROBLEM_CHARS = 400;

/**
 * What one look found:
 *
 *   ok       as it should be
 *   problem  something will not work until it is fixed
 *   note     works as it is, and worth knowing
 */
type Verdict = 'ok' | 'problem' | 'note';

interface Finding {
  readonly verdict: Verdict;
  readonly text: string;
  /** What to do about it. Every problem has one. */
  readonly fix?: string;
}

const MARK: Readonly<Record<Verdict, string>> = {
  ok: MARKS.pass,
  problem: MARKS.fail,
  note: MARKS.none,
};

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
        text: `Node ${process.versions.node} is older than looprig needs.`,
        fix: `Install Node ${NODE_MAJOR}.${NODE_MINOR} or newer.`,
      };
}

/** The first word of each command a gate will run, at any depth of the gate. */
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
      // A path, or something a shell works out, is not a program to look up.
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
  /** Each program, with the first loop found to need it. */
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
      fix: `Install ${program}, or change the command in ${PROJECT_DIR}/loops/ (a flow's: looprig flow install ${loop} --force --set <setting>="").`,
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
      fix: 'Close whatever else has it open and try again. `looprig ledger verify` checks it once it opens.',
    };
  }
}

/** `check`, or false where the settings file it reads cannot be read. */
function holds(check: () => boolean): boolean {
  try {
    return check();
  } catch {
    // An unreadable settings file connects nothing; setup says why.
    return false;
  }
}

/** The file a harness's MCP entry is in, for a scope, as a person writes it. */
function mcpFile(harness: HarnessId, scope: InstallScope): string {
  return shownPath(scope, mcpEntry(harness, 'looprig-mcp', [], scope).file);
}

function launcherFinding(): Finding {
  return findProgram('looprig') === null
    ? {
        verdict: 'note',
        text: '`looprig` is not on your PATH, so it does not run by name. Settings that name it by its full path still work.',
        fix: 'looprig install  (writes launchers to ~/.looprig/bin, and says how to put that on the PATH)',
      }
    : {verdict: 'ok', text: '`looprig` is on your PATH.'};
}

function harnessFindings(root: string): Finding[] {
  const home = userHome();
  const harnesses = detectHarnesses(root);
  if (harnesses.length === 0) {
    return [
      {
        verdict: 'note',
        text: 'No agent harness was found, in this repository or installed.',
        fix: 'Install one (Claude Code, Codex, Gemini CLI or OpenCode), then run `looprig setup`.',
      },
    ];
  }
  return harnesses.flatMap(({harness, because}): Finding[] => {
    // A harness this repository has files for is one it is meant to work in;
    // one that is merely installed on the machine may never be used here.
    const usedHere = because.endsWith('is in this repository');
    const mine = holds(() => hasMcpEntry(home, harness, 'user'));
    const here = holds(() => hasMcpEntry(root, harness, 'project'));
    const files = `${mcpFile(harness, 'user')} or ${mcpFile(harness, 'project')}`;
    const myHooks = holds(() => hasLooprigHooks(home, harness));
    const hooksHere = holds(() => hasLooprigHooks(root, harness));
    return [
      mine || here
        ? {
            verdict: 'ok',
            text: `${harness}: looprig's MCP server is in ${
              here
                ? mcpFile(harness, 'project')
                : `${mcpFile(harness, 'user')}, for every repository`
            }.`,
          }
        : usedHere
          ? {
              verdict: 'problem',
              text: `${harness}: looprig's MCP server is not in ${files}, so an agent there has none of its tools.`,
              fix: 'looprig setup',
            }
          : {
              verdict: 'note',
              text: `${harness} is installed, and is not connected to looprig: its MCP server is not in ${files}.`,
              fix: 'looprig install',
            },
      myHooks && hooksHere
        ? {
            verdict: 'note',
            text: `${harness}: looprig's hooks are in your own settings and in this repository's, so each runs twice here.`,
            fix: `looprig hooks uninstall ${harness} --project  (a person runs it, not an agent)`,
          }
        : myHooks || hooksHere
          ? {
              verdict: 'ok',
              text: `${harness}: looprig's hooks are installed${hooksHere ? '' : ', in your own settings'}.`,
            }
          : {
              verdict: 'note',
              text: `${harness}: looprig's hooks are not installed. Without them nothing stops an agent that stops early; the MCP tools still work.`,
              fix: `looprig hooks install ${harness}  (a person runs it, not an agent)`,
            },
    ];
  });
}

function examine(io: CliIo): Finding[] {
  const findings: Finding[] = [nodeFinding(), launcherFinding()];
  let root: string;
  try {
    root = findProjectRoot(io.cwd);
  } catch {
    return [
      ...findings,
      {
        verdict: 'problem',
        text: 'There is no looprig project here, or in any folder above.',
        fix: 'looprig setup',
      },
    ];
  }
  findings.push({verdict: 'ok', text: `Project at ${root}.`});
  try {
    findings.push(...definitionFindings(loadProject(root)));
  } catch (error) {
    findings.push({
      verdict: 'problem',
      text: `A definition is invalid, and nothing can start until it is fixed: ${firstLine(errorChain(error), MAX_PROBLEM_CHARS)}`,
      fix: 'looprig validate  (lists every problem, with the line it is on)',
    });
  }
  findings.push(recordFinding(root));
  if (listGitWorktrees(root) === null) {
    findings.push({
      verdict: 'note',
      text: 'This is not a git repository. Gates that ask what changed (`allow`, `protect`, evidence looprig saw "since your last edit") cannot be judged without one.',
      fix: 'git init',
    });
  }
  findings.push(...harnessFindings(root));
  return findings;
}

export const DOCTOR_COMMANDS: Readonly<Record<string, Command>> = {
  doctor: {
    usage: 'looprig doctor',
    summary:
      'Check this repository is set up to work, and say what to do about anything that is not.',
    needs: 'nothing',
    // It only looks. Writing itself into the record would make a record
    // where there was none, which is one of the things it reports.
    unrecorded: true,
    run: ({io}) => {
      const findings = examine(io);
      for (const finding of findings) {
        io.out(`${MARK[finding.verdict]} ${finding.text}`);
        if (finding.fix !== undefined && finding.verdict !== 'ok') {
          io.out(`  → ${finding.fix}`);
        }
      }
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
