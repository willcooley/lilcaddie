# Clubhouse forwarding base — scans

Run on 2026-12-14 over the whole checkout at commit `688f77c`, which holds the
target named in `scope.md`. The commands are the loop file's own, with a
machine-readable report added.

## Tools

| Tool     | Version | Command                                                                                                                                    | Exit code |
| -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| semgrep  | 1.187.0 | `semgrep scan --config p/default --error --metrics=off --json --output scans/semgrep.json .`                                               | 0         |
| trivy    | 0.76.2  | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress --format json --output scans/trivy.json .` | 0         |
| gitleaks | 8.30.1  | `gitleaks dir --report-format json --report-path scans/gitleaks.json .`                                                                    | 0         |

## Results

| Tool     | Findings | High or critical | Report                |
| -------- | -------- | ---------------- | --------------------- |
| semgrep  | 0        | 0                | `scans/semgrep.json`  |
| trivy    | 0        | 0                | `scans/trivy.json`    |
| gitleaks | 0        | 0                | `scans/gitleaks.json` |

What the numbers do and do not cover:

- **semgrep** ran 265 rules over 1,325 files tracked by git. It could not
  fully parse three files and reported that as warnings, not findings:
  `apps/cli/src/commands/sandbox.ts`, `apps/cli/src/commands/sandbox_desk.ts`
  and `site/run-graph.js`. None is in the target. One file over 1 MB was
  skipped.
- **semgrep findings are suppressed in the source** by `nosemgrep` comments in
  18 files. Three are in or beside the target and are read in the manual
  review: `packages/viewer/src/worktrunk.ts:69` and
  `apps/cli/src/commands/view.ts:36` (starting a child process), and
  `packages/viewer/src/web/index.html:14` (a script tag without an integrity
  attribute). A count of zero therefore means "nothing unsuppressed".
- **trivy** read one dependency file, the pnpm lockfile, and reports only
  findings rated high or critical, as the loop file's command asks. Lower
  ratings were not listed.
- **gitleaks** scanned about 43 MB of files in the folder, not the history of
  commits.

## Not run

- **osv-scanner**: the loop file leaves its command empty.
- **zap** (dynamic scan): the loop file leaves its command empty, and the
  scope names no running system.
