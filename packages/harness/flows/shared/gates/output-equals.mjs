import {BASIS_REPORTED, notApplicableOutcome} from './lib/work.mjs';

export default (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const {key, equals} = gate.options;
  const outputs = context.outputs();
  if (!Object.hasOwn(outputs, key)) {
    return {
      pass: false,
      message: `The "${key}" output is not set. Set it with output_set once you have reached a verdict.`,
      evidence: {basis: BASIS_REPORTED, output: key},
    };
  }
  const value = outputs[key];
  const evidence = {basis: BASIS_REPORTED, output: key, value};
  return value === equals
    ? {pass: true, message: `${key} is ${JSON.stringify(value)}.`, evidence}
    : {
        pass: false,
        message: `${key} is ${JSON.stringify(value)}, and this phase only passes on ${JSON.stringify(equals)}. If the verdict is right, call loop_advance again: once this phase has failed its allowed number of times, ${afterFailing(context.phase?.onFail?.then)} Do not change the verdict without changing the work.`,
        evidence,
      };
};

// Says what the phase's own failure route does, so the message never
// promises a route the loop does not take. Other callers build a context
// without a phase, hence the optional chaining above.
function afterFailing(then) {
  if (typeof then === 'object' && then !== null && 'goto' in then) {
    return `lilcaddie sends the work back to the ${JSON.stringify(then.goto)} phase.`;
  }
  if (then === 'escalate') {
    return 'the run stops and waits for a person to look; it does not go back by itself.';
  }
  if (then === 'abort') return 'lilcaddie ends the run.';
  return "what happens is the project's failure policy: unless it says otherwise, the run stops and waits for a person.";
}
