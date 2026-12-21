# Clubhouse accounts — tests

The server's tests are under `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/`, the page's under `apps/clubhouse-web/src/app/`. In a page test's name, `*` stands for each case of one test that is run for several.

## Unit

The page alone, reached at its own addresses, with the server's answers given by the test.

- AC-1 `people_page.test.ts` — "adds an account with the name and email address typed, then lists it as the server now gives it"; "adds an account whose name is 100 characters long and whose email address is 254"; "sends one request to add an account where Add a person is clicked twice"
- AC-1 `app.test.ts` — "has exactly one main heading, the page’s own: /people"; "offers an administrator who signed in with an account of the server’s own the link People after Runs"; "offers an administrator who signed in with the administrator’s key the link People after Runs"; "marks the link People as the current page, and no other, on the page of accounts"
- AC-2 `people_page.test.ts` — "shows the setup link of a new account in a field that cannot be changed, saying it works once and for 72 hours"; "still shows the setup link of a new account where loading the list again fails"; "shows a setup link no more once the page was left and opened again"; "puts the setup link on the clipboard when Copy is pressed"; "refuses an answer to adding an account that holds no secret, showing no setup link"
- AC-3 `people_page.test.ts` — "says in the form, in the server’s words, why it refused the name, with status 400, keeping what was typed and showing no setup link"
- AC-4 `people_page.test.ts` — "says in the form, in the server’s words, why it refused the email address, with status 400, keeping what was typed and showing no setup link"
- AC-5 `people_page.test.ts` — "says in the form, in the server’s words, why it refused an email address an account has already, with status 409, keeping what was typed and showing no setup link"
- AC-7 `people_page.test.ts` — "shows of each account its name, its email address, whether it is on, whether its password is set and when the person last signed in"; "says why the list of accounts could not be loaded, and lists what the server gives on "Try again""; "refuses a list of accounts that does not say whether one is on, listing nobody"
- AC-8 `set_password_page.test.ts` — "shows the name and email address of the account, with a field for a new password"; "sends the secret of the link in the body of its request, and not in its address"; "takes the secret out of the address and out of the browser’s history before the server has answered"
- AC-8 `app.test.ts` — "has exactly one main heading, the page’s own: /set-password#a-made-up-link"
- AC-9 `set_password_page.test.ts` — "sets the password as it was typed, the secret beside it in the body, then says so and leads to the sign-in form"; "sends one request to set the password where Set password is clicked twice"; "says why the password was not set, and not that it was, where the server fails"
- AC-10 `set_password_page.test.ts` — "states the rules for a password by its field before one is typed"; "says beside the field which rule a refused password breaks, and marks the field invalid: its length"
- AC-13 `set_password_page.test.ts` — "says beside the field which rule a refused password breaks, and marks the field invalid: *" (its length; being commonly used; being the email address or the name); "shows no refusal of the password before while another one is being set"
- AC-13 `change_password_page.test.ts` — "says beside the field for the new password which rule a refused one breaks, and marks the field invalid: *" (same three); "states the rules for a password by the field for the new one before one is typed"
- AC-14 `set_password_page.test.ts` — "says why a setup link opens no field for a password, where the link cannot be used"; "says why the password was not set, and not that it was, where the link was used meanwhile"
- AC-15 `people_page.test.ts` — "shows a new setup link for an account that is on, in place of the one shown before"; "says in the server’s words why it made no setup link for an account that was switched off meanwhile"; "sends one request for a setup link where Make a setup link is clicked twice"
- AC-18 `sign_in_page.test.ts` — "shows a form for an email address and a password"
- AC-19 `sign_in_page.test.ts` — "offers signing in with a key in a second form, under a heading that says so"
- AC-19 `pages.test.ts` — "asks for a key where nobody signed in"
- AC-20 `sign_in_page.test.ts` — "signs in with the email address and the password as they were typed, both in the body and neither in the address"; "sends one request to sign in where Sign in is clicked twice"
- AC-20 `app.test.ts` — "shows the name of who signed in with an email address and a password in the account menu, on the page that was asked for"
- AC-20 `clubhouse_api.test.ts` — "holds whether an account of the server’s own is signed in, as the server says it"; "refuses an answer with no word of whether an account of the server’s own is signed in, holding no caller"
- AC-21 `sign_in_page.test.ts` — "says in the form for a password alone why nobody was signed in, without showing the password, where the email address or the password is not right, or the account is off"
- AC-25 `projects_page.test.ts`, `project_page.test.ts` — "says on a server that takes keys that administrators and a key see every checkout, and any other account those of the projects that name its person"
- AC-25 `projects_page.test.ts` — "says above the list only what keys and accounts show, on a server that takes keys"
- AC-25 `project_page.test.ts` — "says above the lists only what keys and accounts show, on a server that takes keys"
- AC-30 `sign_in_page.test.ts` (existing guards, pass) — "says nothing of a key where company sign-in is set"; "shows a control named "Sign in with your company account" in place of the field for a key, where company sign-in is set"
- AC-31 `change_password_page.test.ts` — "asks for the present password and a new one, showing neither as it is typed"; "changes the password, sending both in the body as they were typed, then says so as a status"; "sends one request to change the password where Change password is clicked twice"
- AC-31 `app.test.ts` — "offers a person signed in with an account Change password in the account menu, beside their name and Sign out"; "shows the page that changes a password where Change password is chosen in the account menu"
- AC-32 `change_password_page.test.ts` — "says why the password was not changed, and not that it was, where the present password is wrong"
- AC-35 `people_page.test.ts` — "switches the account off once it is confirmed, then shows it as off and offers to switch it on"; "keeps the focus on the page once an account is switched off, though the button that asked is gone"; "says why an account was not switched off, still showing it as on, where the server fails"; "shows the sign-in page where the sign-in of who opens it was ended"
- AC-35 `change_password_page.test.ts` — "shows the sign-in page where the sign-in was ended before the password is changed"
- AC-37 `people_page.test.ts` — "switches an account on again without asking first, then shows it as on"; "sends one request to switch an account on where Switch on is clicked twice"
- AC-38 `people_page.test.ts` — "offers no way to switch off the account one is signed in with, and offers it for the others"; "says why an account was not switched off, still showing it as on, where the server refuses it as one’s own, in the server’s words"
- AC-39 `people_page.test.ts` — "asks before an account is switched off, naming the person and sending nothing yet"; "moves the focus to Cancel in the dialog that asks before an account is switched off"; "switches nothing off where Cancel is pressed, and gives the focus back to the button that asked"
- AC-42 `people_page.test.ts` — "says to a member who opens it, in the server’s words, that they may not, offering no way to add a person"
- AC-42 `app.test.ts` (guard, passes) — "offers a member who signed in with an account of the server’s own the links Projects, Repositories and Runs, and no link People"
- AC-45 `sign_in_page.test.ts` — "says in the form for a password alone why nobody was signed in, without showing the password, where too many wrong tries were made, with the minutes to wait"; "says in the form for a key alone in how many minutes to try again, where too many wrong tries were made"
- AC-45 `set_password_page.test.ts` — "says why a setup link opens no field for a password, where too many wrong tries were made, with the minutes to wait"; "says why the password was not set, and not that it was, where too many wrong tries were made, with the minutes to wait"
- AC-45 `change_password_page.test.ts` — "says why the password was not changed, and not that it was, where too many wrong tries were made, with the minutes to wait"
- AC-45 `clubhouse_api.test.ts` — "gives the server’s own reason where the server says the minutes to wait after too many wrong tries, with status 429"
- AC-53 `set_password_page.test.ts` — "writes the secret nowhere on the page"; "holds the password no more once it is set"
- AC-53 `change_password_page.test.ts` — "holds neither password any more once the password is changed"
- D-13 `app.test.ts` (guards, pass) — "offers an administrator no link People where people sign in with their company account"; "offers a member no Change password in the account menu where people sign in with their company account"; "offers an administrator no Change password in the account menu where people sign in with their company account"
- Accessibility
  - `people_page.test.ts` — "can be used by keyboard, a setup link shown"; "can be used by keyboard while the dialog asks before an account is switched off"; "names every button of an account for its person, so that a screen reader tells them apart"
  - `set_password_page.test.ts`, `change_password_page.test.ts` — "can be used by keyboard"
  - `pages.test.ts` — "can be used by keyboard: the sign-in page"
  - `viewer_look.test.ts`, in each scheme — "* breaks no rule of accessibility, drawn in the page’s own styles" (four pages)
    New look checks are in `viewer_look.test.ts`: button colours, dialog, danger text and the People icon. New running-text checks are in `running_text.test.ts`.

