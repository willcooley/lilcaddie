# Try a harness against lilcaddie for real

## Problem

lilcaddie claims to work with four harnesses and has only ever been seen
working with one. Its own roadmap says so in a dozen places: every hook has
run inside Claude Code, and the layouts, hook settings and command lines
for Codex, Gemini CLI and OpenCode "follow documentation only"; a scripted
session per harness "is not built". Each harness's settings carry a mark,
verified or not, that is a line in the source, set by whoever last tried it
by hand. A person who installs lilcaddie for Codex today cannot find out
whether its refusals are honoured or its prompts recorded, short of working
with it for a while and noticing what does not happen. And when a harness
changes its hook format in a new version, nothing notices.

## Who it is for

A developer about to rely on lilcaddie with a harness other than the one it
was built with, and the people who maintain lilcaddie, who need to know
which of its claims about each harness are true this month.

## Success looks like

- One command tries a named harness: it runs a short, scripted session of
  the real harness in a throwaway repository and says, check by check, what
  the harness did with lilcaddie's hooks and tools.
- Each check has a plain outcome: seen to work, seen not to work, or could
  not be tried, with what that means for using the harness.
- The repository the person is in is not touched, and the throwaway one is
  removed afterwards unless they ask to keep it.
- The result can be read by a script, so that it can be run again when a
  harness is upgraded.
- A harness that is not installed or not signed in is reported as that, not
  as a harness that fails.

## Out of scope

- Fixing a harness's adapter when a check fails. The trial reports.
- Changing the verified marks in lilcaddie's source from a trial's result.
- Running in a CI job: a trial needs a harness signed in to a subscription.
- Measuring how well a harness does a task. The session is a fixed script,
  not a benchmark.
- Trying every version of a harness.
