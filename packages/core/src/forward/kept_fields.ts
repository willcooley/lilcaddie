import {RUN_HISTORY_FIELD} from '../engine/signing.js';
import type {EventKind} from '../store/ledger.js';

const pinsAt = (path: string): readonly string[] => [
  `${path}.policy`,
  `${path}.gates`,
  `${path}.artifacts`,
];

/** What every action of a person on a run keeps: the digest of the run before it, and the id of the key that signed it. */
const PERSONS_ACTION = [RUN_HISTORY_FIELD, 'signature.key'] as const;

const SETTLED_WAIVER = ['id', 'gate', 'from', 'to', ...PERSONS_ACTION] as const;

/**
 * The payload fields a record keeps at `results`, for every kind of event. A field that is not here stays on the
 * machine. `a.b` is a field of a field and `a[].b` a field of each entry of a list; a path that ends at a list or
 * an object keeps nothing.
 */
export const KEPT_FIELDS: Readonly<Record<EventKind, readonly string[]>> = {
  // `ticket` is a key of the form `ticketKeyIn` gives, checked before a run starts on this machine. A record made from
  // a bundle taken in keeps the field as that bundle wrote it, as it keeps `loop`.
  'run.started': ['loop', 'hash', 'head', 'ticket', ...pinsAt('pins')],
  'run.active': [],
  'run.paused': [],
  'run.escalated': [],
  'run.completed': [],
  'run.failed': [],
  'run.aborted': [],
  'run.repinned': [...pinsAt('from'), ...pinsAt('to'), ...PERSONS_ACTION],
  'phase.entered': ['phase', 'index', 'tree.head'],
  'phase.passed': ['phase'],
  'phase.snapshot-retaken': ['phase'],
  'gates.evaluated': [
    'loop',
    'phase',
    ...pinsAt('pins'),
    'results[].gate',
    'results[].pass',
    'results[].evaluated',
    'results[].enforced',
  ],
  'decision.made': [
    'id',
    'source',
    'phase',
    'attempt',
    'signature',
    'action',
    'target',
    'rule',
  ],
  'decision.recorded': [
    'id',
    'source',
    'phase',
    'reversibility',
    'confidence',
    'status',
    'rule',
  ],
  'decision.approved': ['id', ...PERSONS_ACTION],
  'decision.rejected': ['id', ...PERSONS_ACTION],
  'approval.granted': ['phase', 'resumed', 'tree', ...PERSONS_ACTION],
  // `kind` is left out: an agent may make one up.
  'evidence.added': [
    'phase',
    'source',
    'exitCode',
    'timedOut',
    'fingerprint',
    'method',
    'residueShown',
    'afterResidue',
  ],
  'output.set': ['key', 'phase', 'loop'],
  'memory.written': ['id', 'kind', 'supersedes'],
  'memory.retired': [],
  'work.added': [],
  'work.accepted': [],
  'work.claimed': [],
  'work.released': [],
  'work.closed': [],
  'work.synced': [],
  'checkout.claimed': [],
  'checkout.renewed': [],
  'checkout.released': [],
  'checkout.linked': [],
  'record.queued': [],
  'record.deferred': [],
  'record.sent': [],
  'record.refused': [],
  'checkout.prepared': [],
  'pr.commented': [],
  'files.reserved': [],
  'files.released': [],
  'guard.would-refuse': ['phase'],
  'waiver.recorded': [
    'id',
    'gate',
    'scope',
    'agent',
    'state',
    ...PERSONS_ACTION,
  ],
  'waiver.confirmed': SETTLED_WAIVER,
  'waiver.refused': SETTLED_WAIVER,
  'waiver.revoked': SETTLED_WAIVER,
  'standards.stored': [],
  'standards.signed': [],
  'standards.revoked': [],
  // What a check of the written rules found names files of the repository.
  'rules.checked': [],
  'run.imported': [],
  'run.attached': ['commits[]'],
  'run.session-joined': [],
  'artifact.rendered': ['name', 'sha256', 'templateSha256', 'dataSha256'],
  'cursor.moved': [
    'epoch',
    'version',
    'via',
    'outcome',
    'route',
    'fingerprint',
    'from.status',
    'from.loop',
    'from.run',
    'from.phase',
    'to.status',
    'to.loop',
    'to.run',
    'to.phase',
  ],
  'lease.acquired': [],
  'lease.renewed': [],
  'lease.released': [],
  'iteration.ended': [],
  'activity.recorded': [],
  'index.refreshed': [],
  'profile.refreshed': [],
  'invariant.break-glass': ['expiresAt', 'minutes', ...PERSONS_ACTION],
  'invariant.accepted': ['breakGlass'],
  'agent.message': [],
};
