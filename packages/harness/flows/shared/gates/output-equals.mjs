// Gate: a recorded output has a particular value. Use it to turn a verdict
// into a gate, so "changes requested" sends the work back instead of on.
//
//   {"type": "custom", "name": "output-equals", "options": {
//     "key": "review_verdict", "equals": "approve"
//   }}
import {notApplicable} from './lib/work.mjs';

export default (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
  const {key, equals} = gate.options;
  const outputs = context.outputs();
  if (!Object.hasOwn(outputs, key)) {
    return {
      pass: false,
      message: `The "${key}" output is not set. Set it with output_set once you have reached a verdict.`,
    };
  }
  const value = outputs[key];
  return value === equals
    ? {pass: true, message: `${key} is ${JSON.stringify(value)}.`}
    : {
        pass: false,
        message: `${key} is ${JSON.stringify(value)}, and this phase only passes on ${JSON.stringify(equals)}. If the verdict is right, call loop_advance again: once this phase has failed its allowed number of times, looprig sends the work back to the phase that changes it. Do not change the verdict without changing the work.`,
        evidence: {value},
      };
};
