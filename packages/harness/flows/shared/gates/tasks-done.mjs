import {
  readDoc,
  taskLine,
  withoutCode,
  notApplicableOutcome,
} from './lib/work.mjs';

export default (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const plan = readDoc(context, gate, 'plan');
  if (!plan.ok) return {pass: false, message: plan.message};
  const tasks = withoutCode(plan.text)
    .split(/\r?\n/)
    .map(line => taskLine(line))
    .filter(task => task !== null);
  if (tasks.length === 0) {
    return {
      pass: false,
      message: `${plan.rel} has no task lines. A task is "- [ ] T-1 [AC-1] what to do (files)".`,
    };
  }
  const open = tasks.filter(task => !task.done);
  if (open.length === 0) {
    return {pass: true, message: `All ${tasks.length} task(s) are done.`};
  }
  const shown = open
    .slice(0, 8)
    .map(task => `${task.id} ${task.text}`.trim())
    .join('; ');
  return {
    pass: false,
    message: `${open.length} of ${tasks.length} task(s) in ${plan.rel} are not done: ${shown}. Do each, then tick it. Tick nothing you have not done.`,
    evidence: {open: open.map(task => task.id)},
  };
};
