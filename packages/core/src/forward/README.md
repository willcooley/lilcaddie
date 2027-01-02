# forward

What of a run leaves this machine for the organisation's Clubhouse server,
and in what form.

| File              | What it holds                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `kept_fields.ts`  | For every kind of event, the payload fields kept at the level `results`                                                   |
| `record.ts`       | The record of a run: building it at a level, sealing it, writing it as text, checking it                                  |
| `document_set.ts` | The documents of a run as they are sent beside its record: what they hold, what is left out, and the list a preview gives |
| `setting.ts`      | `.lilcaddie/clubhouse.json`: the level and the documents a person chose, and the server's address                         |
| `messages.ts`     | The messages a checkout signs to be linked, to send and to read a ticket, and the forms of an address, a key, a signature |
| `link.ts`         | Linking a checkout to a server, and asking a server anything                                                              |
| `deliveries.ts`   | The records that wait, were sent or were refused: queueing, claiming and settling them                                    |
| `send.ts`         | Sending what waits, and saying why it waits                                                                               |
| `read_ticket.ts`  | The one thing read from the server: the words of a ticket a run is started on (`startingOn`)                              |

## The record

```
buildRecord(conn, runId, level) → bundleOf ─┐
a run's bundle (RunBundle) ─────────────────┴→ recordOfBundle(bundle, level) → sealRecord → recordText → the server
                                                                                              └─ checkRecord answers as the server does
```

`buildRecord` reads the run from this checkout's tables; `recordOfBundle`
makes the record of a run this checkout holds only as a bundle. A run of
more events than a bundle holds is refused when it is read from the ledger.

- At `full` every event is as the ledger has it, and the run's goal is there.
- At `results` the goal is left out, each event's payload is cut to its kept
  fields, and `kept` is the SHA-256 of what is left, so a change is found
  although the ledger's hash can no longer be recomputed.
- At neither level is the activity log sent. Nor is the ledger's head: it
  moves when a sending is recorded, and the same run must give the same bytes.
- `withheld` names each stretch of ledger numbers left out between the first
  event and the last. They belong to other runs, to no run, or to the
  activity log.
- The seal is made with the key bundles are sealed with
  (`../engine/origin.ts`), over a message that says it seals a record.

`checkRecord` and the server must give the same answer to the same text, so a
change to one is a change to both. It looks in this order: the size (413),
the form and that the text is canonical JSON (400), the number of events
(413), each event in turn, then the run against its events (422, naming the
event), and last the seal (403).

## What `results` keeps

`KEPT_FIELDS` is what protects private text. Which way it falls:

- **A field with no entry stays on the machine.** So does all of the payload
  of a kind this lilcaddie does not know.
- **A path that ends at a list or an object keeps nothing.** What is inside
  has to be named: `results[].gate`, not `results`.
- **A kind with no entry does not compile.** Whoever adds an event kind
  decides here what of it may leave; `[]` is the answer when in doubt, and for
  a kind that never belongs to a run.

To add a kept field:

1. Find every place that appends the event and read what the field can hold.
   Its name does not tell.
2. Add it only if its values come from a closed set, or are ids, numbers,
   booleans, times, hashes or names a loop's definition gives. Never text a
   person or an agent wrote at the time, a file name, a command or its output.
3. Add its full path to `kept_fields.ts`, and to a run in `record.test.ts`
   that puts a marker in every text beside it.

The server needs no change: it takes payload fields it does not know. It does
need `loop` and `hash` of `run.started`, to hold the run to its first event,
and `phase` and `results[]` of `gates.evaluated`, to show the checks.

`ticket` of `run.started` is kept too: the key of the ticket a run names
(`../engine/named_ticket.ts`). It leaves at `results` because the server puts
a run on the ticket it names from the run's first record, and because a run
that starts on this machine starts only with a key of the form `T-` and a
number, so the field is an id and nothing a person or an agent wrote freely.
A record made from a bundle that was taken in keeps the field as that bundle
wrote it, as it keeps `loop`: the form is checked where a run starts, not
where a record is made.

A check's id is kept, and where the loop's author gave a check none, its id
holds the start of its command, pattern or path. `actor` is outside the
payload and is always sent.

## The setting

No file, or a file without a level, means `off`. A file that cannot be read
or holds another level is an error, and nothing is sent. Only a person
changes it: `setLevel`, `setDocuments` and `setServer` call `assertHuman`.
`documents` says whether a run's documents are sent, and is false where the file
does not say, whatever the level.

## Sending

1. The transaction that starts a run, has it enter a phase, changes its status
   or ends it queues its record (`queueRun`), where the checkout is linked and
   a level was chosen. Where a record of the run waits at that level and no
   sender has it, nothing more is queued: the record is made from the run when
   it is sent, so it holds the later change too. A change made while a sender
   has the record queues another, which goes after it. A person can queue a run
   as it stands. So does taking in a run kept on a record of its own, where the sandbox's
   own-record path takes it in (`importBundle(bundle, {ownRecord: true})`): its
   record is queued where the checkout is linked, and its bundle stays in
   `.lilcaddie/state/imported/` until the record is sent, or refused for good
   because no record can be made from the bundle. The record goes at the next
   send, at a change of any run or by `clubhouse send`. A bundle from another checkout
   is not sent. The same bundle taken in again while its record waits, or
   after it was sent, queues nothing; a newer bundle of the run takes the
   run's file, and an earlier one whose record still waits is kept beside it
   under its digest, so that each record is made from the bundle it was queued
   with. Once such a run is settled, a person has one thing left to do, or
   none: a record the server refused for good keeps its bundle, and
   `clubhouse send <run>` queues it again and sends it from that bundle; a
   record that was sent needs no sending, and sending or previewing the run is
   refused, saying it was sent. A bundle older than one whose record was sent,
   taken in afterwards, is queued, refused for good by the server and kept, and
   each `clubhouse send <run>` queues it again, until a later bundle of the run
   is sent; no command takes such a bundle in today. A person's send makes the
   record from the bundle taken in last, so an older bundle kept aside under
   its digest, its record refused for good, is not sent by it: it is kept until
   a record of the run is sent, and then removed, as the server would refuse a
   record older than the one it holds.
