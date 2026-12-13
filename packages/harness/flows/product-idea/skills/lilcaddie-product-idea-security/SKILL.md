---
name: lilcaddie-product-idea-security
description: 'Use when a lilcaddie product-idea run is in its security phase: listing the data the product would hold, the privacy and legal duties that brings, how it could be abused, and the security it would need, before a brief is written.'
---

# Security and privacy

Work out, before anything is built, what the product would be trusted with and how it could be abused. A product that cannot be made safe at a reasonable cost should stop here, not after it is built.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `security`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/products/<slug>/problem.md`, `docs/products/<slug>/solution.md` and `docs/products/<slug>/scope.md`.

## 2. Write

Exactly one file: `docs/products/<slug>/security.md`.

Use exactly these headings, in this order:

```markdown
# <Product name> — security and privacy

## Data handled

| Data | Whose | Why it is needed | How sensitive |
| ---- | ----- | ---------------- | ------------- |

## Privacy and regulation

The duties that data brings (for example GDPR, CCPA, HIPAA, PCI DSS, children's data), and which apply. "Not known" where a lawyer must answer.

## Abuse cases

- **AB-1** Someone files false reports to send runners onto a closed trail.
- **AB-2** …

## Security requirements

What the first version must do to be safe: who may see and change what, how people sign in, what is encrypted, what is logged. Relate each to the OWASP Top 10:2025 category it guards against (A01 to A10) where one applies.
```

## 3. Steps

1. List every piece of data the first version would collect, store or show, in "Data handled".
2. Write "Privacy and regulation". Write "Not known" where only a lawyer can say. Do not guess at the law.
3. List the ways the product could be misused, numbered `AB-1`, `AB-2`, …: by its users, by outsiders, by someone who gains access.
4. Write "Security requirements": for each abuse case, what the product must do to prevent or limit it, and the OWASP Top 10 category it relates to.
5. Call `loop_advance`.

## 4. You MUST

- Include at least one abuse case by a legitimate user, not only by an outsider.
- Name the most sensitive piece of data plainly.

## 5. You MUST NOT

- You MUST NOT give legal advice. Name the regulation and say a lawyer must confirm it.
- You MUST NOT choose security technologies or products. That belongs to the feature runs.
- You MUST NOT play down a risk because it is inconvenient for the idea.
- You MUST NOT write, change or read source code in this flow. It produces documents only.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The product would hold health, payment, children's or government-identity data. Tell the user: this changes the cost of the idea and needs specialist advice.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/products/<slug>/security.md` exists, with the sections "Data handled", "Privacy and regulation", "Abuse cases", "Security requirements", none empty.
- It contains at least one id of the form `AB-<number>`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The brief must carry the most serious abuse case and the privacy duties into "Risks". The audit checks it does.
