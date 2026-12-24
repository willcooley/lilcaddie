import library from '../library.json' with {type: 'json'};
import {
  bullets,
  code,
  definition,
  note,
  steps,
  table,
  text,
  topic,
  type DocBlock,
  type DocSection,
} from '../model.js';

type Pattern = (typeof library.patterns)[number];

const json = (value: unknown): string => JSON.stringify(value, null, 2);
const coded = (id: string): string => `\`${id}\``;

const patterns = library.patterns;
const automatic = patterns.filter(one => one.auto);
const chosen = patterns.filter(one => !one.auto);
const securityRules = library.packs.flatMap(pack => pack.rules).length;

/** Each pack as the guide shows it: what it is for, what pulls it in, and its rules. */
function packBlocks(): DocBlock[] {
  return library.packs.flatMap(pack => [
    text(
      `**${pack.title}** (\`${pack.id}\`). ${pack.description} ${
        pack.tags.length === 0
          ? 'Every project owes it, with no tag.'
          : `Pulled in by ${pack.tags.map(coded).join(' or ')}.`
      }`
    ),
    table(
      ['Rule', 'What must hold', 'ASVS level', 'Answers to'],
      ...pack.rules.map(rule => [
        coded(rule.id),
        rule.title,
        String(rule.level),
        rule.cites.join(', '),
      ])
    ),
  ]);
}

function patternTable(rows: readonly Pattern[]): DocBlock {
  return table(
    [
      'Pattern',
      'The problem it answers',
      'What to build',
      'What is checked',
      'Applies with',
    ],
    ...rows.map(one => [
      `${one.url === '' ? `**${one.name}**` : `[${one.name}](${one.url})`} ${coded(one.id)}`,
      one.problem,
      one.solution,
      `${one.checked.join('. ')}.`,
      one.signals,
    ])
  );
}

const PROFILE = {
  profile: 'public',
  sensitive: ['identity'],
  signals: {services: 3, teamSize: 8, frontend: true, scale: 'medium'},
};

const BINDING = {
  framework: 'express',
  language: 'typescript',
  detect: {file: 'package.json', pattern: '"express"'},
  adapter: {
    command: 'node scripts/lilcaddie-adapter.mjs',
    files: ['scripts/lilcaddie-adapter.mjs'],
  },
  service: {baseUrl: 'http://localhost:3000', sessionCookie: '__Host-sid'},
  endpoints: {
    home: {method: 'GET', path: '/'},
    logout: {method: 'POST', path: '/auth/logout'},
  },
  concepts: {
    'health-endpoint': {
      means: 'A route at /healthz that checks what the service depends on.',
      check: {
        type: 'grep',
        paths: ['src/**/*.ts'],
        pattern: '\\.get\\([\'"]/healthz',
      },
      samples: {
        good: [
          {
            path: 'src/app.ts',
            content: "app.get('/healthz', checkDependencies);\n",
          },
        ],
        bad: [{path: 'src/app.ts', content: "app.get('/orders', list);\n"}],
      },
    },
  },
};

const PACK = {
  id: 'refunds',
  title: 'Refunds',
  description: 'How this shop gives money back.',
  when: {all: ['issues-refunds']},
  capabilities: [
    {
      id: 'issues-refunds',
      description: 'The feature gives money back to a customer.',
      signals: [{pattern: '\\brefund\\w*\\(', flags: 'i'}],
    },
  ],
  controls: [
    {
      id: 'refunds.never-over-paid',
      title: 'A refund is never more than what was paid',
      domain: 'business',
      checks: [
        {type: 'command', run: 'npm test -- refunds/limits', expectExit: 0},
      ],
    },
    {
      id: 'refunds.no-floating-point',
      title: 'No refund is computed in floating point',
      domain: 'business',
      checks: [
        {
          type: 'grep',
          paths: ['src/refunds/**/*.ts'],
          pattern: 'parseFloat\\(|toFixed\\(',
          absent: true,
        },
      ],
    },
  ],
};

