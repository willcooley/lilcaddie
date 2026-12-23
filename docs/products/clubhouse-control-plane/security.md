# Clubhouse — security and privacy

The first version reads records and shows them; it sends nothing down to a
checkout and approves nothing. What makes it unusual is that most of its
content is written by agents and read by the people who judge their work.

## Data handled

| Data                                                                                                | Whose                                              | Why it is needed                                      | How sensitive                                                                                                                                                    |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Names, work email addresses, team and project membership, roles                                     | Employees of the organisation                      | To sign people in and show each only their projects   | Personal data                                                                                                                                                    |
| Who did what and when: which person or agent worked on what, how long it took, what failed          | Employees and their agents                         | It is the proof the product shows                     | Personal data, and a record of individuals' work that can be read as monitoring                                                                                  |
| States and results of runs: phases, checks passed or failed, approvals and who gave them            | The organisation                                   | The lowest forwarding level; the status on the ticket | Confidential                                                                                                                                                     |
| Documents a run wrote: specifications, plans, designs, reviews, security findings, screenshots      | The organisation                                   | Shown on the ticket where a repository opts in        | Highly confidential: security findings describe unfixed weaknesses                                                                                               |
| Activity detail: the prompts given to agents, the commands they ran and their arguments, file paths | The organisation, and whoever is named in a prompt | Shown where a repository opts in to the highest level | **The most sensitive data the product would hold.** A prompt can contain anything a developer pasted: customer data, credentials, personal data of third parties |
| Each checkout's key for signing what it sends                                                       | The organisation                                   | To tell one checkout's record from another's          | Secret; kept on the checkout, never on the server                                                                                                                |
| Another tracker's issue keys and titles, and a credential for the organisation's tracker            | The organisation                                   | To show the proof on the issue                        | Confidential; the credential is secret                                                                                                                           |
| Passwords of the product's own accounts, and the setup links that set them (added 2026-12-21)       | People in an organisation without company sign-in  | To sign people in where there is no identity provider | Secret; only a hash of each is kept                                                                                                                              |
| Sign-in sessions and the server's own log of who opened what                                        | Employees                                          | To keep people signed in; to count use                | Personal data                                                                                                                                                    |

The first version is not meant to hold health, payment, children's or
government-identity data. It cannot promise that none arrives inside a prompt
or a document, which is why the highest forwarding level is off unless a
repository's owner turns it on.

## Privacy and regulation

- **GDPR and UK GDPR** apply wherever employees in the EU or the UK are among
  the users: names, emails and a record of each person's work are personal
  data. The organisation hosting Clubhouse would be the controller, since it
  is self-hosted. What duties fall on whoever supplies the software: Not
  known; a lawyer must confirm.
- **Rules on monitoring employees**, including works-council consultation in
  some EU countries, may apply to a record of who did what and how fast. Not
  known; a lawyer must confirm, country by country.
- **CCPA and CPRA** may apply to employees in California. Not known; a lawyer
  must confirm.
- **Sector rules** (for example HIPAA, PCI DSS) are not triggered by the
  product's own purpose. They could be by what a prompt or a document
  contains in a regulated organisation. A lawyer must confirm for any such
  customer.
- **Audit and retention duties** (for example under SOC 2 or ISO/IEC 27001
  programmes an organisation already runs) may require the record to be kept
  for a set time, which conflicts with deleting it on request. Not known; a
  lawyer must confirm.
- **Licences**: the terms under which the product and lilcaddie are supplied
  together are undecided and need a lawyer.

## Abuse cases

- **AB-1** An agent, or someone steering it, writes script or markup into a
  document, message or diagram, so that it runs in the browser of the person
  reading the proof and acts as that person.
- **AB-2** An agent writes text into its own record that misleads the reader
  about what was checked: a document that looks like a passed review, or
  wording that imitates the page's own "verified" mark.
- **AB-3** A developer forges or rewrites a checkout's record before sending
  it, so that unfinished work shows as verified. A legitimate user.
- **AB-4** A team lead or manager uses the record of who did what, and how
  many attempts it took, to rank or discipline individuals. A legitimate
  user.
- **AB-5** A signed-in employee reads another project's tickets, documents
  or security findings by guessing an address. A legitimate user.
- **AB-6** An attacker who breaks into the server reads every team's
  prompts, documents and unfixed security findings in one place.
- **AB-7** An attacker who breaks into the server changes what tickets show,
  so that unapproved work looks approved.
