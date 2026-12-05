import {readPerf} from './lib/perf.mjs';

export default (context, gate) => {
  const perf = readPerf(context, gate);
  if (!perf.ok) return {pass: false, message: perf.message};
  return {
    pass: true,
    message: `${perf.rel} sets ${perf.candidate.rel} against ${perf.target.rel}, with a command that verifies an implementation and a command that is timed.`,
    evidence: {
      target: perf.target.rel,
      candidate: perf.candidate.rel,
      sha256: perf.sha256,
    },
  };
};
