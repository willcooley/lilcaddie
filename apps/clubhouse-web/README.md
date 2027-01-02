# @lilcaddie/clubhouse-web

**The Clubhouse page**: what an organisation's Clubhouse server holds, for the
people who may see it. It is a React app built from the same components as
lilcaddie's dashboard, those of [`packages/ui`](../../packages/ui/README.md), and the
server in [`apps/clubhouse-api`](../clubhouse-api/README.md) serves what is
built here.

## Around every page

In a wide window a column at the start of the page names Clubhouse and links
each area; a line above the page says where in it one is. In a narrow window
the areas are a bar along the bottom, four of them at hand and the others
behind **More**. **The scheme control**, on every page, the sign-in page among
them, changes between the light and the dark scheme. The page follows the
system's scheme until a person chooses one. The choice is kept in the browser's
local storage; a browser that refuses storage shows it until the page is loaded
anew.

Once a session is held, or the server has named who is signed in, the frame
also holds:

- **The areas**: Needs you, Board, Projects, Tickets, Repositories, Runs and
  People. Projects is offered only once the server names a role other than the
  reader's key, since it shows the reader's key no project. People is offered
  only to an administrator, by key or by account, and only where company sign-in
  is not set: a server with it set has no accounts to show. The link of the area
  the page belongs to is marked as the current one: a ticket's page belongs to
  Tickets, a checkout's page to Repositories, and the pages of a run and of its
  documents to Runs.
- **The account menu**, a button with the name of who is signed in, or their
  role where the server gives no name. It holds **Sign out**. Somebody signed in
  with an account of the server's own also finds **Change password** there; a
  key and a company account have no password here to change. Signing out loads
  the page anew, so that nothing of what was shown stays in memory; where it
  fails, the page says so and that the person is still signed in.

The sign-in page is shown without these two. Where the server fails to say who
is signed in, the frame asks it again a few times, waiting longer each time, and
the frame says less until it answers. Where a session is held and the server
has still named nobody, the frame asks again on each page shown, as many times
again. Once the server has answered in another shape than agreed, pages shown
no longer ask, for good; once it has said to wait, they ask again only when a
minute has passed since that answer, and the next page shown then starts a new
round. A session lost or gained is asked about whatever the last answer was.
Two askings may still follow straight after the server said to wait: the first
page's, where that answer was to an asking made on the way to it, the home
address's or that of the page that changes a password, so how people sign in is
not known yet; and the one for a session gained on a first load whose
asking that answer was to. Where another page is shown, the focus moves to its
heading; where **Try again** loads what a page shows anew, the focus moves to
the page's heading once it has come. Two buttons that ask again for a part of a
page give the focus to that part once it has come: on a ticket's page, the Try
again for the project's people gives it to the chooser of who oversees it, and on
the Tickets page, **Load the projects again** gives it to the page's heading.
Asking again, for a page or a part of one, moves the focus only where nothing
holds it once what was asked for has come: somebody who went on to another
field meanwhile is left there. Where what was asked for again does not come,
the button is given the focus back, on the same condition, and no later load moves it.

The home address, `/`, goes to the page of the role signed in: the reader's
key to Repositories, an administrator or a member to the Board. Where nobody is
signed in, the server does not say who is, or asking it failed, it shows the
Repositories page, which shows the sign-in page in its place where it needs
one.

Needs you, the Board, Projects, a project, Tickets, Repositories, Runs and People each have a **Help**
button beside their heading, which shows and hides what the page's terms mean.
Where a list is empty, the page says what belongs there and what to do first, in
words for the role signed in: an administrator is told what to do, anyone else
whom to ask. Where the role is not known yet, the page speaks as to a member.
The Tickets page says less where it has no ticket to list, as its entry below
says.

## Pages that keep up

The Board, Needs you and a ticket's page, with its activity where that is
shown, ask the server again by themselves 30 seconds after they last asked
(`useKeepUp` in `keep_up.ts`). They ask for nothing while the page is hidden,
and at once when it is shown again where that is due; after the computer slept
that can take up to 30 seconds more. Nothing changes by itself
while a person has a card in hand or a dialog open, or a change is on its way:
an answer that comes then is dropped. Text not yet saved on a ticket stays, and
is still sent as a change of the ticket it was filled from. On the Board the
focus goes with a card that changes column, and a narrow window goes on showing
the column it showed first until a person picks one.