- AC-31 `src/app/change_password_page.test.ts` — "shows the sign-in page in its place where nobody is signed in, at the same address"

The tests the code review asked for. In them `*` stands for each case, as above:

- AC-1, AC-4 `people_page.test.ts` — "takes the email address of a new person in a text field that asks for the keyboard for addresses, so that no browser refuses or rewrites accented letters"
- AC-1 `people_page.test.ts` — "takes a name of 100 characters that a script counts as 200"; "says that the account was added where only loading the list again failed"; "says that nobody has an account yet and how to add the first person, with no table, where the server holds none"
- AC-2 `people_page.test.ts` — "moves the focus to a new setup link"; "says as a status that the link is copied when Copy is pressed"; "says as a status that the link could not be copied, and what to do, where the browser refuses to copy it"; "says again that the link is copied when Copy is pressed a second time, so that a screen reader reads it again"
- AC-3 `people_page.test.ts` — "says 'Give a name of 1 to 100 characters.' by the Name field, describing it, where the name *, keeping what was typed and sending no request"; "marks the Name field alone as invalid where the name is 101 characters long"
- AC-4 `people_page.test.ts` — "says 'An email address is text, one @, text, with no space, and at most 254 characters.' by the Email address field, describing it, where the address *, keeping what was typed and sending no request"; "marks the Email address field alone as invalid, described by what is wrong with it, where the address has no @, sending no request"
- AC-4 `project_page.test.ts` — "takes the email address of a person in a text field that asks for the keyboard for addresses, so that no browser refuses or rewrites accented letters"; "adds a person whose email address has accented letters, sending it as it was typed"
- AC-5 `people_page.test.ts` — "says at the Email address field, marked as invalid, that an account has the address already"; "asks for the list again, still saying why, where a person was not added since an account has the address already, with status 409"
- AC-7 `people_page.test.ts` — "asks for the list again, still saying why, where *"; "shows in the end a list asked for after the second change, where an account is switched off while the list is loading again after another change"
- AC-9 `set_password_page.test.ts` — "keeps the secret out of the address where leaving the page is cancelled"; "keeps the secret out of the address where leaving the page fails"; "shows whose account another setup link opened over the page is for, holding neither the password typed for the first nor its refusal"; "sets the password by another setup link opened while the first was still being used, and does not take the first’s answer for its own"; "moves the focus to the page’s heading once the password is set"; "says to sign out first, and leads to no sign-in form, once the password is set where somebody else is signed in"
- AC-10 `set_password_page.test.ts` — "says the rule of length beside the field, and marks the field invalid, where the server finds the request too large, with status 413"
- AC-14 `set_password_page.test.ts` — "says where it is loaded anew, with no secret in its address, that the link cannot be used and to open it again from where it was sent, asking the server nothing"; "offers no 'Try again' where the link cannot be used, with status 404"; "asks again whose the link is on 'Try again' where the server failed to say, and then shows the field for a password"
- AC-31 `change_password_page.test.ts` — "is shown where the server fails to say who is signed in"; "says the rule of length beside the field for the new password, and marks the field invalid, where the server finds the request too large, with status 413"
- AC-32 `change_password_page.test.ts` — "says at the field for the present password, marking it alone as invalid, that it is not right"
- AC-35 `people_page.test.ts` — "leaves the focus on the button of the account that was switched off, which now offers to switch it on"; "shows the setup link of an account no more once that account is switched off"; "says that the account was switched, moving the focus to the page’s heading, where only loading the list again failed"; "leaves the focus on 'Try again' where an account was switched, loading the list again failed, and trying again fails too"; "keeps the focus inside the dialog where loading the list again fails while the dialog asks"; "switches nothing off, and says so, where Switch off is pressed in the dialog after loading the list again failed while it asked"; "moves the focus to the page’s heading once the dialog is cancelled, where loading the list again failed while it asked"

