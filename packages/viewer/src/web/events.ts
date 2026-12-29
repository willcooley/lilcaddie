import {z} from 'zod';

const fieldsSchema = z.record(z.string(), z.unknown());
type Fields = Readonly<Record<string, unknown>>;

const gateResultSchema = z.object({
  gate: z.string(),
  pass: z.boolean(),
  evaluated: z.boolean().default(true),
  enforced: z.boolean().default(true),
});
type GateOutcome = z.infer<typeof gateResultSchema>;

const HOUSEKEEPING: ReadonlySet<string> = new Set([
  'index.refreshed',
  'profile.refreshed',
  'cursor.moved',
  'lease.acquired',
  'lease.renewed',
  'lease.released',
  'iteration.ended',
  'activity.recorded',
  'checkout.renewed',
]);

export function isHousekeeping(kind: string): boolean {
  return HOUSEKEEPING.has(kind);
}

const QUOTE_CHARS = 160;

function fieldsOf(payload: string): Fields {
  try {
    const raw: unknown = JSON.parse(payload);
    const parsed = fieldsSchema.safeParse(raw);
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function text(fields: Fields, name: string): string | undefined {
  const value = fields[name];
  if (typeof value !== 'string' || value === '') return undefined;
  return value.length > QUOTE_CHARS ? `${value.slice(0, QUOTE_CHARS)}…` : value;
}

function withDetail(
  lead: string,
  detail: string | undefined,
  alone: string
): string {
  return detail === undefined ? alone : `${lead}: ${detail}`;
}

function gatesSentence(fields: Fields): string {
  const results = z.array(gateResultSchema).safeParse(fields['results']);
  const phase = text(fields, 'phase');
  const where = phase === undefined ? '' : ` in “${phase}”`;
  if (!results.success || results.data.length === 0) {
    return `The gates were checked${where}.`;
  }
  const total = results.data.length;
  const missed = results.data.filter(result => !result.pass);
  if (missed.length === 0) return `Gates checked${where}: all ${total} passed.`;
  const listed = (
    lead: string,
    holds: (result: GateOutcome) => boolean
  ): string[] => {
    const names = missed.filter(holds).map(result => result.gate);
    return names.length === 0 ? [] : [`${lead}: ${names.join(', ')}.`];
  };
  return [
    `Gates checked${where}: ${total - missed.length} of ${total} passed.`,
    ...listed('Failing', result => result.enforced && result.evaluated),
    ...listed(
      'Could not be judged',
      result => result.enforced && !result.evaluated
    ),
    ...listed('Did not pass, but only observed', result => !result.enforced),
  ].join(' ');
}

function decisionSentence(fields: Fields): string {
  const question = text(fields, 'question');
  const chosen = text(fields, 'chosen');
  switch (fields['source']) {
    case 'learning':
      return withDetail(
        'lilcaddie drafted a lesson for a person to keep or turn down',
        chosen,
        'lilcaddie drafted a lesson for a person to keep or turn down.'
      );
    case 'retirement':
      return withDetail(
        'An agent asked for a memory to be retired',
        text(fields, 'reason'),
        'An agent asked for a memory to be retired.'
      );
    case 'map':
      return withDetail(
        'An agent proposed text for the architecture map',
        chosen,
        'An agent proposed text for the architecture map.'
      );
    default:
      return question === undefined || chosen === undefined
        ? 'The agent recorded a decision.'
        : `The agent asked “${question}” and chose “${chosen}”.`;
  }
}

function named(fields: Fields, name: string, lead: string): string {
  const value = text(fields, name);
  return value === undefined ? lead : `${lead} “${value}”`;
}

export function eventSentence(kind: string, payload: string): string {
  const fields = fieldsOf(payload);
  const reason = text(fields, 'reason');
  const phase = text(fields, 'phase');
  const note = text(fields, 'note');
  switch (kind) {
    case 'run.started':
      return withDetail('Run started', text(fields, 'goal'), 'Run started.');
    case 'run.active':
      return reason ?? 'The run resumed.';
    case 'run.paused':
      return withDetail('Paused', reason, 'The run was paused.');
    case 'run.escalated':
      return withDetail(
        'Held for a person',
        reason,
        'The run is held for a person.'
      );
    case 'run.completed':
      return withDetail('Completed', reason, 'The run completed.');
    case 'run.failed':
      return withDetail('Failed', reason, 'The run failed.');
    case 'run.aborted':
      return withDetail('Aborted', reason, 'The run was aborted.');
    case 'run.repinned':
      return 'A person accepted a change to what judges this run.';
    case 'phase.entered':
      return phase === undefined
        ? 'A phase was entered.'
        : `Entered phase “${phase}”.`;
    case 'phase.passed':
      return `${named(fields, 'phase', `${text(fields, 'agent') ?? 'An agent'} got the run past the phase`)}.`;
    case 'phase.snapshot-retaken':
      return 'A person let the run go on, accepting its protected files as they stood.';
    case 'gates.evaluated':
      return gatesSentence(fields);
    case 'decision.made':
      return withDetail(
        `lilcaddie decided to ${text(fields, 'action') ?? 'go on'}`,
        reason,
        'lilcaddie decided what happens next.'
      );
    case 'decision.recorded':
      return decisionSentence(fields);
    case 'decision.approved':
      return 'A person approved a decision.';
    case 'decision.rejected':
      return 'A person rejected a decision.';
    case 'approval.granted': {
      const by = text(fields, 'by') ?? 'A person';
      return phase === undefined
        ? `${by} approved the run to continue.`
        : `${by} approved phase “${phase}”.`;
    }
    case 'evidence.added':
      return withDetail(
        `Evidence recorded (${text(fields, 'kind') ?? 'unnamed'})`,
        text(fields, 'summary'),
        'Evidence was recorded.'
      );
    case 'output.set': {
      const key = text(fields, 'key');
      return key === undefined
        ? 'An output was set.'
        : `Output “${key}” was set.`;
    }
    case 'memory.written':
      return 'A note was kept for later sessions.';
    case 'artifact.rendered':
      return 'A report was rendered from the record.';
    case 'invariant.break-glass':
      return withDetail(
        'A person overrode a protected path',
        reason,
        'A person overrode a protected path.'
      );
    case 'invariant.accepted':
      return 'A person accepted a change to a protected path.';
    case 'agent.message':
      return 'The agent left a message.';
    case 'cursor.moved':
      return 'The orchestrator moved on.';
    case 'index.refreshed':
      return 'The code map was refreshed.';
    case 'profile.refreshed':
      return 'The application profile was refreshed.';
    case 'rules.checked':
      return 'The project’s rules were checked with its own commands.';
    case 'activity.recorded':
      return withDetail(
        'A tool call was recorded',
        text(fields, 'name'),
        'A tool call was recorded.'
      );
    case 'lease.acquired':
      return 'A session took hold of the run.';
    case 'lease.renewed':
      return 'The session that holds the run was still at work.';
    case 'lease.released':
      return 'A session let go of the run.';
    case 'iteration.ended':
      return 'A round of work ended.';
    case 'memory.retired':
      return withDetail(
        'A memory was retired',
        reason,
        'A memory was retired.'
      );
    case 'work.added':
      return withDetail(
        'Work was added to the queue',
        text(fields, 'goal'),
        'Work was added to the queue.'
      );
    case 'work.accepted':
      return 'A person accepted work, so that it may be taken.';
    case 'work.claimed':
      return `${text(fields, 'by') ?? 'A session'} took a piece of work.`;
    case 'work.released':
      return withDetail(
        'A piece of work was given back to the queue',
        note,
        'A piece of work was given back to the queue.'
      );
    case 'work.closed':
      return withDetail(
        `A piece of work was closed as ${text(fields, 'outcome') ?? 'finished'}`,
        note,
        `A piece of work was closed as ${text(fields, 'outcome') ?? 'finished'}.`
      );
    case 'work.synced':
      return 'The issue a piece of work came from was found changed, closed or reopened.';
    case 'checkout.claimed':
      return 'A session took this checkout to work in.';
    case 'checkout.renewed':
      return 'The session that holds this checkout was still at work.';
    case 'checkout.released':
      return withDetail(
        'A session let go of this checkout',
        note,
        'A session let go of this checkout.'
      );
    case 'checkout.linked':
      return 'A person linked this checkout to a Clubhouse server.';
    case 'checkout.prepared':
      return fields['ready'] === false
        ? 'Preparing this checkout for work failed.'
        : 'This checkout was prepared for work.';
    case 'record.queued':
      return 'A run’s record was queued to be sent to the Clubhouse server.';
    case 'record.deferred':
      return 'A run’s record could not be sent yet, and will be tried again.';
    case 'record.sent':
      return 'A run’s record was sent to the Clubhouse server.';
    case 'record.refused':
      return 'The Clubhouse server refused a run’s record.';
    case 'pr.commented':
      return 'What the run’s record holds was posted on its pull request.';
    case 'files.reserved':
      return `${text(fields, 'agent') ?? 'A session'} reserved files to work on.`;
    case 'files.released':
      return withDetail(
        'Files that were reserved were let go',
        note,
        'Files that were reserved were let go.'
      );
    case 'guard.would-refuse':
      return withDetail(
        'The guard let a call through that it would refuse outside monitor mode',
        reason,
        'The guard let a call through that it would refuse outside monitor mode.'
      );
    case 'waiver.recorded':
      return withDetail(
        named(fields, 'gate', 'A waiver was recorded for the check'),
        reason,
        `${named(fields, 'gate', 'A waiver was recorded for the check')}.`
      );
    case 'waiver.confirmed':
      return `${named(fields, 'gate', 'A person confirmed a waiver for the check')}.`;
    case 'waiver.refused':
      return `${named(fields, 'gate', 'A person refused a waiver for the check')}.`;
    case 'waiver.revoked':
      return `${named(fields, 'gate', 'A person took back a waiver for the check')}.`;
    case 'standards.stored':
      return `${named(fields, 'name', 'A document of the project’s standards was kept')}.`;
    case 'standards.signed':
      return `${named(fields, 'subject', 'A person signed off the standards of')}.`;
    case 'standards.revoked':
      return `${named(fields, 'subject', 'A person took back the standards sign-off of')}.`;
    case 'run.imported':
      return 'A run done in another checkout was taken in with its record.';
    case 'run.attached':
      return 'The run’s record was kept in the repository’s history.';
    case 'run.session-joined':
      return 'A session joined the run.';
    default:
      return kind;
  }
}
