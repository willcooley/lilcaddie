# Clubhouse: signing in with a company account

## Problem

Today a person gets into Clubhouse with one of two keys whoever runs the server hands out: a reader's key or the administrator's key. Everyone with the reader's key is the same reader, and sees every linked checkout and every run of every repository. Nobody can tell who opened what, a person who leaves keeps the key until it is changed for everyone, and a repository's owner who lets records leave their machine shows them to the whole organisation. The product's scope names this as its third feature (F-3), and its security review requires it: people sign in through the organisation's own sign-in, and each sees only their own projects' work (AB-5).

## Who it is for

The platform administrator of an organisation, who must let a second and a third team look at their own work without handing them a shared key. And through them, the people of each project, and the repository's owner who is deciding whether records may leave the machine.

## Success looks like

- A person opens Clubhouse, is sent to their company's sign-in, and comes back signed in as themselves, without Clubhouse ever asking for or keeping a password.
- A signed-in person sees the checkouts and runs of the projects they belong to, and no others.
- A person who opens the address of a checkout or a run of a project that is not theirs is told nothing is there, exactly as for an address that does not exist.
- An administrator says which repositories belong to which project and which people belong to it, and a person's view changes accordingly.
- A person who is not allowed to do something, such as making a link code, is refused, and the refusal changes nothing.

## Out of scope

- The proof page for a piece of work, and criteria with their tests (F-4, F-5), and anything on an issue in another tracker (F-6).
- Approving, rejecting or changing work from the browser: Clubhouse still only shows.
- A ranking or report of individuals, and any page listing who opened what.
- Bringing teams and projects over from the company's directory automatically; an administrator names them in Clubhouse.
- More than one organisation on one server.
- How a checkout sends its records and how they are checked: that stays as F-1 and F-2 made it.