The tests the second code review asked for:

- AC-5 `people_page.test.ts` — "marks the Email address field as invalid where the address typed in capital letters is one an account has already"; "still says why a person was not added, beside the problem, where an account has the address already, with status 409, and loading the list again failed"
- AC-6 `people_page.test.ts` — "leaves the Email address field unmarked where the server keeps no more accounts, with status 409"
- AC-7 `people_page.test.ts` — "moves the focus to the button left for the account where no setup link was made since it was switched off meanwhile, with status 409"; "moves the focus to the page’s heading where no setup link was made since the server does not hold the account, with status 404"; "still says why no setup link was made, beside the problem, where *, and loading the list again failed"; "says again that the list could not be loaded once the dialog has closed, where loading it again failed while the dialog asked"
- AC-35 `people_page.test.ts` — "moves the focus to the button left for the account where it was not switched off since one is signed in with it by now, with status 409"
- AC-9 `set_password_page.test.ts` — "takes the secret out of the address again where the same setup link is opened a second time over the page"
- AC-32 `change_password_page.test.ts` — "says the rule of length at the field for the present password, marking it alone as invalid, where that one is too long and the server finds the request too large, with status 413"
- AC-31 `change_password_page.test.ts` — "says why the password was not changed, and not that it was, at neither field, where who is signed in used a key"
- AC-4 `project_page.test.ts` — "asks the browser neither to begin with a capital letter nor to check the spelling in the field for a *"

