import * as path from 'node:path';

import {
  APPROVERS_FILE,
  DEFAULT_DEVICE_PORT,
  DEFAULT_LISTEN_HOURS,
  MAX_LISTEN_APPROVALS,
  MAX_LISTEN_HOURS,
  PROJECT_DIR,
  SIGNING_ORIGIN,
  SIGNING_PAGE,
  deviceFingerprint,
  enrollDevice,
  findProjectRoot,
  forgetPendingDevice,
  loadApprovers,
  readPendingDevice,
  startDeviceServer,
  takeEnrollCode,
  type DeviceTask,
  type Engine,
  type PhoneAnswered,
  type PhoneRequest,
} from '@lilcaddie/core';
import {readSandboxImage, readSandboxSetting} from '@lilcaddie/harness';
import {
  LilCaddieError,
  MARKS,
  agentEnvMarker,
  inSandbox,
  isIdOf,
  oneLine,
  parseId,
  type DecisionId,
  type RunId,
} from '@lilcaddie/shared';

import {
  EXIT_NOT_YET,
  EXIT_OK,
  UsageError,
  required,
  text,
  whole,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {warn} from './run.js';

function refuseAgents(action: string): void {
  const marker = agentEnvMarker();
  if (marker !== undefined) {
    throw new LilCaddieError(
      `Refusing to ${action} from inside an agent process (${marker} is set).`,
      {
        code: 'E_HUMAN_ONLY',
        hint: 'Who may approve, and an approval itself, are a person’s to give, at their own terminal. Say what is waiting and end your turn.',
      }
    );
  }
}

function hostsOf(args: Parsed, port: number): string[] {
  const given = args.values['host'];
  const named = Array.isArray(given)
    ? given.filter(value => typeof value === 'string')
    : [];
  return named.length > 0 ? named : [`localhost:${port}`];
}

function portOf(args: Parsed): number {
  return whole(args, 'port') ?? DEFAULT_DEVICE_PORT;
}

async function serve(
  io: CliIo,
  args: Parsed,
  task: DeviceTask
): Promise<number> {
  const port = portOf(args);
  const server = await startDeviceServer({
    cwd: io.cwd,
    task,
    hosts: hostsOf(args, port),
    port,
    listen: text(args, 'listen'),
    onApproved: (run, status) => {
      io.out(
        `${MARKS.pass} Approved run ${run} from the device "${task.name}"; it is ${status}.`
      );
    },
    onWarning: warning => {
      warn(io, [warning]);
    },
  });
  try {
    for (const address of server.openUrls) {
      io.out(`${MARKS.pass} Open on the device: ${address}`);
    }
    io.out(
      task.kind === 'listen'
        ? `${MARKS.none} The address carries a key. Open it once on the device now: the browser then keeps the key for as long as this page stays, and the same address without the key opens it again. Each opening shows the run that waits then, and signs that one run. A passkey works on an https page or on localhost: what carries a request for that name to this machine is yours to set up, on a network that is yours alone.`
        : `${MARKS.none} The address carries a key and is good for one answer, for ten minutes. A passkey works on an https page or on localhost: what carries a request for that name to this machine is yours to set up, on a network that is yours alone.`
    );
    if (task.kind === 'listen') {
      io.out(
        `${MARKS.none} For as long as this stays, a run can be approved with nobody at this terminal. That is what it is for, and it is only as safe as this machine is from an agent that can stand between the device and this page: keep unattended agents in the sandbox (lilcaddie run). Press Ctrl+C to close it.`
      );
      void io.untilStopped?.().then(() => server.close());
    }
    const outcome = await server.done;
    switch (outcome.kind) {
      case 'listened':
        io.out(
          `${MARKS.none} The page is closed. ${outcome.why} It approved ${outcome.runs.length} run(s)${outcome.runs.length === 0 ? '' : `: ${outcome.runs.join(', ')}`}.`
        );
        return EXIT_OK;
      case 'enrolled':
        io.out(
          `${MARKS.pass} The device made a passkey. Its fingerprint is ${outcome.fingerprint}.`
        );
        io.out(
          `Compare that with the fingerprint the device shows. If they are the same: lilcaddie device confirm ${outcome.name}`
        );
        return EXIT_OK;
      case 'approved':
        io.out(
          `${MARKS.pass} Approved run ${outcome.run} from the device "${outcome.name}"; it is ${outcome.status}.`
        );
        return EXIT_OK;
      case 'gave-up':
        io.out(`${MARKS.fail} ${outcome.why}`);
        return EXIT_NOT_YET;
    }
  } finally {
    await server.close();
  }
}

function approvingDevice(root: string, named: string | undefined): string {
  if (named !== undefined) return named;
  const devices = loadApprovers(path.join(root, PROJECT_DIR))
    .filter(approver => approver.device !== undefined)
    .map(approver => approver.name);
  const [only] = devices;
  if (only === undefined) {
    throw new UsageError(
      'No device is enrolled in this project. Enroll one first: lilcaddie device add <name>'
    );
  }
  if (devices.length > 1) {
    throw new UsageError(
      `Several devices are enrolled (${devices.map(oneLine).join(', ')}). Say which: --device <name>`
    );
  }
  return only;
}

async function inTheSandbox(
  io: CliIo,
  root: string,
  port: number,
  argv: readonly string[]
): Promise<number | null> {
  if (inSandbox()) return null;
  if (readSandboxSetting(root) === null || io.inSandbox === undefined) {
    throw new LilCaddieError(
      'Nothing was served: a device approves only where this repository keeps its record in the sandbox.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'The phone signs what a page of this machine says is being approved, so that page must come from a lilcaddie an agent here cannot change. Keep the record in the sandbox with `lilcaddie sandbox on`, or approve at a terminal: `lilcaddie approve`.',
      }
    );
  }
  return io.inSandbox({
    root,
    image: readSandboxImage(root),
    argv: [...argv, '--port', String(port), '--listen', '0.0.0.0'],
    publish: port,
    human: true,
  });
}

