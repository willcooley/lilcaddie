---
name: lilcaddie-security-threat-model
description: 'Use when a lilcaddie security run is in its threat-model phase: listing how each trust boundary could be attacked, by STRIDE, before looking for vulnerabilities.'
---

# Threat model

Work out how the target could be attacked before looking for bugs, so the review looks where the danger is. Every threat listed here must be answered by the end of the run.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `threat-model`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/security/<slug>/scope.md`.
3. Read the code at each entry point the scope names, enough to follow one request through it.

## 2. Write

Exactly one file: `docs/security/<slug>/threat-model.md`.

Use exactly these headings, in this order:

```markdown
# <Assessment name> — threat model

## Data flow

1. The browser sends a sign-in form to `POST /login`.
2. …

## Threats

| ID   | Boundary          | STRIDE    | Threat                               | Existing control                   |
| ---- | ----------------- | --------- | ------------------------------------ | ---------------------------------- |
| TM-1 | browser → server  | Spoofing  | A stolen session cookie is replayed  | Cookie is `HttpOnly`; not `Secure` |
| TM-2 | server → database | Tampering | An order id from the URL reaches SQL | Parameterised query                |

## Abuse cases

How a legitimate user could misuse the system: changing an id in a URL, repeating a request, uploading a hostile file.
```

## 3. Steps

1. Write "Data flow" as numbered steps following data across each trust boundary in the scope.
2. For EACH trust boundary, consider each STRIDE threat: Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege.
3. Write one row per real threat, numbered `TM-1`, `TM-2`, … with the control that exists today, read from the code. Write "none" where there is none.
4. Write "Abuse cases".
5. Call `loop_advance`.

## 4. You MUST

- Read each "existing control" from the code. Name the file.
- Cover every trust boundary in the scope.

## 5. You MUST NOT

- You MUST NOT judge a threat "unlikely" and leave it out. List it; triage happens later.
- You MUST NOT test or exploit anything in this phase.
- You MUST NOT change any code in this phase.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot follow a request through a boundary in the scope.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/security/<slug>/threat-model.md` exists, with the sections "Data flow", "Threats", "Abuse cases", none empty.
- It contains at least one id of the form `TM-<number>`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The findings phase must answer every `TM-` id, as a finding or as mitigated with evidence. A gate checks it.