- **AB-8** A stolen or copied checkout credential is used to send false
  records, or to flood the server.
- **AB-9** A secret pasted into a prompt, of a shape lilcaddie does not
  recognise, is forwarded and shown to everyone on the project.
- **AB-10** A compromised package in the product's own supply chain ships to
  every organisation that installs it.
- **AB-11** The other tracker's credential is used to read or change issues the product
  was never meant to touch.

The most serious is AB-1 together with AB-2: the product exists to make
people trust what they read, so content that deceives or attacks the reader
turns its purpose against them.

## Security requirements

- **Against AB-1:** everything an agent wrote is treated as untrusted input
  and shown so that it cannot run or change the page; no agent-written text
  is ever placed where the page states a fact of its own. Relates to A05
  Injection and A06 Insecure Design.
- **Against AB-2:** every fact is marked by where it came from: checked by
  lilcaddie, signed by a checkout or a person, or only stated by an agent.
  The marks are drawn by the page from recorded facts and cannot be produced
  by content. Relates to A06 Insecure Design and A08 Software or Data
  Integrity Failures.
- **Against AB-3 and AB-7:** the server recomputes each record's chain as it
  arrives and on demand, refuses a record that does not verify, and shows the
  last verified point. Each checkout signs what it sends. The page says
  plainly that someone who controls a checkout can still rebuild its whole
  record, and that only a head kept elsewhere shows that. Relates to A08
  Software or Data Integrity Failures and A04 Cryptographic Failures.
- **Against AB-4:** the first version shows work by ticket and by team, and
  offers no ranking of individuals. What is kept about a person, and for how
  long, is stated to the people recorded. Relates to A06 Insecure Design.
- **Against AB-5:** every request is refused unless a role allows it, and
  every lookup is limited to the asker's projects; an address for another
  project answers as if nothing were there. Relates to A01 Broken Access
  Control.
- **Against AB-6:** nothing leaves a checkout unless its repository's owner
  chose a level; the default sends states and results only. Stored records
  and documents are encrypted at rest and in transit, and activity detail is
  dropped after a set time. Relates to A04 Cryptographic Failures and A02
  Security Misconfiguration.
- **Against AB-8:** a checkout's credential is limited to one repository,
  can be revoked from a page, and is rate-limited; a refused send is recorded
  and shown. Relates to A07 Authentication Failures and A01 Broken Access
  Control.
- **Against AB-9:** secrets are removed on the checkout before anything is
  sent, organisations can add patterns of their own, and a person with the
  right role can remove a forwarded item from view. The page does not claim
  that removal is complete. Relates to A06 Insecure Design.
- **Against AB-10:** the build keeps lilcaddie's supply-chain rules: a wait
  before a new release is used, a fixed lockfile, and a short list of
  packages allowed to run install scripts. Relates to A03 Software Supply
  Chain Failures.
- **Against AB-11:** the other tracker's credential is given the least it needs, is
  kept as a secret outside the product's files, and is used only to write the
  proof summary. Relates to A01 Broken Access Control and A02 Security
  Misconfiguration.
- **Signing in, as first decided:** people sign in through the organisation's
  own identity provider; the product keeps no passwords. Relates to A07
  Authentication Failures.
- **Signing in, as the owner changed it on 2026-12-21:** the product also has
  accounts of its own, for an organisation without an identity provider, and so
  keeps a hash of each password. Where company sign-in is set, what was first
  decided still holds: those accounts are off and no password is taken. Where it
  is not:
  - a password is kept only as a slow, salted hash, has at least 15 characters,
    and is not one that is commonly used;
  - an administrator adds each person and hands them a link that sets the
    password, once and within 72 hours; nobody signs themselves up;
  - wrong tries are limited by email address and by network address, and
    recorded. The price: anybody who knows a person's email address can keep that
    person from signing in for up to 15 minutes at a time;
  - switching an account off ends its sign-ins at once;
  - there is no second factor.

  Relates to A07 Authentication Failures and A04 Cryptographic Failures.

- **Logging:** sign-ins, role changes, policy changes, revocations and
  refused requests are kept in a log that cannot be edited, without the
  content of the work. Relates to A09 Security Logging and Alerting Failures.
- **Failing safely:** when a record cannot be verified or a part of the
  system is unreachable, a ticket shows "not verified" or "not heard from",
  never the last good state as if it were current. Relates to A10 Mishandling
  of Exceptional Conditions.
