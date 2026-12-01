---
description: 'Audit the current lilcaddie run for gaps and contradictions, changing nothing'
---

Audit the current lilcaddie run. $ARGUMENTS

This command is read-only.

1. Call `loop_status`. Find the run's folder under `docs/` from the `slug`
   output and the loop's name.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
3. Read every document that exists in that folder, in full.
4. Find the numbered items the run is held to: `AC-` ids in a feature or a
   bug, `B-` ids in a migration or technical-debt run.
5. Check, and record a finding for each failure:
   - no document contradicts what `app_context` says about how this
     application is put together, built and tested
   - every such id has a task in `plan.md`, if that file exists
   - every such id has a test in `tests.md`, if that file exists
   - every such id has a row in `verification.md` and in `audit.md`, if
     those files exist
   - no task or test serves no numbered item
   - no file is listed under two work units in `plan.md`
   - every file in `plan.md` that did not exist before the run has a line
     under "File placement" in `architecture.md`, if that file exists
   - no document of the run says existing code does something that the
     code, opened and read, does not do
   - every finding in `review.md` has a resolution, if that file exists
6. Report one table with the columns: ID, Severity (Critical, Important or
   Minor), Where, Problem, Which phase fixes it.
7. End with one line: "On track" or "Not on track", and the reason.

Rules:

- You MUST NOT create, edit or delete any file.
- You MUST NOT record anything or advance the run.
- You MUST NOT fix what you find. Name the phase where it is fixed.
- You MUST NOT invent a finding. "No findings" is a valid report.
