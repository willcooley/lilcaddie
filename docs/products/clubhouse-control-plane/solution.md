# Clubhouse — solution

## Value proposition

For a product owner in an enterprise whose software is built by coding agents,
who needs to know that work reported as done was really done, Clubhouse is a
self-hosted place for an organisation's agent work that shows, on each ticket,
a record of what the agent did and what checked it, which anyone can verify.
Unlike a tracker where a person or the agent's vendor sets the status, it
takes the status only from lilcaddie's recorded, tamper-evident history of the
run.

"Anyone can verify" has two limits, stated here so they are not lost: someone
who controls a checkout can rebuild its whole record, which only a copy of the
record's head kept elsewhere would show; and a checkout has no key of its own
yet, so tying a record to the checkout that made it is still to be built.

This rests on two beliefs that only the owner's own view supports so far: that
such people distrust agents' reports (A-1), and that proof on the ticket would
change that (A-2). The owner confirmed on 2026-12-14 that he holds no other
evidence.

## How it works

1. An administrator installs Clubhouse on the organisation's own servers and
   connects the company's sign-in. People arrive already in their teams.
2. A developer links a repository's checkout, where lilcaddie already runs,
   and the repository's owner chooses how much of its record may leave the
   machine.
3. A product owner writes an idea or a specification with numbered acceptance
   criteria, in Clubhouse or, where the organisation keeps another tracker, in that.
4. The product owner accepts the work. It reaches the repository's queue, and
   an agent takes it.
5. As the agent works, the ticket moves by itself. The product owner sees the
   stage the work is in, each check and how it came out, the documents and
   screenshots the run produced, and what waits on a person.
6. Each stage carries a mark: verified, recorded but not verified, or not
   heard from. Opening a mark shows the records behind it and lets anyone
   check them again.
7. Each acceptance criterion shows the test that proves it and the review's
   answer, so the product owner checks their own words against the result.
8. When the run needs a person, the approver finds it in one inbox, sees
   exactly what they are signing, and approves or rejects. The ticket closes
   only when that approval is on the record.
9. Where the organisation keeps another tracker, the recorded stage and a summary of the
   proof appear on that tracker's issue, with a link to the full record.

## What makes it different

- Against OPT-1 (do nothing): the status is recorded by what happened, not
  typed, and the evidence is on the ticket instead of in one developer's
  session. It costs a new tool and records leaving machines, which doing
  nothing does not.
- Against OPT-2 (agents in an established tracker): it shows the agent's sessions on the work
  item; the pages read describe no checks the work must pass and no record a
  third party can verify, and nothing self-hosted. Clubhouse adds those, and
  can show them on that tracker's issue. It does not replace its planning.
- Against OPT-3 (Linear agents): Linear shows progress, a diff and CI results,
  in its own cloud, and "verify" there means the agent's own screenshots.
  Clubhouse runs on the organisation's servers and separates what was observed
  from what an agent stated. Linear is the more finished tracker.
- Against OPT-4 (GitHub Agent HQ): Agent HQ gives one view of agent sessions
  with audit logging, inside GitHub. Clubhouse ties each run to a
  specification and its acceptance criteria and holds a record the vendor of
  the agent cannot rewrite. Agent HQ reaches far more developers.
- Against OPT-5 (RootBlocks): RootBlocks signs one receipt per merge, tying
  the change to a human approval, and verifies offline; that is the closest
  thing found. Clubhouse shows the work between the request and the merge
  (stages, checks, criteria traced to tests) and holds the tickets. RootBlocks
  needs no tracker change and lists prices now, though its desktop console is macOS
  only and its control plane is with design partners.
- Against OPT-6 (Cordum): Cordum holds an agent's individual actions for
  approval and chains a record of them. Clubhouse works at the level of a
  piece of work and its acceptance, on a ticket a product owner reads. Cordum
  governs single commands, which Clubhouse does not.
- Against OPT-7 (VeriCommand): VeriCommand keeps a checkable record on one
  developer's machine. Clubhouse is for an organisation: teams, roles, many
  repositories, one inbox.
- Against OPT-8 (open-source agent boards): those boards start agents from
  cards and show diffs, for a developer or a small team. No verification was
  found in either; one is sunsetting, and the other's roles and approvals are
  experimental and off by default. Clubhouse does not start agents itself and
  adds the proof and the roles.

## Not doing

- It will not judge the work. lilcaddie on the checkout decides whether a
  check passed; Clubhouse shows it.
- It will not say the code is good. A mark says a check ran and passed or a
  signature is valid, and the page says so beside the mark.
- It will not approve anything by itself, and it will not offer an approval
  given in advance for work not yet seen.
- It will not be a general tracker for work no agent does.
- It will not hold source code.
- It will not replace an established tracker where an organisation keeps one.