function addOnTheWebsite(io: CliIo, name: string): number {
  // Refuses a name no device may have, before it is put in an address.
  readPendingDevice(name);
  io.out(`${MARKS.pass} Open on the phone: ${SIGNING_PAGE}#add=${name}`);
  io.out(
    'The phone makes a passkey there and shows a code and a fingerprint. Get the code to this computer; it is not a secret. Then, here:'
  );
  io.out(`  lilcaddie device add ${name} --code <code>`);
  io.out(`${MARKS.none} Nothing is enrolled yet.`);
  return EXIT_OK;
}

function addFromCode(io: CliIo, name: string, code: string): number {
  const fingerprint = takeEnrollCode(name, code);
  io.out(
    `${MARKS.pass} The phone made a passkey. Its fingerprint is ${fingerprint}.`
  );
  io.out(
    `Compare that with the fingerprint the phone shows: nothing else says this code came from your phone. If they are the same: lilcaddie device confirm ${name}`
  );
  return EXIT_OK;
}

function itemOf(target: string | undefined): RunId | DecisionId | undefined {
  if (target === undefined) return undefined;
  if (isIdOf('decision', target)) return parseId('decision', target);
  if (isIdOf('run', target)) return parseId('run', target);
  throw new UsageError(
    `"${target}" is not a run id or a decision id. Leave it out to ask for what the current run waits for.`
  );
}

function printRequest(io: CliIo, engine: Engine, request: PhoneRequest): void {
  io.out(
    `${MARKS.pass} ${request.decision === null ? `Run ${request.run}` : `Decision ${request.decision} of run ${request.run}`}, to be answered on the phone "${request.device}":`
  );
  io.out('');
  io.out(request.address);
  io.out('');
  io.out(
    'Put that address in the chat, whole. The person opens it on their phone, reads what it asks, answers there, and pastes the code it gives. Then: lilcaddie device answer <code>'
  );
  io.out(
    `${MARKS.none} It is good for an hour, and for one answer. Only the phone can make the code.`
  );
  if (engine.getRun(request.run).status === 'active') {
    io.out(
      `${MARKS.none} The run is still going, and whatever it records next makes this address useless. Where lilcaddie’s hooks are on, ending your turn records too. Once the run waits for the person (it says “escalated”), ask again: that address lasts.`
    );
  }
  if (request.others.length === 0) return;
  io.out(
    `${request.others.length} more decision(s) wait. Ask for the next once this one is answered, because each answer makes the other addresses useless:`
  );
  for (const id of request.others) io.out(`  lilcaddie device link ${id}`);
}

/** Hands the code in. Not every refusal says that nothing was recorded, so this does, and lets the refusal through. */
function handIn(io: CliIo, engine: Engine, code: string): PhoneAnswered {
  try {
    return engine.answerFromPhone(code);
  } catch (error) {
    io.err(`${MARKS.fail} Nothing was recorded.`);
    throw error;
  }
}