The tests the third code review asked for:

- AC-35 `people_page.test.ts` — "moves the focus to the button left for the account once the dialog is cancelled, where one is signed in with it by now"
- AC-39 `people_page.test.ts` — "gives the focus to the button that asked once Cancel is pressed, in a browser that does not focus a button that is clicked"
- AC-36, AC-39 `people_page.test.ts` — "says in the dialog that asks what switching off ends, the setup links its owner made for others included"
- Risk, hashes under way are bounded (D-10), and AC-43 `access/TurnsTest.kt`, of the server — "refuses at once whoever comes while one works and one waits, however often they come"; "refuses one who waits once the longest wait is over, and not before"; "gives one who waits their turn when the work before them ends"; "has room for one to work and one to wait again after a wait that ran out and after work that failed"

## Integration

The whole server over a real PostgreSQL, called through its addresses. Nothing of the server is stood in for but its clock.

- AC-1 `access/AccountsTest.kt` — "adds an account and gives a setup link that ends 72 hours later, and lists the account"; "adds accounts whose names are 1 and exactly 100 characters, and one whose email address is exactly 254"; "takes a name of 100 letters outside the basic plane, each held as two units, and refuses one of 101"
- AC-2 `access/AccountsTest.kt` — "adds an account and gives a setup link that ends 72 hours later, and lists the account"
- AC-3 `access/AccountsTest.kt` — "refuses with 400 a name that is empty, spaces alone or 101 characters, adding nothing"; "refuses with 400 a body that gives no name or no email address as a text, adding nothing"
- AC-4 `access/AccountsTest.kt` — "refuses with 400 an email address that is not of the form of one or is 255 characters, adding nothing"
- AC-5 `access/AccountsTest.kt` — "refuses with 409 an email address an account has, in whatever case its letters are written, adding nothing"; `access/AccountsAtOnceTest.kt` — "adds one account of 8 asked for with the same email address at once, and refuses the others with 409"
- AC-6 `access/AccountsTest.kt` — "adds the 1,000th account and refuses the 1,001st with 409, adding nothing"; `access/AccountsAtOnceTest.kt` — "adds one account of 8 asked for at once where 999 exist, and refuses the others with 409"
- AC-7 `access/AccountsTest.kt` — "lists accounts by name, then by email address, each with whether it is on, whether its password is set and when the person last signed in"; `install/PageAddressesTest.kt` — "serves the page's document at the addresses of People and of the pages that set and change a password, to anyone"
- AC-8 `access/SetupLinksTest.kt` — "gives the name and email address of a setup link's account, as often as the link is opened"
- AC-9 `access/SetupLinksTest.kt` — "accepts a password of exactly 15 characters and one of exactly 128 for the account from then on"; "takes passwords of 15 and 128 letters outside the basic plane, each held as two units, and refuses 14 and 129"; "counts and compares a password in Unicode's composed form, whichever form it was typed in"; `access/AccountsAtOnceTest.kt` — "lets one of two uses of a setup link at once set the password, and refuses the other with 404"
- AC-10 `access/SetupLinksTest.kt` — "refuses a password of 14 characters and one of 129 with 400, changing nothing and leaving the link to be used"
- AC-11 `access/SetupLinksTest.kt` — "refuses a commonly used password with 400, in whatever case its letters are written, changing nothing"
- AC-12 `access/SetupLinksTest.kt` — "refuses the account's email address and its name as a password with 400, in whatever case the letters are written, changing nothing"
- AC-14 `access/SetupLinksTest.kt` — "refuses a setup link that was used, was replaced, is older than 72 hours or never existed with 404 in the same words, changing nothing"; "still takes a setup link that is exactly 72 hours old"
- AC-15 `access/SetupLinksTest.kt` — "gives a new setup link for an account that is on, and refuses every earlier one of that account"; "refuses to make a setup link for an account that is off with 409, making none, until it is on again"; `access/AccountsTest.kt` — "answers 404 to making a setup link for an account it does not hold, and to switching one off or on, changing nothing"
- AC-16 `access/SetupLinksTest.kt` — "gives a new setup link for an account that is on, and refuses every earlier one of that account"
- AC-17 `access/SetupLinksTest.kt` — "ends every sign-in made before when a password is set through a setup link, and takes only the new password from then on"
- AC-20 `access/AccountSignInTest.kt` — "signs in a person by the email address and password of their account, as a member, by their name"
- AC-21 `access/AccountSignInTest.kt` — "refuses an address without an account, a wrong password, one never set and an account that is off with the same 401, signing nobody in"; "refuses a text that is no email address and a password longer than any account's with 401 too"
- AC-22 `access/KeptPasswordsTest.kt` — "takes the same time within 50 milliseconds to refuse an address without an account, a wrong password, one never set and an account that is off"
- AC-23 `access/AccountSignInTest.kt` — "treats a person whose email address is in the list of administrators as one, who may list the accounts"
- AC-24 `access/AccountSignInTest.kt` — "treats a person whose email address only begins like an administrator's as a member"
- AC-25 `access/AccountSignInTest.kt` — "shows a member the projects, checkouts and runs of the projects that name their email address, and no others"
- AC-26 `access/AccountSignInTest.kt` — "refuses every later request made with a sign-in the person signed out of with 401, and leaves their other one"
- AC-27 `access/AccountSignInTest.kt` — "still takes a sign-in with an account that is exactly 8 hours old, and refuses it with 401 a millisecond later"
- AC-28 `access/AccountSignInTest.kt` — "takes the reader's key and the administrator's key where people have accounts, neither being anybody's account"
- AC-29 `access/PasswordWithCompanySignInTest.kt` — "refuses the email address and password of an account with 401, signing nobody in"
- AC-31 `access/ChangingPasswordTest.kt` — "accepts only the new password once a person changed theirs, and ends every sign-in of the account but the one at hand"; "refuses a new password a setup link would refuse with 400, naming the rule it breaks and changing nothing"
- AC-32 `access/ChangingPasswordTest.kt` — "refuses a change with 403 where the present password given is wrong, changing nothing and ending no sign-in"
- AC-33 `access/ChangingPasswordTest.kt` — "accepts only the new password once a person changed theirs, and ends every sign-in of the account but the one at hand"
- AC-34 `access/ChangingPasswordTest.kt` — "refuses somebody signed in with a key with 403, and nobody with 401, changing nothing"
- AC-35 `access/AccountsTest.kt` — "refuses every later request made with a sign-in of an account switched off with 401, and leaves another person signed in"
- AC-36 `access/SetupLinksTest.kt` — "refuses a setup link made before its account was switched off, while it is off and once it is on again"
- AC-15, AC-35 `access/SetupLinksTest.kt` — "refuses the unused setup links an administrator made for others once that administrator is switched off, and leaves those of others"; "leaves a setup link that replaced one of an administrator's own once that administrator is switched off"
- AC-37 `access/AccountsTest.kt` — "accepts the password an account had once it is switched on again, and none of its sign-ins from before"
- AC-38 `access/AccountsTest.kt` — "answers 409 to an administrator who asks to switch off the account they are signed in with, changing nothing, and lets another do it"
- AC-40 `access/AccountsTest.kt` — "refuses a member and the reader's key each address for accounts with 403, changing nothing"
- AC-41 `access/AccountsTest.kt` — "refuses each address for accounts with 401 where nobody is signed in, changing nothing"; "refuses an administrator's change to accounts that comes without the page's token with 401, changing nothing"
- AC-43 `access/WrongAttemptsTest.kt` — "refuses an email address its right password after 10 wrong ones until 15 minutes after the tenth, saying in how many minutes to try again"; "goes on taking an email address where the tenth wrong password came more than 15 minutes after the first"; "counts no right password as a wrong one, and forgets no wrong one for a right one"; `access/ChangingPasswordTest.kt` — "refuses a change after 10 wrong present passwords with 429, changing nothing and leaving the person signed in"; `access/AccountsAtOnceTest.kt` — "compares 10 of 14 wrong passwords sent for one email address at once, and refuses the others with 429"
- AC-44 `access/WrongAttemptsTest.kt` — "refuses every kind of attempt from a network address after 30 wrong passwords, keys and setup links, changing nothing and leaving who is signed in"; "goes on taking a network address where its thirtieth wrong attempt came more than 15 minutes after the first"; "counts no right key against a network address, and forgets no wrong attempt for one"; "counts attempts from a network address it does not trust as a proxy by that address, whomever they say they are for"; `access/AttemptsThroughAProxyTest.kt` — "counts two people behind a trusted proxy apart, so that 30 wrong attempts of one leave the other to sign in"; "refuses an attempt whose trusted proxy names no address as the one it came from with 400"; "remembers the attempts of 10,000 network addresses, and with one more forgets the one not heard of for longest"; `access/AccountsAtOnceTest.kt` — "compares 30 of 40 wrong keys sent from one network address at once, and refuses the others with 429"
- AC-44 `access/AttemptsThroughAProxyTest.kt` — "counts the addresses of one IPv6 network of 64 bits together, and those of the next one apart"
- AC-45 `access/WrongAttemptsTest.kt` — "refuses a network address until 15 minutes after its thirtieth wrong attempt, saying the whole minutes left, rounded up"
- AC-46 `access/WrongAttemptsTest.kt` — "refuses an email address that has no account after 10 attempts exactly as one that has"
- AC-47 `access/WrongAttemptsTest.kt` — "leaves people who are signed in as they are while attempts for their email address are refused, and lets another person sign in"; "refuses every kind of attempt from a network address after 30 wrong passwords, keys and setup links, changing nothing and leaving who is signed in"
- AC-48 `access/KeptPasswordsTest.kt` — "keeps of a password a hash salted by itself, never the password, and takes at least 100 milliseconds to compare one"
- AC-49 `access/KeptPasswordsTest.kt` — "keeps of a setup link's secret only a hash"
- AC-50 `access/AccountUseRecordTest.kt` — "records who signed in with an account, and when, and keeps it as when they last signed in"
- AC-51 `access/AccountUseRecordTest.kt` — "records when and why a sign-in was refused, without the password or the email address that was given"; "records one row where an email address begins to be refused, naming the limit and its 15 minutes, and none for the attempts after"; "records one row where a network address begins to be refused, naming the limit and its 15 minutes, and none for the attempts after"
- AC-52 `access/AccountUseRecordTest.kt` — "records who added an account, and whose, and when - the administrator's key and a person who is one"; "records who made a setup link, set or changed a password and switched an account off and on, to whose account and when"; `install/SchemaTest.kt` — "adds the accounts to a storage in use, keeping what it holds and taking the new kinds of use"
- AC-53 `access/KeptPasswordsTest.kt` — "leaves passwords, their hashes and the secrets of setup links out of every answer, the log and the record of use"
- Risk, hashes under way are bounded (D-10) `access/AccountsAtOnceTest.kt` — "answers more attempts at once than can be compared or wait with 503, and the others as ever"
- D-13 `access/PasswordWithCompanySignInTest.kt` — "answers an administrator 404 at each address for accounts, a member 403 and nobody 401, changing nothing"; "answers anyone 404 at the addresses for setup links, also for a link that would work without company sign-in, changing nothing"; "answers whoever is signed in 404 where they ask to change a password, and nobody 401, changing nothing"; "counts no attempt at a setup link or a password - after 31 of each the next is answered 404 as before, and people sign in"
- AC-51 `access/AccountUseRecordTest.kt` — "records a wrong setup link as nobody's refused sign-in and a wrong present password as that person's, without what was given"

