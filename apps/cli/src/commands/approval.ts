import {
  LilCaddieError,
  errorChain,
  firstLine,
  isIdOf,
  isLilCaddieError,
  oneLine,
  parseId,
  seenLine,
  type DecisionId,
  type RunId,
} from '@lilcaddie/shared';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  APPROVERS_FILE,
  MIN_PASSPHRASE_CHARS,
  PROJECT_DIR,
  assertHuman,
  createSigningKey,
  decisionOptions,
  enrollApprover,
  findProjectRoot,
  loadProject,
  protectSigningKey,
  readPublicKey,
  recordTrust,
  runResidueShown,
  signingKeyLocked,
  whatWouldRun,
  type DecisionRow,
  type Definitions,
  type Engine,
  type RunResidueShown,
} from '@lilcaddie/core';
import {readAgentsToml, syncHarnesses} from '@lilcaddie/harness';
import {
  EXIT_ERROR,
  EXIT_OK,
  UsageError,
  required,
  text,
  whoami,
  whole,
  type CliIo,
  type Command,
} from '../command.js';
import {warn} from './run.js';
import {HARNESS_NAME} from './wiring.js';

const MAX_NOT_WRITTEN_CHARS = 300;

function sayIfStillEscalated(io: CliIo, engine: Engine): void {
  const {run, pendingDecisions} = engine.status();
  if (run?.status !== 'escalated') return;
  io.out(
    pendingDecisions.length > 0
      ? `Run ${run.id} is still escalated: ${pendingDecisions.length} more decision(s) wait.`
      : `Run ${run.id} is still escalated. Let it continue with: lilcaddie approve`
  );
}

// Said before anything is approved or a passphrase is asked for: the run that waits is whichever one this folder holds.
const MAX_DECISIONS_SHOWN = 10;

/** Says which run is approved and which held decisions go with it, and gives their ids: approving refuses any other that arrives meanwhile. */
function sayWhatIsApproved(
  io: CliIo,
  engine: Engine,
  runId: RunId | undefined
): readonly string[] | undefined {
  const {run, phase} = engine.status();
  let named = run;
  if (runId !== undefined && run?.id !== runId) {
    try {
      named = engine.getRun(runId);
    } catch {
      // No such run: approving it says so.
      return undefined;
    }
  }
  if (named === null) return undefined;
  const at =
    named.id === run?.id && phase !== null ? `, at phase "${phase.id}"` : '';
  io.out(
    `Approving run ${named.id} of "${named.loop}"${at}, in ${folderAsNamed(findProjectRoot(io.cwd))}${named.goal === null ? '' : `: ${oneLine(named.goal)}`}`
  );
  const held = engine.pendingDecisions(named.id);
  if (held.length > 0) {
    io.out(`With it you approve ${held.length} held decision(s):`);
    for (const decision of held.slice(0, MAX_DECISIONS_SHOWN)) {
      io.out(
        `  ${decision.id}: ${oneLine(decision.question)} → ${oneLine(decision.chosen)}`
      );
    }
    if (held.length > MAX_DECISIONS_SHOWN) {
      io.out(
        `  and ${held.length - MAX_DECISIONS_SHOWN} more: lilcaddie brief`
      );
    }
  }
  return held.map(decision => decision.id);
}

/**
 * Says what a run rested on, the current run's where none is named, and gives
 * it as shown. Where it could not be read, the reason and what to do are said
 * on stderr: approving the run is then refused with that same error, after an
 * agent is refused as human-only.
 */
function sayResidue(
  io: CliIo,
  engine: Engine,
  runId: RunId | undefined
): RunResidueShown {
  const shown = runResidueShown(() => engine.runResidue(runId));
  for (const line of shown.lines) {
    if (shown.residue === null) io.err(line);
    else io.out(line);
  }
  return shown;
}

/** Whether `error` is the one that `shown` already said, so it is not said again. */
function alreadySaid(
  shown: RunResidueShown | undefined,
  error: unknown
): boolean {
  return (
    shown?.residue === null &&
    isLilCaddieError(error, 'E_STORE') &&
    error.message === shown.error.message
  );
}

// The folder by its full name: Windows may hand over a short one (RUNNER~1), which is not what a person typed.
function folderAsNamed(where: string): string {
  try {
    return fs.realpathSync.native(where);
  } catch {
    // Not there to be asked: shown as it was given.
    return where;
  }
}

