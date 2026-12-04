import {readPlan} from './lib/tune.mjs';

export default (context, gate) => {
  const plan = readPlan(context, gate);
  if (!plan.ok) return {pass: false, message: plan.message};
  const held = plan.cases.filter(each => each.holdout).length;
  const loops = [...new Set(plan.cases.map(each => each.loop))].sort();
  return {
    pass: true,
    message: `${plan.rel} measures text against ${plan.cases.length} case(s) of ${loops.join(', ')}: ${held} held out.`,
    evidence: {
      cases: plan.cases.length,
      heldOut: held,
      loops,
      sha256: plan.sha256,
    },
  };
};
