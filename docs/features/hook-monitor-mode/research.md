# Monitor mode for hooks — research

## Question

When a guard is switched from refusing to only reporting, what shape do
established tools give the switch, and what do they do with what would have
been refused?

## Options

No package does this for lilcaddie's own hook: the question is one of
design, so every option is written by hand with what the repository has. The
three shapes found in use:

- **OPT-1** One switch for the whole guard with two positions, refuse or warn-and-record. No new dependency. This is Turnstile's `monitor` beside `enforce` (it has a third, `off`, which here is "hooks not installed").
- **OPT-2** Separate, independent modes that can be on together: enforce, audit (record only, silently) and warn (tell the caller only). No new dependency. This is Kubernetes Pod Security Admission.
- **OPT-3** An action chosen for each rule: deny, warn, or dry run. No new dependency. This is OPA Gatekeeper's `enforcementAction` on each constraint.

## Comparison

| Option                   | Weekly downloads            | Stars                                                  | Last release                     | Licence                 | Fits our code?                                                                                                                   | Cost of leaving later                  |
| ------------------------ | --------------------------- | ------------------------------------------------------ | -------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| OPT-1 (as in Turnstile)  | n/a: an idea, not a package | 0 (Turnstile)                                          | v0.1.6, 2026-10-27 (Turnstile)   | Apache-2.0 (Turnstile)  | yes: one setting beside `checkout.oneWriter`, one branch where a refusal is returned                                             | low: one setting, one record kind      |
| OPT-2 (as in Kubernetes) | n/a                         | not found: the Kubernetes repository was not looked up | not found                        | not found               | partly: three settings where the spec asks for one; "audit without warn" has no criterion                                        | medium: three settings to keep meaning |
| OPT-3 (as in Gatekeeper) | n/a                         | 4,306 (Gatekeeper)                                     | v3.23.1, 2026-08-27 (Gatekeeper) | Apache-2.0 (Gatekeeper) | no: the guard's rules are code paths, not named records a setting could point at, and the spec's non-goals rule out a mixed mode | high: every rule becomes a public name |

What each does with a would-be refusal:

- Turnstile's monitor mode warns and lets the edit through. Its reference does not say a warning is recorded. Where it cannot work out its own state it warns in monitor mode and blocks in enforce mode; where it cannot read the mode at all it blocks, because it cannot show that enforcement is off.
- Gatekeeper's dry run lists what would have been denied in the constraint's status, each entry marked with the action `dryrun`, so a would-be denial is told apart from a real one by a field on the same kind of record. Its warn action does the same and also answers the caller at once with the reason. A flag logs denials, dry runs and warnings together.
- Kubernetes keeps recording and telling apart: `audit` adds a note to the audit log and says nothing to the user, `warn` tells the user and records nothing.

## Recommendation

OPT-1, taking two things from the others: from Gatekeeper, that a would-be
refusal is the same kind of record as a refusal with a field saying which it
was, and that monitor mode both records and tells the caller (its `warn`,
not its `dryrun`); from Turnstile, that the mode must be read from something
the guard can trust, and a mode that cannot be read is treated as enforce.

What would change this recommendation: a need to trial one new rule while the
rest stay enforced (then OPT-3), or an owner who wants would-be refusals
recorded without the agent being told (then OPT-2's audit).

Not found out: whether Turnstile records its monitor warnings anywhere (its
reference does not say, and its code was not read); how often teams leave
such a mode on for good, which is the usual objection to having one.

## Sources

- https://github.com/PaperArmada/turnstile/blob/main/docs/reference.md — the three modes, what monitor does, and what the guard does when it cannot read its state. Read on 2026-12-03.
- https://github.com/PaperArmada/turnstile — stars, licence, latest release (from the GitHub API). Read on 2026-12-03.
- https://github.com/open-policy-agent/gatekeeper/blob/master/website/docs/violations.md — `dryrun` and `warn` enforcement actions, violations in the constraint's status, the log flag. Read on 2026-12-03.
- https://github.com/open-policy-agent/gatekeeper — stars, licence, latest release (from the GitHub API). Read on 2026-12-03.
- https://github.com/kubernetes/website/blob/main/content/en/docs/concepts/security/pod-security-admission.md — the enforce, audit and warn modes and that a namespace may set any or all. Read on 2026-12-03.
