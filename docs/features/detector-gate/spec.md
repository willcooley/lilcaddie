# Outside detector as gate evidence — specification

## Summary

A loop's author can add a gate that runs an outside detector they name and reads the report it writes in the SARIF format. The phase does not pass while the report lists a finding at or above the level the author chose; each finding is told to the agent with its rule, file and line, and can be waived like any other finding reported one by one. A detector that could not run, or whose report cannot be read, fails the gate as "not judged", apart from findings and apart from a clean result.

In this document, "the gate" is the new detector gate, "the detector" is the outside command the loop file names, "the report" is the SARIF file that command writes, and "a counted finding" is a result in the report at or above the gate's level.

## Acceptance criteria

### Passing and failing

- **AC-1** WHEN the detector exits with code 0 and the report lists no counted finding THE SYSTEM SHALL pass the gate with a message naming the detector.
- **AC-2** WHEN the report lists one or more counted findings THE SYSTEM SHALL fail the gate.
- **AC-3** WHEN the gate fails on counted findings THE SYSTEM SHALL name in its message each of the first 50 by rule, file and line.
- **AC-4** WHEN the gate fails on more than 50 counted findings THE SYSTEM SHALL state in its message how many there are in all.
- **AC-5** WHEN the gate fails on 2,000 or fewer counted findings THE SYSTEM SHALL hand every one of them over as a finding that a recorded waiver can cover.
- **AC-6** WHEN every counted finding is covered by a waiver in force THE SYSTEM SHALL pass the gate.
- **AC-7** IF the report lists more than 2,000 counted findings THEN THE SYSTEM SHALL fail the gate without handing over any finding for waivers.

### Which results count

- **AC-8** WHEN the loop file sets no level for the gate THE SYSTEM SHALL count results of level `warning` and of level `error`.
- **AC-9** WHEN the loop file sets the gate's level to `error` THE SYSTEM SHALL count only results of level `error`.
- **AC-10** WHEN the loop file sets the gate's level to `note` THE SYSTEM SHALL count results of level `note`, `warning` and `error`.
- **AC-11** WHEN a result states no level of its own THE SYSTEM SHALL give it the default level its rule states in the report, or `warning` where the rule states none.
- **AC-12** WHEN a result is marked in the report as suppressed THE SYSTEM SHALL NOT count it.
- **AC-13** WHEN the report holds more than one run THE SYSTEM SHALL count the results of every run.

### What a finding says

- **AC-14** WHEN a result names a file inside the repository, as a relative path or as a `file:` address, THE SYSTEM SHALL report the file as a path relative to the repository's root with forward slashes.
- **AC-15** WHEN a result names no file THE SYSTEM SHALL report its file as the detector's name.
- **AC-16** WHEN a result states a start line THE SYSTEM SHALL report that line with the finding.
- **AC-17** WHEN a result's rule id, file or message is longer than 500 characters THE SYSTEM SHALL cut it to 500 characters.

### Could not scan

- **AC-18** IF the detector's command cannot be started THEN THE SYSTEM SHALL fail the gate as not judged, with a message that says the detector is not installed or not on the PATH.
- **AC-19** IF the detector does not finish within the gate's time limit THEN THE SYSTEM SHALL fail the gate with a message that says it did not finish in time.
- **AC-20** IF the detector exits without writing the report THEN THE SYSTEM SHALL fail the gate as not judged, with a message that gives the exit code and the end of the detector's output.
- **AC-21** IF the report is not a SARIF document of version 2.1.0 THEN THE SYSTEM SHALL fail the gate as not judged, with a message that says what is wrong with it.
- **AC-22** IF the report is larger than 20 MB THEN THE SYSTEM SHALL fail the gate as not judged without reading it.
- **AC-23** IF the detector exits with a code other than 0 and the report lists no counted finding THEN THE SYSTEM SHALL fail the gate as not judged, with a message that gives the exit code.
- **AC-24** IF the detector exits with a code the loop file lists as meaning "could not scan" THEN THE SYSTEM SHALL fail the gate as not judged whatever the report lists.
- **AC-25** IF the report says a run's execution was not successful THEN THE SYSTEM SHALL fail the gate as not judged.
- **AC-26** WHEN a report file from an earlier run of the detector exists THE SYSTEM SHALL remove it before starting the detector.
- **AC-27** WHEN the gate fails as not judged THE SYSTEM SHALL hand over no finding for waivers.

### What the loop file says

- **AC-28** IF the gate names no command THEN THE SYSTEM SHALL fail the gate with a message telling the agent to stop for a person to set it in the loop file.
- **AC-29** IF the gate names no report path THEN THE SYSTEM SHALL fail the gate with a message telling the agent to stop for a person to set it in the loop file.
- **AC-30** IF the report path leads outside the repository THEN THE SYSTEM SHALL fail the gate without running the detector.
- **AC-31** WHEN the loop file sets a time limit for the gate THE SYSTEM SHALL stop the detector at that limit, and at 20 minutes where none is set.

### Records

- **AC-32** WHEN the gate is judged THE SYSTEM SHALL record as its evidence the command, the exit code, the number of counted findings and the number of results below the level.
- **AC-33** WHEN the gate's flows are installed in a repository THE SYSTEM SHALL install the gate with them under the name `detector`.
- **AC-34** WHEN a person reads the guide's list of gates THE SYSTEM SHALL show the gate, its options and an example that runs a user-interface detector.

### Who may do what

- **AC-35** WHEN an agent asks to waive a finding of the gate THE SYSTEM SHALL refuse as it does for every gate an agent may not waive, and change nothing.

- **AC-36** IF a file that is neither empty nor a SARIF report exists at the report path THEN THE SYSTEM SHALL fail the gate without deleting the file and without running the detector.
- **AC-37** WHEN a result's kind in the report is anything but `fail` THE SYSTEM SHALL NOT count it.

## Non-goals

- Shipping, installing or choosing a detector. The loop's author names the command and has it installed.
- Changing the security-scan gate, the accessibility or visual check, or any loop lilcaddie ships, to use the gate.
- Running a detector from the check done after each edit.
- Reading a report in any format but SARIF 2.1.0, or a report the detector prints instead of writing to a file.
- Letting an agent waive a detector's finding. A person's waiver covers it.
- Applying waivers in `lilcaddie ci`, which applies none today.

## Assumptions

- The report is read from a file, not from what the detector prints: what a command prints is kept only up to 64,000 characters and mixes its two streams, so a report read from it could be cut. A detector that only prints its report is run with the shell's redirection to a file.
- The report's truth comes first: a detector's exit codes differ (one exits 1 on findings, another 2), so findings are taken from the report, and the exit code is used only to tell "could not scan" (AC-23, AC-24).
- The default level is `warning` and above, as SARIF itself gives `warning` to a result with no level.
- The limits are the ones other gates use: 50 findings named in a message, 2,000 handed over for waivers, 500 characters to a field. The 20 MB limit on the report is new; a report of 2,000 findings with code snippets is well under it.
- AC-35 states behaviour that exists today and must stay true of the new gate. A loop file that names the gate is trusted, or not, as every loop file is; nothing here changes that.
- No person sees a change on a screen: the viewer shows the gate's message as it shows any gate's.

## Open questions

None.
