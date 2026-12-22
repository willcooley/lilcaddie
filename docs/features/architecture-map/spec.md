# Architecture map — specification

## Summary

Each application in the dashboard gains an architecture page: a network
diagram that opens part by part, from the whole application down to a single
file or feature. Beside the diagram, the page explains the part in plain
language, advises where to improve it and marks where it breaks a rule the
project's own files set. A coding agent can ask for any part and gets the same
answer.

Words used below, each with one meaning:

- **Part**: the application, a package, a module, a file or a feature.
- **Module**: a folder of source files inside a package.
- **Feature**: a named thing the application does, with the files that carry
  it. A feature may cross modules and packages.
- **Connection**: one part imports from another.
- **Measured**: worked out from the source tree or by a tool, with no model.
- **Written**: stated by a person or an agent.
- **Rule**: one numbered or listed requirement in a rules file.
- **Rules file**: an agent instruction file, an engineering standards
  document one of them names, or a rule pack the project has taken up.

## Acceptance criteria

### The diagram

- **AC-1** WHEN a person opens an application's architecture page THE SYSTEM SHALL show a diagram with one node for each package of the application.
- **AC-2** IF the application has no packages THEN THE SYSTEM SHALL show one node for each top-level folder that holds source files.
- **AC-3** WHEN one part shown imports from another part shown THE SYSTEM SHALL draw a connection from the importing part to the imported part.
- **AC-4** WHEN a person selects a connection THE SYSTEM SHALL show the number of files that make it.
- **AC-5** WHEN a person opens a package THE SYSTEM SHALL show a diagram of its modules.
- **AC-6** WHEN a person opens a module THE SYSTEM SHALL show a diagram of its files.
- **AC-7** WHEN a person opens a feature THE SYSTEM SHALL show a diagram of the files that carry it.
- **AC-8** WHEN a package or module is open THE SYSTEM SHALL show, apart from its contents, the outside parts it is connected to.
- **AC-9** WHEN any part is open THE SYSTEM SHALL show the path from the application to that part.
- **AC-10** WHEN a person chooses a step of that path THE SYSTEM SHALL open that part.
- **AC-11** WHEN a person opens the web address of a part THE SYSTEM SHALL show that part without passing through the levels above it.
- **AC-12** IF a level holds more than 40 parts THEN THE SYSTEM SHALL draw only the 40 with the most connections.
- **AC-13** IF parts are left out of a diagram THEN THE SYSTEM SHALL state how many.
- **AC-14** WHEN any diagram is shown THE SYSTEM SHALL offer a text list of every part at that level, those left out of the diagram included.
- **AC-15** WHEN a person uses only the keyboard THE SYSTEM SHALL let them open every part drawn.
- **AC-16** WHEN the page is 360 pixels wide THE SYSTEM SHALL show it with no sideways scrolling of the page.

### The explanation

- **AC-17** WHEN a person selects a part THE SYSTEM SHALL show how many files it holds, how many parts it depends on, how many parts depend on it.
- **AC-18** WHEN a written explanation of a part has been approved by a person THE SYSTEM SHALL show it with that part.
- **AC-19** IF a part has no approved explanation THEN THE SYSTEM SHALL say that none is written.
- **AC-20** WHEN the page says that an explanation is missing THE SYSTEM SHALL name the command that starts writing one.
- **AC-21** WHEN a statement is shown THE SYSTEM SHALL label it as measured or as written.
- **AC-22** IF a file that a written explanation describes has changed since the explanation was approved THEN THE SYSTEM SHALL mark the explanation as possibly out of date.
- **AC-23** WHEN the application is open THE SYSTEM SHALL show each of these topics: entry points, layers, most depended-on parts, stored data, outside services, trust boundaries, tests, rules.
- **AC-24** IF nothing is known about a topic THEN THE SYSTEM SHALL say so under that topic.
- **AC-25** WHEN an approved walkthrough of how the application works exists THE SYSTEM SHALL show its steps in order.
- **AC-26** WHEN a person chooses a step of a walkthrough THE SYSTEM SHALL highlight on the diagram the part that the step names.

### The advice

- **AC-27** WHEN modules import each other in a circle THE SYSTEM SHALL advise breaking the circle.
- **AC-28** WHEN a file is imported by at least 20 files that make up more than 20% of the application's source files THE SYSTEM SHALL advise reducing what depends on it.
- **AC-29** WHEN a source file is longer than 800 lines THE SYSTEM SHALL advise splitting it.
- **AC-30** WHEN no test file imports from a module THE SYSTEM SHALL advise testing it.
- **AC-31** WHEN a piece of advice is shown THE SYSTEM SHALL show the part, the measurement behind it, the action to take.
- **AC-32** WHEN several pieces of advice are shown THE SYSTEM SHALL order them by the number of files that depend on the part, highest first.
- **AC-33** IF a part has no advice THEN THE SYSTEM SHALL name the checks that found nothing.

### The rules