These are integration tests because what they prove is what a caller is answered and what the storage then holds. How many names a limit remembers is proved with network addresses: both limits are of one class, and an email address would need a slow hash each time.

The tests the code review asked for:

- AC-1 `access/AccountsTest.kt` — "adds an account whose name holds a zero-width non-joiner and a zero-width joiner, keeping the name as it was given"; "adds accounts whose names hold what a reader would not see, keeping each without it and measuring it so"
- AC-3 `access/AccountsTest.kt` — "refuses with 400 a name of nothing a reader would see, adding nothing"
- AC-48 `access/PasswordHashTest.kt` — "refuses to compare a password with a hash made another way, saying what to do and nothing of the hash"
- AC-21, AC-22 `access/PasswordHashTest.kt` — "takes as long to compare an empty password as another wrong one, whether or not there is a hash to compare with"
- AC-48 `access/KeptPasswordsTest.kt` — "signs nobody in with the right password where its hash is kept as made another way, changing and recording nothing"
- AC-31 `access/ChangingPasswordTest.kt` — "refuses a sign-in more than 8 hours old with 401, also where the password was changed with it meanwhile"; "gives the session another id and the page another token when a person signs in with a password"; "gives the session another id and the page another token when a person changes their password"; "refuses a setup link made before the person changed their password with 404, and keeps nothing of it"
- AC-31 `access/AccountStandingTest.kt` — "treats a request that began before its person changed their password as nobody's, and leaves them signed in"
- AC-31, AC-32 `access/AccountStoreTest.kt` — "changes no password that was set by a link since the account was read, recording nothing"; "changes no password that was changed since the account was read, recording nothing"
- AC-35, AC-36 `access/AccountStoreTest.kt` — "signs nobody in with an account switched off since it was read, changing and recording nothing"; "changes no password of an account switched off since it was read, recording nothing"; "changes no password of an account switched off and on again since it was read, recording nothing"
- AC-35, AC-41 `access/AccountStoreTest.kt` — "refuses every change to an account with 401 asked for by an administrator who was switched off meanwhile, changing nothing"; "refuses a setup link with 401 to an administrator who was switched off and on again meanwhile"; "switches off both of two administrators at once who made setup links for each other"
- AC-37 `access/AccountStoreTest.kt` — "signs in with an account switched off and on again since it was read, by a sign-in that is good from now on"
- AC-21 `access/AccountStoreTest.kt` — "signs nobody in with an account whose password was set by a link since it was read, changing and recording nothing"
- AC-43 `access/AttemptLimitTest.kt` — "admits a name again that was held off before the clock was set back"; "does not count wrong attempts made before the clock was set back"; "still holds off a name after 10,000 others whose only attempt was taken back"; "goes on counting the attempts under way for a name when another of them is taken back"
- AC-44 `access/AttemptsThroughAProxyTest.kt` — "counts an IPv4 address and the same one written as IPv6 together, and another written so apart"; "counts an IPv4 address and the same one written as IPv6 together where no proxy stands between"; "answers an attempt from an IPv6 address with the name of an interface after it as any other"

The tests the second code review asked for:

- AC-43, AC-44 `http/LatestEntriesTest.kt` — "makes a name that is set again the latest, so that another is forgotten"; "does not make a name later when its value is read"; "gives the value of a name it is told to forget, and leaves the others"
- AC-26, AC-31 `access/PasswordRoutesTest.kt` — "changes the password and opens no session where the person signed out while the change was under way"
- AC-31, AC-35 `access/PasswordRoutesTest.kt` — "refuses a change with 401 where the person's sign-ins were ended while it was under way, changing and recording nothing"
- AC-26 `access/AccountStandingTest.kt` — "ends the session where the request that began before its person changed their password is a sign-out, which goes on as nobody's"; "leaves the session where the request that began before is another deletion, or another request to the address of a sign-out"; "answers 401 to signing out with a sign-in that was ended, and ends its session"
- AC-43 `access/PasswordHashTest.kt` — "lets 50 wait for a turn beside those that hash, and refuses the others at once"

The test the third code review asked for:

- AC-26 `access/PasswordRoutesTest.kt` — "leaves nobody signed in where the person signed out in the moment their session was renewed after the change"

## End to end

None by a program: signing in with an account on the page of a running server is done by hand in the verification phase. The page's tests and the server's hold to one agreed set of answers.
