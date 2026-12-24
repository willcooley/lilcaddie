import {openProject} from '@lilcaddie/core';

import type {ArchitectureAnswer} from './api.js';

/** The architecture of one part of a checkout's application, or of the application where the part is empty. */
export function architectureAnswer(
  checkout: string,
  part: string
): ArchitectureAnswer {
  const session = openProject(checkout, {actor: 'viewer', createStore: false});
  try {
    return session.engine.architectureOf(part);
  } finally {
    session.close();
  }
}
