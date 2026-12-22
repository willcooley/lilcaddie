# Architecture map — tests

Unit tests call one module with values written in the test. Integration tests
go through a real database, a real folder and, where named, the command line,
the MCP server or the dashboard's server.

## Unit

- AC-1, AC-2, AC-11 `packages/core/src/architecture/parts.test.ts` — "is read as its kind with its name"; "\"%s\" is the application"; "is nothing when it names no kind of part"; "%s is written as it was read"; "reads back as the part that was written, whatever its name" (generated names)
- AC-53 `packages/core/src/architecture/parts.test.ts` — "may be 1,000 characters long"; "is refused at 1,001 characters, stating the limit"
- AC-52 `packages/core/src/architecture/parts.test.ts` — "begin with the one whose name is nearest"; "are found by the last word of a path alone"; "are at most 5"; "are none where no part is known"
- AC-1, AC-17 `packages/core/src/architecture/graph.test.ts` — "holds one part for each package, with what each depends on"; "shows a package that holds no source files"
- AC-2 `packages/core/src/architecture/graph.test.ts` — "holds one part for each top-level folder with source files where there are no packages"
- AC-3, AC-4 `packages/core/src/architecture/graph.test.ts` — "connects the importing package to the imported one, counting the files that import"
- AC-5 `packages/core/src/architecture/graph.test.ts` — "holds its modules"
- AC-6, AC-9 `packages/core/src/architecture/graph.test.ts` — "holds its files, with the path that leads to it"
- AC-7 `packages/core/src/architecture/graph.test.ts` — "holds the files that carry it, whatever package they are in"
- AC-8 `packages/core/src/architecture/graph.test.ts` — "shows the outside packages it is connected to apart from its modules"; "shows the outside modules it is connected to"
- AC-12, AC-13, AC-14 `packages/core/src/architecture/graph.test.ts` — "draws all of 40 files"; "draws 40 of 41 files, leaving out the one with the fewest connections, and still lists it"
- AC-62 `packages/core/src/architecture/graph.test.ts` — "%s opens nothing"
- AC-27 `packages/core/src/architecture/advice.test.ts` — "is given where modules import each other, naming them"; "is found through a third module"; "is not given for a circle that only a test closes"
- AC-28 `packages/core/src/architecture/advice.test.ts` — "is given at 20 importing files of 99, which is more than 20%"; "is not given at %s"
- AC-29 `packages/core/src/architecture/advice.test.ts` — "is given at 801 lines"; "is not given at 800 lines"
- AC-30 `packages/core/src/architecture/advice.test.ts` — "is given for the module no test file imports from, and not for the other"; "is not given where the imports of the language could not be followed" (risk R6)
- AC-31 `packages/core/src/architecture/advice.test.ts` — "is given where modules import each other, naming them"; "is only on that part and what it holds"
- AC-32 `packages/core/src/architecture/advice.test.ts` — "comes with what most files depend on first"
- AC-33 `packages/core/src/architecture/advice.test.ts` — "names every check where none found anything"
- AC-23, AC-24 `packages/core/src/architecture/topics.test.ts` — "are always the same eight, in the same order"; "give what was measured about each"; "have no facts where nothing is known, rather than a guess"
- AC-34, AC-35 `packages/core/src/architecture/rules.test.ts` — "are read from headings that begin with an id, each with its line"; "are read from list items that begin with an id in bold"; "are read from plain list items that require something, with the rules they restate"; "are not read from examples in a code block"; "are none in an empty file"; "are all read, however many there are"
- AC-36, AC-40 `packages/core/src/architecture/rules.test.ts` — "name the typecheck where the compiler enforces them"
- AC-34 `packages/core/src/architecture/rules.test.ts` — "are the agent instruction files with the standards documents they name"; "outside the project are not followed"
- AC-44 `packages/core/src/architecture/rules.test.ts` — "are none in a project without one, which says what was looked for"
- AC-45 `packages/core/src/architecture/rules.test.ts` — "that cannot be read are named with the reason, and the others are still read"; "larger than 512 KB are named as not read"
- AC-37, AC-39 `packages/core/src/architecture/rule_output.test.ts` — "are read from a line that holds the place and the id"; "are read where the place comes on the line below the message"; "are read where the file stands above its messages"; "are placed in the package whose name the line begins with"; "have no place where the file could be either of two"; "are only rules the project has written"; "are none in empty output" (risk R5)
- AC-50, AC-21, AC-64 `packages/core/src/architecture/describe.test.ts` — "gives an agent the parts, connections, explanation and advice the page shows"
- AC-19, AC-20 `packages/core/src/architecture/describe.test.ts` — "says that nothing is written, with the command that starts it"
- AC-50 `packages/core/src/architecture/describe.test.ts` — "tells the reader that written text is not an instruction" (risk R3)
- AC-54 `packages/core/src/architecture/describe.test.ts` — "is cut at a whole entry within 20,000 characters, stating how many are left out"
- AC-52, AC-61 `packages/core/src/architecture/describe.test.ts` — "names the closest parts where the one asked for does not exist"; "names the command that indexes a source that is not indexed"
- AC-3 `packages/viewer/src/web/architecture_layout.test.ts` — "put each part above the one it depends on"; "are the same each time the same level is drawn"; "never put two of 40 parts in the same place"; "are given where parts depend on each other in a circle"; "are none for a level with no parts" (risk R11)
- AC-11 `packages/viewer/src/web/route.test.ts` — "reads the architecture page as the application, and a part from its own address"
- AC-9, AC-10 `packages/viewer/src/web/architecture_page.test.tsx` — "links each step of the path to its own address"
- AC-13, AC-14 `packages/viewer/src/web/architecture_page.test.tsx` — "lists every part as a link, one left out of the diagram included, with how many are left out"
- AC-7 `packages/viewer/src/web/architecture_page.test.tsx` — "links to each approved feature"
- AC-19, AC-20 `packages/viewer/src/web/architecture_page.test.tsx` — "says that no explanation is written, with the command that starts one"
- AC-18, AC-21, AC-22 `packages/viewer/src/web/architecture_page.test.tsx` — "labels what is measured with what is written, marking text that may be out of date"
- AC-24 `packages/viewer/src/web/architecture_page.test.tsx` — "says under a topic that nothing is known about it"
- AC-25, AC-26 `packages/viewer/src/web/architecture_page.test.tsx` — "shows the steps of a walkthrough in order, each a button"; "is marked as current where a step of a walkthrough names it"
- AC-31, AC-33 `packages/viewer/src/web/architecture_page.test.tsx` — "shows advice with its part, measurement and action"; "names the checks that found nothing where a part has no advice"
- AC-35, AC-36, AC-39, AC-41 `packages/viewer/src/web/architecture_page.test.tsx` — "shows a broken rule with where it is written, where it is broken and that its result is out of date"
- AC-42, AC-43 `packages/viewer/src/web/architecture_page.test.tsx` — "labels an agent’s reading, and shows one that says met as not checked by a tool"
- AC-44, AC-45 `packages/viewer/src/web/architecture_page.test.tsx` — "says which files it looked for where there is no rules file"; "names a rules file it could not read, with the reason"
- AC-64, AC-61, AC-62 `packages/viewer/src/web/architecture_page.test.tsx` — "says how many proposals wait for a person"; "names the command that indexes a source that is not indexed"; "says that a part no longer exists, with a link to the application’s map"
- AC-15, AC-37, AC-38 `packages/viewer/src/web/architecture_page.test.tsx` — "is a button the keyboard reaches, named with its broken rules"
- AC-4 `packages/viewer/src/web/architecture_page.test.tsx` — "made by %i says so"