const ANSWERED: Readonly<Record<PhoneAnswered['kind'], string>> = {
  'approval.granted': 'Approved run',
  'decision.approved': 'Approved decision',
  'decision.rejected': 'Rejected decision',
};

function nextAfter(engine: Engine, {run}: PhoneAnswered): string {
  const [next] = engine.pendingDecisions(run.id);
  if (next !== undefined) {
    return `Decision ${next.id} still waits: lilcaddie device link ${next.id}`;
  }
  return run.status === 'escalated'
    ? `The run itself still waits for the person: lilcaddie device link ${run.id}`
    : 'Carry on with the run: lilcaddie status';
}

export const DEVICE_COMMANDS: Readonly<Record<string, Command>> = {
  'device add': {
    usage:
      'lilcaddie device add <name> [--site | --code <code>] [--host <name>]... [--port <n>]',
    summary:
      'Human only. Serve a page on which a phone or a security key makes a passkey, to become an approver of this repository. With --site the phone uses the page on the project’s website instead, and --code takes the code it gives: only such a phone can answer from the chat (`device link`). Nothing is enrolled until `device confirm`.',
    options: {
      site: {type: 'boolean'},
      code: {type: 'string'},
      host: {type: 'string', multiple: true},
      port: {type: 'string'},
    },
    needs: 'nothing',
    humanOnly: true,
    run: ({io, args}) => {
      refuseAgents('make a device an approver');
      const name = required(args, 0, 'a name for the device, e.g. phone');
      const site = args.values['site'] === true;
      const code = text(args, 'code');
      if (!site && code === undefined) {
        return serve(io, args, {kind: 'enroll', name});
      }
      if (site && code !== undefined) {
        throw new UsageError(
          'Give --site first, to get the page to open on the phone, and --code afterwards, with the code it gives.'
        );
      }
      if (
        args.values['host'] !== undefined ||
        text(args, 'port') !== undefined
      ) {
        throw new UsageError(
          '--host and --port are for a page this computer serves. With --site or --code it serves none.'
        );
      }
      return code === undefined
        ? addOnTheWebsite(io, name)
        : addFromCode(io, name, code);
    },
  },

  'device confirm': {
    usage: 'lilcaddie device confirm <name> [--forget]',
    summary:
      'Human only. Enroll the passkey `device add` took, once you have compared its fingerprint with the one the device shows. --forget throws it away instead.',
    options: {forget: {type: 'boolean'}},
    needs: 'nothing',
    humanOnly: true,
    run: ({io, args}) => {
      refuseAgents('enroll a device as an approver');
      const name = required(args, 0, 'the name the device was added under');
      const pending = readPendingDevice(name);
      if (pending === null) {
        throw new UsageError(
          `No passkey is waiting for "${name}". Make one first: lilcaddie device add ${name}`
        );
      }
      if (args.values['forget'] === true) {
        forgetPendingDevice(name);
        io.out(`Threw away the passkey that waited for "${name}".`);
        return EXIT_OK;
      }
      const directory = path.join(findProjectRoot(io.cwd), PROJECT_DIR);
      const added = enrollDevice(directory, pending);
      forgetPendingDevice(name);
      const fingerprint = deviceFingerprint(pending.publicKey) ?? '';
      io.out(
        added
          ? `Enrolled the device "${name}" (key ${fingerprint}, for ${pending.device.origin}) in ${PROJECT_DIR}/${APPROVERS_FILE}. Commit that file: it is what says whose approval counts.`
          : `That device’s key (${fingerprint}) is already enrolled in ${PROJECT_DIR}/${APPROVERS_FILE}.`
      );
      if (
        added &&
        pending.device.origin === SIGNING_ORIGIN &&
        loadApprovers(directory).every(({device}) => device !== undefined)
      ) {
        io.out(
          'An answer you give at this computer now has to be signed too, by a key of its own. Do this before the next step: `lilcaddie key init` if you have no key, then `lilcaddie key enroll`.'
        );
      }
      if (added) {
        io.out(
          'From now on this project accepts only signed approvals, as with any enrolled key. Who may approve is part of what lilcaddie runs for you: agree to it with `lilcaddie trust`, and a run in progress stops until you `lilcaddie repin` it.'
        );
      }
      return EXIT_OK;
    },
  },

  'device link': {
    usage: 'lilcaddie device link [<decision-id>|<run-id>] [--device <name>]',
    summary:
      'Print the address on which the owner answers from their phone: a held decision, or the run. An agent may run it and put the address in the chat: it records nothing. For a phone added with `device add <name> --site`.',
    options: {device: {type: 'string'}},
    needs: 'project',
    run: ({io, args, engine}) => {
      const target = itemOf(args.positionals[0]);
      printRequest(
        io,
        engine,
        engine.phoneRequest(target, text(args, 'device'))
      );
      return EXIT_OK;
    },
  },

  'device answer': {
    usage: 'lilcaddie device answer <code>',
    summary:
      'Record the answer the owner gave on their phone, from the code it shows. An agent may run it with the code the owner pasted: it records only with the proof their phone made.',
    needs: 'project',
    run: async ({io, args, engine}) => {
      const answered = handIn(
        io,
        engine,
        required(args, 0, 'the code the phone gave')
      );
      io.out(
        `${MARKS.pass} ${ANSWERED[answered.kind]} ${answered.decision ?? answered.run.id}, by the phone "${answered.by}". Run ${answered.run.id} is ${answered.run.status}.`
      );
      io.out(nextAfter(engine, answered));
      if (answered.kind === 'approval.granted') {
        warn(io, await engine.sendAfterRunMoved());
      }
      return EXIT_OK;
    },
  },

  'device approve': {
    usage:
      'lilcaddie device approve [<run-id>] [--device <name>] [--note <text>] [--host <name>]... [--port <n>]',
    summary:
      'Human only. Serve a page on which an enrolled device approves a run, by its passkey. Only for a repository that keeps its record in the sandbox (`lilcaddie sandbox on`), and only for a run with no question waiting.',
    options: {
      device: {type: 'string'},
      note: {type: 'string'},
      host: {type: 'string', multiple: true},
      port: {type: 'string'},
      listen: {type: 'string'},
    },
    needs: 'nothing',
    humanOnly: true,
    run: async ({io, args}) => {
      refuseAgents('approve a run from a device');
      const target = args.positionals[0];
      if (target !== undefined && !isIdOf('run', target)) {
        throw new UsageError(
          `"${target}" is not a run id. Leave it out to approve the current run.`
        );
      }
      const root = findProjectRoot(io.cwd);
      const device = approvingDevice(root, text(args, 'device'));
      const port = portOf(args);
      const elsewhere = await inTheSandbox(io, root, port, [
        'device',
        'approve',
        ...(target === undefined ? [] : [target]),
        '--device',
        device,
        ...(text(args, 'note') === undefined
          ? []
          : ['--note', text(args, 'note') ?? '']),
        ...hostsOf(args, port).flatMap(host => ['--host', host]),
      ]);
      if (elsewhere !== null) return elsewhere;
      return serve(io, args, {
        kind: 'approve',
        name: device,
        runId: target === undefined ? undefined : parseId('run', target),
        note: text(args, 'note'),
      });
    },
  },

  'device listen': {
    usage:
      'lilcaddie device listen [--device <name>] [--hours <n>] [--host <name>]... [--port <n>]',
    summary: `Human only. Before you leave: serve the page on which an enrolled device approves, and keep it there for ${DEFAULT_LISTEN_HOURS} hours (--hours, ${MAX_LISTEN_HOURS} at most). Each time the device opens it, it shows the run that waits then and signs that one run, up to ${MAX_LISTEN_APPROVALS} runs. Only for a repository that keeps its record in the sandbox, and only for a run with no question waiting.`,
    options: {
      device: {type: 'string'},
      hours: {type: 'string'},
      host: {type: 'string', multiple: true},
      port: {type: 'string'},
      listen: {type: 'string'},
    },
    needs: 'nothing',
    humanOnly: true,
    run: async ({io, args}) => {
      refuseAgents('keep a page open on which a device approves runs');
      const root = findProjectRoot(io.cwd);
      const device = approvingDevice(root, text(args, 'device'));
      const hours = whole(args, 'hours') ?? DEFAULT_LISTEN_HOURS;
      if (hours > MAX_LISTEN_HOURS) {
        throw new UsageError(
          `--hours is at most ${MAX_LISTEN_HOURS}: a page that approves is open for a time you chose, and then closes. To have it longer, start it again.`
        );
      }
      const port = portOf(args);
      const elsewhere = await inTheSandbox(io, root, port, [
        'device',
        'listen',
        '--device',
        device,
        '--hours',
        String(hours),
        ...hostsOf(args, port).flatMap(host => ['--host', host]),
      ]);
      if (elsewhere !== null) return elsewhere;
      return serve(io, args, {kind: 'listen', name: device, hours});
    },
  },
};
