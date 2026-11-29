// The security phase every code flow has, as a skill spec and a loop phase.
// In the text below, § stands for a backtick.
const P = require('./practices.cjs');
const F = 'docs/features/<slug>';

/** OWASP Top 10:2025, read from https://top10.owasp.org/2025/0x00_2025-Introduction on 2026-11-28. */
const OWASP_TOP_10 = [
  ['A01', 'Broken Access Control'],
  ['A02', 'Security Misconfiguration'],
  ['A03', 'Software Supply Chain Failures'],
  ['A04', 'Cryptographic Failures'],
  ['A05', 'Injection'],
  ['A06', 'Insecure Design'],
  ['A07', 'Authentication Failures'],
  ['A08', 'Software or Data Integrity Failures'],
  ['A09', 'Security Logging & Alerting Failures'],
  ['A10', 'Mishandling of Exceptional Conditions'],
];
const OWASP_IDS = OWASP_TOP_10.map(([id]) => id);
const OWASP_ROWS = OWASP_TOP_10.map(
  ([id, name]) => `| ${id} ${name} | | | |`
).join('\n');

const SECURITY_VARIABLES = {
  sast_command: {
    description:
      'Static analysis for security bugs in the code. Exit 0 means nothing found. Empty means it is not run.',
    default: 'semgrep scan --config p/default --error --metrics=off .',
  },
  sca_command: {
    description:
      'Known-vulnerable dependencies, leaked secrets and insecure configuration. Exit 0 means nothing found. Empty means it is not run.',
    default:
      'trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .',
  },
  secrets_command: {
    description:
      'Secrets committed to the repository. Exit 0 means none found. Empty means it is not run.',
    default: 'gitleaks dir .',
  },
};

const TOOLS = [
  {name: 'semgrep', command: '__SAST_COMMAND__'},
  {name: 'trivy', command: '__SCA_COMMAND__'},
  {name: 'gitleaks', command: '__SECRETS_COMMAND__'},
];

