# What lilcaddie's verdicts rest on

This page says, in one place, what a passed run shows, what lilcaddie takes
on trust to say it, and where it is known to fall short. It describes the
code as it is; where a file is named, that file is where the statement can be
checked.

lilcaddie is a set of guardrails around a coding agent that runs as you, with
a shell. It makes what the agent did visible and keeps it from passing a gate
it has not met. It is not a boundary against a process that sets out to
defeat it, and nothing here is a guarantee that your code, keys or machine
are secure. [`SECURITY.md`](../SECURITY.md) says how to report a
vulnerability, and [Security at a glance](GUIDE.md#security-at-a-glance) in
the guide lists each measure with its section.

## What a passed run guarantees

A run that completed says these things, each no wider than what was checked.

- **Every enforced gate of every phase passed when it was last judged, by the
  loop, policy and gates the run started with.** A phase is left forward
  only when its gates pass: a loop whose `onFail` would send a run to a later
  phase is refused when the loop is read
  (`packages/core/src/loop/definition.ts`), so a failure can only stop the
  run, escalate it or send it back. If the loop file, the policy or
  invariants, a custom gate, an artifact template or a meaning file changed
  while the run was live, the run stopped with `E_DRIFT` until the file was
  put back or a person ran `lilcaddie repin`
  (`packages/core/src/engine/context.ts`). A changed loop file cannot be
  accepted with `repin`. This holds for a run whose record of what it
  started with can be read: see the hole below on a run without one.
- **Each gate result states what it stood on.** A gate built into the engine
  writes one of five words under `basis` in its evidence
  (`packages/core/src/loop/gates.ts`):

  | Basis       | The gates that state it                                                                                                                 | What lilcaddie saw                                                                                                                |
  | ----------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
  | `observed`  | `evidence` with `"observed": true`                                                                                                      | A command it ran itself, its exit code, and the tree it ran on; with `"fresh": false`, a run of that command on some earlier tree |
  | `exit-code` | `command`, `standards` at `enforce`                                                                                                     | Only how the command exited, not what the command checked                                                                         |
  | `files`     | `file`, `grep`, `artifact`, `instructed`, `unchanged` (from `protect`), `scope` (from `allow`), `standards` at `resolve` and `bindings` | The content of files in the checkout                                                                                              |
  | `approval`  | `approval`, `standards` at `approved`                                                                                                   | A person's recorded approval                                                                                                      |
  | `reported`  | `evidence` without `"observed": true`, `output`                                                                                         | Nothing: a record or a value the agent wrote                                                                                      |

  A built-in gate that could not judge (it threw, or was not able to run)
  states `not-judged`, and so does a custom gate that is not registered or
  whose answer is malformed, and any gate that says it did not evaluate,
  whatever basis it stated. A result stored with no basis is given its
  built-in gate's only while the loop file held now is the one the run
  started with; otherwise it is given as `files` (`loopOfRun` and
  `latestGateBases` in `packages/core/src/engine/residue.ts`).

  A custom gate is given no basis by the engine; its own code states one,
  and may state any word, including `files`, `observed` or `approval`, which
  keeps its pass out of the residue. One that states none is given as
  `files`, which keeps it out too. A custom gate is code you agreed to with
  `lilcaddie trust`, and what it states is believed. A word outside the five
  is shown as stated, and a pass on it is listed in the residue
  (`basisShown` and `runResidue` in `packages/core/src/engine/residue.ts`).

  The gates the flows ship (`packages/harness/flows/shared/gates/`) state
  these:
  - **Every verdict a gate of the shipped flows passes on**, the plan,
    review, security, accessibility, verification and audit verdicts among
    them, is passed by `output-equals`, which states `reported` with the
    name of the output the agent set. Each rests on the agent's word, and
    each is listed in the residue. The spike's `verdict` and the product-idea
    flow's `recommendation` are a condition of no gate: the `output` gate
    checks only that one of their allowed values was set, and a person
    decides on them.
  - The gates that check the written documents, `doc-complete`,
    `citations-resolve`, `findings-answered`, `ids-traced`,
    `criteria-verifiable` and `criteria-verified`, state no basis. Each is
    shown as `files`, so its pass is left out of the residue, although what the documents say,
    the visual review's findings among it, is the agent's word.
    - The other shipped gates that state no basis are shown as `files` too,
      `detector`, `change-size`, `pr-ready` and the measuring gates (`bench-`,
      `perf-`, `tune-`) among them, although `detector` and the measuring gates
      run commands.
  - `security-scan` states `exit-code` where it ran a scanner, and `reported`
    where the loop file sets none, since then the written review is the only
    check.
  - `mutation-score` states `reported`: the score is a number the agent set.
  - `accessibility-check` states `exit-code` when the loop gives it a
    command, and `reported` when it does not, since then that a tool was run
    is the agent's word.
  - `visual-check` states `exit-code` when the loop gives it a command, and
    `reported` when it does not, since then it only reads the screenshots in
    the folder and who took them is the agent's word.
  - `tests-run` and `tests-repeat` state `report` where they read the test
    command's own report, and `exit-code` where they have only its exit.
  - A gate that does not apply because of an output the agent set (`onlyIf`,
    or `has_ui` set to false) or because the run is on a return visit
    (`unlessSet`) states `reported`, and its message names the output and
    its value. One that passes
    because a person has not yet approved (`afterApproval`) states
    `not-judged`.

- **An observed record describes the tree it was bound to.**
  `lilcaddie observe` and the `evidence_observe` tool run only a command a
  gate of the current phase names. The state of the working tree, and a
  fingerprint of what git holds of it that leaves out the files lilcaddie
  wrote for this run, are read before the command and again after it. Where
  a file changed in between, other than one lilcaddie wrote for this run that
  is still as it wrote it, where the fingerprint differs, or where the tree
  could be read before the command and not after it, the call is refused with
  `E_CONCURRENT`, naming the files whose state in git may have changed (those
  that differed from `HEAD` before or after the command, other than the files
  lilcaddie wrote for this run), and nothing
  is recorded (`packages/core/src/engine/observe.ts`). A record that is stored carries
  the fingerprint taken after the command, once nothing else moved, and a gate that counts observed
  runs stops counting it once the tree changes, unless the gate sets
  `"fresh": false`.
- **A pass is not recorded by `loop_advance` where the files changed while
  the gates were being judged** (`packages/core/src/engine/advance.ts`). `gate_check` and `lilcaddie check`
  record their results without that comparison; they do not move the run, and they judge only a live run, so a run that has ended keeps the results it ended with. An advance refused this way records a decision and no result, and counts against the run's gate evaluations.
- **The report prints the basis of each gate, marks a gate that was judged
  but not enforced, and lists the run's exceptions** under an "Exceptions"
  heading: its waivers, break-glasses, repins and the changes accepted under
  a break-glass, or "None". This is true of the report templates the shipped
  flows install. Five flows ship no report at all (`agent-instructions`,
  `bind`, `onboard`, `pr-sync` and `quick`), and a template of your own prints what
  you wrote it to print.
- **Where a person approves a run, the residue is listed first.** The
  residue is what the run rested on that is not a check confirming the
  work: every waiver a judging of the run counts, a person's waiver with no
  run among them, and every one a judging used; its break-glasses and the
  changes accepted under them; its repins; each gate that last passed on any
  basis but `files`, `observed` or `approval`; and each gate that was not
  enforced (`runResidue` in `packages/core/src/engine/residue.ts`). At most
  200 entries are listed, with the total, given as "at least" where a read
  stopped at its limit. It is shown in three places:
  - `lilcaddie approve` prints it and then records the approval, in the
    same command, without asking again. To read it before deciding, run
    `lilcaddie residue [<run-id>]`, which prints the same lines and approves
    nothing (`apps/cli/src/commands/approval.ts`).
  - The viewer's run detail carries it, and the viewer's approval dialog
    lists it above its approve button.
  - The device approval page lists it before it offers the passkey, and
    does not offer to approve a run whose residue it was not sent
    (`packages/core/src/device/`).

  Where the residue cannot be read, because a stored record is damaged, the
  run is not approved, and nothing is recorded. The engine refuses the
  approval itself with `E_STORE` (`approveRun` in
  `packages/core/src/engine/engine.ts`), so every path refuses:
  `lilcaddie approve` prints "The run's residue could not be read:" with the
  reason and what to do, and exits with an error; the viewer's dialog lists
  the same lines and keeps its approve button off; the device page refuses,
  and so does a signed answer sent from it.

- **An answer recorded from the chat was signed with an enrolled phone's
  passkey, for exactly that answer.** An agent may hand in the code
  (`lilcaddie device answer`), so who runs the command is not asked. The
  engine writes the signed text again from its own record and checks the
  signature against it, never against text the code brings
  (`answerFromPhone` in `packages/core/src/engine/phone.ts`). That text holds
  the answer, the run, the decision or the phase and working tree, what the
  phone was shown, the digest of the run's record up to there, and the run's
  place in the ledger, so one answer cannot be
  used twice, for something else, or after the run has moved on. Only a
  passkey enrolled as made on the website's page counts. The signature is
  kept with the event, and `C09` checks it again. It does not say that what
  the text states is true.
- **The record can be checked afterwards.** `lilcaddie ledger verify` checks
  the chain of events, and `lilcaddie conformance` runs eleven checks over
  the store. The last, `C11`, works out from the events alone what each row
  of seven tables should hold (evidence, outputs, approvals, waivers, gate
  results, break-glasses and rule-pack sign-offs). It names each stored row that differs, with
  the columns that differ, and each row the events state that is not stored,
  so a deleted row is named too (`packages/core/src/engine/rebuild.ts`,
  `conformance.ts`). Neither command runs by itself when a run advances or is
  approved: someone has to run it.
- **The rule that decides what happens after the gates are judged is tested
  against a second statement of it.** `packages/core/src/loop/policy_model.ts`
  states the loop policy as an ordered table of rules, written from the
  policy as the guide describes it, each rule citing its section. A test
  compares the engine's decision with it for 1,000 generated cases. The
  cases come from a fixed seed, so they are the same 1,000 on every run of
  the test.

What a passed run does **not** say: that the work is correct, that the tests
test the right thing, or that anything stated on the basis `reported` is
true.

## What is trusted

lilcaddie takes each of these as given. Where one is false, a verdict can be
wrong without any check noticing.

- **The machine and your account.** Outside the sandbox the agent runs as
  you: it can read and write what you can, including the store file. The
  ledger's own table refuses `UPDATE` and `DELETE` through SQLite triggers,
  and a store without those triggers is refused when opened; that does not
  stop a process that writes the file itself.
- **The environment a command runs in.** A human-only command is refused
  when a variable that marks an agent's process is set
  (`assertHuman` in `packages/core/src/engine/context.ts`). Nothing else
  tells a person from an agent, unless an enrolled approver's key has a
  passphrase and the action is signed with it. A key made with
  `key init --no-passphrase` can be used by anything running as you. The time lilcaddie records is the machine's clock, or a fixed time where
  the environment variable lilcaddie reads for its tests is set. A
  break-glass expires against the later of that time and the time of the
  newest event.
- **git.** Which files changed, and whether the tree is as it was, is asked
  of git. Files git ignores are not seen, and outside a git repository the
  questions cannot be answered.
- **The commands a loop names, and the tools they run.** A `command` gate
  and an observed command are a line a person wrote into the loop file; what
  that line does is decided by the project's scripts, settings and installed
  packages.
- **What you agreed to with `lilcaddie trust`.** The agreement covers the
  files under `.lilcaddie/` that define what is run: `loops/`, `gates/`,
  `artifacts/`, `skills/`, `commands/`, `gate-tests/`, `config.json`,
  `orchestrator.json`, `approvers.json`, `origins.json` and `clubhouse.json`
  (`packages/core/src/project/trust.ts`). None is kept while one of these files
  and folders cannot be read, is a symbolic link or holds one, or while a folder
  inside `skills/`, `commands/` or `gate-tests/` holds a `.git` or is one
  lilcaddie never reads (`node_modules`, `.turbo`, `.hg`, `.svn`, `.git`). The
  same command agrees to the project's own lint and typecheck commands, which
  the rule check runs as they are written at the time. `lilcaddie ci --trust-base` and `lilcaddie land` compare the same files,
  as they were loaded, with the base branch. A loop's
  meaning files are project files, and are in neither.
- **What agreed code runs or reads for itself.** The scripts a command starts,
  a command a gate runs with `context.exec`, a file or a worker thread a gate
  opens by its path, and the `tree` beside a case of `lilcaddie gate test` are
  not part of the agreement. They are used as they are at the time.
- **A custom gate's code.** It decides its own verdict and states its own
  basis, any word it likes, including one that keeps its pass out of the
  residue. An ordinary import in it reaches Node's own modules and the files
  under `.lilcaddie/gates/` that were agreed to, and nothing else. A gate that
  sets out to load other code can (see the holes below), so agreeing to a gate
  is trusting all that it does.
- **The person.** An approval, a waiver's confirmation, a break-glass, a
  repin and a rule-pack sign-off are decisions lilcaddie records and does not second-guess.
- **Whoever can publish the project's website.** The page on which a phone
  answers from the chat is at
  `https://willcooley.github.io/lilcaddie/approve.html`, published from the
  `main` branch of lilcaddie's repository. The phone shows and signs what
  that page tells it to. A passkey made there belongs to the whole host, so
  the same goes for any other page published on it.
- **The phone and its passkey.** Whoever can unlock the phone can answer. A
  passkey may be copied to the person's other devices by the phone maker's
  or a password manager's sync, and then it is as safe as that account.
  lilcaddie does not ask what kind of device made it.
- **A rule pack's adapter and commands.** `.lilcaddie/standards/` is not
  covered by `lilcaddie trust`: a file there counts only by the hash a person
  approved (`lilcaddie standards approve`). Once approved, the adapter and
  the `command` checks run on your machine, and what they answer is believed.
  A `standards` gate with `requireSetup` set to false, as every shipped flow
  that has one sets it, passes as `not-judged` where no profile was ever set.
- **The commands a gate runs in CI.** They run the change's own code. While
  `lilcaddie ci` judges, the GitHub tokens in its environment are kept from
  them; another secret in that environment is not.
- **The agent's word, wherever the basis is `reported`.** Outputs, evidence
  added with `evidence add` and every verdict a shipped gate passes on are
  checked for form, not truth. Each such pass is listed in the residue.
- **The agent's word in the written documents.** The gates that check them
  (`doc-complete`, `citations-resolve`, `findings-answered`, `ids-traced`,
  `criteria-verifiable`, `criteria-verified`) check their form, state no
  basis and are shown as `files`, so a pass on them is not listed in the residue.

## Known holes

Each entry is one way a verdict can say more than was checked, with its
status. "Closed" means the code refuses it or shows it, within the limits the
entry states; "open" means it is not caught.

- **(closed)** A loop could send a failed phase forward: an `onFail` with a
  `goto` to a later phase let a run complete past a phase whose gates last
  failed, and `C02` looks only at advance and complete decisions. Such a
  loop is refused when it is read, naming the phase and the phase it would
  go to (`packages/core/src/loop/definition.ts`).
- **(closed)** An observed command was bound to the tree only after it
  finished, so an edit made while it ran left a record that looked current.
  The tree and what git holds are taken before the command and compared
  after it; a difference, or a tree or fingerprint that cannot be read after
  it, refuses the record, within the limits of the open holes below on what git sees.
- **(closed)** A report and an approval left out what the run rested on. The
  shipped reports print each gate's basis and an "Exceptions" section, and
  `lilcaddie approve`, the viewer's approval dialog and the device approval
  page list the residue before the approval. `lilcaddie approve` does not
  wait after listing it: `lilcaddie residue` is how to read it first.
- **(closed)** The `mutation-score` gate's pass read as a measured score. Its
  message says the score is as the agent reported it, and its evidence
  states `reported`. The score itself is still not measured: see below.
- **(closed)** A gate skipped because of an output the agent set looked like
  any other pass. Where the skip comes from `onlyIf`, `has_ui` or a return
  visit (`unlessSet`), the message names the output and the evidence states
  `reported`; a pass before a person has approved states `not-judged`.
- **(closed)** The shipped verdicts stated no basis and were given as
  `files`. `output-equals`, which passes every verdict a shipped gate
  passes on, states `reported`, so each is listed in the residue. The gates
  that check the written documents still state none: see "What is trusted".
- **(closed)** A report and the residue knew only the engine's five basis
  words, and gave any other word, or none, as `files`. A word a gate states
  is shown as stated and a pass on one outside the five is listed in the
  residue; a result that states none is given its built-in gate's basis
  while the run's loop file is unchanged; a gate that could not judge states
  `not-judged`.
- **(closed)** A verification could say in its own table that a criterion
  failed and still pass, because only `verify_verdict` was read. The gate
  `criteria-verified` reads each criterion's row in the `feature`, `bug`,
  `migration` and `tech-debt` flows: one that is missing, does not say it
  passed, or names no evidence that is there holds the phase.
- **(open)** Evidence named for a criterion is checked to be there, not to
  show it. A row can point at a test file, a screenshot or a record that has
  nothing to do with the criterion, or at a command that exited non-zero, and
  `criteria-verified` passes.
- **(closed)** A gate's evidence longer than 16,000 characters lost its
  `basis` when it was cut for storage. The cut copy keeps it
  (`storedEvidence` in `packages/core/src/engine/advance.ts`).
- **(closed)** The residue listed only the run's own waivers. It lists every
  waiver a judging of the run counts, a person's waiver with no run among
  them, and every one a judging used.
- **(closed)** A project file that decides what a gate's command does, such
  as `package.json`, could be changed during a run. A loop can name such
  files under `meaning`; a change to one is drift. It holds only for a loop
  that names them, and no shipped flow does. A meaning file named by its path
  is read where it is, even under `node_modules` or `.git`. A pattern with a
  wildcard under a folder lilcaddie does not walk (`node_modules`, `.git`,
  `.hg`, `.svn`, `.turbo`) or under `.lilcaddie`, one with a `..` part in
  any of its `{a,b}` expansions, and one longer than 1,000 characters or
  standing for more than 64 patterns are refused when the loop is read
  (`packages/core/src/loop/definition.ts`). A path that names a folder
  refuses the start, and `repin` refuses one that has become a folder. More
  than 500 matched files, or a meaning file that cannot be read, refuse the
  start; in a run under way they are drift, so its status is still answered
  and its gates are not judged until the files can be read as they were or
  a person aborts the run.
- **(closed)** A table row was compared with the ledger only by whether its
  event existed. `C11` compares what the row holds, for seven tables, and names
  a row the events state that is not stored, so a deleted waiver row or
  gate-result row is caught.
- **(closed)** The loop policy was tested by examples only. It is also
  compared with a plain model, written from the guide, over generated cases.
- **(closed)** An answer brought through the chat could be made up, changed,
  used twice, or meant for something else. The engine refuses one with no
  proof, one by a phone not enrolled on the website's page, one whose
  signature does not hold for the text the record gives, one to a run that has recorded anything since, and, for a run, one
  given before git says a file changed or where git cannot say what the files are.
  Nothing is then recorded.
- **(open)** A false page could be published on the website, and would be
  believed: it could show one thing and have the phone sign another, and
  nothing here would notice. An agent that can push to `main` of lilcaddie's
  own repository, with your credentials for instance, can do that. Who may
  push there is set on GitHub and not checked here.
- **(open)** A ticket's words are read by an agent. A run started on a ticket
  from a linked checkout is given its title and description, so whoever may
  write a ticket in a project that lists the repository writes text that an
  agent on your machine reads. The status marks every line of it as quoted and
  says that it approves and permits nothing, no gate passes by it, and hidden
  characters are taken out; an agent may still do what it says. What the agent
  may do is what your harness and the sandbox let it. The server you linked to
  answers the reading, so it could give any words of its own in a ticket's
  place.
- **(open)** A Clubhouse server that is given a webhook tells whoever reads that
  channel which repositories have runs that wait, with the names of the loop and
  the phase and the keys of tickets. The server cannot know who reads it, and a
  person's projects do not limit it there. It posts no goal, no reason and no
  ticket's title. The names are the linked checkout's to choose, though, so a
  checkout can put words of its own in the channel, in plain characters and 100
  at a time. It cannot call people or hide where a link leads, but a chat may
  make a link of a name that looks like an address.
- **(open)** Whoever learns the address of that webhook can post in the channel
  as the server does. The server posts there over HTTPS or on its own machine
  alone, shows only the host, and refuses a wrong address without showing it.
  Whoever may read the server's environment reads all of it.
- **(open)** A document that is sent can hold a secret. Where a person switched on
  the sending of documents, the text of the files a run wrote goes to the
  Clubhouse server. What has the known shape of a secret, or is the value of a
  secret in the environment, is taken out first; a secret of no known shape
  leaves with its document, and everybody who may see the run can read it there.
  An agent writes those files and can write anything it read into them, or name
  another text file of the repository as a document of its run.
  `lilcaddie clubhouse preview <run-id> --documents` names what would go.
- **(open)** A linked checkout chooses what the server shows as a run's documents.
  Nothing in the run's mark is about them: they are the files as they were when
  they were sent, which may be later than the run. The page shows them as text, so
  nothing in one runs or is a link, but a reader may believe what it says.
- **(open)** Whose phone counts rests on files an agent can write. An agent
  that adds a passkey of its own to `.lilcaddie/approvers.json` is stopped by
  the run's pins and by `lilcaddie trust`, but the record of trust is an
  unsigned file in your home folder (see below) and the pins are in the store
  file. One that gets past both can have its own key taken for a phone's.
- **(open)** What the phone shows is mostly the agent's wording: the
  question, what was chosen, the reason and the goal. It is shown as it was
  recorded, with hidden characters made visible and very long text cut with a
  mark, but it can still mislead.
- **(open)** The repository's name on the phone is not proof. It is read from
  the folder that holds the git files, and an agent can move those for the
  moment it takes to make the link and hand in the answer.
- **(open)** That a file changed after an approval is asked of git. A file
  flagged with `git update-index --assume-unchanged` can be changed and git
  says nothing, and an agent can put another `git` first on the `PATH`. The
  run then completes on files nobody approved. This is so of every approval,
  at the computer or from a phone.
- **(open)** The request is in the link. The part of an address after `#` is
  not sent to the website, but the whole link stays in the chat and in the
  phone's browser history, with the goal, the question and the repository's
  name, for anyone who can read either.
- **(open)** A `command` gate that passes shows only that the command exited
  as expected. A script that exits 0 without testing anything passes it. The
  result says "Judged by exit code only" and is listed in the residue.
- **(open)** The mutation score is the agent's word. With a mutation command
  set, lilcaddie sees that the command exited 0 and still takes the number
  from the output the agent set.
- **(open)** A custom gate may state any basis, including `files`,
  `observed` or `approval`, and one that states none is given as `files`.
  Either keeps its pass out of the residue. What it states is believed,
  because its code is something you agreed to with `lilcaddie trust`.
- **(open)** A run whose recorded pins are missing, or are JSON of a shape
  lilcaddie does not read as pins, is held to nothing but its loop's hash. A
  change to its policy, invariants, custom gates, artifact templates or
  meaning files is not drift, and neither the engine nor `C07` says so
  (`recordedPins` and `pinDrift` in `packages/core/src/engine/context.ts`).
  Pins that are not JSON at all are not passed over: reading them fails, so
  the run cannot be judged and `C07` reports that it could not be carried
  out.
- **(open)** What you agreed to with `lilcaddie trust` is kept in an unsigned
  trust file in your home folder (`~/.lilcaddie/trusted.json`,
  `packages/core/src/project/trust.ts`). Anything running as you can write
  it, and so agree for you to what a repository would run.
- **(closed)** A definition could be changed, loaded and put back before
  anyone looked. Each file is read once, and what runs is made from what was
  read; it is refused where a person did not agree to exactly that, or where
  the files have changed since. A sandbox sends the hash of what it loaded with
  each command of a loop or a rule pack, and your machine refuses the command
  where that is not the hash you agreed to.
- **(closed)** An ordinary import in a custom gate could bring in code nobody
  agreed to: a package, or a file outside `.lilcaddie/gates/`. Such an import is
  refused and the gate is not judged
  (`packages/core/src/project/gate_modules.ts`). The same holds for
  `createRequire(import.meta.url)`. A gate that is a link
  to a file elsewhere is refused when the project is loaded.
- **(open)** A gate can still load code nobody agreed to, if it sets out to:
  with `createRequire` for a path outside `gates/`, also when it gets that
  function through `process.getBuiltinModule`; with module hooks of its own
  (`registerHooks`); or with `Module._compile`. Nothing refuses it, and the
  gate's verdict counts.
- **(closed)** A folder inside `skills/`, `commands/` or `gate-tests/` that is a
  link, holds a `.git` or is one lilcaddie never reads was passed over when a
  person agreed, and its files could be used all the same. `lilcaddie trust` now
  refuses while there is one, and an agreement no longer holds once one appears.
- **(open)** A phase's documents are written before its gates are judged. Where
  a gate's command is then refused, no result is recorded and the run does not
  move, but the documents stay, and the ledger says they were rendered
  (`judge` in `packages/core/src/engine/advance.ts`).
- **(open)** A gate that catches its own refused import goes on, and may still
  give a verdict. The refused file has not run.
- **(open)** With the record in the sandbox, no hook runs, and so nothing is
  guarded, while a person has not agreed to the definitions as they are now or
  the sandbox does not start. An agent can bring that about, as by changing a
  definition or linking a skill.
  Each hook says so in a line on stderr and nowhere else. A link that keeps the
  project from loading does not switch the write guard off: it then answers on
  the host, unless `sandbox.json` is broken (`runInItsSandbox` in
  `apps/cli/src/cli.ts`).
- **(open)** `.lilcaddie/sandbox.json` alone decides where the hooks of a
  project run, also of one that never used the sandbox. A broken one stops
  every hook, with a line on stderr and nowhere else. A valid one that no person
  put there sends the hooks to a sandbox whose record is empty, and nothing
  says so. The pre-tool hook refuses a write to it by a tool that names the
  file, in either guard mode (`settingsWrite` in
  `packages/harness/src/hooks.ts`), but a shell command can still write it, and
  `lilcaddie trust` does not ask about it.
- **(open)** On Windows the write guard does not know a file by every name that
  opens it. It knows the long form (`\\?\C:\...`), the device form
  (`\\.\C:\...`), `::$DATA` after the name, a name in other letter case, and one
  with dots or spaces behind any part of the path (`ordinaryName` and
  `ignoresCase` in `packages/harness/src/hooks.ts`). It does not know a file named
  through a share of this machine (`\\localhost\C$\...`), one in a folder named
  by its stream (`.lilcaddie::$INDEX_ALLOCATION\config.json`), one with a dot or
  a space behind `::$DATA`, or a path below `\\?\GLOBALROOT`. With the record in
  the sandbox the guard runs on Linux. There it still knows a protected file and
  the two settings files in other letter case, but not a file another agent
  reserved. It knows none of the other forms there, nor a relative path written
  with backslashes, nor an absolute Windows path in the text of a patch
  (`toSandboxPaths` in `packages/harness/src/sandbox.ts`). Such a write goes
  unseen, as one by a shell command does: an `unchanged` gate still finds the
  change to a file it names, and `lilcaddie trust` asks again about a changed
  definition.
- **(open)** A file or a worker thread that a gate starts by its path is read
  from the disk, as it is at that moment, and what it imports is not checked.
- **(open)** A file that a command names can be changed after lilcaddie last
  looked at the definitions and before the command reads it.
- **(open)** The machine that runs a sandbox's commands does not compare a
  command with the ones the definitions name, and the hash that comes with it
  is the sandbox's own word. A program in the sandbox that holds the address
  commands are sent to can have any command run on your machine, as you.
  lilcaddie gives that address only to its own programs, but a custom gate runs
  inside one of them (`packages/core/src/loop/runner.ts`).
- **(open)** The viewer's key, kept with `lilcaddie view --keep-key` in a
  file in your home folder (`packages/viewer/src/key.ts`), stays the same
  from one start to the next. Any program running as you can read it, and
  with it read the whole record from the viewer while it runs, as can anyone
  who reaches a viewer started with `--host` and has the key. A viewer that
  keeps its key takes no action: its approve, reject, end and agree buttons
  are left off (`apps/cli/src/commands/view.ts`).
- **(open)** `C11` cannot compare a gate result's `attempt`, `message` or
  `evidence`: no event carries them. It says so in its answer. An edit to a
  stored gate result's evidence, including its `basis`, is not caught.
- **(open)** The residue and the report read the store's tables, not the
  events. A row written into a table directly is believed until someone runs
  `lilcaddie conformance`.
- **(open)** The comparison around an observed command sees only what git
  sees. A change to a file git ignores is not noticed, a file changed and
  put back before the command ended is not noticed, and outside a git
  repository no comparison is made.
- **(open)** An edit inside a submodule that is not committed there is not
  noticed, by the comparison or by the fingerprint: asking about it would run
  the filters the submodule's own configuration names. A new commit in one is.
- **(closed)** A store that came with a repository could hold approvals of
  rule packs made by whoever sent it. A store git tracks gives none
  (`signoffsInForce` in `packages/core/src/engine/standards.ts`), nor does one
  behind a link to a place where git tracks it, nor one in a repository that git
  cannot answer for, and
  `lilcaddie standards check` runs nothing before `lilcaddie trust`.
- **(closed)** The `.git/config` of a folder that was copied, not cloned, could
  name a filter in a way that lilcaddie's own reader of that file did not see, or
  a program for fetching a missing object. git now lists its configuration
  itself, and lilcaddie's calls fetch nothing (`filterOverrides` and `gitEnv` in
  `packages/core/src/orchestrator/git_filters.ts`). When you run git yourself in
  such a folder, it still does what that file says.
