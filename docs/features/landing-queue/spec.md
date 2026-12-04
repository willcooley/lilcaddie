# Land the branches finished work came back on — specification

## Summary

A person can give lilcaddie a set of branches, or ask for the branches of
finished work in the queue, and have them combined on top of a base branch
and judged together with the repository's gates. When the combination
fails, lilcaddie finds the branches that break it. It leaves one new branch
holding those that passed together, and says which were left out and why.
It changes neither the base branch nor any branch it was given.

Words used here: the **base** is the branch the work is to land on; a
**candidate** is one branch given to be landed; the **landing branch** is
the new branch lilcaddie leaves; a candidate is **landed** when it is in the
landing branch, and **left out** otherwise.

## Acceptance criteria

- **AC-1** WHEN a person asks to land candidates on a base THE SYSTEM SHALL combine them, in the order given, on top of the base in a place of its own, without changing the folder the person is working in.
- **AC-2** WHEN the candidates combine and the repository's gates pass on the combination THE SYSTEM SHALL leave a landing branch holding all of them and say its name.
- **AC-3** IF a candidate does not combine cleanly with the base and the candidates before it THEN THE SYSTEM SHALL leave that candidate out, saying it conflicts, and go on with the rest.
- **AC-4** IF the gates fail on the combination THEN THE SYSTEM SHALL find, by judging smaller combinations, which candidates the failure follows.
- **AC-5** WHEN the candidates that fail have been found THE SYSTEM SHALL leave a landing branch holding the others, on which the gates pass.
- **AC-6** WHEN a candidate is left out THE SYSTEM SHALL name it and say whether it conflicted or failed the gates, with the name of each gate that failed.
- **AC-7** IF the gates fail on the base alone THEN THE SYSTEM SHALL stop before combining anything, saying the base itself does not pass, and leave no landing branch.
- **AC-8** IF no candidate can be landed THEN THE SYSTEM SHALL leave no landing branch and say so.
- **AC-9** WHEN the landing is over, however it ended THE SYSTEM SHALL leave the base and every candidate pointing where they pointed before.
- **AC-10** WHEN the landing is over, however it ended THE SYSTEM SHALL have removed the place it worked in.
- **AC-11** IF more than 12 candidates are given THEN THE SYSTEM SHALL refuse, naming the limit, with nothing made.
- **AC-12** IF a candidate or the base is not a branch of this repository THEN THE SYSTEM SHALL refuse, naming it, with nothing made.
- **AC-13** IF a branch of the landing branch's name already exists THEN THE SYSTEM SHALL refuse, naming it, with nothing made.
- **AC-14** IF an agent asks to land THEN THE SYSTEM SHALL refuse, with nothing made.
- **AC-15** WHEN a person asks to land the finished work in the queue THE SYSTEM SHALL take as candidates the branches of work marked done whose branch exists, oldest first, at most 12.
- **AC-16** WHEN the gates are judged on a combination THE SYSTEM SHALL judge at most 2 times the number of candidates, plus 2, combinations in one landing.
- **AC-17** WHEN the landing is over THE SYSTEM SHALL say how many combinations it judged and how long it took.
- **AC-18** WHEN a person asks for the result in the form a script reads THE SYSTEM SHALL print one versioned document with the base, the landing branch if any, and each candidate's outcome.
- **AC-19** WHEN every candidate is landed THE SYSTEM SHALL exit with code 0, and with a code that is not 0 when any is left out.
- **AC-20** WHEN the gates of a combination are judged THE SYSTEM SHALL judge the gates the base branch defines, and refuse to land where the candidates change those definitions.
- **AC-21** WHEN a person names a command that prepares a checkout THE SYSTEM SHALL run it once in the place it works in, before any combination is judged, and stop with nothing landed if it fails.

## Non-goals

- Changing the base branch, merging into it, or pushing.
- Resolving conflicts, or re-ordering candidates to avoid them.
- Sending a left-out candidate back to an agent.
- Pull requests.
- Finding every minimal set of candidates that fail together: a candidate is left out when the failure follows it in the order given.

## Assumptions

- Landing writes to the repository (a new branch) and runs the repository's gates on the say-so of branches, so it is a person's to start: an agent is refused (AC-14). It reads only this repository, so no other caller is refused.
- "The repository's gates" are those `lilcaddie ci` judges: the gates of a named loop that can be judged from the repository alone, as the base defines them.
- Twelve is the most pieces the queue's driving brings back at once.
- The bound on combinations follows from splitting a failing batch in halves: it is linear in the number of candidates, not exponential.
- A person sees the change in a terminal only, so `has_ui` is false.

## Open questions

None.
