# The process fits the change

## Problem

Someone who sets lilcaddie up for the first time is handed its longest way of
working, seventeen phases, and its short way has to be found and added by
hand. Starting work means naming a way of working; with none named, nothing
starts. The short way's only size check counts what one phase changed, so a
change can grow past the limit a phase at a time without being stopped. A
first run of the short way also stops if a security scanner is not on the
machine. And between four phases and seventeen there is nothing: a change of
a dozen files gets either too little process or far too much. The owner's own
record shows it: every run in four weeks was the long one, the one short run
ever made by a model spent most of its 25 minutes on a test suite, and the
loudest outside criticism of process tools is too much process for small
changes.

## Who it is for

A developer trying lilcaddie on their own repository for the first time, who
wants a small change checked and approved without reading a manual; and the
same developer a week later, with a change too big for the short way and too
small to deserve the long one.

## Success looks like

- After setting up a repository, the short way of working is there and is what
  the person is pointed to first; the long one is there too.
- Starting work with a goal and no way of working named begins the short one.
- Setting up on a machine without one of the security scanners says which is
  missing and how to add it, and a first run is not stopped by its absence.
- A short run whose changes add up to more than its limit across its phases is
  stopped, with the count.
- A middle-sized way of working can be started by name: seven phases, three
  documents to read, and every check that runs the work, protects the tests,
  brings in a separate reviewer or needs a person is still there.

## Out of scope

- Moving a run that has outgrown its way of working up to the next one by
  itself, and choosing a way of working by rules. A person still starts the
  larger one by hand.
- Any model deciding how big a change is.
- Changing the long way of working, or the ways of working for bugs,
  migrations, technical debt and security.
- Changing what a person must agree to before anything runs.
