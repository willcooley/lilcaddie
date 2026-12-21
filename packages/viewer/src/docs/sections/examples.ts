import {
  bullets,
  code,
  definition,
  note,
  table,
  text,
  topic,
  type DocSection,
} from '../model.js';

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export const EXAMPLES: DocSection = {
  id: 'examples',
  title: 'Custom loop examples',
  lead: 'Loops you can copy into `.lilcaddie/loops/`, from the smallest to one that routes between others. Each is complete, and each is checked against lilcaddie’s own schema.',
  topics: [
    topic(
      'examples-anatomy',
      'What a loop file is',
      text(
        'A loop is one JSON file in `.lilcaddie/loops/`. It is data, never code, and it is checked strictly: an unknown key is an error, so a typo such as `gate` for `gates` is reported instead of producing a phase with no exit checks.'
      ),
      table(
        ['Phase field', 'Meaning'],
        ['`id`', 'Required. Lower-case name, unique in the loop'],
        ['`title`', 'Shown in the status. Defaults to the id'],
        ['`instructions`', 'What the agent is told to do'],
        ['`skill`', 'Name of a skill the agent should use for this phase'],
        ['`gates`', 'Exit checks. All must pass'],
        [
          '`outputs`',
          'Values the agent must record. Each required one becomes a gate',
        ],
        ['`protect`', 'Globs that must be unchanged when the phase ends'],
        [
          '`allow`',
          'The only globs that may change during the phase; needs a git repository',
        ],
        ['`artifacts`', 'Artifacts to render before the gates are judged'],
        [
          '`onFail`',
          '`{"retry": n, "then": "escalate" | "abort" | {"goto": "<phase id>"}}`',
        ]
      ),
      table(
        ['Gate type', 'Example', 'Passes when'],
        [
          '`command`',
          '`{"type": "command", "run": "npm test"}`',
          'It exits 0 (or `expectExit`) in time',
        ],
        [
          '`file`',
          '`{"type": "file", "path": "docs/adr/*.md"}`',
          'A file matches (`"absent": true` inverts)',
        ],
        [
          '`grep`',
          '`{"type": "grep", "path": "src/**", "pattern": "TODO", "absent": true}`',
          'The pattern is found, or is not',
        ],
        [
          '`evidence`',
          '`{"type": "evidence", "kind": "test-run", "min": 2}`',
          'That many records exist in this phase',
        ],
        [
          '`evidence`',
          '`{"type": "evidence", "kind": "test-run", "observed": true}`',
          'lilcaddie itself saw that run pass, since the last edit',
        ],
        [
          '`approval`',
          '`{"type": "approval"}`',
          'A person ran `lilcaddie approve`',
        ],
        [
          '`artifact`',
          '`{"type": "artifact", "name": "report"}`',
          'It is rendered and unedited',
        ],
        [
          '`instructed`',
          '`{"type": "instructed"}`',
          'The review names the instructions lilcaddie issued in this visit, unedited and for the work as it is. The phase needs a `reviewer`',
        ],
        [
          '`standards`',
          '`{"type": "standards", "stage": "resolve", "spec": "docs/features/{{outputs.slug}}/spec.md"}`',
          'What the stage asks for holds: `resolve` fixes the rules the specification owes, `enforce` runs their checks, `bindings` and `approved` judge a binding',
        ],
        [
          '`custom`',
          '`{"type": "custom", "name": "my-gate"}`',
          'Your own check in `.lilcaddie/gates/my-gate.mjs` says so',
        ],
        [
          '`output`',
          'Added for you, one per required output',
          'The output is set and valid',
        ],
        [
          '`unchanged`',
          'Added for you by `protect`',
          'The paths match their hashes at phase entry',
        ],
        [
          '`scope`',
          'Added for you by `allow`',
          'Nothing outside the paths changed in the phase',
        ]
      ),
      text(
        'A `command` gate also takes `timeoutMs`, `cwd` and `tailLines`. Any gate takes a `message`, which replaces the text shown to the agent when it fails, and `"mode": "observe"` to try it without blocking.'
      ),
      text(
        'Beside `name` and `phases`, a loop takes `meaning`: the project files that decide what its gates’ commands do, as `"meaning": ["package.json", "vitest.config.*"]`. When a run starts, lilcaddie records the hash of every file the patterns match, and for a plain path with no file there, that it is absent. A file that changed, appeared or went stops the run, [like a changed gate](#security-pinning), until it is put back or a person runs `lilcaddie repin`. At most 50 patterns, each a path or a glob inside the repository; a run is not started where they match more than 500 files.'
      ),
      text('After writing or changing a loop, check it, then start it:'),
      code(
        'sh',
        [
          'lilcaddie validate',
          'lilcaddie start <name> --goal "<what you want>"',
        ].join('\n')
      ),
      note(
        'To get a starting point instead of a blank file: `lilcaddie flow new <name>` writes a three-phase loop, a skill and a command to edit, and `/lilcaddie-create` in your harness designs one with you and writes it once you agree.'
      )
    ),
    topic(
      'examples-smallest',
      'The smallest loop',
      text(
        'One phase, finished when a piece of evidence has been recorded. This is the example loop `lilcaddie init` writes; it is enough to see the whole model work.'
      ),
      definition(
        'loop',
        '.lilcaddie/loops/example.json',
        json({
          name: 'example',
          description: 'One phase: do something and say what you saw.',
          phases: [
            {
              id: 'work',
              instructions:
                'Do the work, then record what you observed as evidence of kind "done".',
              gates: [{type: 'evidence', kind: 'done'}],
            },
          ],
        })
      )
    ),
    topic(
      'examples-bugfix',
      'Fix a bug, test first',
      text(
        'Two phases. The first passes only when the tests **fail**, so a reproduction exists before anything is fixed. The second protects the tests, so a fix that changes them fails the phase.'
      ),
      definition(
        'loop',
        '.lilcaddie/loops/bugfix.json',
        json({
          name: 'bugfix',
          description: 'Reproduce a bug, fix it, prove it.',
          phases: [
            {
              id: 'reproduce',
              instructions:
                'Write a failing test that reproduces the bug. Record the failing run as evidence.',
              gates: [
                {type: 'command', run: 'npm test', expectExit: 1},
                {type: 'evidence', kind: 'reproduction'},
              ],
            },
            {
              id: 'fix',
              instructions: 'Fix the bug without changing the test.',
              protect: ['test/**'],
              gates: [{type: 'command', run: 'npm test'}],
              onFail: {retry: 3, then: 'escalate'},
              outputs: {
                summary: {
                  type: 'string',
                  description: 'One sentence: what was wrong.',
                },
              },
            },
          ],
        })
      ),
      code(
        'sh',
        'lilcaddie start bugfix --goal "Login fails for emails with a plus sign"'
      )
    ),
    topic(
      'examples-change',
      'A small change with a person’s sign-off',
      text(
        'For everyday changes: the work must pass the project’s own verification, the agent must say what it did, and a person approves before the run completes. If verification keeps failing, the run goes back to planning instead of trying the same thing again.'
      ),
      definition(
        'loop',
        '.lilcaddie/loops/change.json',
        json({
          name: 'change',
          description: 'Plan a change, make it, prove it, and get it approved.',
          phases: [
            {
              id: 'plan',
              title: 'Plan',
              instructions:
                'Read the code the change touches. Write the plan to docs/plan.md: what will change, in which files, and how it will be tested.',
              allow: ['docs/plan.md'],
              gates: [{type: 'file', path: 'docs/plan.md'}],
            },
            {
              id: 'implement',
              title: 'Implement and verify',
              instructions:
                'Make the change the plan describes, with tests. Set the summary output to one sentence saying what changed.',
              gates: [
                {
                  type: 'command',
                  run: 'npm run verify',
                  timeoutMs: 900000,
                  tailLines: 60,
                },
              ],
              onFail: {retry: 3, then: {goto: 'plan'}},
              outputs: {
                summary: {
                  type: 'string',
                  description: 'One sentence: what changed.',
                },
              },
            },
            {
              id: 'approve',
              title: 'Approval',
              instructions:
                'Show the summary and the diff, then stop. A person approves from their own terminal.',
              gates: [{type: 'approval'}],
            },
          ],
        })
      )
    ),
    topic(
      'examples-docs',
      'A documentation-only change',
      text(
        'The phase may touch nothing but the documents. It passes when the page exists, no placeholder is left in it, and the link checker is clean.'
      ),
      definition(
        'loop',
        '.lilcaddie/loops/docs.json',
        json({
          name: 'docs',
          description:
            'Write or update a page of documentation, and nothing else.',
          phases: [
            {
              id: 'write',
              instructions:
                'Write the page the goal asks for under docs/. Do not change source code.',
              allow: ['docs/**', 'README.md'],
              gates: [
                {type: 'file', path: 'docs/**/*.md'},
                {
                  type: 'grep',
                  path: 'docs/**/*.md',
                  pattern: 'TODO|TBD|lorem ipsum',
                  flags: 'i',
                  absent: true,
                  message:
                    'A placeholder (TODO, TBD or lorem ipsum) is still in the documents. Replace it with the real text.',
                },
                {type: 'command', run: 'npm run docs:check-links'},
              ],
            },
          ],
        })
      )
    ),
    topic(
      'examples-observed',
      'An expensive test suite, run once and proven',
      text(
        'The end-to-end suite takes twenty minutes, so it should run once, at the right moment, and count only if nothing was edited afterwards. The gate asks for a run of exactly that command which lilcaddie saw pass itself.'
      ),
      definition(
        'loop',
        '.lilcaddie/loops/e2e.json',
        json({
          name: 'e2e',
          description: 'Make a change and prove it with the end-to-end suite.',
          budget: {maxIterations: 20},
          phases: [
            {
              id: 'change',
              instructions:
                'Make the change. Run the unit tests as you go; do not run the end-to-end suite yet.',
              gates: [{type: 'command', run: 'npm test'}],
            },
            {
              id: 'prove',
              instructions:
                'Run the end-to-end suite through lilcaddie: evidence_observe with kind "e2e-run" and the command "npm run test:e2e". If it fails, fix the cause and run it again.',
              protect: ['e2e/**'],
              gates: [
                {
                  type: 'evidence',
                  kind: 'e2e-run',
                  observed: true,
                  commands: ['npm run test:e2e'],
                  rejectWeak: true,
                },
              ],
              onFail: {retry: 2, then: 'escalate'},
            },
          ],
        })
      ),
      code(
        'sh',
        'lilcaddie observe --kind e2e-run -- npm run test:e2e',
        'What the agent’s tool call does'
      )
    ),
    topic(
      'examples-release',
      'A release checklist with a report',
      text(
        'Outputs make the agent write down the facts the release rests on, in a form that is checked: a version that looks like a version, a changelog that exists. The last phase renders a report from the record and waits for a person.'
      ),
      definition(
        'loop',
        '.lilcaddie/loops/release.json',
        json({
          name: 'release',
          description:
            'Prepare a release: version, changelog, checks, sign-off.',
          phases: [
            {
              id: 'prepare',
              title: 'Version and changelog',
              instructions:
                'Choose the next version from the changes since the last tag. Update CHANGELOG.md and set the version and breaking outputs.',
              allow: ['CHANGELOG.md', 'package.json'],
              outputs: {
                version: {
                  pattern: '^\\d+\\.\\d+\\.\\d+$',
                  description: 'The version being released, e.g. 1.4.0.',
                },
                breaking: {
                  type: 'boolean',
                  description: 'True if anything in it breaks existing use.',
                },
              },
              gates: [
                {
                  type: 'grep',
                  path: 'CHANGELOG.md',
                  pattern: '^## \\d+\\.\\d+\\.\\d+',
                  flags: 'm',
                },
              ],
            },
            {
              id: 'check',
              title: 'Checks',
              instructions:
                'Run the build and the full test suite. Fix what fails without changing the version.',
              protect: ['CHANGELOG.md'],
              gates: [
                {type: 'command', run: 'npm run build'},
                {type: 'command', run: 'npm test'},
              ],
            },
            {
              id: 'signoff',
              title: 'Sign-off',
              instructions:
                'Nothing to do by hand: the report is rendered from what was recorded. A person reads it and approves.',
              artifacts: ['report'],
              gates: [{type: 'artifact', name: 'report'}, {type: 'approval'}],
            },
          ],
        })
      ),
      text(
        'The `report` artifact is the one `lilcaddie init` creates; [Produce a report from the record](#howto-report) shows how to write your own.'
      )
    ),
    topic(
      'examples-routing',
      'A triage loop that routes to others',
      text(
        'A first loop decides what kind of work a request is and records it as an output. The orchestrator reads that output and starts the right loop; nobody asks a model what to do next.'
      ),
      definition(
        'loop',
        '.lilcaddie/loops/triage.json',
        json({
          name: 'triage',
          description: 'Decide what kind of work a request is.',
          phases: [
            {
              id: 'classify',
              instructions:
                'Read the goal and the code it concerns. Set kind to "bug" if something that worked is broken, otherwise "feature". Record what you read as evidence of kind "triage".',
              outputs: {
                kind: {
                  enum: ['bug', 'feature'],
                  description: 'What kind of work this is.',
                },
              },
              gates: [{type: 'evidence', kind: 'triage'}],
            },
          ],
        })
      ),
      definition(
        'orchestrator',
        '.lilcaddie/orchestrator.json',
        json({
          routes: [
            {
              id: 'bug-done',
              when: {run: 'bugfix', status: 'completed'},
              to: '$done',
            },
            {
              id: 'feature-done',
              when: {run: 'feature', status: 'completed'},
              to: '$done',
            },
            {
              id: 'bug',
              when: {output: 'triage.kind', equals: 'bug'},
              to: 'bugfix',
            },
            {
              id: 'feature',
              when: {output: 'triage.kind', equals: 'feature'},
              to: 'feature',
            },
            {id: 'first', to: 'triage'},
          ],
        })
      ),
      code(
        'sh',
        [
          'lilcaddie reset --goal "Search returns stale results"',
          'lilcaddie route --dry-run   # first → triage',
          'lilcaddie route             # starts triage; when it completes, route again',
        ].join('\n')
      ),
      text(
        'Routes are tried in order and the first whose `when` holds wins, so the “done” routes come first and the route with no condition comes last.'
      )
    ),
    topic(
      'examples-custom-gate',
      'A loop with a gate of your own',
      text(
        'When no built-in gate fits, write one and name it in the loop. Here a phase may not end until coverage is at least 85%. The gate is tried in observe mode first, so it is recorded but cannot block until you trust it.'
      ),
      definition(
        'loop',
        '.lilcaddie/loops/covered.json',
        json({
          name: 'covered',
          description: 'Make a change without letting coverage fall.',
          phases: [
            {
              id: 'change',
              instructions: 'Make the change, with tests for every new branch.',
              gates: [
                {type: 'command', run: 'npm test'},
                {
                  type: 'custom',
                  name: 'coverage-above',
                  options: {percent: 85},
                  mode: 'observe',
                },
              ],
            },
          ],
        })
      ),
      text(
        '[Check something no built-in gate does](#howto-custom-gate) has the gate file, `.lilcaddie/gates/coverage-above.mjs`. Remove `"mode": "observe"` when its results are right.'
      )
    ),
    topic(
      'examples-flow',
      'Share a loop with your team as a flow',
      text(
        'A flow is a folder with a `flow.json`, kept anywhere, that installs a loop and everything it needs into a repository.'
      ),
      code(
        'json',
        json({
          name: 'release',
          description: 'How we ship.',
          include: ['../shared'],
          variables: {
            test_command: {
              description: 'Runs the tests.',
              default: 'npm test',
            },
          },
        }),
        'team-flows/release/flow.json'
      ),
      bullets(
        'Beside `flow.json` go `loops/`, `gates/`, `skills/`, `commands/` and `artifacts/`, installed into `.lilcaddie/` as they are.',
        '`__TEST_COMMAND__` in any file becomes the value of `test_command`, which each repository sets when it installs the flow.',
        '`include` installs another folder’s files too, for gates several flows share.'
      ),
      code(
        'sh',
        'lilcaddie flow install ../team-flows/release --set test_command="pnpm test"'
      ),
      text(
        'Installed files belong to the repository: edit any of them, and installing again will not overwrite your edits unless you pass `--force`.'
      )
    ),
  ],
};
