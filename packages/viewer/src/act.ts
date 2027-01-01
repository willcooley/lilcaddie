import {
  loadProject,
  loadSigner,
  openProject,
  recordTrust,
  signingKeyLocked,
  trustProblem,
  whatWouldRun,
  type Definitions,
  type Engine,
} from '@lilcaddie/core';
import {
  LilCaddieError,
  assertNever,
  isIdOf,
  isLilCaddieError,
  parseId,
} from '@lilcaddie/shared';

import type {ActRequest, Action, ActingView} from './api.js';

/** Who a button acts as: the person who started the viewer at a terminal. */
export interface ViewerActions {
  readonly by: string;
  /** Run once a person has agreed to a repository’s definitions, with those definitions; what it returns is said after the agreement. */
  readonly agreed?: (root: string, agreed: Definitions) => string | null;
}

/** What the page needs to know to offer buttons, and to ask about trust. */
export function actingView(root: string, enabled: boolean): ActingView {
  const problem = trustProblem(root);
  // The lines and the digest are of one reading, so that nobody agrees to other files than the ones listed.
  const project = problem === null ? null : loadProject(root);
  return {
    enabled,
    passphrase: enabled && signingKeyLocked(),
    trust:
      problem === null || project === null
        ? null
        : {
            problem,
            digest: project.definitions.digest,
            files: project.definitions.files.length,
            wouldRun: whatWouldRun(project, project.definitions),
          },
  };
}

const COMMANDS_TOO =
  'This also covers its own lint and typecheck commands, for the rule check.';

/** The digest of nothing at all, not even of an empty set of definitions, so that a request that names none agrees to none. */
const NOTHING_SHOWN = '';

function recordAgreement(root: string, shown: string): Definitions {
  try {
    return recordTrust(root, shown);
  } catch (error) {
    if (!isLilCaddieError(error, 'E_DRIFT')) throw error;
    throw new LilCaddieError(
      'What this repository defines has changed since the page showed it, so nothing was agreed to.',
      {
        code: 'E_DRIFT',
        hint: 'Reload the page, read what it lists now, and agree again.',
        cause: error,
      }
    );
  }
}

function agree(
  root: string,
  actions: ViewerActions,
  shown: string | undefined
): string {
  const definitions = recordAgreement(root, shown ?? NOTHING_SHOWN);
  const agreed = `Agreed to run what ${root} defines, in ${definitions.files.length} file(s), as they are now.`;
  const also = actions.agreed?.(root, definitions) ?? null;
  return [agreed, also, COMMANDS_TOO].filter(said => said !== null).join(' ');
}

type Deciding = Exclude<Action, 'trust'>;

async function decide(
  engine: Engine,
  by: string,
  action: Deciding,
  asked: ActRequest
): Promise<string> {
  const id = asked.target;
  if (id === undefined) {
    throw new LilCaddieError(`Nothing was named to ${action}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Press the button beside the run or the decision it is for.',
    });
  }
  const note = asked.note === '' ? undefined : asked.note;
  switch (action) {
    case 'approve': {
      if (isIdOf('decision', id)) {
        engine.approveDecision(parseId('decision', id), {note, by});
        return `Approved decision ${id}.`;
      }
      const run = engine.approveRun(parseId('run', id), {
        note,
        by,
        decisions: asked.decisions ?? [],
      });
      return [
        `Approved run ${run.id}; it is ${run.status}.`,
        ...(await engine.sendAfterRunMoved()),
      ].join(' ');
    }
    case 'reject':
      engine.rejectDecision(parseId('decision', id), {note, by});
      return `Rejected decision ${id}.`;
    case 'abort': {
      const run = engine.abort(parseId('run', id), note);
      return [
        `Aborted run ${run.id}.`,
        ...(await engine.sendAfterRunEnd()),
      ].join(' ');
    }
    default:
      return assertNever(action, 'action');
  }
}

/**
 * Does what a button asked, with the engine operation the command of the
 * same name calls. The engine still refuses inside an agent's process.
 */
export async function perform(
  root: string,
  actions: ViewerActions,
  asked: ActRequest
): Promise<string> {
  if (asked.action === 'trust') return agree(root, actions, asked.digest);
  if (signingKeyLocked() && asked.passphrase === undefined) {
    throw new LilCaddieError(
      'Your signing key is protected by a passphrase, and none was given.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Type the passphrase where the page asks for it. Nothing was recorded.',
      }
    );
  }
  const signer =
    asked.passphrase === undefined ? undefined : loadSigner(asked.passphrase);
  const session = openProject(root, {
    actor: `viewer:${actions.by}`,
    signer: signer === undefined ? undefined : () => signer,
    requireTrust: true,
    createStore: false,
  });
  try {
    return await decide(session.engine, actions.by, asked.action, asked);
  } finally {
    session.close();
  }
}
