# @lilcaddie/clubhouse-web

**The Clubhouse page**: what an organisation's Clubhouse server holds, for the
people who may see it. It is written in Angular with Angular Material, and the
server in [`apps/clubhouse-api`](../clubhouse-api/README.md) serves what is
built here.

## Around every page

The header above every page, the sign-in page among them, holds **the scheme
control**: a button that changes between the light and the dark scheme. The
page follows the system's scheme until a person chooses one. The choice is kept
in the browser's local storage; a browser that refuses storage shows it until
the page is loaded anew.

Once a session is held, or the server has named who is signed in, the header
also holds:

- **The navigation bar**, with a link to each area: Projects, Repositories, Runs
  and People. Projects is offered only once the server names a role other than
  the reader's key, since it shows the reader's key no project. People is
  offered only to an administrator, by key or by account, and only where company
  sign-in is not set: a server with it set has no accounts to show. The link
  of the area the page belongs to is marked as the current one: a checkout's
  page belongs to Repositories, and a run's page to Runs. At narrow widths the
  bar folds behind a **Pages** button, which shows and hides it; every page
  shown folds it again.
- **Account**, a menu that holds **Sign out** and, once the server has said who
  is signed in, their name, or their role where it gives no name. Somebody
  signed in with an account of the server's own also finds **Change password**
  there; a key and a company account have no password here to change. The menu is
  shown inside the page's main part. Signing out loads the page anew, so that
  nothing of what was shown stays in memory; where it fails, the page says so
  and that the person is still signed in.

The sign-in page is shown without these two. Where the server fails to say who
is signed in, the frame asks it again a few times, waiting longer each time, and
the header says less until it answers. Where a session is held and the server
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
the page's heading once it has come.

The home address, `/`, goes to the page of the role signed in: the reader's
key to Repositories, an administrator or a member to Projects. Where nobody is
signed in, the server does not say who is, or asking it failed, it shows the
Repositories page, which shows the sign-in page in its place where it needs
one.

Projects, a project, Repositories, Runs and People each have a **Help** button
beside their heading, which shows and hides what the page's terms mean. Where a list
is empty, the page says what belongs there and what to do first, in words for
the role signed in: an administrator is told what to do, anyone else whom to
ask. Where the role is not known yet, the page speaks as to a member.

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
  where the record holds that, and its phases with the result of each check.
  It checks the stored record again when asked, and links back to Runs and to
  its checkout.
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

It needs Node 22.22.3 or newer, 24.15 or newer, or 26 or newer, because
Angular 22 starts on nothing older. `mise install` at the root of the
repository installs one that fits.

```sh
pnpm --filter @lilcaddie/clubhouse-web build
pnpm --filter @lilcaddie/clubhouse-web test
```

The build goes to `dist`. The page shows nothing without the server, so run the
two together, as the server's README says.

## What the server has to do with the build

`dist/index.html` holds the text `{{nonce}}` wherever a nonce belongs: on each
script, on the style sheet and on `<clubhouse-root>`, from which Angular takes
it for the styles it adds. The server puts the nonce of its content security
policy in place of every one of them, a fresh one on each request.

The build writes no script and no style into the document itself. The one
script written there is ours, in the head of `src/index.html`, and carries the
nonce too. Before the first paint it sets the scheme kept in the browser, so
that nobody sees the other one until Angular starts. Where none is kept, or the
browser refuses to say, the page follows the system. The script can import
nothing, so the key the choice is kept under, `lilcaddie.theme`, is written both
there and in `src/app/colour_scheme.ts`. Change the two together: a test in
`packages/harness` holds the script to that key, and `colour_scheme.test.ts` the
other.

## Where things are