- **(open)** A store that came in an archive, where git does not track it, is
  not told from your own. Its approved commands are listed by `lilcaddie
trust`, and none runs before you agree.
- **(open)** A command that itself writes a file git does not ignore is
  refused every time, unless the file is ignored or the gate's `writes` names
  it. Ignoring it hides later changes to it from the comparison above. A file
  `writes` names is left out of that comparison too, so another session that
  edits it while the command runs is not noticed; the fingerprint recorded
  after the command includes it, so a later change to it makes the record stale.
- **(open)** The comparison around an observed command leaves out what git
  holds of a file lilcaddie wrote for this run, so that putting one back as lilcaddie
  wrote it is not taken for the work changing. A command that only stages
  such a file, or changes its mode, is not noticed; a change to its content
  still is.
- **(open)** The viewer's approval is not tied to the residue its dialog
  showed. The dialog reads the residue when it opens, and the approval it
  sends names the run and the held decisions the page showed, so a held
  decision recorded between the two refuses the approval, but a waiver, a
  break-glass or a gate result recorded between them is approved unseen
  (`packages/viewer/src/web/acting.tsx`).
- **(open)** A meaning file is hashed byte for byte, so a change of line
  endings alone counts as drift and stops the run.
- **(open)** A meaning file that is a symbolic link is hashed as the link,
  by where it points, not by what the file it points at holds
  (`hashFile` in `packages/shared/src/glob.ts`). A change to that file is
  not drift.
