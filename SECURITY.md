# Security

## Reporting a vulnerability

Report it privately, through GitHub: on the repository's **Security** tab,
choose **Report a vulnerability**. That opens a private advisory only the
maintainers can read. Please do not open a public issue for something that
can be used against people running looprig.

Say what you ran, on which operating system and with which harness, what
happened and what you expected. A command or a small repository that shows
it is the most useful thing you can send.

looprig is not yet released, so there is no fixed time for an answer.

## What looprig defends, and what it does not

looprig runs beside a coding agent that has a shell on your machine. Read
these in `README.md` before relying on it:

- **Trusting a repository** (`looprig trust`): nothing a repository defines
  is run until you have agreed to it.
- **Signing what you approve**: what a signature proves, with and without a
  passphrase.
- **The sandbox**: what the agent in it cannot change, and the list under
  "What it does not do". The network is open by default, and a gate's
  command runs the agent's own tests on your machine.

An agent that runs as you, outside the sandbox, can read and write what you
can. looprig makes what it did visible and keeps it from passing a gate it
has not met; it does not contain it.

## Supported versions

Only the newest commit on `main`.