The bar of a run's phases is read again once a later record of that run was
received, by the same rules. Where that fails, the bar says so and asks again
each time the list or the ticket comes. Phases that could not be read at all are
left out, and asked for again in the same way. Where the page brought the run by
itself, it says that they could not be read yet. On the Board the
phases that were read go with a card that changes column.

Where such an asking fails, the page goes on showing what it showed and says in
a status since when that stands. This holds where the session has ended too:
the sign-in page comes only once the person does something
(`askedBy` in `clubhouse_api.ts`).

A run that is active and whose latest record came more than 4 hours ago is said
to be not heard from, with since when: its agent may have stopped, or be long at
one phase. These pages say it, and so does the run's own page and the ticket at
the side of the Board. The time that is compared with is the server's, as its
answers tell it (`server_clock.ts`), not the computer's.

## The pages

- **Sign in** is shown in place of whichever page needs it. Where the server
  has company sign-in set, it offers "Sign in with your company account", which
  sends the browser to the organisation's identity provider, and the person
  lands on the home address afterwards. It says so when the identity provider's
  answer was refused. Where company sign-in is not set, it offers two ways, each
  with a form of its own: an email address and a password, for an account of the
  server's own, and beneath it, under "Sign in with a key", the reader's or the
  administrator's key. By either, the page they asked for comes back. A wrong
  email address, a wrong password and an account that is off are told in the same
  words, and whoever is held off after too many wrong tries is told how many
  minutes are left. Signing in needs HTTPS, except on the machine the server
  runs on.
- **Projects** lists the projects the server gives: an administrator sees every
  one, a member those that name them. Each shows its name, linking to its page,
  what needs attention in it (a run waiting for a person, a run that failed, a
  run that could not be verified), its repositories, how many people it names
  and its latest runs, each with its repository, its outcome and its mark in
  one sentence. A member in no project is told so. An administrator makes a
  project with **Make a project**, which shows the form for it. Where the
  server takes keys, the page says that administrators, and whoever signs in
  with a key, see every checkout, and anyone else with an account only those of
  the projects that name them.
- **A project** lists its repositories, its people by email address, and its
  latest runs as the Projects page shows them, each linking to its run page.
  Where no run has come yet, it says how to link a checkout of one of its
  repositories. Its Help says what a repository and a person in it are. An
  administrator adds to either list with its **Add** button, which shows the
  form for it, and removes an item through its **Actions** menu, after a dialog
  asks whether to; anyone else is told that an administrator can add the first.
  Where the server takes keys, it says who sees what as the Projects page does.
  Above its lists, **Tickets of this project** leads to the Tickets page with
  that project's tickets alone.
- **Board** shows the tickets by who has them now, in four columns. Agents do
  the work and a person oversees it, so the columns say whose move it is:
  **Ready** holds the open tickets, which no agent has started; **Agent
  working** those in progress whose latest run is under way or paused, or that
  have no run yet; **Needs you** those in progress whose latest run is waiting
  for a person, failed, was aborted, completed, or has a record that could not
  be verified, each with a sentence saying which; **Done** the rest. Needs you
  is worked out from the run, so nothing is moved into it. A narrow window shows
  one column at a time, at first Needs you where it holds a ticket.
  - A card gives the ticket's key, its project and title, the latest run with
    its state and its mark, who oversees it, and for a ticket an agent holds a
    bar with one part for each phase the run has entered, with a sentence saying
    the same. A run's record names only the phases entered, so the bar does not
    say how many are left. The page reads the record of at most 24 runs for
    these bars.
  - A press on a card opens the ticket at the side: where it stands, its
    description, its latest run with that run's phases, and **Accept as done**
    or **Hand to an agent** where the card offers them, with **Open the ticket**
    leading to its page.
  - An administrator and a member move a card by dragging it to another column,
    or with the **Move** menu on the card, which does the same without dragging.
    The page says where it went and keeps the focus on the card, and says in an
    alert what the server refused, leaving the card where it was. **Accept as
    done** stands on a card whose run completed. **Hand to an agent** shows the
    command that starts a run on the ticket, with a button that copies it, and
    says that lilcaddie reads the ticket there and what to add where it cannot:
    Clubhouse starts no run itself, and approving, rejecting and starting again
    stay with lilcaddie in the run's checkout. The reader sees the cards and no
    control that changes one.
  - **New ticket** opens a dialog with the project, a title and a description.
    **Search this board** narrows the cards to those whose title or key holds
    what is typed. A chooser shows one project's tickets alone, and puts the
    project in the address. The keys `/` for the search, `c` for a new ticket,
    the arrows to go from card to card and `m` for the focused card's Move are
    said in its Help. The board reads at most five pages of tickets, and says so
    where older ones were left out; **See as a list** leads to the Tickets page.
