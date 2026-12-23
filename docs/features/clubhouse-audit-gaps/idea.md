# Clubhouse: close the gaps the first audit found

## Problem

The first Clubhouse slice was built and checked, but its final audit failed and the run was aborted. Four of its promises were never seen to hold against a running server: that a refused request for a link code leaves no code behind, that a record of more than 20,000 events is refused by the server itself, that a later record which does not continue the one held is refused, and that lilcaddie and the server reach the same answer on the same file. Two things on the page break the rules a page is held to: lines of running text run to 132 characters, where 75 is the most a reader takes in comfortably, and the sentence that says what each mark proves is smaller than the text around it. And one existing test of the dashboard failed once while the machine was busy, so a passing run of the whole suite cannot yet be trusted to mean what it says.

## Who it is for

The person who reads the Clubhouse page to decide whether the record of a piece of work can be trusted: they need to read the explanation of a mark as easily as the rest of the page. The organisation's administrator, who needs to know the server refuses what it promises to refuse. And whoever approves the work, who needs every promise shown to hold, not only written down.

## Success looks like

- On the Clubhouse page, at any width, no line of running text holds more than 75 characters.
- The sentence beside each mark is as large as the running text around it.
- A refused request for a link code is seen to leave no code that could later link a checkout.
- A record of more than 20,000 events, and a later record that does not continue the one held, are each seen refused by a running server with the answer the first slice promised.
- The same file checked by lilcaddie and by a running server is seen to get the same answer, and the dashboard's test passes while the machine is busy.

## Out of scope

- Signing in with a company account, or any other part of F-3 and later.
- The Medium security findings of the first slice (a limit on sign-in attempts, a log of sign-ins and links, the checkout's key kept as plain text), which need runs of their own.
- The minor visual findings: the ring on a heading that takes focus, "Sign out" missing when a page's first request fails, and "Try again" for an address that holds nothing.
- Any change to what a record holds or to how a mark is decided.
