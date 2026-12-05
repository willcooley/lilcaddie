const {
  out,
  renderSkill,
  startCommand,
  shipLoop,
  gatesFor,
  REPORT_TAIL,
  TEST_GLOBS,
  VARIABLES,
  APP_CONTEXT_STEP,
  named,
} = require('./lib.cjs');

const FLOW = 'perf';
const AREA = 'perf';
const F = `docs/${AREA}/<slug>`;
const g = gatesFor(AREA);
const MIN_CASES = 100;
const PAIRS = 30;
const MARGIN = 0.05;
const MIN_WIN_RATE = 0.65;
const MIN_BENCH_MS = 200;

const use = phase => `Use when a lilcaddie perf run is in its ${phase}`;
const custom = (name, options = {}) => ({
  type: 'custom',
  name,
  options: {area: AREA, ...options},
});
const verified = (impl, options = {}) =>
  custom('perf-verified', {impl, minCases: MIN_CASES, ...options});

const REFERENCE = [
  `docs/${AREA}/*/perf.json`,
  `docs/${AREA}/*/reference/**`,
  `docs/${AREA}/*/proof/**`,
];
const MEASURED = [...REFERENCE, `docs/${AREA}/*/cases/**`];
const WON = [...MEASURED, `docs/${AREA}/*/results.json`];

const SECTIONS = {
  problem: ['Target', 'Constraints', 'Budget', 'Number range'],
  reduction: ['Exact condition', 'Why it holds', 'Candidates'],
  worst: ['Hand-built', 'Searched', 'Slowest found'],
  learnings: ['What worked', 'What failed', 'Rules'],
};
const quoted = names => names.map(name => `"${name}"`).join(', ');

const ORIGINAL_WRONG =
  'The original itself disagrees with the reference on a legal input. That is a bug in the application, not a slow algorithm: tell the user the input and both answers.';
const NOT_JUDGED =
  'lilcaddie answers that a gate could not be judged: a command does not run, or a recorded file is missing or changed. Tell the user exactly what it said.';
const FROZEN = `You MUST NOT edit §${F}/perf.json§, or anything under §${F}/reference/§ or §${F}/proof/§. They are protected: the reference was checked against the original and then frozen, so that no candidate is verified against a reference written to agree with it.`;
const NO_OWN_NUMBERS =
  'You MUST NOT report a timing of your own as the result. Time things to learn; only lilcaddie’s measurement decides.';