- **Needs you** lists only the tickets that wait for a person, each with why,
  what to do about it, the latest run's phases and **See what the run did**,
  which leads to the run's page; **Accept as done** stands where the run
  completed. Where nothing waits it says so, with a link to the Board.
- **Tickets** lists the tickets the server gives, in a table: each one's key and
  title, linking to its page, its state, its latest run, who oversees it and its
  project. A search by title or key asks the server once typing has stopped, and
  the states above the table choose among them; both stand in the address, so a
  search can be linked to and Back returns to it. Where no ticket is as the
  search asks, the page says so and offers to clear it. A ticket overseen by
  nobody says "Nobody", and somebody the ticket's project names no longer is
  said to be no longer in the project. **Show more** adds the next page. Where
  the address names a project, the page lists that project's tickets alone and
  says so. **New ticket** is the Board's, for an administrator and a member.
- **A ticket** is read first and changed on request. It leads with where the
  ticket stands, as the Board would place it, with one sentence of why, its
  latest run and that run's phases, and beside that, for an administrator and a
  member, **Hand to an agent**, and **Accept as done** where its latest run
  completed. Below stand its description, set apart as text an editor of the
  ticket wrote, its runs, and its activity; beside them its state, project, who
  oversees it, who made it and when.
  - **Edit** puts a form with the title, the description and the state in the
    description's place, with **Save** and **Cancel**. The title is sent without
    the spaces at its ends, which are every Unicode space separator. Here and in
    **New ticket**, the page itself refuses what the server would: a title that
    is empty, longer than 200 characters or holds a character that does not
    show, and a description longer than 10,000 characters or holding a control
    character other than a line break or a tab. Each refusal is said under its
    own field. The two checks are kept alike by hand: `ticket_words.ts` names the
    server's files. Where the
    server refuses to save because the ticket was changed meanwhile, the form
    keeps what was typed and offers **Load the ticket again**, which fills it
    from the ticket as it now is.
  - The chooser of who oversees the ticket holds "Nobody", the people of its
    project, and the present one where the project names them no longer, which a
    hint then says. Each choice assigns at once, with nothing to confirm it, and a status
    beside it says whom the ticket was given to.
  - **Show the phases of each run** reads the records of its runs, ten at most;
    **Show the activity** asks the server what was done to the ticket and lists
    it, newest first, a sentence to each. Neither is asked of the server before
    its button is pressed. **Add a run** opens a dialog with the runs of the
    project that are not on the ticket, and each run in the table has **Remove**.
    A status among the runs says which one was added or removed. Once the ticket
    has been read again after a removal, the focus goes to the **Remove** of the
    row that took the place, of the last row where none did, and to **Add a run**
    where no run is left; somebody who went on to another control is left there.
  - An administrator deletes the ticket from the menu beside Edit, after a dialog
    that names it by its key asks whether to, and lands on the Tickets page.
  - One change is asked of the server at a time. What the page or the server
    refuses is said in an alert beside the control that asked for it. After a
    change the page reads the ticket again, and changes nothing until it has come
    or failed; a choice of who oversees it made meanwhile is put back, unsent,
    and the page says so. Where the ticket cannot be read again after a change,
    the page says that the change itself was made, and offers **Try again**.
- **Repositories** lists each repository with its checkouts beneath it, each
  linking to its page, with what it last sent and when, and whether it is
  revoked. A member sees those of their own projects, and is told when they are
  in no project yet. An administrator makes link codes with **Link a
  checkout**, which shows the form for it. Where no checkout is linked yet, it
  says how to link one.
