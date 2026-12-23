import {
  RESULTS_FILE,
  fileSha256,
  median,
  numberOption,
  readBaseline,
  readPerf,
  readRecord,
  shownMs,
  shuffled,
  timed,
  unjudged,
  writeRecord,
} from './lib/perf.mjs';

const DEFAULT_PAIRS = 30;
const DEFAULT_MARGIN = 0.05;
const DEFAULT_MIN_WIN_RATE = 0.65;
const DEFAULT_MIN_BENCH_MS = 200;
const ORIGINAL = 'original';
const CONTROL = 'control';
const CANDIDATE = 'candidate';
const ROLES = [ORIGINAL, CONTROL, CANDIDATE];

const percent = share => `${Math.round(share * 100)}%`;
const times = ratio => `${ratio.toFixed(2)}x`;

export default async (context, gate) => {
  const perf = readPerf(context, gate);
  if (!perf.ok) return unjudged(perf.message);
  const recorded = readBaseline(perf);
  if (!recorded.ok) return unjudged(recorded.message);
  const {baseline} = recorded;
  if (fileSha256(perf.target.file) !== baseline.targetSha256) {
    return {
      pass: false,
      message: `${perf.target.rel} was changed after it was recorded as the original, so there is nothing to set the candidate against. Put it back exactly as it was (${recorded.original} is a copy): the candidate lives in ${perf.candidate.rel} until it has won. Nothing was run.`,
    };
  }
  const candidateSha256 = fileSha256(perf.candidate.file);
  if (candidateSha256 === null) {
    return {
      pass: false,
      message: `There is no candidate: ${perf.candidate.rel} does not exist. Nothing was run.`,
    };
  }
  const earlier = readRecord(perf.folder, RESULTS_FILE);
  const lostSoFar =
    earlier !== null && typeof earlier.round === 'number' ? earlier.round : 0;
  if (earlier?.pass === false && earlier.candidateSha256 === candidateSha256) {
    return {
      pass: false,
      message: `This is the candidate that was timed and did not win: ${perf.candidate.rel} has not changed since. Timing it again would only measure chance. A structurally different candidate is needed, not this one tuned. Nothing was run.`,
      evidence: {round: lostSoFar},
    };
  }

  const pairs = numberOption(gate, 'pairs', DEFAULT_PAIRS);
  const file = {
    [ORIGINAL]: perf.target.rel,
    [CONTROL]: perf.target.rel,
    [CANDIDATE]: perf.candidate.rel,
  };
  const ms = {[ORIGINAL]: [], [CONTROL]: [], [CANDIDATE]: []};
  for (let pair = 0; pair < pairs; pair++) {
    for (const role of shuffled(ROLES)) {
      const run = await timed(context, perf, file[role], gate);
      if (run.outcome !== undefined) return run.outcome;
      if (!run.ok) {
        const message = `Trial ${pair + 1} of ${pairs} stopped. ${run.message}`;
        return role === CANDIDATE && run.unjudged !== true
          ? {
              pass: false,
              message: `${message}\nThe candidate does not complete the timed workload. Fix ${perf.candidate.rel}.`,
            }
          : unjudged(
              `${message}\nThis is the timed command failing on the original, not the candidate losing. Stop and tell the user.`
            );
      }
      ms[role].push(run.ms);
    }
  }

  const medians = {
    original: median(ms[ORIGINAL]),
    control: median(ms[CONTROL]),
    candidate: median(ms[CANDIDATE]),
  };
  const minMs = numberOption(gate, 'minBenchMs', DEFAULT_MIN_BENCH_MS);
  if (medians.original < minMs) {
    return unjudged(
      `The original's timed run takes ${shownMs(medians.original)} at the median, and under ${shownMs(minMs)} most of that is the process starting. The workload is too short to judge, and it can no longer be changed in this run. Stop and tell the user.`,
      {medians}
    );
  }
  const wins = role =>
    ms[role].filter((each, pair) => each < ms[ORIGINAL][pair]).length / pairs;
  const winRate = wins(CANDIDATE);
  const controlWinRate = wins(CONTROL);
  const speedup = medians.original / medians.candidate;
  const drift = Math.abs(medians.control / medians.original - 1);
  const margin = numberOption(gate, 'margin', DEFAULT_MARGIN);
  const minWinRate = numberOption(gate, 'minWinRate', DEFAULT_MIN_WIN_RATE);
  const why = [
    winRate >= minWinRate
      ? null
      : `it was the faster of the pair in ${percent(winRate)} of trials and needs ${percent(minWinRate)}`,
    speedup - 1 >= margin
      ? null
      : `its median is ${times(speedup)} the original's speed and needs ${times(1 + margin)}`,
    speedup - 1 > drift
      ? null
      : `the original's own two medians differ by ${percent(drift)}, which is as much as the candidate gains`,
  ].filter(part => part !== null);
  const pass = why.length === 0;
  writeRecord(perf.folder, [RESULTS_FILE], {
    pass,
    round: lostSoFar + (pass ? 0 : 1),
    perfSha256: perf.sha256,
    target: perf.target.rel,
    candidate: perf.candidate.rel,
    candidateSha256,
    pairs,
    margin,
    minWinRate,
    medianMs: medians,
    winRate,
    controlWinRate,
    speedup,
  });
  const evidence = {
    pairs,
    medianMs: medians,
    winRate,
    controlWinRate,
    speedup,
    candidateSha256,
  };
  const measured = `Over ${pairs} trials, each a fresh process in shuffled order: original ${shownMs(medians.original)}, the original again ${shownMs(medians.control)}, candidate ${shownMs(medians.candidate)} at the median.`;
  if (pass) {
    return {
      pass: true,
      message: `The candidate wins: ${times(speedup)} the original's speed, faster in ${percent(winRate)} of trials, where the original against itself was "faster" in ${percent(controlWinRate)}. ${measured}`,
      evidence,
    };
  }
  return {
    pass: false,
    message: `The candidate does not win: ${why.join('; and ')}. ${measured}\nA gain this size is not a different algorithm. Go back to the reduction: find the structure the original does not use, or the cost that dominates the timed run, and write a candidate that differs in kind.`,
    evidence,
  };
};