- **AC-34** WHEN an application has rules files THE SYSTEM SHALL list every rule found in them.
- **AC-35** WHEN a rule is listed THE SYSTEM SHALL show the file with the line where it is written.
- **AC-36** WHEN a rule is listed THE SYSTEM SHALL show exactly one state for it: broken, met, not checked.
- **AC-37** WHEN a check finds a rule broken in a file THE SYSTEM SHALL mark that file on the diagram.
- **AC-38** WHEN a file is marked THE SYSTEM SHALL show on every part that holds it the number of broken rules inside.
- **AC-39** WHEN a broken rule is shown THE SYSTEM SHALL show the file with the line where it is broken.
- **AC-40** IF no check has judged a rule THEN THE SYSTEM SHALL show it as not checked.
- **AC-41** IF the source has changed since a rule was checked THEN THE SYSTEM SHALL mark its result as out of date.
- **AC-42** WHEN a person has approved an agent's reading that a rule is broken THE SYSTEM SHALL show that result labelled as an agent's reading.
- **AC-43** IF a result from an agent's reading says that a rule is met THEN THE SYSTEM SHALL show the rule as not checked by a tool.
- **AC-44** IF an application has no rules file THEN THE SYSTEM SHALL say which files it looked for.
- **AC-45** IF a rules file cannot be read THEN THE SYSTEM SHALL name that file with the reason.
- **AC-46** WHEN a person or an agent runs the rule check in a trusted checkout THE SYSTEM SHALL record each result with its time.
- **AC-47** IF the checkout is not trusted THEN THE SYSTEM SHALL refuse the rule check, naming the command a person runs to trust it.
- **AC-48** IF a rule check is refused THEN THE SYSTEM SHALL leave the recorded results unchanged.
- **AC-49** WHEN a person opens the architecture page THE SYSTEM SHALL run no command of the project.

### Agents

- **AC-50** WHEN an agent asks for a part THE SYSTEM SHALL answer with the same parts, connections, explanations, advice, rule results that the page shows for it.
- **AC-51** WHEN an agent asks without naming a part THE SYSTEM SHALL answer for the application.
- **AC-52** IF an agent names a part that does not exist THEN THE SYSTEM SHALL answer with up to 5 parts whose names are closest.
- **AC-53** IF the name of a part is longer than 1,000 characters THEN THE SYSTEM SHALL refuse the request, stating the limit.
- **AC-54** IF an answer to an agent would be longer than 20,000 characters THEN THE SYSTEM SHALL cut it at a whole entry, stating how many entries are left out.
- **AC-55** WHEN an agent records an explanation, a feature, a walkthrough or a reading of a rule THE SYSTEM SHALL keep it as a proposal that waits for a person.
- **AC-56** IF an agent tries to approve a proposal THEN THE SYSTEM SHALL refuse, leaving the proposal unapproved.
- **AC-57** IF a proposal is longer than 2,000 characters THEN THE SYSTEM SHALL refuse it, stating the limit.
- **AC-63** IF a proposal has not been approved THEN THE SYSTEM SHALL keep its text off the map.
- **AC-64** WHEN proposals about an application wait for a person THE SYSTEM SHALL show on its architecture page how many wait.

### Access, size and failure

- **AC-58** IF a request for the map comes without the dashboard's access key THEN THE SYSTEM SHALL refuse it with no map data in the answer.
- **AC-59** WHEN the map is shown THE SYSTEM SHALL show no source text of the application's files.
- **AC-60** WHEN the index of the source is up to date THE SYSTEM SHALL answer a request for any part within 2 seconds for an application of 5,000 source files, measured at the dashboard's server.
- **AC-61** IF the application's source has not been indexed THEN THE SYSTEM SHALL name the command that indexes it.
- **AC-62** IF the web address names a part that no longer exists THEN THE SYSTEM SHALL say so with a link to the application's map.

## Non-goals

- Drawing or editing the architecture by hand.
- Changing code, or fixing what the advice or the rules point at.
- Blocking a run because of a broken rule shown on the map.
- Traffic, timings or errors from the application while it runs.
- One map across several applications.
- Writing new rules or standards for a project.
- Starting a rule check from the dashboard.
- Dismissing a piece of advice.

## Assumptions

- Nothing on the page is made by a model call from lilcaddie itself.
- The thresholds in AC-12, AC-28 and AC-29 are starting values, fixed in this
  version.
- Whoever may open an application in the dashboard may see its map.
- The map works for every language the source index reads, not only for
  lilcaddie's own repository.
- Agents ask through the tools lilcaddie already gives them, and from the
  command line.

## Open questions

None. The owner answered both on 2026-12-22:

- Prose rules that no tool can check are judged by an agent's reading, which a
  person approves and which is always labelled as a reading (AC-42, AC-43).
- Features, explanations and walkthroughs are drafted by an agent and shown
  only once a person approves them (AC-18, AC-55, AC-56, AC-63).