function heldDecision(engine: Engine, id: DecisionId): DecisionRow {
  const {pendingDecisions} = engine.status();
  const held = pendingDecisions.find(decision => decision.id === id);
  if (held === undefined) {
    throw new LilCaddieError(`Decision ${id} is not waiting for an answer.`, {
      code: 'E_INVALID_INPUT',
      hint: '`lilcaddie brief` lists what waits, with the options of each.',
    });
  }
  return held;
}

function optionOf(held: DecisionRow, option: number): string {
  const options = decisionOptions(held.options);
  const chosen = options[option - 1];
  if (option < 1 || chosen === undefined) {
    throw new LilCaddieError(
      `Decision ${held.id} names ${options.length} option(s), and ${option} is not one of them.`,
      {
        code: 'E_INVALID_INPUT',
        hint: '`lilcaddie brief` lists them with their numbers. For a choice of your own: --choose "<your words>".',
      }
    );
  }
  return chosen;
}

function sayAppliedDecisions(io: CliIo, engine: Engine, runId: RunId): void {
  const applied = engine
    .decisions(runId)
    .filter(
      decision => decision.source === 'agent' && decision.status === 'applied'
    );
  if (applied.length === 0) return;
  io.out(
    `The agent made ${applied.length} decision(s) in this run that it called cheap to undo, and they took effect without you:`
  );
  for (const decision of applied.slice(0, MAX_DECISIONS_SHOWN)) {
    io.out(
      `  ${decision.id}: ${oneLine(decision.question)} → ${oneLine(decision.chosen)}`
    );
  }
  if (applied.length > MAX_DECISIONS_SHOWN) {
    io.out(
      `  and ${applied.length - MAX_DECISIONS_SHOWN} more: lilcaddie ledger query --kind decision.recorded`
    );
  }
  io.out(
    'To have every decision wait for you, set "decisionsRequireApproval": true in the policy, or on the one phase where it matters.'
  );
}

function sayLedgerHead(io: CliIo, engine: Engine): void {
  const tip = engine.ledgerTip();
  if (tip === null) return;
  io.out(
    `Ledger head: #${tip.seq} ${tip.hash}. Kept outside this repository, it proves the history up to here: lilcaddie ledger verify --expect-head ${tip.hash.slice(0, 16)}`
  );
}

const UNPROTECTED_KEY_WARNING =
  'The key has no passphrase. Anything running as you can read it, an agent included: a signature shows the key was used, not that you were there. Give it one at a terminal with: lilcaddie key protect';

async function choosePassphrase(
  secret: (prompt: string) => Promise<string>,
  what: string
): Promise<string | undefined> {
  const first = await secret(`${what}: `);
  if (first === '') return undefined;
  if ((await secret('The same again: ')) !== first) {
    throw new UsageError(
      'Those two were not the same, so nothing was changed. Run the command again.'
    );
  }
  return first;
}

function notWrittenOut(why: string): string {
  return `· This repository’s skills and commands were not written out for the harnesses: ${seenLine(firstLine(why, MAX_NOT_WRITTEN_CHARS))} Once that is put right, \`lilcaddie sync\` writes them out.`;
}

/**
 * Once a person has agreed: writes the repository’s skills and commands out for
 * the harnesses agents.toml names, as they stand in the definitions `agreed` to,
 * and says so.
 */
export function writeOutAgreed(
  root: string,
  agreed: Definitions
): string | null {
  try {
    const harnesses = readAgentsToml(root).harnesses;
    if (harnesses === null) return null;
    const names = harnesses.map(harness => HARNESS_NAME[harness]).join(', ');
    const synced = syncHarnesses(root, {harnesses, definitions: agreed});
    if (synced.entries.length === 0) return null;
    return synced.applied
      ? `✓ ${synced.skills.length} skill(s) and ${synced.commands.length} command(s) of this repository written out for ${names}.`
      : `✓ This repository’s skills and commands are already written out for ${names}.`;
  } catch (error) {
    if (!isLilCaddieError(error)) throw error;
    return notWrittenOut(errorChain(error));
  }
}

