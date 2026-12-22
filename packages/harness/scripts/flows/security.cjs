const P = require('./practices.cjs');
const {
  emit,
  gatesFor,
  standardsGate,
  startCommand,
  adapt,
  REVIEWED_REPORT_TAIL,
  VARIABLES: SHARED_VARIABLES,
} = require('./lib.cjs');
const {SPECS, SINGLE_STAGE_REVIEW} = require('./feature-specs.cjs');
const {
  SECURITY_VARIABLES,
  OWASP_IDS,
  OWASP_ROWS,
  TOOLS,
} = require('./security-phase.cjs');

const AREA = 'security';
const F = `docs/${AREA}/<slug>`;
const g = gatesFor(AREA);
const fresh = (description, spec) => ({description, spec});
const use = phase => `Use when a lilcaddie security run is in its ${phase}`;
const ifFindings = gate => ({
  ...gate,
  options: {...gate.options, onlyIf: {key: 'has_findings', equals: true}},
});
const NOTHING_TO_FIX =
  'If the §has_findings§ output is §false§, there is nothing to fix: call §loop_advance§ at once. The gates of this phase do not apply, and say so.';

const VARIABLES = {
  test_command: {
    description:
      "The command that runs the project's tests. Exit 0 means they pass.",
    default: 'npm test',
  },
  test_report: SHARED_VARIABLES.test_report,
  ...SECURITY_VARIABLES,
  deps_command: {
    description:
      'Optional second dependency scanner, e.g. "osv-scanner scan source -r ." Exit 0 means nothing found. Empty means it is not run.',
    default: '',
  },
  dast_command: {
    description:
      'Optional dynamic scan of a RUNNING copy of the application, e.g. "docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:3000". Empty means it is not run.',
    default: '',
  },
};
const ALL_TOOLS = [
  ...TOOLS,
  {name: 'osv-scanner', command: '__DEPS_COMMAND__'},
  {name: 'zap', command: '__DAST_COMMAND__'},
];

const REPOINT = [
  [' and the "Risks" table in §docs/features/<slug>/impact.md§', ''],
  [
    '- spec.md against investigation.md: every criterion has a place in the code. No conflicts.',
    '- findings.md against owasp.md: every finding names the code it is in. No conflicts.',
  ],
  [
    '- spec.md against impact.md: every risk is covered by a criterion or by a task below. No conflicts.',
    '- findings.md against threat-model.md: every threat that became a finding has a task below. No conflicts.',
  ],
  [
    '- research.md against investigation.md: the recommended option fits the conventions found. No conflicts.\n',
    '',
  ],
  [
    'For each risk in §impact.md§, confirm a task addresses it. If none does, add one.',
    'For each threat in §threat-model.md§ that became a finding, confirm a task addresses it. If none does, add one.',
  ],
  ['as the investigation describes it', 'as §owasp.md§ describes it'],
  [
    'Follow the conventions recorded in §investigation.md§.',
    'Follow the conventions of the code around each fix.',
  ],
  ['§implement§ phase', '§fix§ phase'],
  ['lilcaddie feature run', 'lilcaddie security run'],
  ['<Feature name>', '<Assessment name>'],
  ['docs/features/<slug>', F],
  ['AC-', 'SEC-'],
  ['acceptance criteria', 'findings'],
  ['acceptance criterion', 'finding'],
  ['criteria', 'findings'],
  ['criterion', 'finding'],
  ['spec.md', 'findings.md'],
  ['The spec', 'The findings'],
  ['the spec', 'the findings'],
  ['Build the feature', 'Fix the findings'],
  ['what was built', 'what was fixed'],
  ['extra features', 'unrelated changes'],
  ["this feature's changes", 'these fixes'],
  ["The feature's code", 'The fixes'],
  ['The feature', 'The fix'],
  ['the feature', 'the fix'],
  ['architecture.md and the tests', 'findings.md and the tests'],
  [` and §${F}/architecture.md§`, ''],
  [`, §${F}/architecture.md§`, ''],
  ['that the architecture did not record', 'that the plan did not record'],
  ['The architecture phase reads the plan. ', ''],
  [', §architecture.md§', ''],
  ['§architecture.md§, ', ''],
  [
    'in the way the architecture describes',
    'in the way each finding\'s "Fix" says',
  ],
  ['follows the architecture and', 'fixes the finding at its cause and'],
  ['feature', 'security'],
];
const repoint = spec => adapt(spec, REPOINT);

