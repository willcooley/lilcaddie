import {
  LilCaddieError,
  isIdOf,
  oneLine,
  parseId,
  type DecisionId,
  type RunId,
} from '@lilcaddie/shared';
import * as path from 'node:path';
import {
  APPROVERS_FILE,
  MIN_PASSPHRASE_CHARS,
  PROJECT_DIR,
  createSigningKey,
  decisionOptions,
  enrollApprover,
  findProjectRoot,
  loadProject,
  protectSigningKey,
  readDefinitions,
  readPublicKey,
  recordTrust,
  signingKeyLocked,
  type DecisionRow,
  type Engine,
  type Project,
} from '@lilcaddie/core';
import {
  EXIT_OK,
  UsageError,
  required,
  text,
  whoami,
  whole,
  type CliIo,
  type Command,
} from '../command.js';

function sayIfStillEscalated(io: CliIo, engine: Engine): void {
  const {run, pendingDecisions} = engine.status();
  if (run?.status !== 'escalated') return;
  io.out(
    pendingDecisions.length > 0
      ? `Run ${run.id} is still escalated: ${pendingDecisions.length} more decision(s) wait.`
      : `Run ${run.id} is still escalated. Let it continue with: lilcaddie approve`
  );
}

const MAX_DECISIONS_SHOWN = 10;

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

function whatWouldRun(project: Project): string[] {
  const lines: string[] = [];
  for (const loop of project.loops.values()) {
    for (const phase of loop.phases) {
      for (const gate of phase.gates) {
        const where = `${loop.name} / ${phase.id}`;
        if (gate.type === 'command') {
          lines.push(`  ${where}: runs \`${gate.run}\``);
        } else if (gate.type === 'evidence' && gate.observed === true) {
          for (const command of gate.commands ?? []) {
            lines.push(`  ${where}: runs \`${command}\` when asked to observe`);
          }
        } else if (gate.type === 'custom') {
          lines.push(
            `  ${where}: runs the code in ${PROJECT_DIR}/gates/${gate.name}.mjs`
          );
        }
      }
    }
  }
  return lines;
}

export const APPROVAL_COMMANDS: Readonly<Record<string, Command>> = {
  trust: {
    usage: 'lilcaddie trust',
    summary:
      'Human only. Agree to run what this repository defines: its loops name commands, and its gates are code.',
    needs: 'nothing',
    humanOnly: true,
    run: ({io}) => {
      const root = findProjectRoot(io.cwd);
      const project = loadProject(root);
      const definitions = readDefinitions(root);
      if (definitions.files.length === 0) {
        io.out(
          `${root} defines nothing under ${PROJECT_DIR}/ that lilcaddie would run, so there is nothing to agree to.`
        );
        return EXIT_OK;
      }
      io.out(`${root} defines, in ${definitions.files.length} file(s):`);
      const lines = whatWouldRun(project);
      io.out(
        lines.length === 0
          ? '  no command and no custom gate. Its loops check files, evidence and approvals only.'
          : lines.join('\n')
      );
      if (project.orchestrator !== null) {
        io.out(
          `  ${PROJECT_DIR}/orchestrator.json: routes, which may run commands of their own to choose a loop`
        );
      }
      const told = definitions.files.filter(
        file =>
          file.startsWith(`${PROJECT_DIR}/skills/`) ||
          file.startsWith(`${PROJECT_DIR}/commands/`)
      );
      if (told.length > 0) {
        io.out(
          `  ${told.length} skill and command file(s), which \`lilcaddie sync\` copies into each harness: they become what every session there is told, and a command may carry lines a harness runs`
        );
      }
      recordTrust(root);
      io.out('');
      io.out(
        'Agreed, for these files as they are now: lilcaddie will run them for you and for an agent working here. Read them if you have not; this is the same decision as running a script someone sent you. A change to any of them is asked about again.'
      );
      io.out(`Files: ${definitions.files.join(', ')}`);
      return EXIT_OK;
    },
  },

  approve: {
    signs: true,
    usage:
      'lilcaddie approve [<run-id>|<decision-id>] [--option <n> | --choose <text>] [--note <text>] [--by <name>]',
    summary:
      'Human only. Approve a decision, or a run (and its pending decisions). For one decision, --option <n> approves it with the nth option the agent named and --choose <text> with your own words, in place of what it recommended.',
    options: {
      note: {type: 'string'},
      by: {type: 'string'},
      option: {type: 'string'},
      choose: {type: 'string'},
    },
    needs: 'project',
    run: ({io, args, engine}) => {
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
      const run = engine.approveRun(
        target === undefined ? undefined : parseId('run', target),
        action
      );
      io.out(`Approved run ${run.id}; it is ${run.status}.`);
      sayAppliedDecisions(io, engine, run.id);
      sayLedgerHead(io, engine);
      return EXIT_OK;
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
    usage: 'lilcaddie repin [<run-id>] [--note <text>] [--by <name>]',
    summary:
      'Human only. Accept, for one run, a change to the policy, the invariants or a custom gate.',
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
          ? `Run ${repinned.run.id} is now judged by the policy, invariants and gates as they are.`
          : `Nothing to do: run ${repinned.run.id} is judged by what it started with.`
      );
      if (repinned.changed) sayLedgerHead(io, engine);
      return EXIT_OK;
    },
  },

  reject: {
    usage: 'lilcaddie reject <decision-id> [--note <text>] [--by <name>]',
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
