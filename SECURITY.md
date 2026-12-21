# Security

## Reporting a vulnerability

Report it privately, through GitHub: on the repository's **Security** tab,
choose **Report a vulnerability**. That opens a private advisory only the
maintainers can read. Please do not open a public issue for something that
can be used against people running lilcaddie.

Say what you ran, on which operating system and with which harness, what
happened and what you expected. A command or a small repository that shows
it is the most useful thing you can send.

lilcaddie is early, so there is no fixed time for an answer.

## What lilcaddie defends, and what it does not

lilcaddie runs beside a coding agent that has a shell on your machine.
[Security at a glance](docs/GUIDE.md#security-at-a-glance) in `docs/GUIDE.md` lists
every measure and links to its section.
[What lilcaddie's verdicts rest on](docs/THREAT_MODEL.md) says what a passed
run guarantees, what is trusted, and the holes known today, each marked open
or closed. Read these before relying on it:

- **Trusting a repository** (`lilcaddie trust`): nothing a repository defines
  is run until you have agreed to it, and a changed definition is asked
  about again.
- **Signing what you approve**: what a signature proves, with and without a
  passphrase.
- **Secrets and the record**: what looks like a secret is taken out before
  it is written. It goes by shape, so a secret of no known shape is kept.
- **The sandbox, with the record in it**: the record is in a Docker volume
  the agent has no file path to, and the repository does not choose the
  image. A gate's command still runs the agent's own tests on your machine,
  and an agent that can run `docker` can reach the volume.
- **The sandbox, with the harness in it** (`lilcaddie sandbox run`,
  `lilcaddie run`): the agent works on a copy of the repository, with a home
  of its own, in a read-only image built at chosen versions, under limits.
  **The network is open by default**: `--network allow` is the list of
  hosts. Only Claude Code has been run through it, has worked inside the
  container, and has been driven by `lilcaddie run`; no other harness has.
- **Agents that call from outside** (`lilcaddie a2a`): every token is one
  named caller's, a caller sees only the tasks it sent, and it can approve
  or change nothing. Two agents handed the same token cannot be told apart.
- **The viewer** (`lilcaddie view`): on `127.0.0.1` unless started with
  `--listen`, and shown only to a
  page opened from the address it prints, which carries its key. Started by
  you at a terminal, its buttons approve, reject, end a run, agree to
  definitions, stop sandbox containers and clear what the sandbox left in
  Docker, as you. Started with `--read-only`, `--keep-key`, `--host` or
  `--listen`, in the sandbox, or with no terminal (by an agent, through a
  pipe or a script), it has no buttons and only shows the record. A press does not prove
  that a person pressed.
- **What leaves your machine**: lilcaddie has no account, no service and no
  telemetry. A notice goes only to the address in your own `notify.json`,
  and says nothing of the work. `lilcaddie pr evidence --post` puts a run's
  gate evidence on its pull request and `lilcaddie ci --status` sets a commit
  status, both through your own `gh` and only when asked.

An agent that runs as you, outside the sandbox, can read and write what you
can. lilcaddie makes what it did visible and keeps it from passing a gate it
has not met; it does not contain it.

## Supported versions

Only the newest release of `lilcaddie` and `@lilcaddie/mcp` on npm.
