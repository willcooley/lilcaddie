# Outside detector as gate evidence

## Problem

A loop can hold security work to an outside scanner's verdict, but it cannot do the same for any other kind of deterministic check. A team that has a detector for user-interface faults, or for anything else that reports findings in the common report format scanners share, can only have an agent run it and write down what it said. That is the agent's word, not a check: the run cannot fail on the detector's findings, and nothing tells a detector that found nothing apart from one that never ran. The security check itself shows the second gap: it reads only whether each scanner succeeded, so its findings cannot be named one by one, and so none of them can be waived as a record.

## Who it is for

A person who writes a loop and wants a phase to pass only when an outside detector they chose reports nothing, and the agent working in that loop, which needs to be told each finding with its file and line so that it can fix it.

## Success looks like

- A loop's author names a detector's command in a gate, and the phase does not pass while that detector reports a finding.
- Each finding is told to the agent with the rule it broke, the file and the line.
- A detector that could not run, or whose report cannot be read, fails the gate with a message that says so and is not mistaken for findings or for a clean result.
- A finding the detector reports can be waived by the same recorded waivers as any other finding that is reported one by one.
- lilcaddie itself gains no new dependency, and a repository that names no detector behaves as before.

## Out of scope

- Shipping, installing or choosing a detector: the loop's author names the command and has it on the machine.
- Changing the existing security check or the loops lilcaddie ships to use the new gate.
- Running a detector from the check done after each edit.
- Reading report formats other than the one common format.
- Judging by eye: the visual check done from screenshots stays as it is.
