import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {LilCaddieError} from '@lilcaddie/shared';

import {Engine} from '../engine/engine.js';
import type {Loop} from '../loop/definition.js';
import type {GateResult} from '../loop/gates.js';
import {openStore, type Store} from '../store/store.js';
import {gatesOnDisk, loadProject, type Project} from './project.js';
import {assertLoadedAgreed, type AgreementOptions} from './trust.js';

export interface Rehearsal {
  readonly loop: string;
  readonly phase: string;
  readonly results: readonly GateResult[];
  readonly skipped: readonly string[];
}

export function scratchEngine(
  project: Project,
  store: Store,
  loops: ReadonlyMap<string, Loop>,
  actor: string
): Engine {
  return new Engine({
    store,
    root: project.root,
    loops,
    gates: project.gates,
    policy: project.policy,
    invariants: project.invariants,
    approvers: project.approvers,
    gateFiles: () => gatesOnDisk(project.root).gateFiles,
    definitions: () => project.definitions.digest,
    actor,
    artifacts: project.artifacts,
  });
}

export async function rehearsePhase(
  start: string,
  loopName: string,
  phaseId?: string,
  {requireTrust}: AgreementOptions = {}
): Promise<Rehearsal> {
  const project = loadProject(start);
  if (requireTrust === true) assertLoadedAgreed(project);
  const loop = project.loops.get(loopName);
  if (loop === undefined) {
    throw new LilCaddieError(`There is no loop "${loopName}".`, {
      code: 'E_NOT_FOUND',
      hint: `Loops here: ${[...project.loops.keys()].sort().join(', ') || 'none'}.`,
    });
  }
  const index =
    phaseId === undefined
      ? 0
      : loop.phases.findIndex(phase => phase.id === phaseId);
  const phase = loop.phases[index];
  if (phase === undefined) {
    throw new LilCaddieError(
      `Loop "${loopName}" has no phase "${phaseId ?? ''}".`,
      {
        code: 'E_NOT_FOUND',
        hint: `Its phases: ${loop.phases.map(each => each.id).join(', ')}.`,
      }
    );
  }
  const skipped = phase.gates
    .filter(gate => gate.type === 'artifact')
    .map(gate => gate.id);
  const rehearsed: Loop = {
    ...loop,
    phases: [
      {
        ...phase,
        artifacts: [],
        gates: phase.gates.filter(gate => gate.type !== 'artifact'),
      },
      ...loop.phases.slice(index + 1).map(later => ({...later, artifacts: []})),
    ],
  };

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-rehearse-'));
  try {
    const store = openStore(path.join(scratch, 'lilcaddie.db'));
    try {
      const engine = scratchEngine(
        project,
        store,
        new Map([[rehearsed.name, rehearsed]]),
        'rehearsal'
      );
      engine.startRun(rehearsed.name, {goal: 'A rehearsal: nothing is kept.'});
      const results = await engine.checkGates();
      return {loop: loop.name, phase: phase.id, results, skipped};
    } finally {
      store.close();
    }
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}