emit({
  flow: 'security',
  area: AREA,
  description:
    'Assess the security of a codebase, or a part of it, by OWASP standards: scope and ASVS level, threat model, automated scans (Semgrep, Trivy, Gitleaks, optionally OSV-Scanner and ZAP), a manual OWASP Top 10 review, triage, remediation behind failing regression tests, a clean re-scan, review, audit and sign-off.',
  loopDescription:
    'A security assessment from scope to sign-off, following the OWASP Top 10:2025 and ASVS 5.0. Documents and scan reports live in docs/security/<slug>/.',
  next: 'Start it with: lilcaddie start security --goal "<what to assess>"  (or /lilcaddie-security <what to assess> in your harness). It needs semgrep, trivy and gitleaks installed, or their commands cleared in .lilcaddie/loops/security.json.',
  variables: VARIABLES,
  replacements: [['§implement§ phase', '§fix§ phase']],
  report: `
# {{outputs.slug}} — security assessment

**Target:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}} · **ASVS level:** {{outputs.asvs_level}}

**Findings to fix:** {{outputs.has_findings}} · **Summary:** {{outputs.summary}}

| Verdict     |                              |
| ----------- | ---------------------------- |
| Code review | {{outputs.review_verdict}} |
| Final audit | {{outputs.audit_verdict}}  |
${REVIEWED_REPORT_TAIL}`,
  commands: [
    [
      'security',
      'Start a security assessment by OWASP standards, through lilcaddie',
      startCommand('security', 'what to assess'),
    ],
  ],
  phases: [
    {
      id: 'scope',
      spec: fresh(
        `${use('scope phase')}: deciding what is assessed, what it protects, where its trust boundaries are, and which ASVS level it is held to.`,
        {
          title: 'Scope',
          purpose:
            'Decide exactly what is being assessed, what it protects and how much assurance it needs. An assessment without a scope finds what is easy to find, not what matters.',
          read: [
            'Read the goal that §loop_status§ shows.',
            "Read the repository's top-level README and the list of its top-level folders.",
          ],
          write: `Exactly one file: §${F}/scope.md§. And three outputs: §slug§, §asvs_level§, §has_ui§.`,
          template: `
# <Assessment name> — scope

## Target
The code assessed: the folders, services, entry points. And the version or commit.

## Assets
What an attacker would want: user data, credentials, money, availability, the ability to act as someone else.

## Trust boundaries
Where data crosses from less trusted to more trusted: the browser to the server, one service to another, the server to the database, a webhook from a third party.

## ASVS level
L1, L2 or L3, and why. L1 is the minimum for any application; L2 is what most applications should reach; L3 is for applications whose compromise would cause serious harm.

## Out of scope
What is not assessed, and why: third-party services, infrastructure, the build system.

## Capabilities
- handles-passwords
- has-sessions
- serves-http
`,
          steps: [
            'Choose a slug: two to four words, lower case, hyphens, starting with a letter. Example: §api-auth-review§.',
            'Call §output_set§ with key §slug§ and that value. Do this BEFORE writing any file.',
            'Write "Target" with exact folder paths and the current commit (§git rev-parse HEAD§).',
            'Write "Assets" and "Trust boundaries".',
            'Choose the ASVS level from the assets: L3 if a compromise would cause serious harm to people (health, money, safety, identity); L2 for anything that holds personal data or accounts; L1 otherwise. Write it and the reason.',
            'Call §output_set§ with key §asvs_level§ and exactly one of §L1§, §L2§, §L3§.',
            P.CAPABILITIES_STEP,
            'Call §output_set§ with key §has_ui§: the boolean §true§ if the target has a user interface, otherwise §false§.',
            'Call §loop_advance§.',
          ],
          must: [
            'Name every entry point an attacker could reach: routes, forms, uploads, queues, scheduled jobs, command-line arguments.',
            'Choose the level from the assets, not from how much work it is.',
          ],
          mustNot: [
            'You MUST NOT assess anything the user has not authorised. Only code in this repository, and only running systems the user names as theirs.',
            'You MUST NOT run any scanner in this phase.',
            'You MUST NOT change any code in this phase.',
          ],
          stop: [
            'The target includes a running system, and the user has not confirmed it is theirs to test.',
            'It is unclear what data the target holds.',
          ],
          done: [
            'The §slug§ output is set and matches §^[a-z][a-z0-9-]*$§.',
            `§${F}/scope.md§ exists, with the sections "Target", "Assets", "Trust boundaries", "ASVS level", "Out of scope", none empty.`,
            P.CAPABILITIES_DONE,
            P.OBLIGATIONS_FIXED_DONE,
            'The §asvs_level§ and §has_ui§ outputs are set.',
          ],
          handoff:
            'The threat model works from these assets and trust boundaries.',
        }
      ),
      loop: {
        instructions:
          'Write scope.md: what is assessed (folders and commit), the assets it protects, its trust boundaries, the ASVS level it is held to and why, what is out of scope, and under "Capabilities" a tag for each thing the target does that published rules cover, or `- none`. Set `slug` first, then `asvs_level` and `has_ui`. Assess only what the user has authorised.',
        outputs: {
          slug: {
            pattern: '^[a-z][a-z0-9-]*$',
            description:
              "Short name for the assessment. It names the run's folder.",
          },
          asvs_level: {
            enum: ['L1', 'L2', 'L3'],
            description: 'The OWASP ASVS 5.0 level the target is held to.',
          },
          has_ui: {
            type: 'boolean',
            description: 'True if the target has a user interface.',
          },
        },
        gates: [
          g.doc('scope', [
            'Target',
            'Assets',
            'Trust boundaries',
            'ASVS level',
            'Out of scope',
          ]),
          standardsGate(AREA, 'resolve', {doc: 'scope'}),
        ],
      },
    },
    {
      id: 'threat-model',
      spec: fresh(
        `${use('threat-model phase')}: listing how each trust boundary could be attacked, by STRIDE, before looking for vulnerabilities.`,
        {
          title: 'Threat model',
          purpose:
            'Work out how the target could be attacked before looking for bugs, so the review looks where the danger is. Every threat listed here must be answered by the end of the run.',
          read: [
            `Read §${F}/scope.md§.`,
            'Read the code at each entry point the scope names, enough to follow one request through it.',
          ],
          write: `Exactly one file: §${F}/threat-model.md§.`,
          template: `
# <Assessment name> — threat model

## Data flow
1. The browser sends a sign-in form to §POST /login§.
2. …

## Threats
| ID | Boundary | STRIDE | Threat | Existing control |
| -- | -------- | ------ | ------ | ---------------- |
| TM-1 | browser → server | Spoofing | A stolen session cookie is replayed | Cookie is §HttpOnly§; not §Secure§ |
| TM-2 | server → database | Tampering | An order id from the URL reaches SQL | Parameterised query |

## Abuse cases
How a legitimate user could misuse the system: changing an id in a URL, repeating a request, uploading a hostile file.
`,
          steps: [
            'Write "Data flow" as numbered steps following data across each trust boundary in the scope.',
            'For EACH trust boundary, consider each STRIDE threat: Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege.',
            'Write one row per real threat, numbered §TM-1§, §TM-2§, … with the control that exists today, read from the code. Write "none" where there is none.',
            'Write "Abuse cases".',
            'Call §loop_advance§.',
          ],
          must: [
            'Read each "existing control" from the code. Name the file.',
            'Cover every trust boundary in the scope.',
          ],
          mustNot: [
            'You MUST NOT judge a threat "unlikely" and leave it out. List it; triage happens later.',
            'You MUST NOT test or exploit anything in this phase.',
            'You MUST NOT change any code in this phase.',
          ],
          stop: [
            'You cannot follow a request through a boundary in the scope.',
          ],
          done: [
            `§${F}/threat-model.md§ exists, with the sections "Data flow", "Threats", "Abuse cases", none empty.`,
            'It contains at least one id of the form §TM-<number>§.',
          ],
          handoff:
            'The findings phase must answer every §TM-§ id, as a finding or as mitigated with evidence. A gate checks it.',
        }
      ),
      loop: {
        instructions:
          'Write threat-model.md: the data flow across each trust boundary in the scope, the threats at each boundary by STRIDE as numbered items (TM-1, ...) with the control that exists today, and the abuse cases.',
        gates: [
          g.doc('threat-model', ['Data flow', 'Threats', 'Abuse cases'], {
            ids: 'TM',
          }),
        ],
      },
    },
    {
      id: 'scan',
      spec: fresh(
        `${use('scan phase')}: running the security scanners the loop file sets, saving their reports, and recording what they found.`,
        {
          title: 'Automated scans',
          purpose:
            'Run the security scanners: static analysis of the code (Semgrep), known-vulnerable dependencies, secrets and insecure configuration (Trivy), secrets in the repository (Gitleaks), and optionally a second dependency scanner (OSV-Scanner) and a dynamic scan of a running copy (ZAP). Scanners find the common mistakes quickly, so the manual review can look for what they cannot.',
          read: [
            `Read §${F}/scope.md§.`,
            'Read the scanner commands in §.lilcaddie/loops/security.json§ (the §security-scan§ gate of this phase).',
          ],
          write: `Scanner reports in §${F}/scans/§, and exactly one document: §${F}/scans.md§. And at least one evidence record of kind §security-scan§.`,
          template: `
# <Assessment name> — scans

## Tools
| Tool | Version | Command | Exit code |
| ---- | ------- | ------- | --------- |
| semgrep | 1.x | §semgrep scan --config p/default --error --metrics=off .§ | 1 |

## Results
| Tool | Findings | High or critical | Report |
| ---- | -------- | ---------------- | ------ |
| semgrep | 7 | 2 | §scans/semgrep.json§ |

## Not run
Each tool the loop file leaves empty, or that could not run, and why.
`,
          steps: [
            'Confirm each scanner the loop file sets is installed: run it with §--version§. If one is not, STOP (section 6).',
            `Run each scanner over the target with machine-readable output saved into §${F}/scans/§: for example §semgrep scan --config p/default --metrics=off --json --output ${F}/scans/semgrep.json <target>§, §trivy fs --scanners vuln,secret,misconfig --format json --output ${F}/scans/trivy.json <target>§, §gitleaks dir --report-format json --report-path ${F}/scans/gitleaks.json <target>§.`,
            'If the loop file sets a dynamic scan, run it ONLY against the running system the scope names, and save its report the same way.',
            `Where the project uses rule packs (§.lilcaddie/standards/profile.json§ is there): run §lilcaddie standards check§, save what it prints as §${F}/scans/standards.txt§, and add a row for it to "Results". The gate of the re-scan phase runs the same checks, and there each one has to pass.`,
            'Read each report. Count the findings, and the ones rated high or critical.',
            'Write §scans.md§ with the three headings above.',
            "Call §evidence_add§ with kind §security-scan§, a summary with each tool's counts, and the tools' summary output in §data§.",
            'Call §loop_advance§. The gate runs each scanner itself and requires that it RAN; findings do not fail this phase.',
          ],
          must: [
            "Record each tool's version.",
            'Keep every report file: the findings phase and the audit read them.',
            'Scan only the target in the scope.',
          ],
          mustNot: [
            'You MUST NOT install a scanner. If one is missing, STOP.',
            'You MUST NOT change a scanner command in the loop file, or add flags that hide findings.',
            "You MUST NOT run a dynamic scan against a system the scope does not name as the user's.",
            'You MUST NOT copy a secret that a scanner found into any document or evidence. Record the file, the line and the kind of secret only.',
            'You MUST NOT fix anything in this phase.',
          ],
          stop: [
            'A scanner the loop file sets is not installed. Name it, and ask the user to install it, or to clear its command in §.lilcaddie/loops/security.json§ to do without it.',
            'A scanner finds a live secret. Tell the user at once: it must be revoked, not only deleted.',
          ],
          done: [
            `§${F}/scans.md§ exists, with the sections "Tools", "Results", "Not run", none empty.`,
            'Every scanner the loop file sets runs and exits with code 0 or 1. A tool that is not installed fails this check.',
            'At least one evidence record of kind §security-scan§ was added in this phase.',
          ],
          handoff:
            'The manual review looks for what scanners miss. The findings phase triages everything the scanners reported.',
        }
      ),
      loop: {
        instructions:
          'Run every security scanner the loop file sets over the target, save each report into docs/security/<slug>/scans/, and write scans.md with each tool, version, command, exit code and counts. Record the results as evidence of kind `security-scan`. Findings are expected here: the gate checks that each scanner ran.',
        gates: [
          g.doc('scans', ['Tools', 'Results', 'Not run']),
          g.security({tools: ALL_TOOLS, mode: 'ran'}),
          {type: 'evidence', kind: 'security-scan'},
        ],
      },
    },
    {
      id: 'review',
      spec: fresh(
        `${use('manual review phase')}: reviewing the code by hand against each OWASP Top 10:2025 category and the ASVS 5.0 chapters for the chosen level.`,
        {
          title: 'Manual OWASP review',
          purpose:
            'Review the code by hand against every OWASP Top 10:2025 category, and against the ASVS 5.0 requirements for the chosen level. Scanners cannot see broken access control, flawed business logic or a missing check; a reviewer can.',
          read: [
            `Read §${F}/scope.md§, §${F}/threat-model.md§ and §${F}/scans.md§.`,
            'Open the OWASP ASVS 5.0 at https://github.com/OWASP/ASVS for the requirements of the chosen level.',
          ],
          write: `Exactly one file: §${F}/owasp.md§.`,
          template: `
# <Assessment name> — OWASP review

## Method
What was read, in what order, and the ASVS level checked against.

## Top 10 review
| Category | What I checked, and where | Result |
| -------- | ------------------------- | ------ |
${OWASP_ROWS.split('\n')
  .map(row => row.replace(/\| \| \| \|$/, '| | |'))
  .join('\n')}

## ASVS checks
For each ASVS 5.0 chapter that applies (V1 Encoding and Sanitization, V2 Validation and Business Logic, V3 Web Frontend Security, V4 API and Web Service, V5 File Handling, V6 Authentication, V7 Session Management, V8 Authorization, V9 Self-contained Tokens, V10 OAuth and OIDC, V11 Cryptography, V12 Secure Communication, V13 Configuration, V14 Data Protection, V15 Secure Coding and Architecture, V16 Security Logging and Error Handling, V17 WebRTC): the requirements of the chosen level you checked, and the result.

## Notes for triage
Each problem found, with the file and line, for the findings phase.
`,
          steps: [
            'For EACH of A01 to A10, read the code that the category concerns, at every entry point in the scope, and fill in its row: what you read (files and lines) and what you found.',
            "A01: for every route or action, find where it checks who is asking and whether they may. Try changing an id in the request in your head: would another user's record come back?",
            'A02: read the configuration: debug flags, default credentials, permissive CORS, missing security headers, verbose errors.',
            'A03 and A08: read the dependency list and the lockfile, how dependencies are fetched, and whether builds and updates are verified.',
            'A04: find every use of encryption, hashing and randomness. Passwords must be hashed with a slow, salted algorithm; secrets must not be in the code.',
            'A05: find every place input reaches a query, a shell, a file path, a template, HTML or a deserialiser.',
            'A06: compare the design with the threat model: is there a control for each threat?',
            'A07: read sign-in, sign-up, password reset and session handling.',
            'A09: confirm security events are logged, and that logs do not contain secrets or personal data.',
            'A10: find every catch, error handler and default branch. Each must fail closed and reveal nothing.',
            'Under "ASVS checks", go through each chapter that applies at the chosen level, and record each requirement checked and its result.',
            'Write "Notes for triage".',
            'Call §loop_advance§.',
          ],
          must: [
            'Name the file and line for every result.',
            'Write a result for all ten categories.',
            'Check the controls the threat model says exist actually work.',
          ],
          mustNot: [
            'You MUST NOT write "N/A" for a category without one sentence saying why it cannot arise in this target.',
            'You MUST NOT rely on a scanner for A01, A04 or A06. They need reading.',
            'You MUST NOT exploit anything against a running system.',
            'You MUST NOT fix anything in this phase.',
            'You MUST NOT copy a secret into this document.',
          ],
          stop: [
            'You find a vulnerability that is being exploited, or a live secret. Tell the user at once.',
          ],
          done: [
            `§${F}/owasp.md§ exists, with the sections "Method", "Top 10 review", "ASVS checks", "Notes for triage", none empty.`,
            'It names every OWASP Top 10 category from §A01§ to §A10§.',
          ],
          handoff:
            'The findings phase merges these notes with the scan results into one triaged list.',
        }
      ),
      loop: {
        instructions:
          'Review the code by hand against every OWASP Top 10:2025 category (A01 to A10) and the ASVS 5.0 requirements for the chosen level, naming the file and line for each result. Write owasp.md. Scanners cannot find broken access control or missing checks: read for them.',
        gates: [
          g.doc(
            'owasp',
            ['Method', 'Top 10 review', 'ASVS checks', 'Notes for triage'],
            {mentions: OWASP_IDS}
          ),
        ],
      },
    },
    {
      id: 'findings',
      spec: fresh(
        `${use('findings phase')}: merging scan results and review notes into one triaged list of findings, and answering every threat.`,
        {
          title: 'Findings',
          purpose:
            'Turn the scan reports and the review notes into one list of real, triaged findings, each with a severity and a fix, and answer every threat in the threat model.',
          read: [
            `Read §${F}/threat-model.md§, §${F}/scans.md§, every report in §${F}/scans/§, and §${F}/owasp.md§.`,
          ],
          write: `Exactly one file: §${F}/findings.md§. And one output: §has_findings§.`,
          template: `
# <Assessment name> — findings

## Summary
How many findings, by severity, and the single most serious one.

## Findings
- **SEC-1** High · A01 Broken Access Control · CWE-639 · §src/api/orders.ts:42§
  §GET /orders/:id§ returns any user's order: it never compares the order's owner with the caller.
  Source: manual review. Fix: load the order with the caller's id as a condition. Threats: TM-3.

## Threats
| Threat | Answered by |
| ------ | ----------- |
| TM-1 | SEC-4 |
| TM-2 | Mitigated: parameterised query in §src/db/orders.ts:18§ |

## False positives
Each scanner finding that is not real: the tool, the rule, the file and line, and why.

## Accepted risks
Each finding the user has decided not to fix, with who decided and why. "None" unless the user said so.
`,
          steps: [
            'Take every high or critical scanner finding, and every note from §owasp.md§. Decide for each: real, or false positive.',
            'Do the same with every rule that does not pass in §scans/standards.txt§, where there is one. One that fails is a finding of at least §Medium§, with the id of the rule in its text. One that could not be judged needs what its line names: STOP and tell the user. A rule the user does not want fixed is an accepted risk, and only they can set it aside, with §lilcaddie standards not-applicable <rule> --run <run id> --reason "<why>"§ in their own terminal.',
            'Confirm each real one by reading the code. Number the real ones §SEC-1§, §SEC-2§, … in order of severity.',
            'For each, write: severity (§Critical§, §High§, §Medium§, §Low§), OWASP category, CWE, file and line, what is wrong, where it came from, how to fix it, and which §TM-§ threats it relates to.',
            "Rate severity by what an attacker gains and how easily: §Critical§ for remote takeover or mass data exposure with no sign-in; §High§ for one user reaching another's data or acting as them; §Medium§ for limited exposure or one that needs unusual access; §Low§ for hardening.",
            'Fill in "Threats": one row for EVERY §TM-§ id, answered by a finding or by the control that mitigates it, with its file and line.',
            'Write "False positives" and "Accepted risks". A risk is accepted only if the user said so.',
            'Call §output_set§ with key §has_findings§: the boolean §true§ if any §Critical§, §High§ or §Medium§ finding is to be fixed in this run, otherwise §false§.',
            'Call §loop_advance§.',
          ],
          must: [
            'Write each finding so a developer who has not seen this run could fix it.',
            'Answer every threat.',
            'Record every scanner finding you dismissed under "False positives".',
          ],
          mustNot: [
            'You MUST NOT lower a severity to make the list shorter.',
            "You MUST NOT accept a risk on the user's behalf.",
            'You MUST NOT copy a secret into this document.',
            'You MUST NOT fix anything in this phase.',
          ],
          stop: [
            'A finding is Critical. Tell the user now, before the run goes on.',
            'A fix would change behaviour users rely on. Ask whether to fix it here or in its own run.',
          ],
          done: [
            `§${F}/findings.md§ exists, with the sections "Summary", "Findings", "Threats", "False positives", "Accepted risks", none empty.`,
            'Every §TM-<number>§ id in §threat-model.md§ appears in §findings.md§.',
            'The §has_findings§ output is set to a boolean.',
            P.CITES_DONE('findings.md'),
          ],
          handoff:
            'If there are findings to fix, the plan turns each §SEC-§ id into tasks. If not, the run goes straight through to the re-scan and the audit.',
        }
      ),
      loop: {
        instructions:
          'Merge the scan reports and the review notes into findings.md: each real finding numbered SEC-1, ... with severity, OWASP category, CWE, file and line, and fix; every threat (TM id) answered; false positives and accepted risks listed. Set `has_findings` to true if any Critical, High or Medium finding is to be fixed in this run.',
        outputs: {
          has_findings: {
            type: 'boolean',
            description:
              'True if any Critical, High or Medium finding is to be fixed in this run.',
          },
        },
        gates: [
          g.doc('findings', [
            'Summary',
            'Findings',
            'Threats',
            'False positives',
            'Accepted risks',
          ]),
          g.trace('threat-model', 'TM', ['findings']),
          g.cites('findings'),
        ],
      },
    },
    {
      id: 'plan',
      spec: (() => {
        const base = repoint(SPECS.plan);
        return {
          description: `${use('remediation planning phase')}: breaking the fixes for the findings into atomic tasks grouped into work units that own separate files.`,
          spec: {
            ...base.spec,
            title: 'Remediation plan',
            purpose:
              'Plan the fix for every finding to be fixed in this run, as atomic tasks grouped into work units that each own their own files.',
            read: [
              `Read §${F}/findings.md§ and §${F}/owasp.md§, in full.`,
              P.OBLIGATIONS_READ,
            ],
            steps: [
              NOTHING_TO_FIX,
              'REVIEW. Check each §SEC-§ finding to be fixed has a "Fix" that removes the cause, not only the symptom. Write the result under "Review of inputs".',
              ...base.spec.steps.slice(2),
            ],
            mustNot: base.spec.mustNot.filter(
              rule => !rule.includes('§research.md§')
            ),
          },
        };
      })(),
      loop: {
        instructions:
          'If has_findings is false, advance: there is nothing to fix. Otherwise plan the fix for every Critical, High and Medium finding: tasks as checkbox lines `- [ ] T-1 [SEC-1] ...`, grouped into work units `### U-1 <name>` that each own their files, with no file in two units.',
        gates: [
          ifFindings(
            g.doc('plan', ['Review of inputs', 'Approach', 'Work units'], {
              ids: 'T',
            })
          ),
          ifFindings(g.units()),
          ifFindings({
            ...g.trace('findings', 'SEC', ['plan']),
            options: {
              ...g.trace('findings', 'SEC', ['plan']).options,
              allowNone: true,
            },
          }),
        ],
      },
    },
    {
      id: 'tests',
      spec: (() => {
        const base = repoint(SPECS.tests);
        return {
          description: `${use('regression-test phase')}: writing a failing test for each security finding before it is fixed.`,
          spec: {
            ...base.spec,
            title: 'Security regression tests',
            purpose:
              'Write a test for each finding that FAILS while the vulnerability is there and passes once it is fixed, so it can never quietly return.',
            steps: [
              NOTHING_TO_FIX,
              "For each §SEC-§ finding in the plan, write a test that performs the attack: the other user's id, the hostile input, the missing token. Assert that it is REFUSED or made harmless. Use three marked parts: §// Arrange§, §// Act§, §// Assert§.",
              'Write each at the lowest level that can show the attack: unit, then integration, then end to end.',
              "Run the project's test command.",
              'Confirm each new test FAILS, because the vulnerability is still there. Read each failure message.',
              'Call §evidence_add§ with kind §test-run§, a summary with the counts, and the real output in §data§.',
              'Write §tests.md§, listing every test under its level with the §SEC-§ ids it proves.',
              'Call §loop_advance§.',
            ],
            mustNot: [
              ...base.spec.mustNot,
              'You MUST NOT put a real secret, token or credential into a test. Use an obviously fake one.',
            ],
          },
        };
      })(),
      loop: {
        instructions:
          'If has_findings is false, advance. Otherwise write a test for each finding that performs the attack and asserts it is refused, list them in tests.md against the SEC ids, and run the suite: the new tests must FAIL while the vulnerabilities are there.',
        gates: [
          ifFindings(g.doc('tests', ['Unit', 'Integration', 'End to end'])),
          ifFindings({
            ...g.trace('findings', 'SEC', ['tests']),
            options: {
              ...g.trace('findings', 'SEC', ['tests']).options,
              allowNone: true,
            },
          }),
          ifFindings(g.tests('__TEST_COMMAND__', 'fail')),
        ],
      },
    },
    {
      id: 'fix',
      spec: (() => {
        const base = repoint(SPECS.implement);
        return {
          description: `${use('fix phase')}: fixing the planned findings one work unit at a time, against regression tests that must not be edited.`,
          spec: {
            ...base.spec,
            title: 'Fix',
            purpose:
              'Remove each vulnerability at its cause, one work unit at a time, until its regression test passes.',
            steps: [NOTHING_TO_FIX, ...base.spec.steps],
          },
        };
      })(),
      loop: {
        instructions:
          "If has_findings is false, advance. Otherwise fix the findings one work unit at a time, in the order plan.md gives; where your harness has subagents, give each unit to its own subagent, restricted to that unit's files. Tick each task only after checking it. Do not edit the tests. Set `summary` to one sentence saying what was fixed.",
        protect: [
          '**/*.test.*',
          '**/*.spec.*',
          'test/**',
          'tests/**',
          '**/__tests__/**',
        ],
        outputs: {
          summary: {
            required: false,
            description: 'One sentence: what was fixed.',
          },
        },
        gates: [ifFindings(g.units()), ifFindings(g.tasks())],
        onFail: {retry: 3, then: {goto: 'plan'}},
      },
    },
    {
      id: 'rescan',
      spec: fresh(
        `${use('re-scan phase')}: running the whole test suite and every scanner again, and requiring both to pass.`,
        {
          title: 'Re-scan',
          purpose:
            'Prove the fixes hold and nothing new was introduced: the whole test suite passes, and every scanner the loop file sets now exits clean.',
          read: [`Read §${F}/findings.md§ and §${F}/scans.md§.`],
          write: `Updated reports in §${F}/scans/§, and a section "After the fixes" added to §${F}/scans.md§. Evidence of kinds §test-run§ and §security-scan§.`,
          steps: [
            "Run the project's full test command. Read the whole output.",
            'Call §evidence_add§ with kind §test-run§, the counts, and the real output.',
            'Run every scanner again, saving reports into §scans/§ with the suffix §-after§ (for example §semgrep-after.json§).',
            'Add a section "## After the fixes" to §scans.md§: each tool, its exit code, and its findings now.',
            P.OBLIGATIONS_CHECK_STEP,
            'For a remaining finding that is a false positive: suppress it ONLY in the way the tool documents, on that one line, with the reason beside it, and record it under "False positives" in §findings.md§.',
            'For a remaining finding that is accepted by the user: record it under "Accepted risks" in §findings.md§ with who decided. The gate still needs every scanner to exit 0, so leave that one finding out in the way the tool documents, on that one line, with "risk accepted by <who>, <date>" beside it. Only the user accepts a risk; never do this on your own.',
            'Call §evidence_add§ with kind §security-scan§ and the real output.',
            'Call §loop_advance§. The gate runs the suite and every scanner itself; all must exit 0.',
          ],
          must: [
            'Run everything fresh, in this phase.',
            'Record every suppression with its reason.',
          ],
          mustNot: [
            'You MUST NOT change a scanner command, raise a threshold, or turn a rule off for the whole project.',
            'You MUST NOT suppress a finding that is real, unless the user accepted its risk and step 7 was followed.',
            'You MUST NOT edit a test.',
            'You MUST NOT fix code in this phase. A real finding sends the run back.',
          ],
          stop: [
            'A scanner now reports a new real finding. Record it in §findings.md§ and call §loop_advance§: the run goes back to fix it.',
            'A remaining finding can only be removed by accepting the risk. Ask the user.',
          ],
          done: [
            "The project's test command exits with code 0.",
            'Every scanner the loop file sets exits with code 0.',
            P.OBLIGATIONS_PASS_DONE,
            'Evidence of kinds §test-run§ and §security-scan§ was added in this phase.',
          ],
          handoff:
            'The code review reads the fixes; the audit reads the before and after scans.',
        }
      ),
      loop: {
        instructions:
          'Run the whole test suite and every security scanner again, fresh, saving the new reports beside the old ones. Both must pass: the tests exit 0 and every scanner exits 0. Record both as evidence. A remaining real finding sends the work back.',
        protect: [
          '**/*.test.*',
          '**/*.spec.*',
          'test/**',
          'tests/**',
          '**/__tests__/**',
        ],
        gates: [
          g.tests('__TEST_COMMAND__', 'pass'),
          g.security({tools: ALL_TOOLS, mode: 'clean'}),
          {type: 'evidence', kind: 'test-run'},
          {type: 'evidence', kind: 'security-scan'},
          standardsGate(AREA, 'enforce', {doc: 'scope'}),
        ],
        onFail: {retry: 2, then: {goto: 'fix'}},
      },
    },
    {
      id: 'code-review',
      spec: (() => {
        const base = repoint({...SPECS.review, spec: SINGLE_STAGE_REVIEW});
        return {
          description: `${use('code review phase')}: reviewing the security fixes as someone who did not write them.`,
          spec: {
            ...base.spec,
            title: 'Code review of the fixes',
            steps: [
              'If the §has_findings§ output is §false§ and no code changed, write §review.md§ with "No code changed" under "Scope", "No findings" under "Findings", and §approve§ under "Verdict". Then set §review_verdict§ to §approve§, record evidence of kind §review§ saying that no code changed, and call §loop_advance§.',
              ...base.spec.steps,
            ],
          },
        };
      })(),
      loop: {
        instructions:
          'Review the fixes as someone who did not write them: does each remove the cause, can it be bypassed, did it break anything? Write review.md with findings marked Critical, Important or Minor. Set `review_verdict` to `approve` only when no Critical or Important finding is open.',
        outputs: {
          review_verdict: {
            enum: ['approve', 'changes'],
            description: 'approve, or changes to send the work back.',
          },
        },
        gates: [
          g.doc('review', ['Scope', 'Findings', 'Verdict']),
          g.equals('review_verdict', 'approve'),
        ],
        onFail: {retry: 1, then: {goto: 'fix'}},
      },
    },
    {
      id: 'audit',
      spec: fresh(
        `${use('audit phase')}: checking the assessment is complete against the OWASP Top 10, the threat model and the findings, before sign-off.`,
        {
          title: 'Audit',
          purpose:
            'Check the assessment is complete and its conclusions are supported, before a person signs it off. In this phase you are an auditor, not an author.',
          read: [
            `Read every document in §${F}/§, in full: §scope.md§, §threat-model.md§, §scans.md§, §owasp.md§, §findings.md§, §plan.md§, §tests.md§, §review.md§.`,
          ],
          write: `Exactly one file: §${F}/audit.md§. And one output: §audit_verdict§.`,
          template: `
# <Assessment name> — audit

## Coverage
| Check | Result |
| ----- | ------ |
| Every OWASP Top 10 category, A01 to A10, has a result in owasp.md | yes |
| Every threat (TM) is answered in findings.md | yes |
| Every finding (SEC) to fix has a task, a test and a fix | yes |
| Every scanner exits 0 after the fixes | yes |

## Residual risk
What is still exposed: accepted risks, findings left for later runs, anything not assessed. With who accepted each.

## Verdict
pass or fail, and the reason in one sentence.
`,
          steps: [
            'Fill in "Coverage". Write "no" where a check fails, with what is missing.',
            'Check every §SEC-§ finding marked fixed: its test exists in §tests.md§ and passes.',
            'Name each OWASP Top 10 category, §A01§ to §A10§, in "Coverage" or "Residual risk" with its outcome.',
            'Write "Residual risk".',
            'Call §output_set§ with key §audit_verdict§: §pass§ if every coverage check is "yes", otherwise §fail§.',
            'Call §loop_advance§.',
          ],
          must: [
            'Point to the evidence for every "yes".',
            'State the residual risk plainly.',
          ],
          mustNot: [
            'You MUST NOT edit any other document. They are protected in this phase.',
            'You MUST NOT fix anything here.',
            'You MUST NOT write "yes" where evidence is missing.',
            'You MUST NOT set §pass§ to finish the run.',
          ],
          stop: [
            'A coverage check is "no". Set §fail§, call §loop_advance§, and tell the user which.',
          ],
          done: [
            `§${F}/audit.md§ exists, with the sections "Coverage", "Residual risk", "Verdict", none empty.`,
            'It names every OWASP Top 10 category from §A01§ to §A10§.',
            'Every §SEC-<number>§ id in §findings.md§ appears in §audit.md§, if there are any.',
            'No other document in the folder changed since the phase began.',
            'The §audit_verdict§ output is §pass§.',
          ],
          handoff:
            'lilcaddie renders §report.md§. The person signing off reads it with §findings.md§ and §audit.md§.',
        }
      ),
      loop: {
        instructions:
          'Read-only: change no other document. Check the assessment is complete: every OWASP Top 10 category reviewed, every threat answered, every finding to fix tested and fixed, every scanner clean. Write audit.md with the residual risk, and set `audit_verdict`.',
        protect: [
          'docs/security/*/scope.md',
          'docs/security/*/threat-model.md',
          'docs/security/*/owasp.md',
          'docs/security/*/findings.md',
        ],
        artifacts: ['security-report'],
        outputs: {
          audit_verdict: {
            enum: ['pass', 'fail'],
            description:
              'pass only if the assessment is complete and supported.',
          },
        },
        gates: [
          g.doc('audit', ['Coverage', 'Residual risk', 'Verdict'], {
            mentions: OWASP_IDS,
          }),
          {
            ...g.trace('findings', 'SEC', ['audit']),
            options: {
              ...g.trace('findings', 'SEC', ['audit']).options,
              allowNone: true,
            },
          },
          g.equals('audit_verdict', 'pass'),
        ],
        onFail: {retry: 1, then: 'escalate'},
      },
    },
    {
      id: 'sign-off',
      spec: fresh(
        `${use('sign-off phase')}: handing a finished, audited security assessment to a human to sign off.`,
        {
          title: 'Sign-off',
          purpose:
            "The assessment is finished and audited. Accepting the residual risk is a human's decision, not yours.",
          read: [
            `Read §${F}/findings.md§, §${F}/audit.md§ and §${F}/report.md§.`,
          ],
          write: 'Nothing. You write no file in this phase.',
          steps: [
            'Call §loop_advance§ exactly once. It will answer that the run is escalated and needs human approval. That is the expected answer.',
            'Tell the user, in this order: (a) what was assessed; (b) the counts of findings by severity, and what was fixed; (c) the residual risk, plainly; (d) the files to read: §findings.md§, §audit.md§, §report.md§, with their paths; (e) that they sign off by running §lilcaddie approve§ in their own terminal.',
            'End your turn.',
            'Only after the user says they have approved: call §loop_advance§ again to complete the run.',
          ],
          must: ['State the residual risk as plainly as what was fixed.'],
          mustNot: [
            'You MUST NOT approve the run, or try any way of approving it.',
            'You MUST NOT push, publish, merge or deploy anything.',
            'You MUST NOT share the findings anywhere outside this repository.',
            `You MUST NOT edit §${F}/report.md§.`,
            'You MUST NOT call §loop_advance§ repeatedly while waiting.',
          ],
          stop: [
            'Always. This phase ends with you stopping and the user deciding.',
          ],
          done: [
            `§${F}/report.md§ is rendered and unedited.`,
            'A human has approved this phase.',
          ],
          handoff:
            'After sign-off, each finding left for later can be started as its own §bug§ run.',
        }
      ),
      loop: {
        instructions:
          'The assessment is finished and audited. Give the person signing off the findings by severity, what was fixed, and the residual risk, pointing at report.md. Then end your turn. Only a human signs off.',
        artifacts: ['security-report'],
        gates: [
          {type: 'artifact', name: 'security-report'},
          {type: 'approval'},
        ],
      },
    },
  ],
});