export const APPROVAL_COMMANDS: Readonly<Record<string, Command>> = {
  trust: {
    usage: 'lilcaddie trust',
    summary:
      'Human only. Agree to run what this repository defines, and its own lint and typecheck commands when `lilcaddie map check` asks for them: its loops name commands, and its gates are code. Then writes its skills and commands out for the harnesses agents.toml names, as `lilcaddie sync` does.',
    needs: 'nothing',
    humanOnly: true,
    run: ({io}) => {
      assertHuman('agree to run what this repository defines');
      const root = findProjectRoot(io.cwd);
      const project = loadProject(root);
      const {definitions} = project;
      const definesNothing = definitions.files.length === 0;
      io.out(
        definesNothing
          ? `${root} defines nothing under ${PROJECT_DIR}/. What lilcaddie would run of the project’s own commands:`
          : `${root} defines, in ${definitions.files.length} file(s):`
      );
      for (const line of whatWouldRun(project, definitions)) {
        io.out(`  ${line}`);
      }
      const agreed = recordTrust(root, definitions.digest);
      io.out('');
      if (definesNothing) {
        io.out(
          `Agreed: \`lilcaddie map check\` will run the project’s own lint and typecheck commands for you and for an agent working here, as they are written when it runs. Read them if you have not; this is the same decision as running a script someone sent you. You are asked again once something is defined under ${PROJECT_DIR}/.`
        );
        return EXIT_OK;
      }
      io.out(
        'Agreed, for these files as they are now: lilcaddie will run them for you and for an agent working here. Read them if you have not; this is the same decision as running a script someone sent you. A change to any of them is asked about again.'
      );
      io.out(`Files: ${definitions.files.map(seenLine).join(', ')}`);
      const written = writeOutAgreed(root, agreed);
      if (written !== null) io.out(written);
      return EXIT_OK;
    },
  },

  approve: {
    kept: true,
    signs: true,
    usage:
      'lilcaddie approve [<run-id>|<decision-id>] [--option <n> | --choose <text>] [--note <text>] [--by <name>] [--kept <run-id>]',
    summary:
      'Human only. Approve a decision, or a run (and its pending decisions). For one decision, --option <n> approves it with the nth option the agent named and --choose <text> with your own words, in place of what it recommended.',
    options: {
      note: {type: 'string'},
      by: {type: 'string'},
      option: {type: 'string'},
      choose: {type: 'string'},
    },
    needs: 'project',
    run: async ({io, args, engine}) => {
      const action = {
        note: text(args, 'note'),
        by: text(args, 'by') ?? whoami(),
      };
      const target = args.positionals[0];
      const option = whole(args, 'option', 0);
      const words = text(args, 'choose');
      if (option !== undefined && words !== undefined) {
        throw new UsageError(
          '--option picks one the agent named and --choose gives your own words: give one of them.'
        );
      }
      const choosing = option !== undefined || words !== undefined;
      if (choosing && (target === undefined || !isIdOf('decision', target))) {
        throw new UsageError(
          'A choice answers one decision: give the decision’s id. `lilcaddie brief` lists what waits.'
        );
      }
      if (target !== undefined && isIdOf('decision', target)) {
        const id = parseId('decision', target);
        const held = choosing ? heldDecision(engine, id) : undefined;
        const chosen =
          held === undefined
            ? undefined
            : (words ?? optionOf(held, option ?? 0));
        engine.approveDecision(id, {...action, chosen});
        io.out(
          held === undefined || chosen === undefined
            ? `Approved decision ${target}.`
            : `Approved decision ${target}: chosen "${oneLine(chosen.trim())}". The agent had recommended "${oneLine(held.chosen)}".`
        );
        sayIfStillEscalated(io, engine);
        sayLedgerHead(io, engine);
        return EXIT_OK;
      }
      const runId = target === undefined ? undefined : parseId('run', target);
      const decisions = sayWhatIsApproved(io, engine, runId);
      // Where no run was found to name, approving it is what says so.
      const shown =
        decisions === undefined ? undefined : sayResidue(io, engine, runId);
      let run: ReturnType<Engine['approveRun']>;
      try {
        run = engine.approveRun(runId, {...action, decisions});
      } catch (error) {
        // An agent's human-only refusal comes first and is thrown, as is any other error.
        if (alreadySaid(shown, error)) return EXIT_ERROR;
        throw error;
      }
      io.out(`Approved run ${run.id}; it is ${run.status}.`);
      sayAppliedDecisions(io, engine, run.id);
      sayLedgerHead(io, engine);
      warn(io, await engine.sendAfterRunMoved());
      return EXIT_OK;
    },
  },

  residue: {
    usage: 'lilcaddie residue [<run-id>]',
    summary:
      'Print what a run rested on, as `lilcaddie approve` shows it before approving: its waivers, break-glasses, repins and accepted changes, each gate that last passed on any basis other than files, observed or approval, and each gate that was not enforced. Approves nothing.',
    needs: 'project',
    run: ({io, args, engine}) => {
      const target = args.positionals[0];
      const shown = sayResidue(
        io,
        engine,
        target === undefined ? undefined : parseId('run', target)
      );
      return shown.residue === null ? EXIT_ERROR : EXIT_OK;
    },
  },

  'break-glass': {
    usage:
      'lilcaddie break-glass --reason <text> [--path <glob>]... [--minutes <n>] [--by <name>] [<run-id>]',
    summary:
      'Human only. Allow a change to the project invariants, for one run and a limited time.',
    options: {
      reason: {type: 'string'},
      path: {type: 'string', multiple: true},
      minutes: {type: 'string'},
      by: {type: 'string'},
    },
    needs: 'project',
    signs: true,
    run: ({io, args, engine}) => {
      const reason = text(args, 'reason');
      if (reason === undefined) {
        throw new UsageError(
          'Missing --reason: say why the invariant must give way. It is recorded.'
        );
      }
      const paths = args.values['path'];
      const target = args.positionals[0];
      const record = engine.breakGlass(
        {
          reason,
          paths: Array.isArray(paths) && paths.length > 0 ? paths : undefined,
          minutes: whole(args, 'minutes'),
          by: text(args, 'by') ?? whoami(),
        },
        target === undefined ? undefined : parseId('run', target)
      );
      io.out(
        `Break-glass #${record.id} for run ${record.runId}, until ${record.expiresAt}.`
      );
      io.out(
        'A change to the paths it names is accepted when the gates are next judged while it is in force. Each acceptance is recorded with the reason.'
      );
      sayLedgerHead(io, engine);
      return EXIT_OK;
    },
  },

  'key init': {
    usage: 'lilcaddie key init [--no-passphrase]',
    summary:
      'Human only. Create your signing key, so what you approve is signed.',
    options: {'no-passphrase': {type: 'boolean'}},
    needs: 'nothing',
    humanOnly: true,
    run: async ({io, args}) => {
      const unprotected = args.values['no-passphrase'] === true;
      if (io.secret === undefined && !unprotected) {
        throw new UsageError(
          'There is no terminal to type a passphrase into, so no key was created. Run this yourself, in a terminal; or pass --no-passphrase to make a key that anything running as you can sign with.'
        );
      }
      const passphrase =
        io.secret === undefined || unprotected
          ? undefined
          : await choosePassphrase(
              io.secret,
              `A passphrase for the new key, at least ${MIN_PASSPHRASE_CHARS} characters (empty for none)`
            );
      const created = createSigningKey({passphrase});
      io.out(`Created signing key ${created.keyId} at ${created.file}.`);
      io.out(
        'Its signature counts in a repository once the key is enrolled there: run `lilcaddie key enroll` in it.'
      );
      io.out(
        created.locked
          ? 'The key is protected by your passphrase. lilcaddie asks for it at the terminal each time you approve, reject, break glass or re-pin; it cannot be given any other way, so an agent that reads the file cannot sign with it. If you forget it, the key is lost: create and enroll a new one.'
          : UNPROTECTED_KEY_WARNING
      );
      return EXIT_OK;
    },
  },

  'key protect': {
    usage: 'lilcaddie key protect',
    summary:
      'Human only. Give your signing key a passphrase, or change it. Needs a terminal.',
    needs: 'nothing',
    humanOnly: true,
    run: async ({io}) => {
      if (readPublicKey() === null) {
        throw new UsageError(
          'You have no signing key yet. Create one with: lilcaddie key init'
        );
      }
      if (io.secret === undefined) {
        throw new UsageError(
          'This needs a terminal to type the passphrase into: it is not taken from an option, a variable or a pipe. Run it yourself, in a terminal.'
        );
      }
      const current = signingKeyLocked()
        ? await io.secret('The passphrase the key has now: ')
        : undefined;
      const next = await choosePassphrase(
        io.secret,
        `The new passphrase, at least ${MIN_PASSPHRASE_CHARS} characters`
      );
      if (next === undefined) {
        throw new UsageError(
          'An empty passphrase protects nothing, so nothing was changed.'
        );
      }
      const changed = protectSigningKey(next, current);
      io.out(
        `Signing key ${changed.keyId} is now protected by that passphrase. It is the same key: what it signed still verifies, and it stays enrolled.`
      );
      return EXIT_OK;
    },
  },

  'key show': {
    usage: 'lilcaddie key show',
    summary: 'Print your public signing key.',
    needs: 'nothing',
    run: ({io}) => {
      const mine = readPublicKey();
      if (mine === null) {
        io.out('You have no signing key. Create one with: lilcaddie key init');
        return EXIT_OK;
      }
      io.out(
        `key ${mine.keyId} (${signingKeyLocked() ? 'protected by a passphrase' : 'no passphrase: anything running as you can sign with it'})`
      );
      io.out(mine.publicKey.trimEnd());
      return EXIT_OK;
    },
  },

  'key enroll': {
    usage: 'lilcaddie key enroll [--name <name>]',
    summary:
      'Human only. Enroll your signing key in this repository: from now on its approvals must be signed.',
    options: {name: {type: 'string'}},
    needs: 'nothing',
    humanOnly: true,
    run: ({io, args}) => {
      const mine = readPublicKey();
      if (mine === null) {
        throw new UsageError(
          'You have no signing key yet. Create one first with: lilcaddie key init'
        );
      }
      const directory = path.join(findProjectRoot(io.cwd), PROJECT_DIR);
      const name = text(args, 'name') ?? whoami();
      const added = enrollApprover(directory, {
        name,
        publicKey: mine.publicKey,
      });
      io.out(
        added
          ? `Enrolled key ${mine.keyId} as "${name}" in ${PROJECT_DIR}/${APPROVERS_FILE}. Commit that file: it is what says whose signature counts.`
          : `Key ${mine.keyId} is already enrolled in ${PROJECT_DIR}/${APPROVERS_FILE}.`
      );
      if (added) {
        io.out(
          'From now on `lilcaddie conformance` (C09) fails for an approval, rejection, break-glass or re-pin that is not signed by an enrolled key. A run in progress will stop until you `lilcaddie repin` it: who may sign is part of what a run is held to.'
        );
      }
      return EXIT_OK;
    },
  },

  repin: {
    kept: true,
    usage:
      'lilcaddie repin [<run-id>] [--note <text>] [--by <name>] [--kept <run-id>]',
    summary:
      'Human only. Accept, for one run, a change to the policy, the invariants or a custom gate, or to a meaning file its loop names.',
    options: {note: {type: 'string'}, by: {type: 'string'}},
    needs: 'project',
    signs: true,
    run: ({io, args, engine}) => {
      const target = args.positionals[0];
      const repinned = engine.repin(
        target === undefined ? undefined : parseId('run', target),
        {note: text(args, 'note'), by: text(args, 'by') ?? whoami()}
      );
      io.out(
        repinned.changed
          ? `Run ${repinned.run.id} is now judged by the policy, invariants, gates and meaning files as they are.`
          : `Nothing to do: run ${repinned.run.id} is judged by what it started with.`
      );
      if (repinned.changed) sayLedgerHead(io, engine);
      return EXIT_OK;
    },
  },

  reject: {
    kept: true,
    usage:
      'lilcaddie reject <decision-id> [--note <text>] [--by <name>] [--kept <run-id>]',
    summary: 'Human only. Reject a pending decision.',
    options: {
      note: {type: 'string'},
      by: {type: 'string'},
      choose: {type: 'string'},
      option: {type: 'string'},
    },
    needs: 'project',
    signs: true,
    run: ({io, args, engine}) => {
      const id = parseId('decision', required(args, 0, 'the decision id'));
      engine.rejectDecision(id, {
        note: text(args, 'note'),
        by: text(args, 'by') ?? whoami(),
        chosen: text(args, 'choose') ?? text(args, 'option'),
      });
      io.out(`Rejected decision ${id}.`);
      sayIfStillEscalated(io, engine);
      return EXIT_OK;
    },
  },
};
