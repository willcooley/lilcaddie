import {z} from 'zod';

const fieldsSchema = z.record(z.string(), z.unknown());
type Fields = Readonly<Record<string, unknown>>;

const gateResultSchema = z.object({gate: z.string(), pass: z.boolean()});

const HOUSEKEEPING: ReadonlySet<string> = new Set([
  'index.refreshed',
  'profile.refreshed',
  'cursor.moved',
  'lease.acquired',
  'lease.renewed',
  'lease.released',
  'iteration.ended',
  'activity.recorded',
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
  const failing = results.data.filter(result => !result.pass);
  const total = results.data.length;
  return failing.length === 0
    ? `Gates checked${where}: all ${total} passed.`
    : `Gates checked${where}: ${total - failing.length} of ${total} passed. Failing: ${failing.map(result => result.gate).join(', ')}.`;
}

export function eventSentence(kind: string, payload: string): string {
  const fields = fieldsOf(payload);
  const reason = text(fields, 'reason');
  const phase = text(fields, 'phase');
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
    case 'decision.recorded': {
      const question = text(fields, 'question');
      const chosen = text(fields, 'chosen');
      return question === undefined || chosen === undefined
        ? 'The agent recorded a decision.'
        : `The agent asked “${question}” and chose “${chosen}”.`;
    }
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
    default:
      return kind;
  }
}
