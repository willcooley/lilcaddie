# A component kit with no strings attached — security review

## Threat model

The change replaces what the dashboard's page is drawn with. It touches only
code that runs in the browser, under `packages/viewer/src/web/`, the list of
packages that page is bundled from, and one build script that copies a
licence file. The server (`src/server.ts`), the check of who may act
(`src/act.ts`), the viewer's key (`src/key.ts`) and the checks of the data the
page receives (`src/api.ts`, `src/web/client.ts`) have no line changed: the
diff of those files is empty.

What an attacker could want here, and how they would reach it:

- Run script in the page, to act as the person looking at it (approve, end a
  run, read the record). The ways in are text the page shows that someone else
  wrote: a run's goal, a prompt, a ledger payload, a document, an agent's
  message. The kit's parts take that text only as React children or
  attributes, which React encodes; no file under `ui/` or in `kit.tsx` sets
  HTML from a string or evaluates text.
- Ship their code to people who build the page, through one of the three new
  packages (`@base-ui/react`, `lucide-react`, `class-variance-authority`) or
  what they depend on.
- Trick a person into pressing a control that does something else. The
  dialogs that confirm an action are the ones that matter: they still close
  only by their own state, and the action is still sent by `client.ts`.

No trust boundary moves: the page still talks only to the viewer's own
server, and the page's Content-Security-Policy (`default-src 'self'`,
`script-src 'self'`) is unchanged and still holds with the new bundle, which
loads with no console error.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                                                                                                                                                                | Result                        |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| A01 Broken Access Control                 | no       | No route, action or check of who is asking is changed: `git diff` of `src/server.ts`, `src/act.ts` and `src/key.ts` is empty. The buttons that act still go through `ActButton` and `act()` in `client.ts`.                                                                                                                                                                                                                                                   | Cannot arise from this change |
| A02 Security Misconfiguration             | yes      | The page's Content-Security-Policy header is unchanged, and the new bundle runs under it: no inline script, no script from another origin. `.gitleaksignore` is new and names two lines of built output only (SEC-1).                                                                                                                                                                                                                                         | pass                          |
| A03 Software Supply Chain Failures        | yes      | Each new package is on the npm registry under its exact name, is the project its repository says (mui/base-ui, lucide-icons/lucide, joe-bell/cva), is pinned to one exact version in `packages/viewer/package.json` and resolved in `pnpm-lock.yaml`, and none runs an install script. Trivy finds no HIGH or CRITICAL vulnerability in the lockfile. Three packages left: `@untitledui/icons`, `react-aria-components`, `tailwindcss-react-aria-components`. | pass                          |
| A04 Cryptographic Failures                | no       | The change holds no secret, key, hash or cipher and reads none; the passphrase field of the confirmation dialog is still `type="password"` with `autoComplete="off"`, and its value still goes only to `act()`.                                                                                                                                                                                                                                               | Cannot arise from this change |
| A05 Injection                             | yes      | Searched `ui/` and `kit.tsx` for `dangerouslySetInnerHTML`, `innerHTML` and `eval`: none. Text from a run reaches the page only as React children and attributes. The four links drawn as buttons take their address from `addressOf` and `formatRoute`, which build it from the page's own routes, as before.                                                                                                                                                | pass                          |
| A06 Insecure Design                       | no       | Nothing a caller can repeat or enlarge is added: no request, no loop over data from outside, no upload. Tables render the rows the server already limits.                                                                                                                                                                                                                                                                                                     | Cannot arise from this change |
| A07 Authentication Failures               | no       | How the page proves itself to the server (the key in its address) is untouched.                                                                                                                                                                                                                                                                                                                                                                               | Cannot arise from this change |
| A08 Software or Data Integrity Failures   | yes      | The copied source in `ui/` was ported by hand from shadcn/ui's published component files, not fetched at build time; the build still bundles only what is in the repository and the lockfile.                                                                                                                                                                                                                                                                 | pass                          |
| A09 Security Logging & Alerting Failures  | no       | The page writes no log and the change adds none; what the server records is untouched.                                                                                                                                                                                                                                                                                                                                                                        | Cannot arise from this change |
| A10 Mishandling of Exceptional Conditions | yes      | The two confirmation dialogs still show a refusal in a `role="alert"` paragraph from the error's message, and still cannot be closed while the action is under way (`if (!open && !working) onClose()`). No error is caught and dropped by the new code.                                                                                                                                                                                                      | pass                          |

## Scans

| Tool            | Command                                                                                            | Exit code                        | Findings                         |
| --------------- | -------------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------- |
| semgrep 1.187.0 | `semgrep scan --config p/default --error --metrics=off .`                                          | 0                                | none: 265 rules on 1067 files    |
| trivy 0.76.2    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0                                | none                             |
| gitleaks 8.30.1 | `gitleaks dir .`                                                                                   | 1, then 0 with `.gitleaksignore` | two, both false positives: SEC-1 |

## Findings

| ID    | Severity | OWASP | CWE     | Where                                                                         | Problem                                                                                                                                                                                                                                                                                                                              | Resolution                                                                                                                                                                   |
| ----- | -------- | ----- | ------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A02   | CWE-798 | `packages/viewer/web/diagrams.js:597`, `apps/cli/dist/viewer/diagrams.js:597` | Gitleaks' `generic-api-key` rule matches one line of minified diagram code in the viewer's built bundle, and the copy of that bundle in the CLI's build. Both files are build output that git does not track, the text is code (`…getCounts(),y=g.keyCount,…`), not a key, and the bundle that holds it is not changed by this work. | false positive. The owner chose on 2026-12-05 to add `.gitleaksignore` at the repository root with the two fingerprints and the reason, which is the way Gitleaks documents. |

## Verdict

pass: no Critical or High finding is open, and all three scanners exit 0
with the one false positive recorded and ignored by name.
