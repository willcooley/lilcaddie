# Handing a ticket to an agent — research

## Question

How does a checkout prove to the server which checkout it is when it asks for a ticket?

## Options

- **OPT-1** Sign one more message in the form the repository already has: canonical JSON with a `type` of its own, signed with the checkout's Ed25519 key. No new dependency.
- **OPT-2** Sign the request by the standard for HTTP message signatures, RFC 9421, with the package `http-message-signatures` in lilcaddie, and check it on the server.
- **OPT-3** The same with the package `http-signature`, which implements the older draft of that idea.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence | Fits our code?                                                                                 | Cost of leaving later                                      |
| ------ | ---------------- | ----- | ------------ | ------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| OPT-1  | n/a              | n/a   | n/a          | n/a     | yes: the server has `isSignedBy` and three messages like it, lilcaddie has the other half      | none                                                       |
| OPT-2  | 83,117           | 19    | 2026-12-25   | ISC     | partly: it covers lilcaddie only; the Kotlin server would need its own reader of the same form | medium: checkouts of several versions would speak two ways |
| OPT-3  | 18,769,605       | 405   | 2023-11-15   | MIT     | no: it follows the draft and not the RFC, and the server would need its own reader too         | medium: as OPT-2                                           |

Two pages bear on the rest of the design, whichever is chosen.

- RFC 9421, section 7.2.2, warns that a signature that was overheard can be used again, and names a time and a value used once as ways to limit it. The form the repository has carries a time and is refused after 5 minutes. A reading that is repeated changes nothing on the server and gives its answer only to whoever repeats it, who had to overhear an encrypted connection first.
- OWASP's page on prompt injection (LLM01) says that text from outside should be kept apart and clearly marked as untrusted, that a program should hold no more rights than it needs, and that a person should approve what is risky. That speaks for marking the ticket's words as quoted, for giving a checkout only the tickets of its repository, and for leaving every approval where it is.

## Recommendation

OPT-1, because both sides already hold it, it is tested, and a message of its own type cannot be passed off as another. What would change this recommendation: a third kind of client that is not lilcaddie and has to ask the server for something.

Not found out: whether a maintained Kotlin or Java library reads RFC 9421 with Ed25519. It was not looked for, since OPT-1 needs none.

## Sources

- https://registry.npmjs.org/http-message-signatures — name, last release, licence, repository. Read on 2026-12-29.
- https://api.npmjs.org/downloads/point/last-week/http-message-signatures — downloads, 22 to 28 December 2026. Read on 2026-12-29.
- https://api.github.com/repos/dhensby/node-http-message-signatures — stars, upkeep. Read on 2026-12-29.
- https://registry.npmjs.org/http-signature — name, last release, licence, repository. Read on 2026-12-29.
- https://api.npmjs.org/downloads/point/last-week/http-signature — downloads, the same week. Read on 2026-12-29.
- https://api.github.com/repos/TritonDataCenter/node-http-signature — stars, last push in 2023. Read on 2026-12-29.
- https://www.rfc-editor.org/rfc/rfc9421.txt — section 7.2.2 on replay. Read on 2026-12-29.
- https://genai.owasp.org/llmrisk/llm01-prompt-injection/ — how to treat text from outside. Read on 2026-12-29.
