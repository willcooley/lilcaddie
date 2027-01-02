# Clubhouse run documents — specification

## Summary

A repository can let the documents its runs write leave the machine for its Clubhouse server. A person switches that on for the repository; it is off until they do, whatever level the repository's records are sent at. Once on, a run's documents follow its record to the server, while the run is under way as well as when it ends, and whoever may see the run there lists them on the run's page and reads each as text.

Words used here: the _documents of a run_ are the files its loop rendered as artifacts and the text files in the run's own folder of documents, as the run's page of the local viewer lists them today. _Documents are on_ for a repository where a person chose so; otherwise they are _off_. A _set_ is all the documents of one run as sent at one time. A _sending_ is one line of what `lilcaddie clubhouse sent` lists: a record of a run, sent whenever the run changes, with the documents that went with it. A document is _left out_ where it is listed but not sent. A _linked checkout_ is one the server knows and has not revoked. The _reader_ is whoever signed in with the reader's key.

## Acceptance criteria

Choosing

- **AC-1** WHEN a person runs `lilcaddie clubhouse documents on` THE SYSTEM SHALL keep, for everyone who works in the repository, that documents are on.
- **AC-2** WHEN a person runs `lilcaddie clubhouse documents off` THE SYSTEM SHALL keep that documents are off.
- **AC-3** WHEN nobody has chosen THE SYSTEM SHALL treat documents as off.
- **AC-4** IF an agent runs `lilcaddie clubhouse documents on` or `off` THEN THE SYSTEM SHALL refuse as it refuses an agent the choice of a level, changing nothing.
- **AC-5** IF the word given is neither `on` nor `off` THEN THE SYSTEM SHALL refuse, saying which words it takes, changing nothing.
- **AC-6** WHEN documents are off THE SYSTEM SHALL send no document, at the level `results` as at `full`.
- **AC-7** WHEN the level is `off` THE SYSTEM SHALL send no document, whether documents are on or off.
- **AC-8** WHEN documents are on and the level is `results` THE SYSTEM SHALL send the documents, the record staying as `results` makes it.
- **AC-9** WHEN `lilcaddie clubhouse documents` is run with no word THE SYSTEM SHALL say whether documents are on or off, changing nothing.
- **AC-51** WHEN a person switches documents on while the level is `off` THE SYSTEM SHALL say that nothing is sent until a level is chosen.

Which documents

- **AC-10** WHEN the documents of a run are gathered THE SYSTEM SHALL take the files the run rendered as artifacts.
- **AC-11** WHEN the documents of a run are gathered THE SYSTEM SHALL take the text files in the run's own folder of documents.
- **AC-12** WHEN the documents of a run are gathered THE SYSTEM SHALL take no file outside the repository, whatever a recorded name says.
- **AC-13** IF a document is larger than 512 KiB THEN THE SYSTEM SHALL leave it out, naming it as left out for its size.
- **AC-14** IF a document is not text THEN THE SYSTEM SHALL leave it out, naming it as left out for not being text.
- **AC-15** IF a run has more than 80 documents THEN THE SYSTEM SHALL send the first 80 in the order the local viewer lists them, naming the rest as left out for their number.
- **AC-16** IF a document that was listed is gone when it is to be read THEN THE SYSTEM SHALL leave it out, naming it as left out for being gone.
- **AC-17** WHEN a document is sent THE SYSTEM SHALL replace in its text whatever lilcaddie recognises as a secret in recorded text, as it does in a record.
- **AC-18** WHEN `lilcaddie clubhouse preview <run-id> --documents` is run THE SYSTEM SHALL list each document of the run with its size, and each one left out with why, sending nothing.
- **AC-52** IF a document's text is longer than 200,000 characters THEN THE SYSTEM SHALL send its first 200,000, followed by a line that says how many were not kept, as a record does with such a text.
- **AC-53** IF a document's name is longer than 400 characters, or holds a backslash or a character a reader would not see, THEN THE SYSTEM SHALL leave the document out, naming it as left out for its name.
- **AC-49** IF the documents of a run would make a set larger than 16 MiB THEN THE SYSTEM SHALL leave out documents from the end of the list until it is not, naming each as left out for the size of the set.

Sending

- **AC-19** WHEN the record of a run is taken by the server and documents are on THE SYSTEM SHALL send the run's documents, as they are on disk then, in one set after it.
- **AC-50** WHEN a run's documents are those of the set the same server took last from this checkout for that run THE SYSTEM SHALL not send them again.
- **AC-20** WHEN a run has no document THE SYSTEM SHALL send no set.
- **AC-21** IF the server does not answer, or answers that it cannot take the set now, THEN THE SYSTEM SHALL keep the run's sending as waiting, to be tried again with the next sending.
- **AC-22** IF the server refuses the set THEN THE SYSTEM SHALL record the refusal with the server's answer, keep the record as sent and try a set again only with a later record of the run.
- **AC-23** WHEN a run this checkout holds only as a bundle is sent THE SYSTEM SHALL send no document of it.
- **AC-24** WHEN `lilcaddie clubhouse sent` lists a sending THE SYSTEM SHALL say how many documents the server holds with it, or that they were refused.
- **AC-25** WHEN a set is sent THE SYSTEM SHALL sign it as it signs a record, for the same server, checkout and time.

