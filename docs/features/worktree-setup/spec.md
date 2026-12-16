# A new worktree is ready to work in — specification

## Summary

A repository can state once the commands that make a new checkout ready and
the ignored files to bring into it. When lilcaddie makes a checkout for a
piece of work or a run, it copies those files and runs those commands there,
and says how it went; when preparation fails, the checkout is kept, the
record says which command failed, and an agent working in it is told to
stop and report. Landing uses the same commands when the person names none.

Terms used throughout:

- **the preparation statement**: the repository's statement of preparation
  commands, files to copy and time limit, kept with its other trusted
  definitions.
- **a checkout**: a worktree lilcaddie makes for a piece of work or for a
  run started beside the repository.
- **the record**: lilcaddie's ledger and its projections for the repository.

## Acceptance criteria

### The statement

- **AC-1** WHEN a person reviews what the repository's trusted definitions would run THE SYSTEM SHALL list each preparation command.
- **AC-2** IF the preparation statement has changed since a person last trusted the definitions THEN THE SYSTEM SHALL refuse to make a checkout, naming the definitions as untrusted.
- **AC-3** IF the preparation statement changed since it was trusted THEN THE SYSTEM SHALL leave no new checkout or branch behind.
- **AC-4** IF the preparation statement has a field of the wrong type or a field it does not know THEN THE SYSTEM SHALL refuse to make a checkout with an error naming that field.
- **AC-5** IF the preparation statement names more than 10 commands THEN THE SYSTEM SHALL refuse to make a checkout with an error giving the limit.
- **AC-6** IF a preparation command is longer than 1,000 characters THEN THE SYSTEM SHALL refuse to make a checkout with an error giving the limit.
- **AC-7** IF the preparation statement names more than 20 files to copy THEN THE SYSTEM SHALL refuse to make a checkout with an error giving the limit.
- **AC-8** IF a file to copy is named by an absolute path or by a path that leaves the repository THEN THE SYSTEM SHALL refuse to make a checkout with an error naming that path.
- **AC-9** IF the preparation statement gives a time limit outside 1 to 60 minutes THEN THE SYSTEM SHALL refuse to make a checkout with an error giving the range.
- **AC-10** WHEN the repository has no preparation statement THE SYSTEM SHALL make a checkout exactly as it does today.
- **AC-11** WHEN the repository has no preparation statement THE SYSTEM SHALL record nothing about preparation.

### Preparing a checkout

- **AC-12** WHEN a person starts a piece of work in its own checkout THE SYSTEM SHALL run the preparation commands in that checkout.
- **AC-13** WHEN a run is started in a checkout beside the repository THE SYSTEM SHALL run the preparation commands in that checkout.
- **AC-14** WHEN it runs the preparation commands THE SYSTEM SHALL run them one at a time, in the order stated.
- **AC-15** WHEN the preparation statement names files to copy THE SYSTEM SHALL copy each one from the repository's own checkout to the same path in the new checkout before the first preparation command runs.
- **AC-16** WHEN every preparation command exits with code 0 THE SYSTEM SHALL show the person each command with the seconds it took.
- **AC-17** WHEN every preparation command exits with code 0 THE SYSTEM SHALL record the checkout as ready.
- **AC-18** WHEN it records a preparation THE SYSTEM SHALL record each command run, its exit code and its duration in seconds.
- **AC-19** WHEN it records a preparation THE SYSTEM SHALL record the path of each file copied.

### Files to copy

- **AC-20** IF a file to copy does not exist in the repository's own checkout THEN THE SYSTEM SHALL name it to the person as not copied.
- **AC-21** IF a file to copy does not exist THEN THE SYSTEM SHALL go on with the other files and the commands.
- **AC-22** IF a path to copy is a folder or a link THEN THE SYSTEM SHALL not copy it, naming it to the person as not copied.
- **AC-23** IF a file to copy is not ignored by git THEN THE SYSTEM SHALL not copy it, naming it to the person as not copied.
- **AC-24** IF a file to copy is larger than 1 MiB THEN THE SYSTEM SHALL not copy it, naming it to the person as not copied.

### When preparation fails

- **AC-25** IF a preparation command exits with a code other than 0 THEN THE SYSTEM SHALL run no later preparation command.
- **AC-26** IF a preparation command fails THEN THE SYSTEM SHALL keep the checkout and its branch.
- **AC-27** IF a preparation command fails THEN THE SYSTEM SHALL record the checkout as not ready, with the failed command and its exit code.
- **AC-28** IF a preparation command fails THEN THE SYSTEM SHALL show the person at most the last 20 lines of that command's output.
- **AC-29** IF the preparation commands together run longer than the time limit THEN THE SYSTEM SHALL stop the running command.
- **AC-30** IF the preparation commands run past the time limit THEN THE SYSTEM SHALL record the checkout as not ready, with the stopped command and the words "timed out".
- **AC-31** WHEN an agent asks where the work stands for a run or piece of work whose checkout is recorded as not ready THE SYSTEM SHALL say the checkout is not ready, naming the failed command.
- **AC-32** WHEN an agent asks where the work stands for a run or piece of work whose checkout is recorded as not ready THE SYSTEM SHALL tell it to stop and report to the person.

### What is never written down

- **AC-33** WHEN it runs a preparation command THE SYSTEM SHALL write none of the command's output into the record.
- **AC-34** WHEN it copies a file THE SYSTEM SHALL write none of the file's contents into the record.

### Landing

- **AC-35** WHEN a person lands branches without naming a preparation command THE SYSTEM SHALL run the preparation commands in the landing's scratch checkout before anything is judged.
- **AC-36** WHEN a person lands branches and names a preparation command THE SYSTEM SHALL run only the command the person named.
- **AC-37** IF the preparation commands fail in a landing THEN THE SYSTEM SHALL stop the landing as it does today when a named preparation command fails.

### Who may

- **AC-38** IF a checkout is asked for from inside the sandbox THEN THE SYSTEM SHALL refuse it, running no preparation command.
- **AC-39** IF the preparation statement is changed by anyone THEN THE SYSTEM SHALL run none of it until a person trusts the definitions again.

## Non-goals

- Commands run when a checkout is removed.
- Starting, supervising or giving ports to development servers in a checkout.
- Copying by pattern, copying folders, or following links.
- Preparing a checkout lilcaddie did not make, or preparing from inside the sandbox.
- Running preparation again on demand for a checkout that already exists.
- Any change to the live web viewer.

## Assumptions

- The limits (10 commands, 1,000 characters a command, 20 files, 1 MiB a
  file, a time limit of 1 to 60 minutes) were chosen here; the idea gave
  none. The time limit is 15 minutes when the statement gives none, and
  applies to all the preparation commands together, measured from the
  first command's start to the last command's end.
- "Show the person" means the command's own terminal output. A person sees
  no new screen, so `has_ui` is false.
- A landing runs only the commands; it copies no files, since the landing's
  scratch checkout is judged with gates and deleted afterwards.
- Preparation runs as the person or session that asked for the checkout,
  with the same environment, as gate commands do.
- Starting work in a checkout stays human-only; starting a run beside the
  repository stays as it is today. Neither gains a new way to be asked for.

## Open questions

None.