const PHASES = [
  {
    id: 'spec',
    description: `${use('spec phase')}: reading an algorithm like a specification, to write down every constraint its inputs obey and the cost a faster version may have.`,
    loop: {
      instructions: `Read the algorithm the goal names like a specification. Choose a slug and set it as the \`slug\` output first, then write docs/${AREA}/<slug>/problem.md with four sections: ${quoted(SECTIONS.problem)}. Change no code.`,
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for the algorithm being made faster, e.g. glob-match. It names the run's folder.",
        },
      },
      gates: [g.doc('problem', SECTIONS.problem)],
    },
    spec: {
      title: 'Spec',
      purpose:
        'Write down what the algorithm must do and what its inputs are allowed to be, before thinking about speed. Correct on every legal input comes first; fast comes second. Most wins come from structure the inputs are guaranteed to have and the current code does not use, so every guarantee has to be found here.',
      read: [
        APP_CONTEXT_STEP,
        'Find the function the goal names with §map_search§, outline its file with §map_file§, and read it whole.',
        'Call §map_affected§ on its file, and read every caller and every test of it: they show which inputs really occur and which guarantees callers rely on.',
        'Call §memory_recall§ with the function’s name. An earlier run may have recorded what was tried on it.',
      ],
      write: `One output, §slug§, and exactly one file: §${F}/problem.md§.`,
      template: `
# <Algorithm> — problem

## Target
The file and the function. What it returns for an input, in one paragraph, stated without reference to how it is computed now.

## Constraints
- Every bound: sizes, value ranges, total lengths.
- Every guarantee: sorted, unique, non-empty, valid by construction. Say where in the code each one is established.
- What a caller may rely on in the result: order, stability, whether the input may be mutated or returned.

## Budget
The largest input the constraints allow, the cost of the code as it stands on it, and the cost a faster version should have. The deepest recursion the constraints allow.

## Number range
The largest sum or product an input can produce. Whether it stays below 2^53, and what is done where it does not.
`,
      steps: [
        'Choose a slug: lower case, digits and hyphens. Call §output_set§ with key §slug§.',
        'Write "Target": the file, the function, and what it returns, as a caller would state it.',
        'Write "Constraints". For each bound and guarantee, find the place in the code that establishes it. A guarantee nobody establishes is not one: write it as an open question.',
        'Write "Budget". Map the largest input to the work it allows: about 10^8 simple operations a second. Up to 12 elements allow n!, 25 allow 2^n, 500 allow n^3, 10^4 allow n^2, 10^6 allow n log n. Name the regimes where the problem becomes easy, e.g. a limit so large it never binds.',
        'Write "Number range". Products or sums above 2^53 need exact arithmetic; a float shortcut needs a proven error margin.',
        'Call §loop_advance§.',
      ],
      must: [
        'State what the function returns without describing how the current code gets there.',
        'Name, for every guarantee, where it is established.',
        'Say plainly what you could not establish.',
      ],
      mustNot: [
        'You MUST NOT change any source file in this phase.',
        'You MUST NOT assume a bound the code does not enforce. An input a caller can pass is a legal input.',
        'You MUST NOT propose the faster algorithm here.',
      ],
      stop: [
        'The goal does not name one function or one file. Ask which.',
        'What the function should return on some legal input is unclear from the code, its callers and its tests.',
      ],
      done: [
        'The §slug§ output is set.',
        `§${F}/problem.md§ exists with the sections ${quoted(SECTIONS.problem)}, none of them empty.`,
      ],
      handoff:
        'The next phase writes a slow, obviously correct reference from "Target" and an input generator from "Constraints".',
    },
  },
  {
    id: 'reference',
    description: `${use('reference phase')}: writing a brute force over the original definition, a generator of legal inputs and a timed workload, and having lilcaddie check the algorithm as it stands against them.`,
    loop: {
      instructions: `Write what every candidate will be checked against, before any candidate exists. Under docs/${AREA}/<slug>/reference/ write a verify script (a brute force over the original definition, compared with an implementation on generated inputs and on every file in docs/${AREA}/<slug>/cases/; it exits 0 only when all agree and prints "CASES: <distinct inputs>" last) and a bench script (a fixed workload). Write docs/${AREA}/<slug>/perf.json naming the target, the candidate's path, and the two commands, each with {impl} where the implementation's file goes. lilcaddie runs both on the original itself. Change no application code.`,
      gates: [
        custom('perf-defined'),
        verified('target', {record: true, minBenchMs: MIN_BENCH_MS}),
      ],
    },
    spec: {
      title: 'Reference',
      purpose:
        'Build the check before the thing it checks. A brute force that follows the definition word for word is slow and obviously right; a generator that respects every constraint feeds it. lilcaddie runs them against the algorithm as it stands, and from the next phase on they are frozen. A reference written after the candidate tends to agree with it.',
      read: [
        `Read §${F}/problem.md§.`,
        'Read the target file again, and how its tests load it: the scripts must load an implementation from a path they are given.',
      ],
      write: `Under §${F}/§: §reference/§ with the verify script and the bench script (in the application’s own language, run by a command that already works in this repository), and §perf.json§ in this form:

§§§json
{
  "target": "src/match/glob.ts",
  "candidate": "src/match/glob.candidate.ts",
  "verify": "node ${F}/reference/verify.mjs {impl}",
  "bench": "node ${F}/reference/bench.mjs {impl}"
}
§§§`,
      steps: [
        'Write the brute force from "Target" in §problem.md§: try everything the definition allows (all subsets, all orders, every position) and keep the answer. It shares no code and no idea with the target.',
        'Write the generator from "Constraints". It produces only legal inputs, from a seeded generator such as mulberry32, never §Math.random§. Draw from small pools (two to four distinct values, sizes up to ten) so that ties and equal elements occur; random large values test almost nothing.',
        'Where the input space is small enough, enumerate it whole instead of sampling: every input up to a size.',
        `Write the verify script. It takes the path of an implementation, loads it, and compares it with the brute force on every generated input and on every file under §${F}/cases/§ (there are none yet; a later phase adds them, and this script is frozen by then). On a disagreement it prints the input and both answers and exits 1. On agreement it prints §CASES: <n>§ as its last line, where n counts distinct inputs, and exits 0. It needs at least ${MIN_CASES}.`,
        'Give every loop that waits for distinct inputs a cap on attempts, so that a weak generator fails loudly instead of hanging. Pass a copy to an implementation that may change its input.',
        `Write the bench script. It takes the path of an implementation, builds a fixed workload from a fixed seed (many small inputs and some at the largest size the constraints allow, as the application really sees them) and calls the implementation on each. lilcaddie times the whole process from start to exit, so the calls must dominate: the original should take about a second, and no less than ${MIN_BENCH_MS} ms.`,
        `Write §${F}/perf.json§. §candidate§ is a file that does not exist yet, beside the target, so that its imports resolve the same way.`,
        'Run the verify command on the target yourself, with its path in place of §{impl}§. Then break the target on purpose in a scratch copy and confirm the script catches it: a check that cannot fail checks nothing.',
        'Call §loop_advance§. lilcaddie runs the verify command and one timed run on the target, and records the original.',
      ],
      must: [
        'Write the brute force from the definition, not from the target’s code.',
        'Encode every constraint in the generator. An input outside the constraints that makes an implementation fail is a generator bug.',
        'Count distinct inputs in the §CASES§ line.',
        'Make the workload the same on every run: fixed seed, no clock, no network.',
      ],
      mustNot: [
        'You MUST NOT change the target, or any other application file.',
        'You MUST NOT test the target against a second copy of its own algorithm.',
        'You MUST NOT write the candidate yet.',
        'You MUST NOT add a dependency to write these scripts. Use what the repository already runs.',
      ],
      stop: [
        ORIGINAL_WRONG,
        'No brute force is feasible even on small inputs. Say why; a slower exact method on medium inputs may serve, and the user should agree to it.',
        'The repository has no command that can run a script in the application’s language.',
      ],
      done: [
        `§${F}/perf.json§ is JSON with §target§ (a file that exists), §candidate§ (another path in the repository), and §verify§ and §bench§, each a command naming §{impl}§. It has no other keys.`,
        `lilcaddie ran the verify command on the target: it exited 0 and its last §CASES:§ line counts at least ${MIN_CASES}.`,
        `lilcaddie ran the bench command on the target once: it exited 0 and took at least ${MIN_BENCH_MS} ms.`,
      ],
      handoff: `lilcaddie writes §${F}/proof/baseline.json§ and a copy of the original beside it. From the next phase on §perf.json§, §reference/§ and §proof/§ are protected.`,
    },
  },
  {
    id: 'reduce',
    description: `${use('reduce phase')}: proving the exact condition a faster algorithm rests on and writing it as a candidate beside the original, which lilcaddie checks against the frozen reference.`,
    loop: {
      instructions: `Find the faster algorithm and prove it before coding it. Write docs/${AREA}/<slug>/reduction.md with three sections: ${quoted(SECTIONS.reduction)}. Write the candidate at the path perf.json names, with the same exports as the target, and leave the target as it is. lilcaddie runs the verify command on the candidate itself.`,
      protect: REFERENCE,
      gates: [g.doc('reduction', SECTIONS.reduction), verified('candidate')],
    },
    spec: {
      title: 'Reduce',
      purpose:
        'Turn the problem into one with a faster known answer, and show that the two are the same problem. The effort goes into the exact condition: a reduction that is almost right passes the examples and fails on the input nobody tried. Then write it, and write a second candidate that differs in kind, because the textbook answer often loses when measured.',
      read: [
        `Read §${F}/problem.md§ and §${F}/perf.json§.`,
        `Read §${F}/results.json§ if it exists: a candidate was timed before and did not win. Read §${F}/reduction.md§ for what it was.`,
        'Read the target once more, for where its time goes on the largest inputs.',
      ],
      write: `§${F}/reduction.md§, and the candidate at the path §perf.json§ names. A scratch file for a second candidate, if you keep one, goes under §${F}/scratch/§.`,
      template: `
# <Algorithm> — reduction

## Exact condition
The statement the faster algorithm rests on, as a claim that is true or false. E.g. "a window is valid exactly when at most k positions in it have prev[j] >= start".

## Why it holds
The argument, both directions. Which constraint from problem.md each step uses.

## Candidates
- **C-1** The one written as the candidate: its data structures and its cost.
- **C-2** One that differs in kind (another data structure, offline instead of online, a precomputed table, branch-free): its cost, and why C-1 was chosen over it or how the two compared.
`,
      steps: [
        'Look for structure the constraints give and the target ignores: sorted input, bounded values, monotone boundaries (two pointers), only O(log V) distinct values of a gcd or an OR, answers that do not depend on the input (precompute them once).',
        'State the exact condition under "Exact condition". Try to break it by hand with three elements before believing it, most of all where it rests on a greedy order.',
        'Write "Why it holds". Where a step needs a constraint, name it. A step you cannot justify is where the counterexample is.',
        'Describe at least two candidates under "Candidates" that differ in kind, not in tuning.',
        'Write the first at the candidate path, with the same exports and the same behaviour on every legal input as the target: same results, same order, same treatment of its arguments.',
        'Write iteratively where recursion could go deeper than about 10^4. Keep numeric state in typed arrays where the language has them, sized from the worst case and not the usual one. Do not allocate inside the hot loop.',
        'Run the verify command on the candidate yourself until it passes. When it fails, the printed input is the counterexample: find which step of "Why it holds" it breaks, and fix the argument before the code.',
        'If you wrote the second candidate too, time both with the bench command a few times and keep the faster at the candidate path. Say in "Candidates" what you saw.',
        'Call §loop_advance§.',
      ],
      must: [
        'Keep the target exactly as it is. The candidate is a separate file until it has won.',
        'Keep the candidate’s behaviour identical to the target’s on every legal input, including the order of results and whether arguments are changed.',
        'After a candidate that did not win, write one that differs in kind. lilcaddie will not time the same text twice.',
      ],
      mustNot: [
        FROZEN,
        'You MUST NOT fix a failing verification by narrowing what the candidate accepts.',
        'You MUST NOT use a floating-point shortcut for a comparison without a proven margin or an exact fallback near ties.',
        NO_OWN_NUMBERS,
        'You MUST NOT add a dependency.',
      ],
      stop: [
        ORIGINAL_WRONG,
        'The reference itself is wrong on a legal input. It is protected: tell the user the input and why.',
        'You can find no candidate with a better cost than the target. Say what dominates its time; the answer may be that it is already as fast as its inputs allow.',
      ],
      done: [
        `§${F}/reduction.md§ exists with the sections ${quoted(SECTIONS.reduction)}, none of them empty.`,
        `The candidate file exists, and lilcaddie ran the verify command on it: it exited 0 on at least ${MIN_CASES} distinct inputs.`,
        'The reference, §perf.json§ and the recorded original are unchanged.',
      ],
      handoff:
        'The next phase attacks the candidate with inputs built to be slow or to break it.',
    },
  },
  {
    id: 'worst-case',
    description: `${use('worst-case phase')}: building the inputs most likely to break or slow a candidate algorithm, searching for worse ones, and keeping each as a case that is checked from then on.`,
    loop: {
      instructions: `Attack the candidate. Build the known killer inputs by hand, then search for slower ones by mutating inputs and keeping the slowest. Keep each as a file under docs/${AREA}/<slug>/cases/, which the verify script reads. Write docs/${AREA}/<slug>/worst-cases.md with three sections: ${quoted(SECTIONS.worst)}. lilcaddie runs the verify command on the original and on the candidate, with the new cases.`,
      protect: REFERENCE,
      gates: [
        g.doc('worst-cases', SECTIONS.worst),
        verified(['target', 'candidate'], {minWorstCases: 1}),
      ],
      onFail: {retry: 1, then: {goto: 'reduce'}},
    },
    spec: {
      title: 'Worst case',
      purpose:
        'Random inputs are kind. A candidate that is right and fast on them can still be wrong on a tie, quadratic on a chain, or out of memory on one huge group. Find those inputs now, on purpose, and keep them, so that every later check runs them.',
      read: [
        `Read §${F}/problem.md§ and §${F}/reduction.md§.`,
        'Read the candidate, looking for the input that makes each loop run longest and each buffer fill.',
        `Read the verify script, for the form of a file under §${F}/cases/§.`,
      ],
      write: `Files under §${F}/cases/§, one input each, and §${F}/worst-cases.md§. A search script, if you keep it, goes under §${F}/scratch/§.`,
      template: `
# <Algorithm> — worst cases

## Hand-built
- cases/all-equal.json: every element the same. Aimed at the tie handling in C-1.
- cases/max-values.json: every value at the largest the constraints allow. Aimed at overflow.

## Searched
How the search ran: what was mutated, how many generations, what was kept. What it counted besides time (calls, loop iterations).

## Slowest found
The slowest input found for the candidate and for the original, each with its time and the case file that holds it. Whether the candidate's worst is still within the budget in problem.md.
`,
      steps: [
        'Build by hand: all elements equal; already sorted and reversed; the largest values the constraints allow; the largest size; one huge group and many groups of one; chains and stars for graphs; deep nesting for anything recursive; powers of two for anything with gcd or bits. Keep the ones the constraints allow.',
        'Aim at the candidate’s own shortcuts. If it changes keys (hashing, reversing, bucketing), build two inputs that map to the same key. If it prunes, build the input where the pruned branch held the answer. If it sizes a buffer, fill it.',
        'Search: start from random legal inputs, mutate one element at a time, keep a mutation when the candidate gets slower, for 20 to 60 generations. Count calls and iterations as well as time: many calls for each result means missing pruning.',
        `Save each input worth keeping as a file under §${F}/cases/§ in the form the verify script reads. At least one.`,
        'Run the verify command on the candidate and on the target. Fix the candidate where it is wrong; then search again, aimed at the fixed candidate.',
        `Write §${F}/worst-cases.md§.`,
        'Call §loop_advance§.',
      ],
      must: [
        'Keep every case within the constraints in §problem.md§.',
        'Keep a case that once made the candidate fail, after the fix.',
        'Say what the search did not cover.',
      ],
      mustNot: [
        FROZEN,
        'You MUST NOT remove a case because the candidate fails it.',
        'You MUST NOT change the target.',
        NO_OWN_NUMBERS,
      ],
      stop: [
        ORIGINAL_WRONG,
        'The candidate’s worst case is slower than the original’s and no fix keeps the gain. Call §loop_advance§ once more: the run returns to the reduction.',
      ],
      done: [
        `§${F}/worst-cases.md§ exists with the sections ${quoted(SECTIONS.worst)}, none of them empty.`,
        `§${F}/cases/§ holds at least one file.`,
        'lilcaddie ran the verify command on the target and on the candidate: both exited 0.',
      ],
      handoff:
        'The next phase is lilcaddie’s: it times the candidate against the original. The cases are protected from then on.',
    },
  },
  {
    id: 'benchmark',
    description: `${use('benchmark phase')}: having lilcaddie time a candidate algorithm against the original in paired trials, with the original against itself as the control.`,
    loop: {
      instructions: `lilcaddie times the candidate against the original itself: ${PAIRS} trials, each a fresh process for the original, the original again as a control, and the candidate, in shuffled order. Call loop_advance and wait. Change no file.`,
      protect: MEASURED,
      gates: [
        custom('perf-won', {
          pairs: PAIRS,
          margin: MARGIN,
          minWinRate: MIN_WIN_RATE,
          minBenchMs: MIN_BENCH_MS,
        }),
      ],
      onFail: {retry: 1, then: {goto: 'reduce'}},
    },
    spec: {
      title: 'Benchmark',
      purpose:
        'Let the measurement decide. The same code timed twice gives two numbers, so the original is also timed against itself: that shows how large a difference chance alone makes on this machine, and the candidate has to be clear of it. lilcaddie runs every trial; you change nothing.',
      read: [
        `Read §${F}/perf.json§, to know the command lilcaddie times. You do not run the measurement.`,
      ],
      write: `No file. lilcaddie writes §${F}/results.json§.`,
      steps: [
        `Call §loop_advance§. lilcaddie runs the bench command ${PAIRS * 3} times; with a workload of a second that is a few minutes. Wait for it. Do NOT call it a second time while you wait.`,
        'If it answers that the run moved to the §port§ phase, the candidate won: call §loop_status§ and use that phase’s skill.',
        'If it answers that the candidate does not win, read why. Call §loop_advance§ once more: lilcaddie times nothing, and the run returns to the §reduce§ phase for a candidate that differs in kind.',
        'If it answers that the gate could not be judged, STOP and tell the user exactly what it said.',
      ],
      must: [
        'Leave every file as it is. This phase measures.',
        'Leave the machine alone while it measures: start no build and no test run.',
      ],
      mustNot: [
        `You MUST NOT edit the candidate, the target, §${F}/perf.json§, or anything under §${F}/reference/§, §${F}/cases/§ or §${F}/proof/§ in this phase.`,
        `You MUST NOT write or edit §${F}/results.json§.`,
        'You MUST NOT tune the candidate here to get over the margin. A gain inside the noise is no gain.',
        'You MUST NOT call §loop_advance§ again and again hoping for a luckier measurement. lilcaddie refuses to time the same candidate twice.',
      ],
      stop: [
        NOT_JUDGED,
        'The original’s own two timings differ widely. Something else is using the machine: tell the user.',
      ],
      done: [
        `lilcaddie timed ${PAIRS} trials and the candidate was the faster of the pair in at least ${Math.round(MIN_WIN_RATE * 100)}% of them.`,
        `At the median the candidate is at least ${Math.round(MARGIN * 100)}% faster than the original, and by more than the original’s two medians differ.`,
        'The original is unchanged since it was recorded.',
      ],
      handoff: `§${F}/results.json§ records the candidate that won, by the hash of its text. The next phase puts exactly that text in place of the original.`,
    },
  },
  {
    id: 'port',
    description: `${use('port phase')}: putting the candidate that won in place of the original exactly as it was timed, and having lilcaddie verify it and run the application’s tests.`,
    loop: {
      instructions:
        'Put the leader in place. Replace the contents of the target with those of the candidate, byte for byte as it was timed, and remove the candidate file. Change nothing else in it: a change made while moving it has been neither verified nor timed. lilcaddie checks the text, runs the verify command on the target, and runs the tests.',
      protect: [...WON, ...TEST_GLOBS],
      gates: [
        custom('perf-kept'),
        verified('target'),
        g.tests('__TEST_COMMAND__', 'pass'),
      ],
      onFail: {retry: 1, then: {goto: 'reduce'}},
    },
    spec: {
      title: 'Port',
      purpose:
        'Make the text that ships the text that was measured. Moving code is where an untested change slips in: a renamed export, a tidied loop, a helper swapped for a library call. One of those once made a whole function 1.6 times slower. So the target must end up byte for byte what was timed, and the application’s own tests must pass with it.',
      read: [
        `Read §${F}/perf.json§ and §${F}/results.json§.`,
        'Call §map_affected§ on the target, to know what depends on it.',
      ],
      write:
        'The target file, replaced with the candidate’s text. The candidate file, removed.',
      steps: [
        'Copy the candidate file over the target, as a file copy and not by retyping or pasting through an editor that reformats.',
        'Remove the candidate file.',
        'Run the verify command on the target, and the application’s test command.',
        'If a test fails, the candidate differs from the original on something the reference did not cover. Do not adjust the text here. Call §loop_advance§: after one more failure the run returns to the §reduce§ phase, where the candidate is corrected and then verified and timed again.',
        'Call §loop_advance§.',
      ],
      must: [
        'Leave the target byte for byte the candidate that was timed.',
        'Run the whole test command, not only the tests of the target.',
      ],
      mustNot: [
        'You MUST NOT edit the text while moving it: no renaming, no reformatting, no clean-up.',
        'You MUST NOT change, skip or delete a test. They are protected in this phase.',
        `You MUST NOT edit §${F}/results.json§, §${F}/perf.json§, or anything under §${F}/reference/§, §${F}/cases/§ or §${F}/proof/§.`,
        'You MUST NOT commit, push or merge.',
      ],
      stop: [
        'A formatter or a lint rule of the repository rejects the candidate’s text as it was timed. Tell the user: the text must be changed in the §reduce§ phase and timed again.',
        NOT_JUDGED,
      ],
      done: [
        'The target is byte for byte the candidate that won, and the candidate file is gone.',
        `lilcaddie ran the verify command on the target: it exited 0 on at least ${MIN_CASES} distinct inputs.`,
        'The test command passes, run by lilcaddie.',
      ],
      handoff:
        'The last phase writes down what was learned and asks a person to approve.',
    },
  },
  {
    id: 'ship',
    description: `${use('ship phase')}: writing down what a faster algorithm taught, and showing a person the measurement for them to approve.`,
    loop: {
      ...shipLoop(null, FLOW),
      instructions: `Write docs/${AREA}/<slug>/learnings.md with three sections: ${quoted(SECTIONS.learnings)}. Set \`summary\` to one sentence saying what the algorithm now does that it did not before. Show the person the measurement, pointing at report.md, then end your turn. Only a human approves.`,
      protect: WON,
      outputs: {
        summary: {
          description:
            'One sentence: what the algorithm now does that it did not before, and how much faster it measured.',
        },
      },
      gates: [
        custom('perf-kept'),
        g.doc('learnings', SECTIONS.learnings),
        {type: 'artifact', name: `${FLOW}-report`},
        {type: 'approval'},
      ],
      onFail: {retry: 1, then: {goto: 'port'}},
    },
    spec: {
      title: 'Ship',
      purpose:
        'Keep what this run found out, and put the result in front of a person. The rule that made this algorithm faster will apply to the next one; the candidate that lost is worth as much, because it says what not to try. Then a person decides.',
      read: [
        `Read §${F}/results.json§, §${F}/reduction.md§ and §${F}/worst-cases.md§.`,
      ],
      write: `Exactly one file: §${F}/learnings.md§. lilcaddie renders §report.md§ beside it from its own record.`,
      template: `
# <Algorithm> — learnings

## What worked
The reduction that won, and the measurement: the original's median, the candidate's, the win rate, and the original against itself.

## What failed
Each candidate that did not win or was wrong, with what was measured or the input that broke it. Each bug, and what caught it.

## Rules
- A rule in one sentence that holds for other algorithms, e.g. "When the output is many strings, build flat strings; ropes kept five times the heap."
`,
      steps: [
        `Write §${F}/learnings.md§. Give the numbers exactly as §results.json§ records them.`,
        'For each rule under "Rules" that would help a later run here, call §memory_write§ with it as one sentence.',
        'Call §output_set§ with key §summary§.',
        'Call §loop_advance§ once. It answers that a human must approve. That is the answer to expect here.',
        'Tell the person: what the algorithm does now; the medians and the win rate; how many candidates were timed before this one; and the files changed.',
        'Say plainly what was not shown: the time is for one workload on this machine, and memory was not measured.',
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal. After they have approved, call §loop_advance§ once more.',
      ],
      must: [
        'Give the measurement exactly as lilcaddie recorded it.',
        'Record the candidates that lost as well as the one that won.',
      ],
      mustNot: [
        'You MUST NOT change the target. It is approved as it was timed, and lilcaddie checks that it is the same.',
        `You MUST NOT edit §${F}/results.json§, or §report.md§: an edited report fails its gate.`,
        'You MUST NOT say the algorithm is faster in general. It measured faster on this workload.',
        'You MUST NOT commit, push or merge unless the person asks.',
      ],
      stop: ['You have shown the result. Stop and wait for the person.'],
      done: [
        'The target is still byte for byte the candidate that won.',
        `§${F}/learnings.md§ exists with the sections ${quoted(SECTIONS.learnings)}, none of them empty.`,
        'The §summary§ output is set, and the report is rendered and unedited.',
        'A human has approved this phase.',
      ],
      handoff: 'Nothing follows this phase.',
    },
  },
];