- **A checkout** gives its repository as a fact under its heading, says so
  where it is revoked, lists the records the server refused with the reason,
  and its runs in a table with the columns Run, Kind of work, Outcome, Mark and
  Received, each linking to its run page. It links back to Repositories. An
  administrator revokes the checkout here, after saying yes to a question.
- **Runs** lists the runs the server gives, of every checkout the person may
  see, the one received most recently first, in a table with the columns Run,
  Repository, Kind of work, Outcome, Mark and Received, each linking to its run
  page. Where none has come yet, it says how to link a checkout.
- **A run** says its outcome and its mark in one sentence, its kind of work and
  when it was received, its mark with what it proves, what it set out to do
  where the record holds that, the tickets it is on, each by its key, linking
  to the ticket's page, and its title, and its phases with the result of each
  check. Under **Approvals and exceptions** it lists what the record holds of
  people's part: approvals, waivers with how each stands, break-glasses and
  protected changes let through, each with when and by whom. It says there that
  waivers a person recorded for every run are in no run's record, and where the
  record could not be read, that nothing is known rather than that there was
  nothing. A check that only advises is marked so, and its failure fails no
  phase, here or in the bars. One that could not be judged is said to be so.
  Under **Documents** it lists the documents the checkout sent of the run, each by
  its file with its size, linking to the document's page, when they were received,
  and those left out with why. Where none were received, it says so.
  It checks the stored record again when asked, and links back to Runs and to
  its checkout.
- **A document** shows the text of one file of a run as it was sent, in letters of
  one width with its line breaks and spacing, and makes nothing in it into markup
  or a link. It links back to Runs and to its run.
- **People** lists the server's own accounts for an administrator: each person's
  name and email address, whether the account is on, whether a password is set
  and when it was last signed in with. **Add a person** adds an account and
  shows its setup link, which **Copy** copies. The server tells the link only
  this once and sends no email, so the administrator sends it by hand. **Make a
  setup link** makes a new one in place of any before it. **Switch off** asks
  first, in a dialog that names the person; **Switch on** does not. The account
  the administrator is signed in with offers no Switch off.
- **Set your password** is what a setup link opens, for somebody signed in or
  not. It says whose account the link is for, and asks for the new password. The
  link's secret follows the `#` of the address, which a browser sends to no
  server, and the page takes it out of the address and the browser's history at
  once. The page loaded anew therefore no longer has it, and says to open the
  link again. Once the password is set, it leads to the sign-in form, or, where
  somebody is signed in, says to sign out first.
- **Change your password** asks somebody signed in with an account for the
  present password and a new one. They stay signed in there, and nowhere else.
  Where nobody is signed in, the sign-in page is shown in its place.

