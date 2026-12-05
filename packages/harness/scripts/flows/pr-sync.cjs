const {
  out,
  named,
  renderSkill,
  gatesFor,
  VARIABLES,
  APP_CONTEXT_STEP,
} = require('./lib.cjs');

const FLOW = 'pr-sync';
const AREA = 'pr-sync';
const F = `docs/${AREA}/<slug>`;
const g = gatesFor(AREA);
const NOTES_ONLY = [`docs/${AREA}/**`];
const WAIT_MINUTES = 10;
const SYNCED = {type: 'custom', name: 'pr-synced', options: {remote: 'origin'}};
const threads = stage => ({
  type: 'custom',
  name: 'pr-threads',
  id: `pr-threads:${stage}`,
  options: {
    area: AREA,
    doc: 'survey',
    stage,
    ...(stage === 'answered' ? {afterApproval: true} : {}),
  },
});
const READY = {
  type: 'custom',
  name: 'pr-ready',
  options: {
    waitMinutes: WAIT_MINUTES,
    changesRequested: 'allow',
    afterApproval: true,
  },
};
const SLOP = {
  type: 'custom',
  name: 'slop-score',
  mode: 'observe',
  options: {ignore: [`docs/${AREA}/`]},
};
const everyComment = into => {
  const trace = g.trace('survey', 'C', [into]);
  return {...trace, options: {...trace.options, allowNone: true}};
};
const use = phase => `Use when a lilcaddie pr-sync run is in its ${phase}`;
const NOT_PUSHED =
  'You MUST NOT push, and you MUST NOT post, edit or resolve anything on the pull request. That waits for the person’s approval.';
const NO_REWRITE =
  'You MUST NOT rebase, amend a pushed commit or force-push. Reviewers have read the commits that are there.';
const THREADS_QUERY =
  '§gh api graphql -F owner={owner} -F name={repo} -F number=<n> -F query=@".lilcaddie/gates/lib/pr-threads.graphql"§';

