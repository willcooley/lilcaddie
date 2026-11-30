---
description: 'Find and ask the open questions in the current feature specification'
---

Find what is unclear in the current feature's specification, and ask me.
$ARGUMENTS

Follow these steps exactly, in order.

1. Call `loop_status`. Find the feature's folder from the `slug` output.
2. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.
3. Read `idea.md` and `spec.md` in that folder. If `spec.md` does not exist,
   STOP and tell me the run has not reached the specification phase.
4. Look for exactly these problems: a criterion two people would test
   differently; a missing failure case; one word used for two things; a
   choice that changes scope, security, privacy or what the user sees.
5. Choose the THREE that matter most. If there are fewer, use fewer. If there
   are none, say so and STOP.
6. Ask me those questions. For each: state the question, give two or three
   concrete answers labelled A, B, C, and say which you recommend and why.
7. STOP and wait for my answers.
8. After I answer: write each answer into `spec.md` as acceptance criteria in
   the WHEN … THE SYSTEM SHALL … form, remove every `[NEEDS CLARIFICATION]`
   marker the answer settles, and tell me exactly which lines changed.

Rules:

- You MUST NOT ask more than three questions.
- You MUST NOT ask a question that has an obvious reasonable default. Take
  the default and list it under "Assumptions" instead.
- You MUST NOT ask a question that `app_context` already answers.
- You MUST NOT edit any file except `spec.md`.
- You MUST NOT renumber existing `AC-` ids. Add new ones at the end.
- You MUST NOT answer your own questions and continue.
