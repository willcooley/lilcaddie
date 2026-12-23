# Clubhouse accounts — specification

## Summary

A Clubhouse server without a company identity provider can hold accounts of its own. An administrator adds a person, who sets their own password through a one-time link and from then on signs in as themselves with their email address and password. They see the work of the projects that name them, as a person with a company account does today. Repeated wrong guesses are refused for a while, whether they are at a password or at a key.

Words used here: an _account_ is a person's name, email address and password on this server. A _setup link_ is a one-time address through which a person sets the password of their account. An account is _on_ or _off_; nobody can sign in to one that is off. _Company sign-in is set_ means the server has been given an identity provider. A _member_ is a signed-in person who is not an administrator. A _network address_ is the one the server takes a request to come from.

## Acceptance criteria

Adding people

- **AC-1** WHEN an administrator adds an account with a name of 1 to 100 characters and an email address of at most 254 characters THE SYSTEM SHALL list it on a page named "People".
- **AC-2** WHEN an account is added THE SYSTEM SHALL show the administrator a setup link for it once.
- **AC-3** IF the name is empty or longer than 100 characters THEN THE SYSTEM SHALL refuse the account with status 400, adding nothing.
- **AC-4** IF the email address is not of the form of an address or is longer than 254 characters THEN THE SYSTEM SHALL refuse the account with status 400, adding nothing.
- **AC-5** IF an account with that email address exists, in whatever case its letters are written, THEN THE SYSTEM SHALL refuse the account with status 409, adding nothing.
- **AC-6** IF 1,000 accounts exist THEN THE SYSTEM SHALL refuse a new one with status 409, adding nothing.
- **AC-7** WHEN an administrator opens "People" THE SYSTEM SHALL show for each account its name, its email address, whether it is on, whether its password is set, and when the person last signed in.

Setting a password

- **AC-8** WHEN a person opens a setup link that can be used THE SYSTEM SHALL show the name and email address of its account with a field for a new password.
- **AC-9** WHEN a person sets a password of 15 to 128 characters through a setup link THE SYSTEM SHALL accept that password for the account from then on.
- **AC-10** IF a new password is shorter than 15 or longer than 128 characters THEN THE SYSTEM SHALL refuse it with status 400, changing nothing.
- **AC-11** IF a new password is one of the commonly used passwords the server knows THEN THE SYSTEM SHALL refuse it with status 400, changing nothing.
- **AC-12** IF a new password is the account's email address or its name, in whatever case the letters are written, THEN THE SYSTEM SHALL refuse it with status 400, changing nothing.
- **AC-13** WHEN a new password is refused THE SYSTEM SHALL say beside the field which of these rules it breaks.
- **AC-14** IF a setup link has been used, is older than 72 hours, has been replaced by a newer one or never existed THEN THE SYSTEM SHALL refuse it with status 404, in the same words for each.
- **AC-15** WHEN an administrator asks for a new setup link for an account that is on THE SYSTEM SHALL show one once.
- **AC-16** WHEN a new setup link is made for an account THE SYSTEM SHALL refuse every earlier setup link of that account.
- **AC-17** WHEN a password is set through a setup link THE SYSTEM SHALL end every sign-in of that account made before.

Signing in and out

- **AC-18** WHEN somebody who is not signed in opens Clubhouse on a server where company sign-in is not set THE SYSTEM SHALL show a form with an email address and a password.
- **AC-19** WHEN that page is shown THE SYSTEM SHALL offer signing in with a key beside the form.
- **AC-20** WHEN a person gives the email address and password of an account that is on THE SYSTEM SHALL sign them in, showing their name in the account menu.
- **AC-21** IF the email address has no account, the password is wrong, the password was never set or the account is off THEN THE SYSTEM SHALL refuse the sign-in with status 401, in the same words for each.
- **AC-22** WHEN a sign-in is refused for any reason in AC-21 THE SYSTEM SHALL take the same time to answer within 50 milliseconds, comparing the middle value of 50 attempts for each reason, measured at the server.
- **AC-23** WHEN a person signs in whose email address is in the server's list of administrators THE SYSTEM SHALL treat them as an administrator.
- **AC-24** WHEN any other person signs in with an account THE SYSTEM SHALL treat them as a member.
- **AC-25** WHEN a member signs in with an account THE SYSTEM SHALL show them the checkouts and runs of the projects that name their email address, and no others.
- **AC-26** WHEN a person uses "Sign out" THE SYSTEM SHALL refuse every later request made with that sign-in with status 401.
- **AC-27** WHEN a sign-in with an account is more than 8 hours old THE SYSTEM SHALL refuse requests made with it with status 401.
- **AC-28** WHEN a reader's key or an administrator's key is offered on a server where company sign-in is not set THE SYSTEM SHALL accept it as it does today.
- **AC-29** IF an email address and password are offered on a server where company sign-in is set THEN THE SYSTEM SHALL refuse them with status 401, signing nobody in.
- **AC-30** WHEN company sign-in is set THE SYSTEM SHALL show the sign-in page as it does today.