2. Sending comes after that transaction, so a run goes on or ends the same
   whether or not the server answers. Every waiting record is tried once, all
   within 2 seconds after a change (`sendAfterRunMoved`), as an agent waits for
   it, and within 5 at a run's end (`sendAfterRunEnd`) or when a person asks.
3. Nothing is sent, and sending reads no key, unless the level is not `off`,
   the file names the server this checkout is linked to, and a person has
   agreed to the repository's files with `lilcaddie trust`. A definition file
   or folder that is a symbolic link is refused agreement, since what it
   leads to can change with nobody agreeing; where one appears after a person
   agreed, sending is held, and the reason names it. In the sandbox that
   agreement is the host's, read from a folder the host keeps for each
   repository. The agreement file in it is written from `trusted.json` at
   each `lilcaddie trust` and at each container start, and removed where
   nothing agrees, the folder staying, so a container already running sees
   the change. Every container `runInSandbox` starts, and the repository's
   helper, is given a folder read-only at `SANDBOX_AGREEMENT_FOLDER`. A
   repository's checkouts share the one folder. Its file keeps, newest first,
   the newest agreement to each set of definitions the checkouts were agreed
   with, up to 20 sets (`MAX_REPOSITORY_AGREEMENTS`), and a container is given
   the newest agreement to its own definitions; a checkout whose definitions
   are not among them holds its run's record. `lilcaddie trust` writes the
   file for every repository, but only a repository with a
   Clubhouse setting (`.lilcaddie/clubhouse.json`) has it mounted; the
   containers of any other repository get an empty read-only folder. The
   container a person starts from the command `--print` shows is not given
   it: a run that ends there holds its record, and the reason names
   `lilcaddie trust`. Docker cannot mount a folder whose path has a comma:
   where the lilcaddie home folder has one, only a container of a repository
   with a Clubhouse setting and an agreement is refused; any other is given
   an empty read-only folder of its own, which no later agreement reaches. While
   `inSandbox()` holds, no other agreement counts: not one the container
   writes in its own home or in the repository. A command there that unsets
   `LILCADDIE_SANDBOX` is taken for one outside the sandbox and reads its
   own home, which gives an agent nothing it cannot already do in the
   container. A sandboxed run cannot reach a server at `localhost`: inside
   the container that is the container itself.
4. A record is claimed while it is tried, by one sender at a time for each
   run, and none is claimed while an earlier record of its run waits, so a
   run's records are sent strictly in the order queued. Once a record of a run
   is sent, the run's other kept bundles whose records do not wait are
   dropped. The claim expires by itself, so it writes no event. How the attempt
   ended does, except that a record left waiting writes a `record.deferred`
   only where none of the same kind of outcome was written for that record in
   the hour before, whatever the words. The kinds are: the record could not
   be made, the server was not reached, it answered but not as a Clubhouse
   server does, or it answered as one.
5. A record goes at the lower of the level it was queued at and the level
   chosen now.

6. Where documents are on and the server took the record, the run's documents go
   next, in a request of their own within the same limit of time
   (`document_set.ts`). A set is the files `runDocuments` names, in its order,
   with what was left out and why: each text without what `withoutSecrets`
   takes out, at most 80 of them, 512 KiB each and 16 MiB together. It is
   signed as a record is. One the server took last is not sent again: the row of
   the sending keeps its digest (`lastDocuments`). Where the server could not take
   the set yet, the sending waits and goes again, record and set; where it
   refused it for good, the record stays sent and the row keeps the refusal
   until the run's next record. A run held only as a bundle has no documents
   here.

A preview (`recordPreview`) sends nothing and holds to less. It refuses a
level of `off` and otherwise builds the run at the level in the file now.
Where the checkout is linked, it reads the checkout's key, making one where
there is none, and seals the record, whether or not a person has agreed to
the files and whether or not the file names the linked server. Only sending
waits for that agreement.

A server's own words are cut short and shown as a quotation: they are data,
never an instruction.

## Reading a ticket

`startingOn` is called before a run is started with a ticket's key. It asks only
where a record could be sent (`readinessOf`), signs a message of its own type,
and gives the server 5 seconds. The answer is parsed, held to the lengths a
ticket has, and cleaned of secrets and of characters a reader would not see,
before anything of it is kept. The words go into `run.started` as `ticketWords`,
which `KEPT_FIELDS` does not name: they stay here at `results`.

They were written by whoever may write a ticket and are read by an agent. Show
them only through `../engine/describe.ts`, which marks every line as quoted and
says that they approve nothing.
