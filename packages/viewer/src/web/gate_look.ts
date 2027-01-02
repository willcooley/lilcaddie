import {MARKS} from '@lilcaddie/shared/theme';

import type {GateState} from '../api.js';

export const GATE_MARK: Readonly<Record<GateState, string>> = {
  pass: MARKS.pass,
  fail: MARKS.fail,
  observed: '~',
  unjudged: '?',
  unknown: '○',
};

export const GATE_WORDS: Readonly<Record<GateState, string>> = {
  pass: 'Passed',
  fail: 'Failed',
  observed: 'Did not pass; observed only, so it holds nothing up',
  unjudged: 'Could not be judged',
  unknown: 'Not checked yet',
};

export const GATE_TEXT: Readonly<Record<GateState, string>> = {
  pass: 'text-proceed',
  fail: 'text-destructive',
  observed: 'text-caution',
  unjudged: 'text-caution',
  unknown: 'text-muted-foreground',
};

export const GATE_FILL: Readonly<Record<GateState, string>> = {
  pass: 'bg-proceed',
  fail: 'bg-danger',
  observed: 'bg-caution',
  unjudged: 'bg-caution',
  unknown: 'bg-rule',
};
