---
name: lilcaddie-security-scope
description: 'Use when a lilcaddie security run is in its scope phase: deciding what is assessed, what it protects, where its trust boundaries are, and which ASVS level it is held to.'
---

# Scope

Decide exactly what is being assessed, what it protects and how much assurance it needs. An assessment without a scope finds what is easy to find, not what matters.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `scope`. If it is not, STOP: you are using the wrong skill.
2. Read the goal that `loop_status` shows.
3. Read the repository's top-level README and the list of its top-level folders.

## 2. Write

Exactly one file: `docs/security/<slug>/scope.md`. And three outputs: `slug`, `asvs_level`, `has_ui`.

Use exactly these headings, in this order:

```markdown
# <Assessment name> — scope

## Target

The code assessed: the folders, services, entry points. And the version or commit.

## Assets

What an attacker would want: user data, credentials, money, availability, the ability to act as someone else.

## Trust boundaries

Where data crosses from less trusted to more trusted: the browser to the server, one service to another, the server to the database, a webhook from a third party.

## ASVS level

L1, L2 or L3, and why. L1 is the minimum for any application; L2 is what most applications should reach; L3 is for applications whose compromise would cause serious harm.

## Out of scope

What is not assessed, and why: third-party services, infrastructure, the build system.

## Capabilities

- handles-passwords
- has-sessions
- serves-http
```

## 3. Steps

1. Choose a slug: two to four words, lower case, hyphens, starting with a letter. Example: `api-auth-review`.
2. Call `output_set` with key `slug` and that value. Do this BEFORE writing any file.
3. Write "Target" with exact folder paths and the current commit (`git rev-parse HEAD`).
4. Write "Assets" and "Trust boundaries".
5. Choose the ASVS level from the assets: L3 if a compromise would cause serious harm to people (health, money, safety, identity); L2 for anything that holds personal data or accounts; L1 otherwise. Write it and the reason.
6. Call `output_set` with key `asvs_level` and exactly one of `L1`, `L2`, `L3`.
7. Under "Capabilities", list each capability the work has, one tag to a bullet: `handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or a tag of the project’s own pack. `standards_explain` says what a tag means. Write `- none` when it has none. The tags pull in the rule packs from published standards that the work is checked against; a tag left out is found by a scan of the code and fails the gate.
8. Call `output_set` with key `has_ui`: the boolean `true` if the target has a user interface, otherwise `false`.
9. Call `loop_advance`.

## 4. You MUST

- Name every entry point an attacker could reach: routes, forms, uploads, queues, scheduled jobs, command-line arguments.
- Choose the level from the assets, not from how much work it is.

## 5. You MUST NOT

- You MUST NOT assess anything the user has not authorised. Only code in this repository, and only running systems the user names as theirs.
- You MUST NOT run any scanner in this phase.
- You MUST NOT change any code in this phase.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The target includes a running system, and the user has not confirmed it is theirs to test.
- It is unclear what data the target holds.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set and matches `^[a-z][a-z0-9-]*$`.
- `docs/security/<slug>/scope.md` exists, with the sections "Target", "Assets", "Trust boundaries", "ASVS level", "Out of scope", none empty.
- It has a "Capabilities" section listing one tag to a bullet, or `- none`.
- Where the project uses rule packs: lilcaddie has fixed what the work owes, from the tags under "Capabilities".
- The `asvs_level` and `has_ui` outputs are set.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The threat model works from these assets and trust boundaries.
