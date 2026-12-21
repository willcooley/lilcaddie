# Honest verdicts — code review

## Scope

The eighth review: the two changes made since the seventh review approved the work (R-155..R-158), both in answer to the security phase's scanners.

- `packages/core/src/engine/rebuild.test.ts`: the helper that built a regular expression from a word (Semgrep's ReDoS rule, SEC-11) became `wordsOf`, a split into words, and its 17 assertions became `toContain` checks.
- `.gitleaks.toml` (new): the default Gitleaks rules, passing over `.claude/worktrees/` (SEC-10), with the owner's agreement.

Reviewed against `security.md`, `architecture.md` and the seventh review. The reviewer did not write either change; it reasoned each assertion against the old one, ran the test file (14 passed), named changes to `rebuild.ts` that make assertions fail (a waiver row reported by its link column instead of `state`; `message` left out of the fields that cannot be compared), and ran `gitleaks dir .` with and without the allowlist (exit 0, "no leaks found"; 14 worktree hits without it).

## Findings

| ID    | Severity | Where              | Problem                                                                                                                                                                                                    | Recommendation                                                                                                   |
| ----- | -------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| R-159 | Minor    | `.gitleaks.toml:9` | The path is anchored at the start, so it holds only for a scan run from the repository root (`gitleaks dir .`, as every loop sets); a scan given the checkout's absolute path still reports the worktrees. | Leave it, or match `(^\|[\\/])\.claude[\\/]worktrees[\\/]`; say in the comment that the scan runs from the root. |
| R-160 | Minor    | `.gitleaks.toml:4` | No `minVersion`: a Gitleaks older than the `[[allowlists]]` table may ignore it without saying so.                                                                                                         | Add `minVersion` under `[extend]`.                                                                               |

Each new assertion passes and fails on the same text as the old one: every word is made of word characters only, so a whole word between `\b` boundaries is exactly a piece of the split on `\W+`, with underscores, digits, the start and end of the text, case and an absent detail treated alike. Noted, not a finding: most of these word assertions are implied by the exact sentence asserted beside them, as before.

## Verdict

approve: no Critical or Important finding is open; the two findings are Minor.