for (const phase of PHASES) {
  out(
    FLOW,
    `skills/${named(`${FLOW}-${phase.id}`)}/SKILL.md`,
    renderSkill(FLOW, phase.id, phase.description, phase.spec)
  );
}
out(
  FLOW,
  `loops/${FLOW}.json`,
  JSON.stringify(
    {
      $schema: '../schema/loop.schema.json',
      name: FLOW,
      description: `Make one algorithm faster, by measurement: write down its constraints, build a brute-force reference and check the code as it stands against it, prove a reduction and write it as a candidate beside the original, attack it with worst cases, then have lilcaddie time the two in paired trials with the original against itself as the control. The candidate replaces the original only as it was timed. Each run leaves its documents in docs/${AREA}/<slug>/.`,
      budget: {maxIterations: 40},
      phases: PHASES.map(phase => ({
        id: phase.id,
        title: phase.spec.title,
        skill: named(`${FLOW}-${phase.id}`),
        ...phase.loop,
      })),
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  'flow.json',
  JSON.stringify(
    {
      name: FLOW,
      description:
        'Make one algorithm faster by measurement: a brute-force reference checked against the original and then frozen, a proven reduction written as a candidate, worst cases, and paired timings run by lilcaddie with an A/A control. The candidate ships only as it was timed.',
      include: ['../shared'],
      variables: {
        test_command: VARIABLES.test_command,
        test_report: VARIABLES.test_report,
      },
      next: 'Start it with: lilcaddie start perf --goal "<the function to make faster>"  (or /lilcaddie-perf <the function> in your harness). lilcaddie times whole processes, so keep the machine quiet while the benchmark phase runs.',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.json`,
  JSON.stringify(
    {
      $schema: '../schema/artifact.schema.json',
      output: `docs/${AREA}/{{outputs.slug}}/report.md`,
      template: `${FLOW}-report.md`,
      description:
        'What a perf run did: the original verified, each candidate’s timing against it, and the one that won, rendered from the ledger.',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `artifacts/${FLOW}-report.md`,
  `
# {{outputs.slug}} — perf report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Summary:** {{outputs.summary}}

The timings are in the gate lines below, under "Benchmark": the original's
median, the original's again as the control, and the candidate's, with how
often each was the faster of a pair. The problem is in §problem.md§ beside
this report, the argument in §reduction.md§, the inputs built to break it in
§worst-cases.md§ and §cases/§, and what was learned in §learnings.md§.
${REPORT_TAIL}`
);
out(
  FLOW,
  `commands/${named(FLOW)}.md`,
  `\n---\ndescription: "Make one algorithm faster by measurement: reference, reduction, worst cases, paired timings, through lilcaddie"\n---\n${startCommand(
    FLOW,
    'the function or file to make faster'
  ).trim()}\n`
);
