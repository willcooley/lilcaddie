import * as fs from 'node:fs';

import {
  RESULTS_FILE,
  fileSha256,
  readBaseline,
  readPerf,
  readRecord,
  unjudged,
} from './lib/perf.mjs';

export default (context, gate) => {
  const perf = readPerf(context, gate);
  if (!perf.ok) return unjudged(perf.message);
  const recorded = readBaseline(perf);
  if (!recorded.ok) return unjudged(recorded.message);
  const where = `${perf.folder.rel}/${RESULTS_FILE}`;
  const results = readRecord(perf.folder, RESULTS_FILE);
  if (
    results === null ||
    typeof results.pass !== 'boolean' ||
    typeof results.candidateSha256 !== 'string' ||
    typeof results.speedup !== 'number'
  ) {
    return unjudged(
      `${where} is missing or unreadable, so nothing shows a candidate was timed. lilcaddie writes it when it measures; it must not be removed or edited. Stop and tell the user.`
    );
  }
  if (!results.pass || results.perfSha256 !== perf.sha256) {
    return unjudged(
      `${where} does not record a candidate winning with these commands. This phase is only reached after one has. Stop and tell the user.`
    );
  }
  const now = fileSha256(perf.target.file);
  if (now !== results.candidateSha256) {
    const original = now === recorded.baseline.targetSha256;
    return {
      pass: false,
      message: original
        ? `${perf.target.rel} is still the original. Replace its contents with those of ${perf.candidate.rel}, exactly as they were timed, and then remove ${perf.candidate.rel}.`
        : `${perf.target.rel} is not the text that was timed: it differs from the candidate that won. Put the winning text there byte for byte. A change made while moving it in has been neither verified nor timed.`,
      evidence: {measured: results.candidateSha256, now},
    };
  }
  if (fs.existsSync(perf.candidate.file)) {
    return {
      pass: false,
      message: `${perf.target.rel} now holds the text that won. Remove ${perf.candidate.rel}: a second copy would drift from the one in use.`,
    };
  }
  return {
    pass: true,
    message: `${perf.target.rel} is byte for byte the candidate that was timed at ${results.speedup.toFixed(2)}x the original's speed, and no second copy is left.`,
    evidence: {speedup: results.speedup, sha256: now},
  };
};
