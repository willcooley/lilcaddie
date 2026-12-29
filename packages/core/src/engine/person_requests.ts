import type {RunId} from '@lilcaddie/shared';

import type {Conn} from '../store/store.js';
import {proposedLearnings} from './learning.js';
import {retirementRequests} from './retirement.js';
import {awaitingWaivers, waiverTarget} from './waivers.js';

export const PERSON_REQUEST_KINDS = ['retirement', 'waiver', 'lesson'] as const;
export type PersonRequestKind = (typeof PERSON_REQUEST_KINDS)[number];

/** Something other than a run or a question in it that only a person can settle. */
export interface PersonRequest {
  readonly kind: PersonRequestKind;
  readonly id: string;
  /** The run it holds, or null where nothing waits on it. */
  readonly runId: RunId | null;
  readonly question: string;
  readonly why: string;
  readonly accept: string;
  readonly refuse: string;
  readonly createdAt: string;
}

function settledAsDecision(
  id: string
): Pick<PersonRequest, 'accept' | 'refuse'> {
  return {
    accept: `lilcaddie approve ${id}`,
    refuse: `lilcaddie reject ${id}`,
  };
}

/** The memories an agent asked to have retired, the waivers that hold a live run, and the lessons drafted from gate results. */
export function personRequests(conn: Conn): PersonRequest[] {
  return [
    ...retirementRequests(conn).map((request): PersonRequest => ({
      kind: 'retirement',
      id: request.id,
      runId: null,
      question: request.question,
      why: request.reason,
      ...settledAsDecision(request.id),
      createdAt: request.createdAt,
    })),
    ...awaitingWaivers(conn).map((waiver): PersonRequest => ({
      kind: 'waiver',
      id: waiver.id,
      runId: waiver.runId,
      question: `Set aside what the check "${waiver.gate}" found in ${waiverTarget(waiver)}?`,
      why: waiver.reason,
      accept: `lilcaddie waiver confirm ${waiver.id}`,
      refuse: `lilcaddie waiver refuse ${waiver.id}`,
      createdAt: waiver.createdAt,
    })),
    ...proposedLearnings(conn).map((lesson): PersonRequest => ({
      kind: 'lesson',
      id: lesson.id,
      runId: null,
      question: lesson.question,
      why: lesson.content,
      ...settledAsDecision(lesson.id),
      createdAt: lesson.createdAt,
    })),
  ];
}
