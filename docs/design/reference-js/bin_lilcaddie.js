#!/usr/bin/env node
// lilcaddie CLI entry point.
//
// node:sqlite still prints an ExperimentalWarning on Node 22/24. lilcaddie pins
// its own schema and tests against it, so the warning is noise in hook output
// (and some harnesses treat any stderr as a hook failure). Silence only that one.
const emitWarning = process.emitWarning;
process.emitWarning = function (warning, ...rest) {
  const msg = typeof warning === 'string' ? warning : warning && warning.message;
  if (msg && msg.includes('SQLite is an experimental feature')) return;
  return emitWarning.call(process, warning, ...rest);
};

const argv = process.argv.slice(2);

// Fast path: per-tool-call guard hooks run hundreds of times per session.
// They read one JSON file and never load SQLite or the engine. Keep it that way.
if (argv[0] === 'hook' && argv[2] === 'pre-tool') {
  const { runGuardHook } = await import('../src/guard.js');
  process.exitCode = await runGuardHook(argv[1]);
} else {
  const { main } = await import('../src/cli.js');
  process.exitCode = await main(argv);
}
