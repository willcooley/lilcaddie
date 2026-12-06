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
4. Read the specification once for each of these, looking only for what is
   unclear about that one thing: Behaviour in scope; Terms and data; What a person sees; Limits of speed, size and load; Failure cases; Who may do it; Other systems it meets; How done is recognised.
   Unclear means: a criterion two people would test differently; a missing
   case; one word used for two things; a choice that changes scope,
   security, privacy or what the user sees.
5. Choose the THREE that matter most. If there are fewer, use fewer. If there
   are none, say so and STOP.
6. Ask me those questions. For each: state the question, give two or three
   concrete answers labelled A, B, C, and say which you recommend and why.
7. STOP and wait for my answers.
8. After I answer: write each answer into `spec.md` as acceptance criteria in
   the WHEN … THE SYSTEM SHALL … form, remove every `[NEEDS CLARIFICATION]`
   marker the answer settles, and add each question and its answer, with the date, to the `## Clarifications` section
   of `spec.md`, in the form that section already uses. If the section is
   not there, add it. Then tell me exactly which lines changed.

Rules:

- You MUST NOT ask more than three questions.
- You MUST NOT ask a question that has an obvious reasonable default. Take
  the default and list it under "Assumptions" instead.
- You MUST NOT ask a question that `app_context` already answers.
- You MUST NOT edit any file except `spec.md`.
- You MUST NOT renumber existing `AC-` ids. Add new ones at the end.
- You MUST NOT answer your own questions and continue.