const securitySpec = {
  description:
    'Use when a looprig feature run is in its security phase: checking the change against the OWASP Top 10 and running the security scanners before it is verified.',
  spec: {
    title: 'Security review',
    purpose:
      'Check the change for security problems before it goes further: think through how it could be attacked, walk it through each of the OWASP Top 10:2025 categories, and run the security scanners the project has set. This phase reviews THIS change, not the whole codebase.',
    read: [
      `Read §${F}/spec.md§, §${F}/plan.md§ and §${F}/review.md§.`,
      "Get the full diff of this feature's changes. Read every line of it.",
    ],
    write: `Exactly one file: §${F}/security.md§. And one output: §security_verdict§. And at least one evidence record of kind §security-scan§.`,
    template: `
# <Feature name> — security review

## Threat model
What an attacker could want from the code this change touches, how they would reach it (every input, route, file, message it reads), and which trust boundaries it crosses: user to server, service to service, server to database.

## OWASP Top 10
| Category | Applies? | What I checked | Result |
| -------- | -------- | -------------- | ------ |
${OWASP_ROWS}

## Scans
| Tool | Command | Exit code | Findings |
| ---- | ------- | --------- | -------- |
| semgrep | §semgrep scan --config p/default --error --metrics=off .§ | 0 | none |

## Findings
| ID | Severity | OWASP | CWE | Where | Problem | Resolution |
| -- | -------- | ----- | --- | ----- | ------- | ---------- |

## Verdict
pass or fail, and the reason in one sentence.
`,
    steps: [
      'Write the "Threat model": list every input the change reads, who controls it, and what an attacker would gain by controlling it.',
      'Fill in one row of "OWASP Top 10" for EACH of A01 to A10. "Applies?" is yes or no. If yes, say exactly what you checked in the diff and what you found. If no, say why the category cannot arise in this change.',
      'Check at least these, wherever the change touches them: every route or action checks who is asking and whether they may act on that one record, before the data is touched (A01); no secret, key or password is in the code or the logs, and every new setting is off, denied or private until someone turns it on (A02, A04); every input that reaches a query, a shell, a file path, a template or HTML is parameterised or encoded (A05); anything a caller can repeat or enlarge has a limit: sign-in attempts, requests in a period, the size of a body or an upload (A06, A07); every new dependency exists on its registry under that exact name, is the project its repository says it is, and is pinned to one exact version in the lock file (A03, A08); failures are logged without leaking data, and every error path refuses, undoes what was half-written and releases what it opened (A09, A10).',
      'Run each scanner the loop file sets, from the repository root, and read its full output. The gate runs them again itself.',
      'For each scanner finding: if it is real, fix it now if it is in this change, or record it under "Findings". If it is a false positive, record why under "Findings" with resolution "false positive", and suppress it ONLY in the way the tool documents, on that one line, with the reason beside it.',
      'Record every problem under "Findings" with an id §SEC-1§, §SEC-2§, …, a severity (§Critical§, §High§, §Medium§, §Low§), its OWASP category, its CWE number if you know it, the file and line, and what was done. Write "No findings" under the table if there are none.',
      'Call §evidence_add§ with kind §security-scan§, a summary with each tool and its result, and the real output in §data§.',
      'Call §output_set§ with key §security_verdict§: §pass§ if no §Critical§ or §High§ finding is open and every scanner set in the loop file exits 0; otherwise §fail§.',
      'Call §loop_advance§.',
    ],
    must: [
      'Write one row for every OWASP Top 10 category, A01 to A10, by its id.',
      'Look for problems this change INTRODUCES and problems it makes reachable.',
      'Report a scanner you could not run as not run, with the reason.',
      'Treat every value from outside the process as hostile: request data, files, environment, messages, the database.',
      ...P.TRUTH_MUST,
    ],
    mustNot: [
      'You MUST NOT write "N/A" or "no" for a category without one sentence saying why it cannot arise.',
      'You MUST NOT suppress a scanner finding without recording it under "Findings" with the reason.',
      'You MUST NOT turn a scanner off, raise its severity threshold, or change its command. The command belongs to the loop file, which a person owns.',
      'You MUST NOT install a scanner. If one is missing, STOP.',
      'You MUST NOT put a secret, a token or a real credential into §security.md§ or into evidence. Name where it is; do not copy it.',
      'You MUST NOT set §pass§ while a §Critical§ or §High§ finding is open.',
    ],
    stop: [
      'A scanner the loop file sets is not installed. Tell the user its name and that the project needs it installed, or that a person must clear its command in §.looprig/loops/§ to do without it.',
      'You find a secret, a key or a credential in the repository. Tell the user where it is at once: it must be revoked, not only deleted.',
      'A finding is real but outside this change. Record it, and tell the user it needs its own run.',
    ],
    done: [
      `§${F}/security.md§ exists, with the sections "Threat model", "OWASP Top 10", "Scans", "Findings", "Verdict", none empty.`,
      'It names every OWASP Top 10 category from §A01§ to §A10§.',
      'Every scanner the loop file sets exits with code 0. A tool that is not installed fails this check.',
      'The §security_verdict§ output is §pass§. With §fail§, this phase does not pass: after it fails twice, the run returns to the §implement§ phase, which is the intended outcome.',
      'At least one evidence record of kind §security-scan§ was added in this phase.',
    ],
    handoff:
      'On §pass§, verification begins, and the final audit reads §security.md§. On §fail§, the §implement§ phase reads its Findings and fixes every Critical and High one.',
  },
};

/** The phase, as the loop file has it. `back` is where a failure returns. */
function securityLoop(g, back) {
  return {
    instructions:
      'Review this change for security: a short threat model, one row for each OWASP Top 10:2025 category (A01 to A10), and the security scanners the loop file sets. Write security.md and record the scan output as evidence of kind `security-scan`. Set `security_verdict` to `pass` only if no Critical or High finding is open; `fail` sends the work back.',
    outputs: {
      security_verdict: {
        enum: ['pass', 'fail'],
        description:
          'pass only if no Critical or High finding is open and the scanners pass.',
      },
    },
    gates: [
      g.doc(
        'security',
        ['Threat model', 'OWASP Top 10', 'Scans', 'Findings', 'Verdict'],
        {mentions: OWASP_IDS}
      ),
      g.security({tools: TOOLS, mode: 'clean'}),
      g.equals('security_verdict', 'pass'),
      {type: 'evidence', kind: 'security-scan'},
    ],
    onFail: {retry: 1, then: {goto: back}},
  };
}

module.exports = {
  securitySpec,
  securityLoop,
  SECURITY_VARIABLES,
  OWASP_TOP_10,
  OWASP_IDS,
  OWASP_ROWS,
  TOOLS,
};
