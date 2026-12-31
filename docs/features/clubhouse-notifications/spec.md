# Notifications from Clubhouse — specification

## Summary

A Clubhouse server that is given the address of one incoming webhook posts a short message there each time a run comes to wait for a person, with a link to the run. A place that is slow or gone holds up nothing: the message is tried again for a while, and what went wrong is in the server's log. A server given no address posts nothing.

Words used here: the **place** is the webhook the server was given the address of. A **wait** begins each time a run comes to wait for a person, and ends when the run goes on or ends. A **message** is what the server posts for one wait. A message is **taken** when the place answers it with a status from 200 to 299.

## Acceptance criteria

What is told

- **AC-1** WHEN a record is kept that shows a new wait of a run THE SYSTEM SHALL post one message to the place within 15 seconds, where no other message is due.
- **AC-2** WHEN a message is posted THE SYSTEM SHALL name in it the repository, the loop and the phase the run waits in.
- **AC-3** WHEN the run a message is about is on tickets THE SYSTEM SHALL name in it the keys of the first five by number.
- **AC-4** WHEN a message is posted THE SYSTEM SHALL give in it the address of the run's page on this server.
- **AC-5** WHEN a message is posted THE SYSTEM SHALL leave out of it the run's goal, the reason it waits, the ticket's title and every other text of a record.
- **AC-6** WHEN a further record of a run is kept during a wait that was told THE SYSTEM SHALL post no message for it.
- **AC-7** WHEN a run waits, goes on and waits again THE SYSTEM SHALL post a message for the second wait, even where no record was received between the two.
- **AC-8** WHEN a message is posted THE SYSTEM SHALL send it as a JSON object whose one field, `text`, is the message.
- **AC-9** WHEN a name in a message holds a character other than a letter, a digit, a space, `.`, `_`, `/` or `-` THE SYSTEM SHALL write `?` in its place.
- **AC-10** WHEN a name in a message is longer than 100 characters THE SYSTEM SHALL cut it to 100.
- **AC-11** IF the server was given no address THEN THE SYSTEM SHALL post nothing for any wait, then or after an address is given later.

Where the place does not take it

- **AC-12** WHEN a record that shows a new wait is received while the place does not answer THE SYSTEM SHALL answer the checkout without waiting for the place.
- **AC-13** IF the place has not answered within 10 seconds THEN THE SYSTEM SHALL count the message as not taken.
- **AC-14** IF the place answers with a redirect THEN THE SYSTEM SHALL count the message as not taken, posting nothing to where it leads.
- **AC-15** IF a message is not taken THEN THE SYSTEM SHALL post it again after 1, 5, 15, 60 and 240 minutes, until it is taken.
- **AC-16** IF the sixth try of a message is not taken THEN THE SYSTEM SHALL give the message up.
- **AC-17** IF a wait is over when its message is about to be posted THEN THE SYSTEM SHALL not post it.
- **AC-18** IF the run's checkout was revoked when a message is about to be posted THEN THE SYSTEM SHALL not post it.
- **AC-19** WHEN the server is stopped before a message was taken and is started again THE SYSTEM SHALL post the message then.
- **AC-20** WHEN several messages are due THE SYSTEM SHALL post them one after another, at least one second apart.

What whoever installed the server sees

- **AC-21** WHEN the server starts with an address THE SYSTEM SHALL write in its log the host it posts to.
- **AC-22** WHEN a message is not taken THE SYSTEM SHALL write in its log which run it is about, why it was not taken, and when it is tried again or that it is given up.
- **AC-23** WHEN the server writes in its log THE SYSTEM SHALL leave out the address's path and query.
- **AC-24** IF the address is not an `https://` address, nor an `http://` address on this machine, of at most 2,048 characters without a name, password or fragment in it THEN THE SYSTEM SHALL refuse to start, naming the setting and what it takes without showing what was given.
- **AC-25** WHEN the setting is given empty THE SYSTEM SHALL treat it as not given.
- **AC-26** WHEN the server is installed with the compose file THE SYSTEM SHALL take the address from the same variable as without it.

## Non-goals

- Email, text messages, notices in the browser.
- More than one place, or a place for each project or person.
- Choosing which events are told. A run that fails, ends or is paused gives no message.
- Showing on the page, or letting anybody change there, whether messages are posted and where.
- Answering or approving a run from the place.
- Taking a message back once the run goes on.
- Signing what is posted. The address of a webhook is itself what lets the server post there.

## Assumptions

- The message holds names and no text that people or agents wrote. Whoever reads the chat may not be somebody the project is open to, and the server does not know who reads it. For the same reason the guide says that every repository's waits go to the one place.
- `{"text": "…"}` is what the incoming webhooks of the common chats take. A tool that needs another form needs something between.
- A run waits for a person where its state is `escalated`, as on the page "Needs you". A paused run was paused by a person, who knows.
- The address comes with the other settings from whoever installs the server, who may already have the server reach anything. So an address inside the organisation is allowed, and nobody who only signs in can give one.
- The five delays end after about five and a half hours. A place that is gone for longer has another problem than a missed message, and "Needs you" still lists the run.
- A message can be posted twice where the server is stopped after the place took it and before the server noted that. Twice is better than never.
- One server uses one storage, as its other limits assume.
- The first record a server receives of a run that already waits shows a new wait to that server.

## Open questions

None.
