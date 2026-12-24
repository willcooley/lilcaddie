import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  BASELINE_FILE,
  CANDIDATE,
  CASES_FOLDER,
  TARGET,
  countFiles,
  fileSha256,
  numberOption,
  readBaseline,
  readPerf,
  shownMs,
  timed,
  unjudged,
  verify,
  writeRecord,
} from './lib/perf.mjs';

const DEFAULT_MIN_BENCH_MS = 200;

function wanted(gate) {
  const impl = [gate?.options?.impl ?? TARGET].flat();
  return impl.every(each => each === TARGET || each === CANDIDATE) &&
    impl.length > 0
    ? impl
    : null;
}

async function record(context, gate, perf, cases) {
  const minMs = numberOption(gate, 'minBenchMs', DEFAULT_MIN_BENCH_MS);
  const run = await timed(context, perf, perf.target.rel, gate);
  if (run.outcome !== undefined) return run.outcome;
  if (!run.ok) {
    return {
      pass: false,
      message: `The original passes verification, but the command that will be timed does not run on it. ${run.message}\nCorrect the "bench" command in ${perf.rel}, or the script it runs.`,
    };
  }
  if (run.ms < minMs) {
    return {
      pass: false,
      message: `\`${run.command}\` took ${shownMs(run.ms)} from start to exit, and lilcaddie times the whole process. Under ${shownMs(minMs)} most of that is the process starting, so a faster algorithm would not show. Make the bench script do more work: more inputs, of the sizes the constraints allow, many small and some at the maximum.`,
      evidence: {benchMs: run.ms, minBenchMs: minMs},
    };
  }
  const targetSha256 = fileSha256(perf.target.file);
  const original = `proof/original${path.extname(perf.target.file)}`;
  perf.folder.wrote(path.join(perf.folder.dir, original));
  fs.mkdirSync(path.join(perf.folder.dir, 'proof'), {recursive: true});
  fs.copyFileSync(perf.target.file, path.join(perf.folder.dir, original));
  writeRecord(perf.folder, ['proof', BASELINE_FILE], {
    perfSha256: perf.sha256,
    target: perf.target.rel,
    targetSha256,
    cases,
    benchMs: run.ms,
  });
  return {
    pass: true,
    message: `${perf.target.rel} agrees with the reference on ${cases} distinct input(s), and one timed run of it took ${shownMs(run.ms)}. Recorded in ${perf.folder.rel}/proof/${BASELINE_FILE}, with a copy of the file as it stands in ${perf.folder.rel}/${original}: this is the original a candidate is set against.`,
    evidence: {cases, benchMs: run.ms, targetSha256, perfSha256: perf.sha256},
  };
}

export default async (context, gate) => {
  const impl = wanted(gate);
  if (impl === null) {
    return unjudged(
      'This gate\'s "impl" option must be "target", "candidate" or a list of them. A person must fix it in the loop file under .lilcaddie/loops/. Stop and tell the user.'
    );
  }
  const perf = readPerf(context, gate);
  if (!perf.ok) return {pass: false, message: perf.message};
  const recording = gate.options.record === true;
  if (!recording) {
    const recorded = readBaseline(perf);
    if (!recorded.ok) return unjudged(recorded.message);
  }
  if (impl.includes(CANDIDATE) && !fs.existsSync(perf.candidate.file)) {
    return {
      pass: false,
      message: `There is no candidate yet: ${perf.candidate.rel} does not exist. Write the faster implementation there, with the same exports as ${perf.target.rel}, and leave ${perf.target.rel} as it is. Nothing was run.`,
    };
  }
  const minWorst = numberOption(gate, 'minWorstCases', 0);
  if (minWorst > 0) {
    const found = countFiles(path.join(perf.folder.dir, CASES_FOLDER));
    if (found < minWorst) {
      return {
        pass: false,
        message: `${perf.folder.rel}/${CASES_FOLDER}/ holds ${found} file(s) and at least ${minWorst} must be there: each worst case found is kept as a file the verify script reads, so it is checked from now on. Nothing was run.`,
        evidence: {worstCases: found},
      };
    }
  }
  const evidence = {};
  let cases = 0;
  for (const each of impl) {
    const rel = each === TARGET ? perf.target.rel : perf.candidate.rel;
    const checked = await verify(context, perf, rel, gate);
    if (checked.outcome !== undefined) return checked.outcome;
    if (!checked.ok) {
      return checked.unjudged === true
        ? unjudged(checked.message, checked.evidence)
        : {pass: false, message: checked.message, evidence: checked.evidence};
    }
    evidence[each] = checked.evidence;
    cases = checked.cases;
  }
  if (recording) return record(context, gate, perf, cases);
  const which = impl
    .map(each => (each === TARGET ? perf.target.rel : perf.candidate.rel))
    .join(' and ');
  return {
    pass: true,
    message: `${which} agree${impl.length === 1 ? 's' : ''} with the reference on ${cases} distinct input(s), run by lilcaddie.`,
    evidence,
  };
};