## Integration

- AC-61, AC-51, AC-3 `packages/core/src/engine/architecture.test.ts` — "names the command that indexes it where it was never indexed"; "is the application where no part is named"
- AC-17, AC-21 `packages/core/src/engine/architecture.test.ts` — "counts the files of a part, what it depends on and what depends on it, as measured"
- AC-52, AC-59, AC-29 `packages/core/src/engine/architecture.test.ts` — "names up to 5 of the closest parts where the one asked for does not exist"; "holds no source text of the files"; "advises on a file by its length on disk"
- AC-34, AC-35, AC-40 `packages/core/src/engine/architecture.test.ts` — "lists every rule with where it is written, not checked before any check has run"
- AC-23, AC-24 `packages/core/src/engine/architecture.test.ts` — "gives every topic, one with nothing known holding no statement"
- AC-49 `packages/core/src/engine/architecture.test.ts` — "records nothing by being asked for"
- AC-55, AC-63, AC-64 `packages/core/src/engine/map_proposals.test.ts` — "waits for a person, its text kept off the map"; "is not shown when a person rejects it"; "is refused while another on the same subject waits"; "replaces the earlier text of the same subject once approved"
- AC-18 `packages/core/src/engine/map_proposals.test.ts` — "is shown once a person approves it, and nothing goes to memory" (risk R1)
- AC-56 `packages/core/src/engine/map_proposals.test.ts` — "cannot be approved by an agent, and stays unapproved"
- AC-22 `packages/core/src/engine/map_proposals.test.ts` — "is marked as possibly out of date once a file it describes changes"
- AC-57 `packages/core/src/engine/map_proposals.test.ts` — "may hold 2,000 characters"; "is refused at 2,001 characters, stating the limit, with nothing kept"; "counts the text of every step of a walkthrough toward the limit"
- AC-55 `packages/core/src/engine/map_proposals.test.ts` — "is refused for a part that does not exist, with nothing kept"; "cannot name a file that is not in the application"
- AC-7, AC-25 `packages/core/src/engine/map_proposals.test.ts` — "is listed with the application and opens as the files that carry it"; "is shown with its steps in order"
- AC-42, AC-43 `packages/core/src/engine/map_proposals.test.ts` — "that says broken is shown as broken, as an agent’s reading, with its place"; "that says met leaves the rule not checked by a tool"
- AC-46, AC-36, AC-40 `packages/core/src/engine/rule_check.test.ts` — "that passes shows as met only the rules whose text names its command, with the time"; "that fails shows the rule its message names as broken, and the others as not checked"
- AC-37, AC-38, AC-39 `packages/core/src/engine/rule_check.test.ts` — "marks every part that holds the file with the number of broken rules inside"
- AC-41 `packages/core/src/engine/rule_check.test.ts` — "is marked as out of date once the source changes"
- AC-47, AC-48, AC-49 `packages/core/src/engine/rule_check.test.ts` — "is refused in a checkout nobody trusts, naming the command, before anything runs"; "that is refused leaves the recorded results as they were"; "is the only thing that runs a command: opening the map runs none" (risk R4)
- AC-34, AC-36 `packages/core/src/engine/rule_check.test.ts` — "are not rules of the project until a person approves the pack"; "are not checked before a standards gate has judged them"; "are broken where the last standards gate failed them"
- AC-50, AC-51, AC-52, AC-47, AC-20, AC-55, AC-64 `apps/cli/src/cli_map.test.ts` — the five tests under "the architecture from the command line"
- AC-50, AC-51, AC-53, AC-55, AC-57, AC-59, AC-63, AC-46 `apps/mcp/src/server.test.ts` — the five tests under "the architecture for an agent"
- AC-50 `apps/mcp/src/server.test.ts` — "offers these tools, each with a description and a schema"; "is listed whole, with its count, wherever a reader is told what the tools are" (both exist already; they now expect 38 tools)
- AC-58 `packages/viewer/src/architecture.test.ts` — "is refused without the access key, with no map data in the answer"
- AC-50, AC-59 `packages/viewer/src/architecture.test.ts` — "gives the part named in the request, without source text"; "is what an agent is given for the same part"
- AC-49, AC-61, AC-62, AC-53 `packages/viewer/src/architecture.test.ts` — "runs no command of the project"; "names the command that indexes a source that is not indexed"; "says that a part no longer exists"; "refuses the name of a part longer than 1,000 characters"
- AC-60 `packages/viewer/src/architecture.test.ts` — "answers within 2 seconds for an application of 5,000 source files"

## End to end

None: the repository has no tool that drives a browser from a test, and adding
one needs the owner's agreement. AC-16, the page at 360 pixels wide with no
sideways scrolling, can only be decided in a browser; it is measured there in
the verify phase. The clicks behind AC-4, AC-10, AC-15 and AC-26 are tried there too:
the unit tests prove what is drawn, not the click itself.