Receiving

- **AC-26** WHEN a linked checkout sends a set for a run whose record the server holds THE SYSTEM SHALL keep the set as that run's documents.
- **AC-27** WHEN a set arrives for a run that has one THE SYSTEM SHALL keep the new set in place of the old.
- **AC-28** IF a set is not signed by a linked checkout, for this server and within the time a record's signature is good for, THEN THE SYSTEM SHALL refuse it as it refuses such a record, keeping nothing.
- **AC-29** IF a set names a run whose record the server does not hold for that checkout THEN THE SYSTEM SHALL refuse it with status 409, keeping nothing.
- **AC-30** IF a set holds more than 80 documents, a document of more than 512 KiB, or more than 16 MiB in all, THEN THE SYSTEM SHALL refuse it with status 413, keeping nothing.
- **AC-31** IF a set is not of the agreed form, or names a file by anything but a path inside the repository of at most 400 characters, or names one file twice, THEN THE SYSTEM SHALL refuse it with status 400, keeping nothing.
- **AC-32** IF a document's text holds a NUL character THEN THE SYSTEM SHALL refuse the set with status 400, keeping nothing.
- **AC-33** WHEN a set is kept THE SYSTEM SHALL count its bytes against what the checkout may store, with its records.
- **AC-34** IF keeping a set would take the checkout past what it may store THEN THE SYSTEM SHALL refuse it as it refuses such a record, keeping the set held before.
- **AC-35** IF a checkout sends sets more often than it may send records THEN THE SYSTEM SHALL refuse with status 429, keeping nothing.

Reading

- **AC-36** WHEN a run is opened by whoever may see it THE SYSTEM SHALL list the run's documents by file name, each with its size, and the time the set was received.
- **AC-37** WHEN a run is opened THE SYSTEM SHALL list what the set names as left out, each with why.
- **AC-38** WHEN a document of a run is asked for by whoever may see the run THE SYSTEM SHALL give its text.
- **AC-39** IF a signed-in person who is no administrator asks for a document of a run of a checkout no project of theirs shows them THEN THE SYSTEM SHALL answer with status 404, as for a document that does not exist.
- **AC-40** IF nobody is signed in THEN THE SYSTEM SHALL refuse to list or give a document with status 401.
- **AC-41** WHEN the reader opens a run THE SYSTEM SHALL list and give its documents as to an administrator.
- **AC-42** WHEN a checkout is revoked THE SYSTEM SHALL go on giving the documents it sent before, as it goes on giving its runs.

On the page

- **AC-43** WHEN a run's page is opened and the run has documents THE SYSTEM SHALL show them under a heading "Documents", each file name linking to a page of that document.
- **AC-44** WHEN a run's page is opened and the run has no documents THE SYSTEM SHALL say that no documents were received for this run.
- **AC-45** WHEN a run's page lists documents and some were left out THE SYSTEM SHALL say which, and why, below the list.
- **AC-46** WHEN a document's page is opened THE SYSTEM SHALL show the file's name as its heading and its text as plain text with its line breaks and spacing, treating nothing in it as markup.
- **AC-47** WHEN a document's page is opened THE SYSTEM SHALL show a way back to its run.
- **AC-48** IF the server holds no such document THEN THE SYSTEM SHALL say so on the document's page, in a region a screen reader announces, with the way back to the run.

## Non-goals

- Drawing a document's headings, lists and tables. It is shown as text.
- Changing, commenting on or approving a document on the server.
- Sending files that are not a run's documents: source code, tests, screenshots.
- Searching documents by their words.
- A command that removes documents from the server.
- Keeping earlier sets of a run's documents: only the latest is held.
- Showing a run's documents on a ticket's page, or in a message to a chat. Both link to the run.

## Assumptions

- The choice is kept where the level is kept, in the repository's own settings for Clubhouse, so it travels with the repository and changing it needs a person to trust the settings again, as changing the level does.
- Whoever may see a run may read its documents. No second right is added on the server: the choice of what leaves is made in the repository.
- The reader reads documents, as the reader's key already reads a run's goal at `full`.
- Documents are read from disk when the record is sent, not when the run wrote them. One changed after the run's last record was sent is not sent, unless a person sends the run again.
- A record is sent each time a run starts, enters a phase, comes to wait or ends, and an agent waits up to 2 seconds for that. So a set the server already holds is not sent again, and one that does not arrive in that time waits for the next sending, which at a run's end may take 5 seconds.
- A set that was refused is sent again with the run's next record, since a person may have put the cause right, such as the server's quota.
- Switching documents off sends none from then on and removes nothing already on the server.
- The limits of 80 documents and 512 KiB are the local viewer's own.
- At most 1,000 names are said to be left out of one set. A run that leaves out more says the first 1,000.
- lilcaddie looks for secrets in the first 200,000 characters of a text and keeps no more of it, since what was not looked at may hold one. That rule is the record's, and holds for documents too.
- A set counts against the same store of a checkout as its records; no separate allowance is added.
- A document's name is shown as the repository names the file, such as `docs/features/csv-export/spec.md`.
- Reading a document is not written to the record of use, as reading a run is not.

## Open questions

None.
