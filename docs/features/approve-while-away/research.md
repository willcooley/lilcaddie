# Approve while away — research

## Question

Where does the proof that the owner agreed come from, when they hold only a
phone and every program on the computer may be an agent's?

An agent here runs as the owner: it can read the owner's files, start servers
and relay messages. So a proof counts only if nothing on the computer could
have made it, and it is worth what the phone's screen truthfully showed.

## Options

- **OPT-1** The page this computer serves, widened. Keep the passkey and the page of `lilcaddie device listen`; add decisions and rejections; allow it where the record is not in the sandbox. No new dependency. The owner installs a private network (Tailscale is one) on the computer and the phone, and starts the page before leaving.
- **OPT-2** A signing page on the project's own website. The agent's chat shows a link; the page, which comes from GitHub and not from this computer, shows what the link asks and the phone signs exactly that text with its passkey; the page gives a code, which the owner pastes into the chat and the agent hands in. No new dependency, no network to set up, nothing left running.
- **OPT-3** The viewer's buttons over the private network, with the signing key's passphrase typed on the phone. No new dependency.
- **OPT-4** A six-digit code from an authenticator app, with the `otplib` package or written here.
- **OPT-5** OPT-1 or OPT-2 with the `@simplewebauthn/server` package checking the passkey in place of the check that is here.
- **OPT-6** Build nothing: a terminal on the phone, by an SSH app over a private network, where `lilcaddie approve` already works.

## Comparison

| Option | Weekly downloads                      | Stars | Last release | Licence | Can an agent make the proof?                                          | Can an agent change what the phone shows?                         | Fits our code?                                   | Cost of leaving later                     |
| ------ | ------------------------------------- | ----- | ------------ | ------- | --------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------- |
| OPT-1  | n/a                                   | n/a   | n/a          | n/a     | no: the key is in the phone                                           | yes, outside the sandbox: it can replace or stand in for the page | yes: extends `packages/core/src/device`          | low                                       |
| OPT-2  | n/a                                   | n/a   | n/a          | n/a     | no: the key is in the phone                                           | only by changing the public website                               | yes: same passkey check; one static page         | low: remove the page, un-enroll the phone |
| OPT-3  | n/a                                   | n/a   | n/a          | n/a     | yes, once it has caught the passphrase                                | yes                                                               | partly: undoes the owner's choice of 2026-12-04  | low                                       |
| OPT-4  | 5,421,186 (`otplib`)                  | 2,320 | 2026-10-31   | MIT     | yes: the computer must hold the same secret                           | yes: a code says nothing of what it is for                        | no                                               | low                                       |
| OPT-5  | 14,698,293 (`@simplewebauthn/server`) | 2,423 | 2026-12-15   | MIT     | as OPT-1 or OPT-2                                                     | as OPT-1 or OPT-2                                                 | yes, but 10 dependencies for a check that exists | medium                                    |
| OPT-6  | n/a                                   | n/a   | n/a          | n/a     | as at the keyboard today: only a marker in the process says who it is | as at the keyboard                                                | yes: no change                                   | none                                      |

What decides it:

- **OPT-4 fails the goal.** The standard has both sides hold the same secret,
  so an agent that can read the owner's files can work the code out.
- **OPT-3 fails it more slowly.** A passphrase is a secret that can be used
  again, typed into a page of a computer the agent also runs on.
- **OPT-1 and OPT-2 both keep the key in the phone.** They differ in who
  tells the phone what it is signing. OWASP's guidance is that the person must
  see the data they authorize (what you see is what you sign), with one
  credential for each operation, valid for a limited time. In OPT-1 the
  computer tells it; that is why the owner limited it to the sandbox in
  November. In OPT-2 the phone hashes the very text it shows, with code this
  computer did not supply.
- **OPT-2 needs no way into the computer.** Remote Control keeps the session
  running here and carries the chat; the link and the code are chat messages.

Risks of OPT-2, plainly:

1. **The website becomes part of what is trusted.** Whoever can publish to it
   can show the phone something false. It is published only from `main`. Every
   page at `willcooley.github.io` shares the passkey's name, whatever project it
   belongs to: today only `lilcaddie` has one. An agent holding the owner's
   GitHub login could try to publish; the repository's review rule on
   `develop`, and what protects `main`, are what stand in its way.
2. **The words are still the agent's.** The phone shows truly what the record
   says; if an agent wrote a misleading question, the phone shows that question.
   This is so at the terminal too.
3. **It is the first answer an agent may hand in.** Today every answer is
   refused inside an agent's process. This would let one through when, and
   only when, it carries a proof by an enrolled phone. `approve` and `reject`
   stay refused.
4. **The request travels in the chat and stays in the phone's browser
   history.** It is in the part of the address a browser does not send to a
   website. The question and reason are already in the chat.
5. **One paste for each answer**, of several hundred characters.

Common to OPT-1 and OPT-2: the phone is enrolled once at the computer, so
neither helps with a run that waits now; and from then on every approval in
that repository needs a signature, one typed at the terminal included, so the
owner also makes and enrolls an ordinary signing key.

## Recommendation

OPT-2. It is the only one that works from a chat with nothing installed or
left running, and it answers what limited phone approval to the sandbox: the
page no longer comes from the computer the agent is on. What would change this:
the owner not wanting the public website to be part of what is trusted, which
points to OPT-1 with the record kept in the sandbox; or wanting something with
no code to write, which points to OPT-6.

Could not be found out: how a real phone behaves on this page, and whether an
in-app browser opened from the Claude app offers passkeys. If it does not, the
link has to be opened in the phone's own browser.

## Sources

Read on 2026-12-20:

- https://web.dev/articles/webauthn-rp-id — a passkey's site name must be the page's host or a parent that is not a public suffix; `user.github.io` is given as an allowed one.
- https://publicsuffix.org/list/public_suffix_list.dat — `github.io` is on the list, so one account's pages cannot use another's passkeys.
- https://www.w3.org/TR/webauthn-3/ — a credential is scoped to its relying party and origin.
- https://tailscale.com/docs/features/tailscale-serve — serves a local port over https inside a private network; needs https certificates enabled there.
- https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html — what you see is what you sign; unique, time-limited credentials for each operation.
- https://www.rfc-editor.org/rfc/rfc6238.txt — the prover and verifier share the same secret, or a way to derive it (R2).
- https://code.claude.com/docs/en/remote-control.md — the session keeps running on the person's machine; the phone is a window into it.
- https://registry.npmjs.org/@simplewebauthn%2fserver — version 14.2.1, its date, licence, ten dependencies and repository.
- https://registry.npmjs.org/otplib — version 13.6.0, its date, licence and repository.
- https://api.npmjs.org/downloads/point/last-week/@simplewebauthn/server — downloads for 2026-12-13 to 2026-12-19.
- https://api.npmjs.org/downloads/point/last-week/otplib — downloads for the same week.
- https://github.com/MasterKale/SimpleWebAuthn — stars, not archived, last pushed 2026-12-16.
- https://github.com/yeojz/otplib — stars, not archived, last pushed 2026-12-16.
