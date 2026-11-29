// Gate: every task in the plan is ticked.
//
//   {"type": "custom", "name": "tasks-done", "options": {}}
//
// A task is a checkbox line in plan.md that carries a task id:
//   - [ ] T-3 [AC-2] Add the export endpoint (src/api/export.ts)
//   - [x] T-3 [AC-2] ...
//
// The bullet may be -, * or +, or a number ("1. [x] T-3"), and the id may be
// emphasised ("**T-3**"): all are checkbox items in Markdown.
import {readDoc, taskLine, withoutCode, notApplicable} from './lib/work.mjs';

export default (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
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