What a password has to be, how long a setup link works and when tries are held
off are in [the server's README](../clubhouse-api/README.md#signing-in).

## Build and test it

Its tests run in jsdom, which needs Node 22.22.2 or newer, 24.15 or newer, or 26
or newer. `mise install` at the root of the repository installs one that fits.

```sh
pnpm --filter @lilcaddie/clubhouse-web build
pnpm --filter @lilcaddie/clubhouse-web test
```

The build goes to `dist`. The page shows nothing without the server, so run the
two together, as the server's README says.

`scripts/bundle_web.mjs` has Tailwind compile `src/app.css`, bundles
`src/main.tsx` with esbuild, and writes lilcaddie's theme into the stylesheet.
React and everything else the page uses are development dependencies: they are in
the bundle, with their licences in `dist/THIRD_PARTY_LICENSES.txt`.

## What the server has to do with the build

The server has a browser keep every script, style sheet and picture for a year, so
each is built under a name that holds a hash of what is in it, and
`dist/index.html`, which is never kept, names them.

`dist/index.html` holds the text `{{nonce}}` where a nonce belongs, and the server
puts the nonce of its content security policy there, a fresh one on each request.
The one script written into the document is ours, in the head of
`src/index.html`. Before the first paint it sets the scheme kept in the browser,
so that nobody sees the other one until the page's code runs. Where none is
kept, or the browser refuses to say, the page follows the system. The script can
import nothing, so the key the choice is kept under, `lilcaddie.theme`, is written
both there and in `src/app/colour_scheme.ts`. Change the two together: a test in
`packages/harness` holds the script to that key, and `colour_scheme.test.ts` the
other.

The policy lets nothing else run and lets no code turn text into markup
(`trusted-types 'none'`). Do not use `dangerouslySetInnerHTML`; the browser would
refuse it. `CSPProvider`, in `src/main.tsx`, keeps the components from writing style
elements the policy refuses.

## Where things are

Every control and surface comes from `@lilcaddie/ui`. Where a page needs one it does
not have, add it there, so that the dashboard has it too. How to set the size of text is
in [the kit's README](../../packages/ui/README.md#text-sizes).

The code is in folders by what it is for. A folder imports only from those above
it in this table:

| Folder, in `src` | Holds                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api`            | `clubhouse_api.ts`, the only file that calls the server. It parses every answer, and turns a failure into words for the reader. `server_clock.ts`, the time at the server, as its answers tell it                                                                                                                                                                                                              |
| `lib`            | Plain functions and words: a time in words, the rule for an email address, the words that differ by role                                                                                                                                                                                                                                                                                                       |
| `routing`        | `addresses.ts`, the areas with the roles that see each, and the address of every page: every link takes its address from here. `router.ts`, following a link without loading a document, and what a page is given                                                                                                                                                                                              |
| `hooks`          | `clubhouse.ts`, what a page is given: the server, the router, and who is signed in. `asked.ts`, something asked of the server, with its loading and its failure. `keep_up.ts`, has a page ask again by itself. `heading_focus.ts`, where the focus goes on another page, and after Try again                                                                                                                   |
| `components`     | What pages of more than one feature are made of. `page_parts.tsx`: a page's heading with Help, what is said while loading, on failure, when done and when it is not up to date, fields, times, and the dialog that asks before what cannot be undone. `data_table.tsx`: a table that turns into cards in a narrow window. `show_more.tsx`: the next page of a list. `fact.tsx`: one thing known, with its name |
| `features`       | A folder for each area of the page, below                                                                                                                                                                                                                                                                                                                                                                      |
| `app`            | `app.tsx`, the frame around every page: the areas, the account menu, the scheme control. `pages.tsx`, which page is at which address. The home address, who is signed in, the scheme, and what stands in place of a page whose drawing failed                                                                                                                                                                  |

| Feature, in `src/features` | Holds                                                                                                                                                                                                                                                                                                                                                                              | May import         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `account`                  | Signing in, setting and changing a password, and the field for a new one                                                                                                                                                                                                                                                                                                           |                    |
| `people`                   | The People page                                                                                                                                                                                                                                                                                                                                                                    |                    |
| `runs`                     | The Runs page and a run's page; `run_parts.tsx` and `run_outcome.ts`, a run's state, mark, phases and rows wherever one is shown, and whether it is still heard from; `run_acts.tsx`, what people approved and let through in a run; `run_documents.tsx` and `document_page.tsx`, the documents a run wrote and the page of one                                                    |                    |
| `projects`                 | The Projects page and a project's page; `project_rules.ts`, what the pages need to know of who may do what                                                                                                                                                                                                                                                                         | `runs`             |
| `repositories`             | The Repositories page and a checkout's page                                                                                                                                                                                                                                                                                                                                        | `runs`             |
| `tickets`                  | The Tickets page; a ticket's page with its form, its runs and what was done to it; the dialogs that make a ticket and that show the command to start a run on it. `ticket_standing.ts`: which column a ticket stands in, why it needs a person, whether it can be accepted. `ticket_parts.tsx`, `ticket_words.ts`: the badges, fields, words and limits the pages of tickets share | `projects`, `runs` |
| `board`                    | The Board, a card, its keys, and a ticket at its side                                                                                                                                                                                                                                                                                                                              | `runs`, `tickets`  |
| `needs_you`                | The Needs you page                                                                                                                                                                                                                                                                                                                                                                 | `runs`, `tickets`  |

A new page goes in the folder of its feature, with its test beside it, and gets its
address in `addresses.ts` and its row in `pages.tsx`. Something only one feature
uses stays in that feature; move it to `components`, `hooks` or `lib` once a
feature that may not import it needs it. Import a file by its own path: the
folders have no `index.ts`. `src/structure.test.ts` holds the page to both
tables, so a new folder or a new import between features is written there too.

`src/testing` holds what the tests share: a browser and a server that stand in for
the real ones.
