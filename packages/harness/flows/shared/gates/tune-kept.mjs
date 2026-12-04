import {
  RESULTS_FILE,
  readBaseline,
  readCandidateFolder,
  readPlan,
  readRecord,
  shown,
} from './lib/tune.mjs';

export default (context, gate) => {
  const plan = readPlan(context, gate);
  if (!plan.ok) return {pass: false, evaluated: false, message: plan.message};
  const recorded = readBaseline(plan);
  if (!recorded.ok) {
    return {pass: false, evaluated: false, message: recorded.message};
  }
  const where = `${plan.folder.rel}/${RESULTS_FILE}`;
  const results = readRecord(plan.folder, RESULTS_FILE);
  if (
    results === null ||
    typeof results.pass !== 'boolean' ||
    typeof results.candidateSha256 !== 'string' ||
    typeof results.candidate?.held !== 'number' ||
    typeof results.baseline?.held !== 'number'
  ) {
    return {
      pass: false,
      evaluated: false,
      message: `${where} is missing or unreadable, so nothing shows a candidate was measured. lilcaddie writes it when it measures; it must not be removed or edited. Stop and tell the user.`,
    };
  }
  if (!results.pass || results.planSha256 !== plan.sha256) {
    return {
      pass: false,
      evaluated: false,
      message: `${where} does not record a candidate winning on these cases. This phase is only reached after one has. Stop and tell the user.`,
    };
  }
  const folder = readCandidateFolder(context, plan);
  if (folder.sha256 !== results.candidateSha256) {
    return {
      pass: false,
      message: `${folder.rel}/ was changed after the candidate was last measured, so the result is for other text. Put it back exactly as it was measured. Or, if the change is wanted, keep it and call loop_advance again: the run then returns to the phase that measures it.`,
      evidence: {measured: results.candidateSha256, now: folder.sha256},
    };
  }
  return {
    pass: true,
    message: `${folder.rel}/ is as it was when it scored ${shown(results.candidate.held)} over the held-out cases against ${shown(results.baseline.held)} for the text as it stands.`,
    evidence: {
      candidateHeldOut: results.candidate.held,
      baselineHeldOut: results.baseline.held,
      candidateSha256: folder.sha256,
    },
  };
};