Changing a password

- **AC-31** WHEN a person signed in with an account gives their present password with a new one that AC-9 accepts THE SYSTEM SHALL accept only the new password from then on.
- **AC-32** IF the present password given is wrong THEN THE SYSTEM SHALL refuse the change with status 403, changing nothing.
- **AC-33** WHEN a person changes their password THE SYSTEM SHALL end every other sign-in of that account.
- **AC-34** IF somebody signed in with a key asks to change a password THEN THE SYSTEM SHALL refuse with status 403, changing nothing.

Switching an account off

- **AC-35** WHEN an administrator switches an account off THE SYSTEM SHALL refuse every later request made with a sign-in of that account with status 401.
- **AC-36** WHEN an administrator switches an account off THE SYSTEM SHALL refuse every setup link of that account made before.
- **AC-37** WHEN an administrator switches an account on again THE SYSTEM SHALL accept the password it had.
- **AC-38** IF an administrator signed in with an account asks to switch that same account off THEN THE SYSTEM SHALL refuse with status 409, changing nothing.
- **AC-39** WHEN an administrator is about to switch an account off THE SYSTEM SHALL ask them to confirm it, naming the person.

Who may do it

- **AC-40** IF a member or the reader's key asks to list, add, switch on or off, or make a setup link for an account THEN THE SYSTEM SHALL refuse with status 403, changing nothing.
- **AC-41** IF nobody is signed in and one of the requests of AC-40 is made THEN THE SYSTEM SHALL refuse it with status 401, changing nothing.
- **AC-42** WHEN a member opens Clubhouse THE SYSTEM SHALL show no link to "People".

Slowing guesses

- **AC-43** IF 10 wrong passwords have been given for one email address within 15 minutes THEN THE SYSTEM SHALL refuse further attempts for that email address with status 429 until 15 minutes after the tenth.
- **AC-44** IF 30 wrong passwords, keys or setup links have come from one network address within 15 minutes THEN THE SYSTEM SHALL refuse further attempts from it with status 429 until 15 minutes after the thirtieth.
- **AC-45** WHEN an attempt is refused under AC-43 or AC-44 THE SYSTEM SHALL say in how many minutes to try again.
- **AC-46** WHEN attempts for an email address that has no account reach the number in AC-43 THE SYSTEM SHALL refuse further ones exactly as for an address that has one.
- **AC-47** WHEN attempts are being refused under AC-43 or AC-44 THE SYSTEM SHALL leave people who are already signed in as they are.

What is kept

- **AC-48** WHEN a password is stored THE SYSTEM SHALL keep only a salted hash of it that takes at least 100 milliseconds to compute on the machine the tests run on.
- **AC-49** WHEN a setup link is made THE SYSTEM SHALL keep only a hash of its secret part.
- **AC-50** WHEN a person signs in with an account THE SYSTEM SHALL record who it was and when.
- **AC-51** WHEN a sign-in is refused THE SYSTEM SHALL record when and why, without the password or the email address that was given.
- **AC-52** WHEN an account is added, switched on or off, given a setup link or given a new password THE SYSTEM SHALL record who did it, to whose account and when.
- **AC-53** WHEN anything about an account is logged or answered THE SYSTEM SHALL leave out the password, its hash and the secret part of a setup link, apart from the one showing in AC-2 and AC-15.

## Non-goals

- Tickets, and showing the documents a run wrote.
- Sending email: the administrator hands the setup link over themselves.
- People signing themselves up, or asking for a new password without an administrator.
- A second sign-in factor.
- Accounts on a server where company sign-in is set.
- Deleting an account, or changing its email address or name.
- A page showing what is recorded about use.

## Assumptions

- **Accounts are for servers without company sign-in.** Where an organisation has an identity provider, somebody who leaves is shut out there; a second way in with a password would stay open behind it. So the two are not offered together.
- **Who is an administrator** follows the server's own list of email addresses, as with company sign-in, so that no signed-in person can make another an administrator. Whoever holds the administrator's key is one too, and adds the first accounts.
- **15 characters at least, with no rule about digits or symbols**, follows NIST SP 800-63B for a password that is the only proof of who somebody is.
- **The limits in AC-43 and AC-44** let somebody who mistypes carry on, and leave a guesser under a thousand tries a day for one address. Anybody can use AC-43 to keep one person from signing in for a while; that person stays signed in where they already are.
- **An old password goes on working until the new one is set**, so that making a setup link by mistake locks nobody out. Switching the account off is what shuts somebody out at once.
- **A project can name an email address before it has an account**, as it can today before a person first signs in.

## Open questions

None.