const PHASES = [
  {
    id: 'survey',
    description: `${use('survey phase')}: reading a pull request as it stands (its review comments, its conflicts with the base branch, its checks) and writing each down before anything is changed.`,
    loop: {
      instructions: `Read the pull request of the branch checked out and write down what stands between it and a merge. Choose a slug and set it as the \`slug\` output first, then write docs/${AREA}/<slug>/survey.md with four sections: "The pull request", "Comments" (each one numbered C-1, C-2, … with its address), "Conflicts" and "Checks". Change no code. The gate reads the open review threads from the code host itself and wants every one listed.`,
      allow: NOTES_ONLY,
      outputs: {
        slug: {
          pattern: '^[a-z][a-z0-9-]*$',
          description:
            "Short name for this piece of work, e.g. pr-482-login-fix. It names the work's folder.",
        },
      },
      gates: [
        g.doc('survey', [
          'The pull request',
          'Comments',
          'Conflicts',
          'Checks',
        ]),
        threads('listed'),
      ],
    },
    spec: {
      title: 'Survey',
      purpose:
        'Write down everything that stands between this pull request and a merge: what reviewers asked, what conflicts with the base branch, and which checks fail. Nothing is changed yet. The list is what every later phase answers to, and lilcaddie reads the open review threads itself to see that none was left off.',
      read: [
        APP_CONTEXT_STEP,
        'Run §gh pr view --json number,url,title,state,isDraft,baseRefName,headRefName,mergeable,reviewDecision§. It is the pull request of the branch checked out.',
        `Read the review threads: ${THREADS_QUERY}, with the number from the step before. A thread whose §isResolved§ is false is open.`,
        'Read the rest of the conversation with §gh pr view --comments§: reviews that ask for changes, and comments that are not on a line of code.',
        'Run §gh pr checks§.',
        'Run §git fetch origin <base>§, then §git merge-tree --write-tree --name-only HEAD FETCH_HEAD§. It names the files that would conflict, and changes nothing.',
      ],
      write: `One output, §slug§, and exactly one file: §${F}/survey.md§.`,
      steps: [
        'Choose a slug: lower case, digits and hyphens, with the pull request’s number in it. Call §output_set§ with key §slug§.',
        `Write "The pull request" in §${F}/survey.md§: its number, address, title, base branch, and what it sets out to do, in two or three sentences from its description and its diff.`,
        'Write "Comments". Number each thing a reviewer asked for §C-1§, §C-2§, …: who asked, the file and line, the address of the comment exactly as the code host gives it, and what is asked, in your own words. One number for each open review thread. Add one for each request in a review or a general comment that no thread covers. Write "None" and say why if there are none.',
        'Write "Conflicts": each file that conflicts with the base branch, and how far the branch is behind it. Write "None" and say how you checked if it merges cleanly.',
        'Write "Checks": each check that fails or has not finished, with its address. Write "None" if all passed.',
        'Call §loop_advance§.',
      ],
      must: [
        'Give every open review thread its own number and its address. The gate looks for each address in the file.',
        'Say what each comment asks for, not whether it is right. That is the investigation’s job.',
      ],
      mustNot: [
        'You MUST NOT change any source file, merge, or commit in this phase.',
        'You MUST NOT leave out a comment because it looks small, wrong or already done.',
        NOT_PUSHED,
      ],
      stop: [
        'The branch checked out has no pull request, or it is merged or closed. Tell the person.',
        'The working tree has changes that are not committed. Tell the person: bringing the base in would mix with them.',
        '§gh§ is not installed or not signed in. Tell the person; signing in is theirs.',
      ],
      done: [
        `§${F}/survey.md§ exists with "The pull request", "Comments", "Conflicts" and "Checks", none of them empty.`,
        'The address of every open review thread on the pull request is in it. lilcaddie asks the code host.',
        'The §slug§ output is set.',
      ],
      handoff:
        'The next phase brings the branch up to date with its base and resolves the conflicts.',
    },
  },
  {
    id: 'sync',
    description: `${use('sync phase')}: merging the base branch into a pull request’s branch and resolving each conflict from what both sides meant, with the tests passing afterwards.`,
    loop: {
      instructions: `Bring the branch up to date with its base: fetch the base and merge it in. Resolve each conflict by finding out what each side changed and why, never by taking one side whole. Commit the merge locally. Write docs/${AREA}/<slug>/sync.md with "What conflicted" and "How each was resolved". Do not rebase and do not push. The gate checks from git that the base is merged in and nothing is left unresolved, and runs the tests itself.`,
      gates: [
        SYNCED,
        g.doc('sync', ['What conflicted', 'How each was resolved']),
        g.tests('__TEST_COMMAND__', 'pass'),
      ],
      onFail: {retry: 3, then: 'escalate'},
    },
    spec: {
      title: 'Sync',
      purpose:
        'Bring the branch up to date with its base, by a merge, and resolve what conflicts. A conflict means two people changed the same lines for two reasons; the resolution has to keep both reasons. lilcaddie reads git to see that the base is in and nothing is unresolved, and runs the tests itself.',
      read: [
        `Read §${F}/survey.md§: its "Conflicts" section says what to expect.`,
        'Run §git status§. The working tree must be clean before you merge.',
      ],
      write: `The merge, committed locally, and one file: §${F}/sync.md§.`,
      steps: [
        'Run §git fetch origin <base>§, then §git merge FETCH_HEAD§. If it says the branch is already up to date, go to the step that writes the file.',
        'For each conflicted file, before you edit it: run §git log --merge -p -- <file>§ to read the commits on both sides that touched it, and §git diff --merge§ if you need the three versions. Write down, for yourself, what the branch changed there and why, and what the base changed there and why.',
        'Resolve the file so that both changes hold. Where the base renamed, moved or deleted what the branch edits, carry the branch’s change to where the code now lives. Use §map_search§ to find it.',
        'Remove every conflict marker, §git add§ the file, and when all are resolved commit the merge with the message git proposes.',
        'Run the test command. Where a test fails, read why: a merge that has no textual conflict can still break behaviour. Fix it in a commit of its own.',
        `Write §${F}/sync.md§. "What conflicted": each file, or "None" if the merge was clean or the branch was up to date. "How each was resolved": for each file, what each side wanted and what the resolution keeps of each; and anything the tests showed after the merge.`,
        'Call §loop_advance§.',
      ],
      must: [
        'Read both sides’ commits for every conflicted file before resolving it.',
        'Keep what both sides meant. If the two cannot both hold, stop and ask.',
        'Leave the full test command passing.',
      ],
      mustNot: [
        'You MUST NOT resolve a conflict by taking one side whole (§--ours§, §--theirs§, §-X ours§) unless you have read the other side and it is truly superseded; say so in §sync.md§.',
        NO_REWRITE,
        'You MUST NOT delete, skip or weaken a test to make the suite pass after the merge.',
        'You MUST NOT work on the review comments yet.',
        NOT_PUSHED,
      ],
      stop: [
        'The two sides of a conflict want things that cannot both be true. Tell the person what each wants; choosing is theirs.',
        'A conflict is in a generated file, a lock file or a migration, and you do not know the command that regenerates it. Ask.',
        'A test fails after the merge and the cause is in the base branch, not in this pull request. Tell the person.',
      ],
      done: [
        'The latest commit of the base branch is an ancestor of the branch. lilcaddie fetches the base and asks git.',
        'No file is unmerged, no merge is in progress, and no file changed in this phase holds conflict markers.',
        `§${F}/sync.md§ has "What conflicted" and "How each was resolved", neither empty.`,
        'The test command passes, run by lilcaddie.',
      ],
      handoff:
        'The next phase investigates each review comment against the code as it now stands.',
    },
  },
  {
    id: 'investigate',
    description: `${use('investigate phase')}: checking each review comment on a pull request against the code, and deciding with evidence whether it needs a fix, an answer, or the person’s decision.`,
    loop: {
      instructions: `Investigate every comment numbered in docs/${AREA}/<slug>/survey.md against the code as it now stands. For each, find out whether the reviewer is right, and reach a verdict: fix, answer, or ask. Write docs/${AREA}/<slug>/investigation.md with "Findings" (one entry for each C-<n>) and "Questions". Change no code yet.`,
      allow: NOTES_ONLY,
      gates: [
        g.doc('investigation', ['Findings', 'Questions']),
        everyComment('investigation'),
      ],
    },
    spec: {
      title: 'Investigate',
      purpose:
        'Find out, for each comment, what is true. A reviewer may be right, partly right, or missing something the code already does; a fix made without knowing which is a guess. This phase reads and runs code and changes none of it.',
      read: [
        `Read §${F}/survey.md§ and §${F}/sync.md§.`,
        'For each comment, open the file and line it is on, as they are after the merge. Use §map_search§ and §map_refs§ to find what calls the code and what it calls.',
      ],
      write: `Exactly one file: §${F}/investigation.md§.`,
      steps: [
        'Take the comments one at a time, in order. For each: say what the reviewer claims or asks; read the code and say what it does, with the file and line; where the claim is about behaviour, run the code or an existing test to see it. Do not reason about what you can run.',
        'Reach one verdict for each: §fix§ (the reviewer is right, or the request is reasonable and within this pull request), §answer§ (the code is right as it is, or the request belongs elsewhere: say why, with the evidence), or §ask§ (it is a matter of taste, scope or product that the person must decide).',
        'For each §fix§, say what will change and where, and which test will show it.',
        `Write "Findings" in §${F}/investigation.md§: one entry for each §C-<n>§, with the claim, what you found and how, the verdict, and the plan or the answer. Write "None" if the survey lists no comments.`,
        'Write "Questions": each thing the person must decide, with the options and what you would choose. Write "None" if there are none.',
        'Call §loop_advance§.',
      ],
      must: [
        'Give every §C-<n>§ from the survey an entry and one verdict.',
        'Show the evidence for a verdict of §answer§: the file and line, or the output of what you ran.',
        'Check whether the merge already settled a comment, and say so if it did.',
      ],
      mustNot: [
        'You MUST NOT change any source file in this phase.',
        'You MUST NOT agree with a comment to be agreeable, or dismiss one because the fix is large. Find out.',
        NOT_PUSHED,
      ],
      stop: [
        'A comment cannot be understood from its text and the code. Put it under "Questions" with what is unclear.',
        'A comment asks for work far outside what this pull request sets out to do. Give it the verdict §ask§.',
      ],
      done: [
        `§${F}/investigation.md§ has "Findings" and "Questions", neither empty.`,
        'Every §C-<n>§ in the survey is named in it.',
      ],
      handoff:
        'The next phase makes the fixes and writes the reply for every comment.',
    },
  },
  {
    id: 'fix',
    description: `${use('fix phase')}: making the fixes a pull request’s review comments call for, each with a test, and drafting the reply to every comment.`,
    loop: {
      instructions: `Make each fix the investigation settled on, with a test where behaviour changes, in commits on the branch. Then write docs/${AREA}/<slug>/resolution.md with "Resolutions" (for each C-<n>: what was done, and in which commit) and "Replies" (the exact text to post on each comment). Do not push and do not post. The gate runs the tests itself and checks the base is still merged in.`,
      gates: [
        g.tests('__TEST_COMMAND__', 'pass'),
        g.doc('resolution', ['Resolutions', 'Replies']),
        everyComment('resolution'),
        SYNCED,
        SLOP,
      ],
      onFail: {retry: 3, then: 'escalate'},
    },
    spec: {
      title: 'Fix',
      purpose:
        'Make what the investigation settled on, and write what will be said to each reviewer. Nothing leaves this machine yet: the person reads the fixes and the replies first.',
      read: [
        `Read §${F}/investigation.md§.`,
        'If the person has answered any of its "Questions", take their answers as the verdicts.',
      ],
      write: `The fixes and their tests, committed locally, and one file: §${F}/resolution.md§.`,
      steps: [
        'For each comment with the verdict §fix§: where behaviour changes, write a test that fails without the fix and see it fail. Make the fix. See the test pass.',
        'Commit each fix on its own, naming its §C-<n>§ in the message, so a reviewer can read one commit against one comment.',
        'Run the whole test command.',
        `Write "Resolutions" in §${F}/resolution.md§: for each §C-<n>§, its verdict, what was changed and in which commit, and the test that shows it; or, for §answer§, the reason. A question the person has not answered stays §ask§, with what is waiting.`,
        'Write "Replies": for each §C-<n>§, the address of the comment and the exact reply to post. Say what was changed and where, or why nothing was. Keep it short, plain and about the code. Write "None" if there are no comments.',
        'Call §loop_advance§.',
      ],
      must: [
        'Give every §C-<n>§ a resolution and a reply.',
        'Keep each fix to what its comment asks. Anything else you noticed goes in the report to the person.',
        'Leave every existing test passing.',
      ],
      mustNot: [
        'You MUST NOT say in a reply that something was done which was not, or was tested which was not.',
        'You MUST NOT delete, skip or weaken a test.',
        NO_REWRITE,
        NOT_PUSHED,
      ],
      stop: [
        'A fix turns out larger or riskier than the investigation said. Tell the person before making it.',
        'Two reviewers ask for opposite things. Tell the person; choosing is theirs.',
      ],
      done: [
        'The test command passes, run by lilcaddie.',
        `§${F}/resolution.md§ has "Resolutions" and "Replies", neither empty, and names every §C-<n>§ in the survey.`,
        'The base branch is still merged in, with nothing unresolved.',
      ],
      handoff:
        'The last phase shows the person the whole of it, waits for their approval, and only then pushes and posts.',
    },
  },
  {
    id: 'publish',
    description: `${use('publish phase')}: showing a person how a pull request’s conflicts were resolved and what will be said to each reviewer, waiting for their approval, and only then pushing the branch and posting the replies.`,
    loop: {
      instructions: `The branch is up to date and every comment has a resolution and a drafted reply, all on this machine only. First show the person how each conflict was resolved, what was fixed for each comment, and the reply to be posted on each; advance once, and end your turn. Only a human approves. After they have approved, and not before: push the branch without force, and post each reply from docs/${AREA}/<slug>/resolution.md on its comment, word for word. Do not resolve threads and do not merge. The gates read the pull request itself: its checks must pass, it must not conflict with its base, and every review thread the survey listed must have your answer.`,
      gates: [{type: 'approval'}, READY, threads('answered')],
      onFail: {retry: 3, then: 'escalate'},
    },
    spec: {
      title: 'Publish',
      purpose:
        'Put the whole of it in front of the person, and send it out only once they approve. A push and a reply are read by other people and cannot be taken back; the person decides whether they go out, and in what words. lilcaddie then reads the pull request itself: the checks have to pass, the conflict has to be gone, and each thread has to hold an answer.',
      read: [`Read §${F}/sync.md§ and §${F}/resolution.md§.`],
      write:
        'Before approval: no file, unless the person asks for a reply to be reworded; then change it in §resolution.md§. After approval: the push, one reply on each comment, and a fix if a check fails.',
      steps: [
        'Tell the person, for each conflict: the file, what each side wanted, and what the resolution keeps.',
        'Tell the person, for each comment: who asked what, the verdict, what was changed and in which commit, and the exact reply that will be posted.',
        'List the questions still waiting for them, and anything you are unsure of. Say what approval will do: the branch is pushed, without force, and each reply is posted as written. Nothing is merged and no thread is resolved.',
        'Call §loop_advance§ once. It answers that a human must approve: that is the answer to expect.',
        'End your turn. The person approves with §lilcaddie approve§ from their own terminal. Do nothing further until §loop_status§ shows their approval.',
        'After they have approved: run §git push§. If it is refused because the remote branch moved, stop: someone else pushed, and the work has to be brought together again.',
        'Post each reply on its own thread, word for word from "Replies". For a review thread: §gh api repos/{owner}/{repo}/pulls/<n>/comments/<comment id>/replies -f body=<the reply>§, where the comment id is the number at the end of the comment’s address. For a general comment or a review: §gh pr comment <n> --body <the reply>§, naming whom it answers.',
        `Call §loop_advance§. The gate waits up to ${WAIT_MINUTES} minutes for the checks.`,
        'If a check fails: read its log at the address the gate gives, fix the cause in the code, run the tests, push, and advance again.',
      ],
      must: [
        'Show every reply in full, as it will be posted, before asking for approval.',
        'Post the replies the person approved, unchanged.',
        'Answer every thread the survey listed, including those with the verdict §answer§.',
        'Report what happened, including what you did not check.',
      ],
      mustNot: [
        'You MUST NOT push, and you MUST NOT post, edit or resolve anything on the pull request, before the person has approved this phase.',
        'You MUST NOT force-push.',
        'You MUST NOT resolve a review thread. The reviewer who opened it decides whether it is settled.',
        'You MUST NOT merge, close or mark the pull request ready, or ask anyone for a review.',
        'You MUST NOT post anything the person did not approve. If a reply no longer fits, stop and ask.',
      ],
      stop: [
        'You have shown the work and the person has not yet approved. Stop and wait.',
        'The push is refused.',
        'A check fails for a reason that is not in this pull request’s code: a broken runner, a secret that is missing, a test that fails on the base too. Tell the person.',
        'New review comments arrived after the survey. They are not part of this run. Tell the person; they start another run for them.',
      ],
      done: [
        'A human has approved this phase.',
        'The pull request’s checks passed and it does not conflict with its base. lilcaddie asks the code host.',
        'Every review thread the survey listed is resolved, or its latest comment is yours.',
      ],
      handoff: 'Nothing follows this phase. Merging is the person’s.',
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
      description:
        "See an open pull request through: list what reviewers asked and what conflicts, merge the base in and resolve the conflicts, investigate each comment against the code, fix what is right and draft a reply to each, and, after a person's approval, push and post the replies. Gates read git and the pull request themselves.",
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
        'A pull request with review comments and conflicts, seen through: the base merged in and each conflict resolved from what both sides meant, each comment investigated and fixed or answered, and nothing pushed or posted until a person approves.',
      include: ['../shared'],
      variables: {
        test_command: VARIABLES.test_command,
        test_report: VARIABLES.test_report,
      },
      next: 'Check out the pull request’s branch, then start it with: lilcaddie start pr-sync --goal "Bring pull request <number> up to date and answer its review"  (or /lilcaddie-pr-sync in your harness). It needs the GitHub CLI, gh, signed in.',
    },
    null,
    2
  ) + '\n'
);
out(
  FLOW,
  `commands/${named(FLOW)}.md`,
  `
---
description: "See a pull request through lilcaddie's pr-sync flow: merge the base in, resolve conflicts, investigate and answer review comments"
---
Bring this pull request up to date and deal with its review: $ARGUMENTS

If nothing is named above, it is the pull request of the branch checked out.

Follow these steps exactly, in order.

1. Call §loop_status§.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal. Do NOT start another run. Do nothing else.
3. Run §gh pr view --json number,url,headRefName,state§, adding the number
   or address named above if there is one. If it fails, or the pull request
   is not open: STOP and tell me what it said.
4. Run §git branch --show-current§ and §git status --porcelain§. If the
   branch is not the pull request's §headRefName§, or the working tree has
   changes that are not committed: STOP and tell me. Checking out the branch
   and putting my changes aside are mine to do.
5. ${APP_CONTEXT_STEP}
6. Call §loop_start§ with §loop§ set to §${FLOW}§ and §goal§ set to "Bring
   pull request <number> up to date and answer its review", with the number
   from step 3.
7. Read the phase that §loop_start§ returns. Load the skill it names and
   follow that skill exactly.
8. When the skill says to, call §loop_advance§. Then repeat step 7 for the
   next phase.

Rules:

- You MUST use the skill named by the current phase.
- Until I have approved, everything stays on this machine. You MUST NOT
  push, and you MUST NOT post, edit or resolve anything on the pull request.
- You MUST NOT rebase or force-push, at any point. The base branch is merged
  in.
- You MUST NOT merge or close the pull request. That is mine.
- You MUST NOT skip a phase, reorder phases, or do a later phase's work early.
- You MUST NOT work around a gate that answers "not yet". Fix what it lists.
- You MUST STOP and tell me where things stand when: lilcaddie says a human is
  needed; a skill says to stop and ask; or you need an answer from me.
`
);
