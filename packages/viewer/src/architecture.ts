import {openProject} from '@lilcaddie/core';

import type {ArchitectureAnswer} from './api.js';

/**
 * The architecture of one part of a checkout's application, or of the
 * application where the part is empty. The application's own also has the
 * proposals that wait, which core keeps out of what an agent reads.
 */
export function architectureAnswer(
  checkout: string,
  part: string
): ArchitectureAnswer {
  const session = openProject(checkout, {actor: 'viewer', createStore: false});
  try {
    const {engine} = session;
    const answer = engine.architectureOf(part);
    return answer.state === 'part' &&
      answer.part.kind === 'app' &&
      answer.waiting > 0
      ? {...answer, proposals: engine.mapProposals()}
      : answer;
  } finally {
    session.close();
  }
}