- **(open)** A meaning pattern with a wildcard does not reach into another
  checkout kept inside this one, such as a git worktree or a submodule: the
  files there are not matched, and nothing says so.
- **(open)** Meaning files are held only from the start of a run to its end.
  They are outside what `lilcaddie trust` asks about and what `lilcaddie ci`
  compares, so a change to one between runs, or in a pull request, is not
  flagged.
- **(open)** Human-only commands rest on the environment. An agent that
  starts a command without the variables that mark its process is taken for
  a person, unless approvals must be signed with an enrolled key that has a
  passphrase.
- **(open)** The clock can be set. A process that changes the machine's
  time, or sets the variable lilcaddie reads a fixed time from, changes the
  times that are recorded. Events written under a clock held back carry its
  time, so a break-glass can stay in force past the hour it was given. The
  hour a phone's answer is good for is no limit on an agent either: one that
  keeps a signed answer back can hand it in for as long as the run has
  recorded nothing else and, for a run, no file has changed.
- **(open)** The hash chain shows the events agree with each other, not that
  they are the events of last week: whoever can write the store file can
  rebuild the chain. A head hash kept somewhere the agent cannot write is
  what settles it, and keeping one is left to you.
- **(open)** The generated-case test covers the decision made after gates
  are judged, and nothing else of the engine. A fault that the policy and
  its model share is not found by comparing them.