export const STANDARDS: DocSection = {
  id: 'standards',
  title: 'Rules and architecture patterns',
  lead: `An agent that writes both the code and its tests marks its own work. The rule library sets a bar it did not write: ${securityRules} security rules drawn from OWASP ASVS 5.0.0, NIST SP 800-63B and CWE, and ${patterns.length} architecture patterns, each with fixed checks that lilcaddie runs itself.`,
  topics: [
    topic(
      'standards-why',
      'What the rules are for',
      text(
        'Tests show that code does what its author expected. They say nothing about what the author never thought of: a session that outlives its logout, a call to another service with no time limit, a queue that delivers the same message twice. Those problems are known and have published answers, so lilcaddie carries the answers and checks for them.'
      ),
      bullets(
        '**A security rule** states one thing that must hold, such as “A password shorter than 8 characters is refused”. It names the ASVS, NIST or CWE entries it answers to, and the lowest ASVS level that asks for it.',
        '**An architecture pattern** is a known answer to a known problem in how a system is put together, such as a saga or a circuit breaker. It says when it is worth having, and asks for one or more rules that show it is there.',
        '**A pack** groups rules. A specification pulls packs in by saying what the work does.',
        '**A binding** tells lilcaddie what a pattern looks like in your framework, so the same pattern can be checked in Express, Django or Go.'
      ),
      text(
        'The agent reads the rules before it builds. It cannot edit, skip or pass one. A person can set a rule aside with a reason, and that stays on the record.'
      ),
      note(
        'These checks find what they look for and nothing else. Passing them is not an ASVS assessment and does not make an application secure. To assess a codebase, use the `security` flow, one of [the flows that ship](#use-flows).'
      )
    ),
    topic(
      'standards-phases',
      'Where a run uses them',
      text(
        'Eight flows are held to the rules: every one whose work changes what an application does or how it is built. lilcaddie judges at the phases marked **Gate** below. In the phases between, the phase’s skill tells the agent what to do with the rules, and lilcaddie does not check that it did until the last gate. These are the phases of `feature`:'
      ),
      table(
        ['Phase', 'What the agent does', 'What lilcaddie does'],
        [
          '`spec`',
          'Lists what the work does under `## Capabilities`',
          '**Gate.** Works out every rule the work owes and records the list. Fails when the run’s changes show a capability the specification does not list',
        ],
        [
          '`plan`',
          'Reads the rules, and plans a task for each one the code does not hold yet',
          'Shows the rules when asked',
        ],
        [
          '`architecture`',
          'Compares the design with the patterns, and tags each one it uses in the specification, as `- pattern: saga`',
          '**Gate.** Works the list out again, with those patterns in it. Refuses a pattern the project is too small for',
        ],
        [
          '`plan-audit`',
          'Reports any rule that nothing delivers, which sends the plan back',
          'Shows the rules when asked',
        ],
        [
          '`tests`',
          'Writes a failing test for each rule about behaviour that no test covers',
          'Shows the rules when asked',
        ],
        [
          '`implement`',
          'Builds so that each rule holds',
          'Shows the rules when asked',
        ],
        [
          '`verify`',
          'Runs `lilcaddie standards check` and reads what fails',
          '**Gate.** Runs the checks of every rule on the list. One that fails, or that cannot be judged, fails the phase',
        ]
      ),
      text(
        'The others work the same way, each with the phases it has. The document named here holds the `## Capabilities` tags:'
      ),
      table(
        [
          'Flow',
          'Tags what it touches in',
          'Fixes the list at',
          'Runs the checks at',
        ],
        ['`feature`', '`spec.md`', '`spec`, then `architecture`', '`verify`'],
        ['`task`', '`spec.md`', '`spec`', '`check`'],
        ['`quick`', '`change.md`', '`plan`', '`check`'],
        ['`bug`', '`root-cause.md`', '`root-cause`', '`verify`'],
        ['`migration`', '`scope.md`', '`scope`, then `plan`', '`verify`'],
        ['`tech-debt`', '`scope.md`', '`scope`, then `plan`', '`verify`'],
        ['`incident`', '`root-cause.md`', '`root-cause`', '`verify`'],
        ['`security`', '`scope.md`', '`scope`', '`rescan`']
      ),
      text(
        'Where a flow fixes the list twice, the second time adds the patterns the design or the plan chose. The others have no such phase, so work whose design turns on a new pattern belongs in `feature`.'
      ),
      text(
        '**A rule that was already failing.** A small fix can meet a rule the code broke long ago. In `quick`, `bug`, `migration`, `tech-debt` and `incident` the agent runs the checks before it changes any code. If a rule fails that this work is not meant to fix, it stops and tells you, and you choose: fix it first in a run of its own, or set it aside for this run with `lilcaddie standards not-applicable <rule> --reason "…" --run <id>`. In `security`, a rule that fails becomes a finding to fix.'
      ),
      text(
        'The remaining flows do not run these checks. `perf` replaces one piece of code with a faster one proven to give the same answers, and `testing` changes only tests. The rest write documents, plans or notes, or handle a pull request. To hold a loop of your own to the rules, put the first of these gates where its scope is settled and the second where it verifies:'
      ),
      code(
        'json',
        json([
          {type: 'standards', stage: 'resolve', spec: 'docs/spec.md'},
          {type: 'standards', stage: 'enforce', spec: 'docs/spec.md'},
        ])
      ),
      note(
        'A flow is copied into the repository when it is installed, so one installed by an earlier version keeps the gates it came with. Install it again to get these, for example `lilcaddie flow install bug`, with `--force` if it says files differ. `--force` replaces your own edits to those files.'
      )
    ),
    topic(
      'standards-start',
      'Turn them on',
      text(
        'Nothing is checked until a person says what the project is. In your own terminal:'
      ),
      code(
        'sh',
        [
          'lilcaddie standards init --profile public --sensitive identity --services 3 --frontend --scale medium',
          'lilcaddie standards list          # every pack, rule, pattern and tag',
          'lilcaddie standards show saga     # one of them in full',
          'lilcaddie standards check         # run the checks now, recording nothing',
        ].join('\n')
      ),
      text(
        'Many rules need to know your framework, so the next step is usually a binding: `lilcaddie flow install bind`, then `/lilcaddie-bind express`. The agent drafts it, and you approve it. Until then, a rule that needs the binding fails and says so.'
      )
    ),
    topic(
      'standards-rules',
      'The security rules',
      text(
        `This is version ${library.version} of the library. Its security rules come in ${library.packs.length} packs, and the tags in a specification pull them in:`
      ),
      table(
        ['Tag', 'When the work has it'],
        ...library.capabilities.map(one => [coded(one.id), one.description])
      ),
      text(
        'A project owes the rules at its ASVS level and below. That is level 2 for every project, and level 3 for one that is `regulated` or holds money, health or identity data. Going lower takes a person’s signature.'
      ),
      ...packBlocks()
    ),
    topic(
      'standards-patterns',
      'Patterns a project owes by its size',
      text(
        `${automatic.length} of the ${patterns.length} patterns need no tag. They apply as soon as the project’s [profile](#standards-profile) shows it has the problem they answer: one service is asked for structured logs and a clean shutdown, and two are asked for time limits on the calls between them.`
      ),
      patternTable(automatic)
    ),
    topic(
      'standards-patterns-chosen',
      'Patterns a design chooses',
      text(
        `The other ${chosen.length} cost something to build and to run, so size alone never brings one in. The architecture phase tags the ones the design uses, and tagging one is a decision to build it. This is where each earns its place:`
      ),
      bullets(
        '**One service calls another.** Time limits and retries already apply by size. Add `circuit-breaker` when a slow dependency could take its callers down with it, and `bulkhead` when one dependency could use up the connections the rest need.',
        '**A change spans services.** With `database-per-service`, one transaction can no longer cover it. `saga` gives every step an undo. `transactional-outbox` keeps a change and the message about it from coming apart. `idempotent-consumer` is needed because a message will sometimes arrive twice.',
        '**Clients call from outside.** `idempotency-key` makes a retried payment safe, `api-versioning` lets an API change without breaking its callers, and `pagination` keeps a collection from growing without limit. `api-gateway` gives three or more services one place to authenticate and limit requests, and `backends-for-frontends` gives each front end one address to call.',
        '**Reads and load outgrow the store.** Start with `cache-aside`. `queue-based-load-levelling` absorbs bursts of work that can wait. `cqrs` is for reads and writes of very different shapes, `event-sourcing` for a history that has to be kept and replayed, and `sharding` for data one store cannot hold.',
        '**An old system has to be replaced.** `strangler-fig` moves it route by route, with both running.',
        '**A command-line program is scripted.** `cli-machine-readable-output`, `cli-safe-without-a-terminal` and `cli-colour-for-terminals-only` keep it usable in a pipeline, `cli-layered-configuration` settles which setting wins, and `cli-clean-interrupt` cleans up after Ctrl-C.'
      ),
      patternTable(chosen),
      note(
        'A pattern can bring others with it, where the project’s size calls for them: `saga` brings `transactional-outbox`, which brings `idempotent-consumer`. `lilcaddie standards obligations` shows the whole list before anything is built.'
      )
    ),
    topic(
      'standards-spec',
      'Tags in a specification',
      text(
        'The rules a piece of work owes come from one section of its specification, one tag to a bullet. Words after the tag are for people and are not read:'
      ),
      code(
        'markdown',
        [
          '## Capabilities',
          '- handles-passwords: people set one when they sign up',
          '- has-sessions',
          '- serves-http',
          '- pattern: idempotency-key',
        ].join('\n'),
        'In spec.md'
      ),
      text(
        'Write `- none` when no tag fits. Leaving one out does not avoid its rules: lilcaddie looks through the files the run changed for signs of each capability, such as a `bcrypt` import or an upload handler, and the gate fails on one that is not listed. Once a run owes a rule, it leaves the list only when a person signs for it with `lilcaddie standards drop` or `not-applicable`.'
      )
    ),
    topic(
      'standards-profile',
      'File format: the profile',
      text(
        'It says what the project is. `lilcaddie standards init` writes it and records your approval. After any edit it needs approving again, so an agent cannot lower the bar by editing it.'
      ),
      definition(
        'standards-profile',
        '.lilcaddie/standards/profile.json',
        json(PROFILE)
      ),
      table(
        ['Key', 'Value', 'What it decides'],
        [
          '`profile`',
          '`prototype`, `internal`, `public` or `regulated`. Required',
          '`regulated` raises security to ASVS level 3',
        ],
        [
          '`sensitive`',
          'Any of `money`, `health`, `identity`',
          'Holding any of them raises security to level 3',
        ],
        [
          '`securityLevel`',
          '`1`, `2` or `3`',
          'Sets the level yourself. A level below what the project calls for also needs `lilcaddie standards lower`',
        ],
        [
          '`signals`',
          '`services` and `teamSize` (whole numbers), `frontend` and `cli` (true or false), `scale` (`small`, `medium` or `large`)',
          'Which patterns apply. A pattern that asks about a signal you left out does not apply',
        ]
      )
    ),
    topic(
      'standards-binding',
      'File format: a binding',
      text(
        `A pattern’s rule names a concept, such as \`health-endpoint\`, and never a framework. A binding says what the library’s concepts are in yours and how to find them. There are ${library.concepts} of them, and this short example binds one:`
      ),
      definition(
        'standards-binding',
        '.lilcaddie/standards/bindings/express.json',
        json(BINDING)
      ),
      table(
        ['Key', 'What it holds'],
        ['`framework`', 'Its name, in lower case. Required'],
        ['`language`', 'The language, for people to read'],
        [
          '`detect`',
          'A `file`, and a `pattern` in it, that show the project uses this framework',
        ],
        [
          '`fileSets`',
          'Named groups of `paths` and `exclude`, for checks to use as `files`',
        ],
        [
          '`adapter`',
          'The `command` that runs your [adapter](#standards-adapter), and the `files` it runs. Your approval covers what is in those files',
        ],
        [
          '`service`',
          'The running service’s `baseUrl`, its `sessionCookie` and a `timeoutMs`',
        ],
        [
          '`endpoints`',
          'How to send each request the library asks for: `method`, `path`, `headers` and one of `json`, `form` or `body`',
        ],
        [
          '`concepts`',
          'For each concept: what it `means` here, how to add it (`scaffold`), a `check` (`grep` or `command`), and `samples`',
        ]
      ),
      text(
        'Every check has at least one good sample and one bad one. lilcaddie tries it on both and refuses a check that cannot tell them apart. The binding counts once a person has run `lilcaddie standards approve` on it.'
      ),
      text(
        `There are examples to start from for ${library.frameworks.map(coded).join(', ')}. Print one with \`lilcaddie standards example django\`.`
      ),
      text('These are the requests that `endpoints` describes:'),
      table(
        ['Request', 'What it is'],
        ...library.endpoints.map(one => [coded(one.id), one.description])
      )
    ),
    topic(
      'standards-pack',
      'File format: a pack of your own',
      text(
        'No published standard knows how your refunds work. A pack of your own holds rules like that, with a tag of its own to pull them in:'
      ),
      definition(
        'standards-pack',
        '.lilcaddie/standards/packs/refunds.json',
        json(PACK)
      ),
      table(
        ['Key', 'What it holds'],
        ['`id`', 'Its name, in lower case with dashes. Required'],
        ['`title`', 'Its heading. Required'],
        ['`kind`', '`business` (the default), `security` or `architecture`'],
        ['`description`', 'What it is for'],
        [
          '`when`',
          'The tags that pull it in: `all` of these, or `any` of those. Left out, every specification owes it',
        ],
        [
          '`capabilities`',
          'Tags of your own. `signals` are patterns that give the capability away in code nobody tagged',
        ],
        [
          '`controls`',
          'The rules. Each has a dotted `id`, a `title`, a `domain` (`security`, `architecture` or `business`), one to ten [`checks`](#standards-checks), and `when` if it needs a further tag. A security rule also needs its `level`. Required',
        ],
        [
          '`crosswalk`',
          'The published entries a rule answers to: `control`, `standard`, `version` and `ref`',
        ]
      ),
      steps(
        'Write the file, or have the agent write it.',
        'Read it. The checks are what will be enforced.',
        'Approve it as it stands: `lilcaddie standards approve .lilcaddie/standards/packs/refunds.json --reason "…"`. An edit needs approving again. Deleting an approved pack fails the gate until you revoke the approval.'
      )
    ),
    topic(
      'standards-checks',
      'File format: the five checks',
      text(
        '**`grep`** looks for a regular expression in files. It needs the pattern in one file, in `every` file, or in none (`absent`). A file larger than 2 MB is not read, and `absent` is not judged while one was left out. `files` names a set of files, such as `source`; `paths` lists your own.'
      ),
      definition(
        'standards-check',
        'grep',
        json({
          type: 'grep',
          files: 'source',
          pattern: 'eval\\(',
          absent: true,
        })
      ),
      text(
        '**`cases`** calls your own code through the [adapter](#standards-adapter) and compares the answers.'
      ),
      definition(
        'standards-check',
        'cases',
        json({
          type: 'cases',
          operation: 'password.check',
          cases: [
            {
              input: {password: 'short'},
              expect: {accepted: false},
              note: '5 characters',
            },
          ],
        })
      ),
      text(
        '**`http`** sends requests to your running service and reads the status, headers, cookie and body. `session` names a request sent first, whose cookies the rest carry. lilcaddie does not start the service.'
      ),
      definition(
        'standards-check',
        'http',
        json({
          type: 'http',
          steps: [
            {
              endpoint: 'login-fail',
              repeat: 30,
              passWhen: 'any',
              expect: {status: [423, 429]},
            },
          ],
        })
      ),
      text(
        '**`concept`** runs the check your approved [binding](#standards-binding) gives for that concept.'
      ),
      definition(
        'standards-check',
        'concept',
        json({type: 'concept', concept: 'health-endpoint'})
      ),
      text(
        '**`command`** runs a program and reads how it exits. Only a binding or a pack of your own may hold one, because a person approves those.'
      ),
      definition(
        'standards-check',
        'command',
        json({
          type: 'command',
          run: 'npx depcruise src --config',
          expectExit: 0,
          timeoutMs: 120_000,
        })
      )
    ),
    topic(
      'standards-adapter',
      'File format: the adapter',
      text(
        'An adapter is a small program in your language that lets lilcaddie call your code without knowing it. It is given a file of questions, one JSON object to a line, and prints one answer for each:'
      ),
      code(
        'text',
        [
          '{"case": 1, "op": "password.check", "input": {"password": "Tq7!vB2"}}',
          '{"case": 2, "op": "upload.check", "input": {"filename": "a.svg", "size": 12, "contentBase64": "…"}}',
        ].join('\n'),
        'What it is given'
      ),
      code(
        'text',
        [
          '{"case": 1, "output": {"accepted": false}}',
          '{"case": 2, "unsupported": true}',
        ].join('\n'),
        'What it prints'
      ),
      text(
        'A case it could not run is answered with `"error"` and why. A case with no answer fails. These are the operations there are. A pack of your own may send them further cases; for anything else it uses a `command` check:'
      ),
      table(
        ['Operation', 'It is given', 'It answers'],
        ...library.operations.map(one => [coded(one.id), one.input, one.output])
      ),
      text(
        '`lilcaddie standards adapter node` prints one to fill in, and `lilcaddie standards adapter python` another. For any other language, write a program that follows this protocol.'
      )
    ),
    topic(
      'standards-limits',
      'What the checks cannot tell you',
      bullets(
        'A `grep` check reads one line at a time. It sees that a mark is there, not that it works: a circuit breaker with the wrong settings still passes.',
        'Some patterns can only be shown by running them. Proving that a message handled twice takes effect once needs a `command` check of your own.',
        '`http` checks need your service to be running, with a test account named in the binding.',
        'The library covers ASVS requirements that a fixed check can decide, not all of ASVS.',
        'It is built and tested, but no model has yet worked through a run with a profile set.'
      ),
      text(
        'Every pack, pattern and concept is also in [one page on GitHub](https://github.com/willcooley/lilcaddie/blob/main/docs/standards/library.md), and [the design](https://github.com/willcooley/lilcaddie/blob/main/docs/design/rule-packs.md) says why it is built this way. The commands are under [Hold work to published standards](#commands-standards).'
      )
    ),
  ],
};