- `src/app/app.ts` holds the header around every page: the navigation bar, the
  Pages button that unfolds it, the Account menu and the scheme control. It asks
  the server who is signed in, and asks again as
  [Around every page](#around-every-page) says.
- `src/app/addresses.ts` lists the areas the navigation bar links, in its
  order, with the roles that see each and the ways of signing in where it is
  shown, and builds the address of every page but sign-in: an area's, a
  project's, a checkout's, a run's, and those that set and change a password. The
  routes, the navigation bar and every link to a page take their addresses from
  it.
- `src/app/routes.ts` says which page is at which address and which area each
  belongs to, from the addresses in `addresses.ts`, where the home address
  sends each role, and that the page that changes a password needs somebody
  signed in. It writes the sign-in page's address itself.
- `src/app/clubhouse_api.ts` is the only file that calls the server. It parses
  every answer, and turns a failure into words for the reader. A new address is
  added here, with the shape of its answer. It writes the sign-in page's
  address itself, where it shows that page, since it sits below
  `addresses.ts`.
- `src/app/projects_page.ts`, `project_page.ts`, `repositories_page.ts`,
  `checkout_page.ts`, `runs_page.ts`, `run_page.ts`, `people_page.ts`,
  `set_password_page.ts`, `change_password_page.ts` and `sign_in_page.ts` are
  the pages, one to a file.
- `src/app/email_address.ts` holds the rule for an email address and what to say
  where one breaks it, for every form that takes one.
- `src/app/invalid_field.ts` marks a field as invalid by the page's own rule, for
  a screen reader and in its look. Mark one through nothing else.
- `src/app/new_password_field.ts` is the field for a new password, on the pages
  that set and change one. It states the rules beforehand, and shows beside
  itself why the server refused the password. Ask for a new password through
  nothing else.
- `src/app/page_help.ts` holds the Help button and the explanation it shows.
  Put a page's explanation of its terms in it.
- `src/app/run_state.ts` holds `<clubhouse-run-state>`, which shows a run's
  state as a badge, alone or starting the sentence that also says its mark, with
  the words and tones of `run_outcome.ts`. Show a run's state through nothing
  else.
- `src/app/run_outcome.ts` holds those words and tones, for `run_state.ts` alone.
- `src/app/run_rows.ts` is the table of runs on the Runs and checkout pages,
  with the column of repositories only where asked for, and adds a further page
  of runs below those shown. Show a table of runs through nothing else.
- `src/app/latest_runs.ts` is the list of a project's latest runs, each linking
  to its page with its repository and its outcome and mark in one sentence, on
  the Projects page and a project's page.
- `src/app/role_words.ts` holds the words that differ by role: how somebody gets
  a link code, what somebody does to link a checkout, and what somebody in no
  project is told. Put such words there.
- `src/app/project_rules.ts` says what the pages of projects need to know of
  the server: whether projects limit what the people they name see, what the
  pages say where the server takes keys, whether only administrators see a
  checkout no project shows its people, and whether the caller may change
  projects.
- `src/app/menu_shown_in.ts` shows the menu of the button it is put on inside
  the landmark the page names, or, where it names none, the `main` the button
  sits in, where Material would show it outside every landmark: the Account menu
  and a project's Actions menus.
- `src/app/remove_dialog.ts` is the dialog a project's page asks with before it
  removes something.
- `src/app/switch_off_dialog.ts` is the dialog the People page asks with before
  it switches an account off.
- `src/app/heading_focus.ts` moves the focus to a heading, and holds what **Try
  again** does on every page, the sign-in page among them: it loads what the
  page shows anew, then moves the focus to the page's heading once it has come.
  Give a page's Try again through it.
- `src/app/show_more.ts` holds "Show more", which adds the next page of a list
  below the rows shown, and says why one failed. A list the server gives in
  pages is extended through it and nothing else.
- `src/app/trust_mark.ts` shows a mark's word, and what the mark does and does
  not prove unless `explained` is false. The run tables show the word alone,
  and a run's page shows it explained. Show a mark through it, except within a
  run's outcome, which `run_state.ts` shows.
- `src/app/written_text.ts` shows text a person or an agent wrote, set apart
  and as plain text: today, the goal of a run. Show such text through nothing
  else. Names, those of repositories, loops, phases and checks, are shown as
  plain text where they stand, and are not set apart.
- `src/app/icon.ts` holds `<clubhouse-icon>`, the page's icons, copied from
  lucide and hidden from assistive technology.
- `src/app/colour_scheme.ts` holds the light or dark scheme: it follows the
  system until a person chooses, and keeps the choice in the browser. The
  document's own script, which
  [the server's part](#what-the-server-has-to-do-with-the-build) describes, sets
  a kept choice before this one starts.
- `src/theme.css` holds the colours of both schemes, which are those of
  lilcaddie's one theme, `packages/shared/src/theme.ts`. A script writes it, so
  never edit it by hand. After the theme changes, build the shared package and
  run `node scripts/write_theme.mjs` in `apps/clubhouse-web`; a test fails until
  the two match.
- `src/styles.scss` holds the look and the layout of every page, on the colours
  of `theme.css`, and the widths below which the navigation bar folds and tables
  become cards.
