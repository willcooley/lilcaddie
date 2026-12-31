# Notifications from Clubhouse — research

## Question

How does the server get a message to a webhook, later and more than once where it must, without holding up a record or losing the message when it is stopped?

## Options

- **OPT-1** By hand with what the server has: a table in its PostgreSQL written in the record's transaction, one thread that posts what is due, and the JDK's HTTP client. No new dependency.
- **OPT-2** `com.github.kagkarlsson:db-scheduler`: a library that keeps tasks in one table and runs them, with retries.
- **OPT-3** Quartz (`org.quartz-scheduler:quartz`) with its storage in the database.
- **OPT-4** A chat's own client, such as `com.slack.api:slack-api-client`, posting from a background thread.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence    | Fits our code?                                                          | Cost of leaving later     |
| ------ | ---------------- | ----- | ------------ | ---------- | ----------------------------------------------------------------------- | ------------------------- |
| OPT-1  | n/a              | n/a   | n/a          | n/a        | yes: the same transaction, clock and tests as everything else           | none                      |
| OPT-2  | not found        | 1,701 | 2026-11-29   | Apache-2.0 | partly: a table in its own form, its own polling thread and clock       | low: a table and one task |
| OPT-3  | not found        | 6,760 | 2025-12-01   | Apache-2.0 | poorly: a set of tables of its own for one kind of work                 | medium                    |
| OPT-4  | not found        | 605   | 2026-12-18   | MIT        | poorly: one chat alone, and it keeps nothing when the server is stopped | low                       |

What is posted, whichever option:

- Slack takes a JSON object with `text`, answers 200 when it was posted, and an error status with a word when not. It says to replace `&`, `<` and `>`, and reads `<!channel>` as a call to everybody in the channel. It allows one message a second to a webhook and answers 429 above that.
- Mattermost takes the same, says its webhooks are compatible with Slack's, needs `text`, and needs the content type `application/json`.
- Google Chat takes a JSON object with `text`; its address carries a key and a token in the query.
- Discord has an address ending in `/slack` that takes Slack's form. Its own page does not list which fields; pages of others disagree about `text`.
- Microsoft Teams took its older webhooks away in May 2026. The workflows in their place take a card, not a `text`. It needs something between, or a form of its own later.

## Recommendation

OPT-1. There is one kind of work, one row to a run, and it has to be written in the transaction that keeps the record. A library brings a table and a thread that the code would have anyway. If the server later has several kinds of work of its own, or several servers share one storage, OPT-2 is the one to take.

One field, `text`, with no character a chat gives a meaning, is what most of them take. A form for Teams is worth a setting of its own if somebody asks for it.

## Sources

- https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/ — the form, the 200, the errors. Read through a search on 2026-12-29.
- https://docs.slack.dev/messaging/formatting-message-text/ — the three characters, the calls to a channel. Read through a search on 2026-12-29.
- https://docs.slack.dev/apis/web-api/rate-limits/ — one a second, 429. Read through a search on 2026-12-29.
- https://developers.mattermost.com/integrate/webhooks/incoming/ — compatible with Slack's, `text`, the content type. Read through a search on 2026-12-29.
- https://developers.google.com/workspace/chat/quickstart/webhooks — `text`, the key and token in the query. Read through a search on 2026-12-29.
- https://docs.discord.com/developers/resources/webhook — the address in Slack's form. Read through a search on 2026-12-29.
- https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/connectors-using — the older webhooks are gone; cards. Read through a search on 2026-12-29.
- https://github.com/kagkarlsson/db-scheduler — stars, release v17.3.0, licence, from GitHub's API on 2026-12-29.
- https://github.com/quartz-scheduler/quartz — stars, release v2.5.2, licence, from GitHub's API on 2026-12-29.
- https://github.com/slackapi/java-slack-sdk — stars, release v1.61.0, licence, from GitHub's API on 2026-12-29.

Not found: the weekly downloads of any of the three, which Maven Central does not show. Not tried: a message to a real chat.
