# Safeguards for a run nobody is watching

## Problem

A person who leaves lilcaddie driving work and walks away is let down in
three ways today, each known from the project's own roadmap and status table.
The watch that warns when a subscription's usage limit is close hears about
one harness only, although the dashboard already shows the limit of a second
one: a run on that second harness reaches its limit with no warning. Nothing
keeps the machine awake while a run is live, so a laptop left alone sleeps
and the work stops without anyone being told. And an agent whose test fails
now and then can make it pass by waiting longer or by running it again; the
instructions forbid this in words, but no check looks, so nobody who is away
learns that it happened.

## Who it is for

A developer who starts work with lilcaddie, leaves the machine, and comes
back hours later expecting either finished work or a clear notice of what
stopped it. And the reviewer of that work, who needs to know that a passing
test suite was not made to pass by patience.

## Success looks like

- A person away from the machine is sent a notice when the usage limit of
  any harness whose limit lilcaddie can read is close, not only the first
  harness's.
- While a run is live under the watch, the machine does not go to sleep of
  its own accord; once nothing is live, it may sleep again.
- Before leaving, a person can see whether the machine will be kept awake,
  and why not if it will not.
- A phase that changes tests does not pass when the change adds a wait, a
  repeat of a failing test, or a longer time limit, and the agent is told
  which lines.
- A person can allow one such line with a stated reason, and the allowance
  is visible in the change itself.

## Out of scope

- Reading the usage limit of a harness that writes it nowhere lilcaddie can
  read.
- Estimating what the work costs in money.
- Keeping the machine awake when lilcaddie is not watching a run, or waking
  a machine that is already asleep.
- Preventing sleep forced by the person or the system, such as closing a
  laptop's lid or an empty battery.
- Finding waits and repeats in tests that were there before the work began.
- Deciding whether a test is flaky. The existing flaky-test phase does that.
