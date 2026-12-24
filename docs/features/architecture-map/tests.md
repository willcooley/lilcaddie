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

Added for the first code review, with the findings they answer:

- AC-28, AC-30, AC-33 (R-6, R-12, R-15) `packages/core/src/architecture/advice.test.ts` — "a language whose imports are not followed"; "does not keep a part without such a file from being judged"; "a language whose imports only lead outside the application"; "leaves circles and hubs judged for a Python script that imports only json"; "leaves every check judged for a page that loads a script from elsewhere"; "the checks named for a file"; "are only those that can judge a file"; "advice on modules whose tests import nothing"; "is given in Java where the only test stands in another package"; "is not given for Rust, whose tests stand in the file, nor is the check named as clear"; "advice on a file that many import"
- AC-42, AC-45, AC-50, AC-54 (R-4, R-6, R-8, R-10, R-26) `packages/core/src/architecture/describe.test.ts` — "the rules in the text of the map"; "are broken ones first, with their place and that the result may be out of date"; "that an agent read as broken are told as judged by an agent, with what it wrote"; "that an agent read as met are told as not checked by a tool"; "come with the forms they are read from"; "come with each file that could not be read, and the reason"; "the broken rules of a part in the text of the map"; "are told apart in the list, for %i broken with %i by reading: %j"; "are told apart for the open part, for %i broken with %i by reading: %j"; "the imports the map cannot follow"; "are told by their languages"; "are not mentioned where every language is followed"; "an answer that is cut"; "keeps entries of each of two long lists"
- AC-39, AC-46, AC-54 (R-21, R-24) `packages/core/src/architecture/describe_rule_check.test.ts` — "a rule check as text"; "gives what was run, the time and how many rules are in each state"; "says that no command was run where no rule names one"; "counts a rule whose id is written twice once"; "the line of a broken rule"; "holds the file with the line where the rule is broken"; "a rule check with many broken rules"; "is cut at a whole rule within 20,000 characters, stating how many are left out"
- AC-8, AC-12, AC-30 (R-12, R-26) `packages/core/src/architecture/graph.test.ts` — "the files outside every package"; "are in a part of their own, for the root of the repository"; "the 40 parts of a diagram"; "count the outside ones too"; "a file of tests"; "the indexed source"; "is on the map without the gates that lilcaddie keeps beside it"
- AC-37, AC-39 (R-13, R-26, R-30) `packages/core/src/architecture/rule_output.test.ts` — "the place of a broken rule"; "is in the folder that begins the line, as pnpm writes it"; "is in that folder where it comes on the line below the message"; "is read from a whole path that stands above its messages"; "is read from output with colour codes"; "a mention of a rule"; "in the source code a command shows is not taken for a message"; "with no place is a broken rule where the command failed"; "with no place is nothing where the command ended without an error"; "with its place is a broken rule even where the command ended without an error"
- AC-34, AC-35, AC-45 (R-8, R-9, R-10, R-11, R-26) `packages/core/src/architecture/rules.test.ts` — "what enforces a rule"; "a heading that begins with an id"; "the list items under a heading that names rules"; "are rules under a deeper heading too"; "end at a heading of the same or a higher level: %s"; "with the same words get an id each"; "an id that is written twice"; "is listed at both places"; "the rules files that are read"; "are not those a link leads to outside the project, which are named with the reason"; "are read once where a link gives one a second path"; "are 20 at most, and one past them is named as not read"; "the rule packs of a project"; "give each control as a rule, with the file and the line where it is written"; "that cannot be read are named with the reason"
- AC-23 (R-14, R-26, R-29) `packages/core/src/architecture/topics.test.ts` — "the rules topic"; "the layers topic"; "ends with the packages that have no connection"; "names no unconnected package where every one is connected"; "says nothing of tests where there is no layer"; "the layers of an application of one package"; "are none, with no word of it being unconnected"; "the libraries of an application"; "are known by the beginning of what is imported, those only a test imports left out"
- AC-20, AC-21, AC-36 to AC-43 (R-4, R-6, R-8, R-11, R-14, R-19, R-25, R-35) `packages/core/src/architecture/view.test.ts` — "the state of a rule"; "of a rule pack, where the last standards gate says %s, is %s"; "says whether a rule the gate found %s (%s) applies: %s"; "applies where nothing has judged it"; "is out of date where the source changed since the check or the gate that gave it"; "the number of broken rules on a part"; "is on every part that holds the file, the outside ones included"; "counts a rule whose id is written twice once"; "says how many of them only an agent’s reading calls broken"; "the rules shown with a part"; "are the ones broken inside it, with only the places inside it"; "what the map says of the rules as a whole"; "is that none is checked, before any check has run"; "counts each id once, by what the tools found"; "is measured by a standards gate alone too"; "a part in a language whose imports are not followed"; "names the language, and claims nothing of what depends on what"; "names each language in order, and keeps the counts where another language is followed"; "does not mark a part that holds none of its files"; "the imports that lead to no indexed file"; "are counted where they are relative, and not where they name a library"; "the check for long files"; "the command that starts an explanation"; "the parts at the top of the map"; "the languages whose imports are not followed"; "are named though no file of the part imports anything, where another part does"; "a package that holds no source files"; "still says what it depends on"; "the counts of the rules"; "put each rule in one count only, so that they add up to the total"; "take an id as met where one of its two entries is met and the other is not checked"; "take an id as broken where one of its two entries is broken and the other is met"
- AC-36 (R-7) `packages/core/src/loop/gates.test.ts` — "the output of a command"; "of 63,800 characters is kept whole, and is not said to be cut"; "one character longer is said to be cut"; "is said to be cut where the machine that ran the command cut it"
- AC-47 (R-23) `packages/core/src/project/would_run.test.ts` — "lists the lint and the typecheck command that a rule check runs"; "says that there is no command only where there is none, a test command not being one"
- AC-26 (R-5) `packages/viewer/src/web/architecture_diagram.test.tsx` — "the card that holds a part"; "$name"
- AC-12, AC-16 (R-16, R-28) `packages/viewer/src/web/architecture_layout.test.ts` — "are numbers for all of 40 parts connected %s"; "never let two cards of 40 parts connected %s overlap"; "are no wider than a level may be for 40 parts connected %s"; "the greatest width of a level"; "is at most 1,400, and has room for a card"
- AC-20, AC-21, AC-26, AC-42, AC-64 (R-3, R-4, R-5, R-6, R-8, R-10, R-20, R-28, R-35) `packages/viewer/src/web/architecture_page.test.tsx` — "proposals that wait for a person"; "are listed by the command the page names, and not by the Inbox"; "are not mentioned where there are none"; "what is measured and what is written"; "label each fact about a part as measured"; "label an explanation as written"; "label the files of a feature as written, and its connections as measured"; "label the modules of a package as measured"; "never tell a rule only an agent’s reading calls broken as one a tool found"; "the lists under the diagram"; "link to an outside part, and name each connection with the files that make it"; "say nothing of imports where every one was followed"; "the parts of an application"; "the links of the page"; "mark the last step of the path as the part that is open"; "lead from a piece of advice to its part"; "lead from a part with no broken rule to every rule of the application"; "lead from a part that no longer exists to those with the closest names"; "a rule a standards gate judged"; "reads as one that does not apply where the gate found so"; "reads as not judged where the gate could not judge it"; "says that the gate does not record where it is broken"; "is the only one said to have no place on record"; "a rule something else enforces too"; "is told apart from a rule nothing has judged"; "the rules the page lists"; "come with the forms they are read from"; "the page of a file"; "draws the open file as the current part and not as a button, unlike the files it is connected to"; "the steps of a walkthrough"; "keep the place that announces the chosen one on the page before any is chosen"; "the chosen step of a walkthrough"; "is the only one told, though another step names a part that is drawn"
- AC-46 (R-37) `packages/viewer/src/web/events.test.ts` — "says in words that the rules were checked"
- AC-20 (R-45) `packages/core/src/architecture/view.test.ts` — an id is bare, in double quotes, or replaced by a placeholder: curly quotes, `$&`, `%`, `!`, a backslash, a line break and others
- AC-17, AC-21 (R-46) `packages/core/src/architecture/view.test.ts` — "are named though no file of the part imports anything, where another part does", corrected from the first review's visit; a Go package, module and file that import nothing
- AC-3, AC-30 (R-47) `packages/core/src/architecture/view.test.ts`, `packages/core/src/architecture/describe.test.ts`, `packages/core/src/architecture/advice.test.ts` — imports through an alias are counted as not followed, and leave the modules of that package not judged
- AC-36 (R-48) `packages/core/src/architecture/rules.test.ts` — other enforcers in other words, in brackets and in a second sentence; the rules of `docs/ENGINEERING.md` that commands alone enforce
- AC-21, AC-50 (R-49) `packages/core/src/architecture/view.test.ts`, `packages/core/src/architecture/describe.test.ts` — the files of a feature are written, not measured
- AC-37, AC-39 (R-50) `packages/core/src/architecture/rule_output.test.ts` — the package names npm and Yarn workspaces write
- AC-17, AC-22, AC-24, AC-34, AC-41, AC-44, AC-45, AC-61 (R-51) the tests of `packages/core/src/architecture/` — the exact text of a full view and of a bare package; 10 places and one more; what was outdated, unread, left out or not judged
- AC-54 (R-58), AC-34, AC-35 (R-62) `packages/core/src/architecture/describe.test.ts`, `packages/core/src/architecture/rules.test.ts` — notes within the limit; comments that share a line with a rule
- AC-30 (R-67) `packages/core/src/architecture/graph.test.ts` — `AUDIT.java` is no test file
- AC-3, AC-15 (R-71, R-72) `packages/viewer/src/web/architecture_diagram.test.tsx`, `packages/viewer/src/web/architecture_layout.test.ts` — names of 12 px or more at the opening; each line runs from card to card and round a third
- AC-60 (R-53, R-64) `packages/viewer/src/wide_reads.test.ts` — the queue of the thread: order, sharing, closing, and a read that takes too long refused alone
- AC-4, AC-60 (R-53, R-63) `packages/viewer/src/web/client.test.ts` — the hooks run with a stand-in page: read again on a change, one failure for each reading, 150 seconds, the report first
- AC-4 (R-53, R-55) `packages/viewer/src/web/architecture_page.test.tsx` — the focus goes to the title, and stays where the person has taken it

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

Added for the first code review, with the findings they answer:

- AC-47, AC-48 (R-2) `packages/core/src/project/trust.test.ts` — "an agreement to run the commands of a repository"; "is missing where nothing is defined and nobody agreed, though the definitions raise no question"; "holds where nothing is defined once a person has agreed"; "is missing again once it is taken back"; "to one repository is none to another that also defines nothing"; "is missing where the record of what was agreed to cannot be read"; "is asked for anew once the repository defines something"; "is asked about in the same words as the definitions, where there are any"; "to the definitions is enough where there are any"; "in a worktree of a repository that defines nothing"; "is missing while nobody agreed to the repository"; "holds once a person agreed to the repository"; "is what the rule check waits for, with nothing run or recorded before it"; "lets the rule check run, once given"; "is not asked of the gates and routes of a repository that defines nothing"; "is asked of the rule check where the definitions were not agreed to"
- AC-36, AC-41, AC-46, AC-47, AC-48 (R-2, R-7, R-21, R-27, R-32) `packages/core/src/engine/rule_check.test.ts` — "a rule check in a repository whose commands nobody agreed to run"; "is refused though the definitions raise no question, with nothing read, run or recorded"; "is the only thing refused: a gate still runs its command"; "what a rule check says of a command"; "is no more than its exit code where it ran to its end"; "is recorded with the problem"; "meets no rule where its output was cut, though it ended without an error"; "keeps 1,000 places where rules are broken"; "keeps no more than 1,000 places, one of each broken rule among them"; "the result of an earlier rule check"; "that says nothing of a problem is still read"; "is out of date once the text of a rule changes"; "is out of date once another command enforces the rules"; "is current while only a document without rules changes"
- AC-55, AC-57 (R-22, R-27, R-31) `packages/core/src/engine/map_proposals.test.ts` — "the limits of a proposal"; "let a feature name 200 files"; "refuse a feature of 201 files, stating the limit, with nothing kept"; "let the name of a feature have 100 characters"; "refuse a name of 101 characters, stating the limit, with nothing kept"; "let a walkthrough have 20 steps"; "refuse a walkthrough of 21 steps, stating the limit, with nothing kept"; "refuse a name that holds no letter or digit, with nothing kept"; "refuse a reading of a rule the project does not have, with nothing kept"; "refuse a rule of 301 characters without repeating it, with nothing kept"; "take a rule of 300 characters for one the project may have"; "refuse a line that is given without a file, with nothing kept"; "keep a secret out of what a person is shown"; "approved text whose record was edited"; "is not shown: the map refuses, naming the record as damaged"; "does not stop new text being proposed on the same subject"; "does not stop text being proposed on another subject"; "is not read once newer text on the subject is approved"; "approved text on many subjects"; "leaves nothing out while there is room"; "past 500 subjects says how many were left out"
- AC-46, AC-47, AC-48, AC-55 (R-1, R-2, R-24, R-27) `apps/cli/src/cli_map.test.ts` — "the rule check from the command line"; "says what ran, when, and that every rule is met"; "names a broken rule on one line with its place and what judged it"; "is told in the words that an agent is told it in"; "before a person has agreed to run the commands"; "leaves the gates of a repository that defines nothing as they were: they reach the sandbox"; "leaves reading the map as it was: it reaches the sandbox"; "a proposal for the map from the command line"; "may be a feature with the files that carry it"; "may be a walkthrough, its steps in the order given and an equals sign kept in their text"
- AC-47 (R-2) `apps/cli/src/cli_assurance.test.ts` — "where a repository defines nothing"; "shows the command a rule check runs, and is kept"; "lets the rule check run"; "is given by nobody where no person is at a terminal, and nothing is kept"
- AC-46, AC-47, AC-48, AC-54, AC-55 (R-2, R-24, R-27, R-34) `apps/mcp/src/server.test.ts` — "the rule check for an agent"; "names a broken rule with its place and what judged it"; "is told in the words that a person is told it in"; "before a person has agreed to run the commands"; "leaves the map readable"; "what the map tells an agent of its limits"; "keeps an answer about a part within 20,000 characters, the notes on what was not parsed included"; "states how long a proposal may be where the tool is described"; "names the command that shows a person the text it kept"
- AC-2 (R-35) `packages/viewer/src/architecture.test.ts` — "is told as folders where the application has no packages"; "is told as packages where the application has one"

Added on the second visit after the code review, with the findings they answer:

- AC-23, AC-33 (R-14, R-29) `packages/core/src/architecture/topics.test.ts`, `packages/core/src/architecture/advice.test.ts` — "does not call a Go package unconnected, whose imports are not followed"; "is not named as clear of circles and hubs, since what imports it cannot be known"; "does not call it the entry file of a package"
- AC-47 (R-41) `apps/mcp/src/server.test.ts` — "by a server in the sandbox, whose commands run on the person’s own machine": "is refused where %s and nobody agreed, with nothing run or recorded"; "runs where %s once a person has agreed on that machine"
- AC-55 (R-27) `apps/cli/src/cli_map.test.ts` — "past the 500 that are listed is counted under the list"
- AC-60 (R-39) `packages/viewer/src/architecture.test.ts` — "is answered before %s, which was asked for first", for each of the five views across checkouts
- AC-60 (R-39) `packages/viewer/src/wide_reads.test.ts` — "is the one its own function gives"; "is refused with the code, the words and the hint of what refused it"; "is refused where the reading stops half way, and the next one is read again"; "is refused once it has taken as long as it may"; "is refused when the viewer closes, and none is read after that"
- AC-60 (R-39) `apps/cli/src/bundle.test.ts` — "carries the thread that reads the checkouts for the dashboard"
- AC-4, AC-60 (R-28, R-40) `packages/viewer/src/web/client.test.ts` — "stays while another part is read, which is said to be opening"; "stays where the other part does not arrive, with the reason"; "is not replaced by the late answer to an earlier question"; "is kept as the same object where a new answer says the same"; "is nothing, and opening, before the first answer"; "is read once more after the reading under way, however many changes came meanwhile"; "is asked for one after the other, a refused one not keeping the next from being read"
- AC-4, AC-60 (R-40) `packages/viewer/src/web/architecture_page.test.tsx` — "is said to be read while nothing is known yet"; "leaves the part before it on the page, and says that another is opening"; "that did not arrive says why, and offers to ask again"; "that did not arrive leaves the part before it on the page"; "says nothing of opening once it is there"
- AC-4 (R-40) `packages/viewer/src/web/open_kit.test.ts` — "announces each loading mark the pages had before the change", which now names the architecture page too
- R-42 corrects the helper `cardOf` in `packages/viewer/src/web/architecture_page.test.tsx`.

Not covered by a test: R-17, R-18, R-36, the opening zoom of R-16 and the click on a step, which need a browser and are checked in the verification phase; R-33, which changes only the time taken.

- AC-60 (R-53) `packages/viewer/src/architecture.test.ts`, `packages/viewer/src/server.test.ts` — what is kept: 8 seconds, one answer for each part and checkout, no refusal, nothing after a change
- AC-60 (R-54, R-74) `packages/viewer/src/server.test.ts` — a checkout found once is not looked for again within five minutes; a button's request looks afresh; work in a new worktree is told
- AC-47 (R-43, R-44, R-56, R-57) `packages/core/src/project/trust.test.ts`, `packages/core/src/loop/runner.test.ts`, `packages/harness/src/hook_server.test.ts`, `packages/core/src/engine/rule_check.test.ts`, `apps/mcp/src/server.test.ts`, `apps/cli/src/cli_sandbox.test.ts` — the runner checks the agreement for each command, also for a file written, changed or removed after the server started; an earlier agreement covers loops alone
- AC-22, AC-41 (R-52) `packages/core/src/engine/architecture.test.ts`, `packages/core/src/engine/map_proposals.test.ts`, `packages/core/src/engine/rule_check.test.ts` — stale gate results, secrets and staleness of every kind of proposal, the time limit, a damaged record
- AC-54 (R-58, R-59, R-60, R-65) `apps/cli/src/cli_map.test.ts`, `apps/mcp/src/server.test.ts`, `packages/harness/src/sandbox.test.ts` — answers within the limit with their notes; a check that ran no command; the sandbox image needs the thread's script

Added for the third code review, with the findings they answer. No existing test was renamed, skipped or removed.

- AC-21, AC-23, AC-33 (R-75, R-76, R-77, R-91) `packages/core/src/architecture/absences.test.ts`, `packages/core/src/architecture/graph.test.ts`, `packages/core/src/architecture/view.test.ts`, `packages/core/src/architecture/topics.test.ts`, `packages/core/src/architecture/advice.test.ts`, `packages/core/src/architecture/describe.test.ts`, `packages/core/src/engine/architecture.test.ts` — an absence is stated only where no import could hide it, in each language that is indexed; what a part itself uses and could not be followed is said once; a count that is not certain reads "at least"
- AC-33 (R-96) `packages/core/src/architecture/advice.test.ts` — files that hold only HTML or configuration are not advised as untested
- AC-35 (R-89, R-90, R-110) `packages/core/src/architecture/rules.test.ts`, `packages/core/src/architecture/describe.test.ts` — which check a rule names, and what is said where something else enforces it too
- AC-21, AC-36 (R-93, R-94) `packages/core/src/architecture/view.test.ts`, `packages/core/src/architecture/describe.test.ts`, `packages/core/src/architecture/rule_output.test.ts` — behaviour that no test held; each was proven by breaking the code in a copy
- AC-47, AC-48 (R-78, R-79) `packages/core/src/loop/runner.test.ts`, `packages/core/src/loop/gates.test.ts`, `packages/core/src/engine/engine.test.ts`, `packages/core/src/standards/judging.test.ts`, `packages/harness/src/gates_still_catch.test.ts`, `apps/mcp/src/server.test.ts` — a command that was refused, or could not run, is no result for any gate, also where the gate expects a failure or catches the error; the run stays as it was
- AC-47 (R-80, R-81, R-82, R-83, R-114, R-115) `packages/core/src/project/trust.test.ts`, `packages/core/src/loop/runner.test.ts`, `apps/cli/src/cli_assurance.test.ts`, `apps/cli/src/cli_sandbox.test.ts`, `packages/viewer/src/act.test.ts`, `packages/viewer/src/act_shown.test.ts` — only what a person was shown is recorded; a worktree rests on its own repository; each refusal gives its own advice once
- AC-46, AC-54 (R-84, R-109) `packages/core/src/engine/rule_check.test.ts`, `packages/core/src/architecture/describe_rule_check.test.ts`, `apps/mcp/src/server.test.ts` — a refused check leaves the earlier one the newest; its note stays within the limit
- AC-47 (R-85, R-87) `packages/core/src/project/definitions.test.ts`, `packages/core/src/project/definitions_callers.test.ts`, `apps/cli/src/cli_definitions.test.ts` — what was agreed to is what is loaded and judged, wherever definitions are used; agreements already recorded stay valid
- AC-47 (R-85, R-88) `packages/core/src/project/gate_modules.test.ts`, `packages/harness/src/gates_loaded.test.ts` — a gate and what it imports come from what was agreed to, also through `createRequire`; anything else is refused by name; every shipped gate loads
- AC-47 (R-86) `packages/core/src/loop/runner_definitions.test.ts`, `packages/core/src/engine/sandbox_agreement.test.ts` — the sandbox asks before it uses definitions, and each command says which it loaded
- AC-4, AC-5, AC-6, AC-7 (R-98, R-99, R-102) `packages/viewer/src/web/architecture_use.test.tsx`, `packages/viewer/src/web/client.test.ts` — a click on a card, a line and the empty diagram; the order of the keyboard; the focus after "Try again"
- AC-60 (R-100, R-101, R-105) `packages/viewer/src/server.test.ts` — checkouts are looked for again only when they should be, within 20 seconds, and never on the slow thread
- AC-37, AC-38 (R-103, R-106) `packages/viewer/src/web/architecture_layout.test.ts`, `packages/viewer/src/web/architecture_diagram.test.tsx`, `packages/viewer/src/web/architecture_use.test.tsx` — cards grow with the text; a level of more than 120 connections is laid out by those no chain implies, with every line kept
- AC-4 (R-104, R-107, R-108, R-113) `packages/viewer/src/web/client.test.ts`, `packages/viewer/src/web/route.test.ts`, `packages/viewer/src/web/architecture_page.test.tsx` — a part that was refused opens afresh; no answer from the dashboard is said in plain words; a malformed address gives the overview; the notice stands below the page
- AC-21, AC-46 (R-75, R-111, R-112) `packages/viewer/src/web/architecture_page.test.tsx`, `packages/viewer/src/architecture.test.ts` — doubt is said once on the page; the words for a check that ran no command
- AC-54 (R-116) `packages/shared/src/text.test.ts` — one way to count things in words

Added on the second visit after the third code review, with the findings they answer. No existing test was renamed, skipped or removed.

- AC-47 (R-85) `apps/cli/src/cli_definitions.test.ts` — corrects the helper `changedBetweenReadings`, which counted one reading twice and so put the agreed text back before it was asked about
- AC-47 (R-78) `packages/harness/src/gates_never_ran.test.ts` — "a visual check that never ran"; "repeats of the tests that never ran"; "a benchmark whose command never ran"; "a tuning whose replay never ran"; "a branch of which git was never asked"
- AC-47 (R-80) `packages/core/src/project/definitions.test.ts` — "is agreed to by nobody: the agreement is refused by its name, and none is kept"
- AC-47 (R-86) `packages/core/src/engine/sandbox_agreement.test.ts` — "that observes a command": "records what it exited with, where what it loaded was agreed to"; "is refused, with nothing run or recorded, where the loop it loaded was not agreed to"
- AC-60 (R-105) `packages/viewer/src/wide_reads.test.ts` — "are refused with the one before them where their time counts from when they were asked for"
- AC-38 (R-103) `packages/viewer/src/web/architecture_use.test.tsx` — "has its cards grow with the text once the window tells of %s"; "leaves nothing listening to the window for the size of its text once it is gone"

Known, and not covered by a test: `slop-score` takes the answer of a git command that never ran, and `bench-baseline`, `bench-met`, `tune-baseline` and `tune-won` then advise correcting the loop file. No work unit owns these five files.

Not covered by a test: whether words are squeezed inside a card at 200% (R-103), the time a level of many connections takes (R-106) and the note on open tabs in the guide (R-108). They are measured or read in the phases after the build.

Added for the fourth code review, with the findings they answer:

- AC-47 (R-118) `packages/core/src/project/definitions.test.ts` — a folder that is a link, holds a `.git` or is one lilcaddie does not read is agreed to by nobody, ends an agreement and has no gate case run
- AC-47 (R-121, R-122) `packages/core/src/project/would_run.test.ts`, `packages/shared/src/text.test.ts`, `apps/cli/src/cli_definitions.test.ts` — what a person reads before agreeing holds no control character and names a `standards` gate that runs commands
- AC-47 (R-123) `packages/core/src/loop/gates.test.ts` — a command refused after its gate answered ends the judging
- AC-47 (R-125) `packages/core/src/project/definitions_callers.test.ts`, `packages/core/src/orchestrator/worktree_change.test.ts` — a definition that git ignores is not taken for one of the base’s own
- AC-21, AC-23, AC-33 (R-126 to R-131, R-137, R-139, R-140, R-148) `packages/core/src/architecture/doubt.test.ts`, `packages/core/src/architecture/graph.test.ts`, `packages/core/src/architecture/view.test.ts`, `packages/core/src/architecture/absences.test.ts`, `packages/core/src/architecture/advice.test.ts`, `packages/core/src/architecture/topics.test.ts` — over small real projects: what could be missing is said to be in doubt, and what cannot be missing is not
- AC-21, AC-33 (R-126, R-127, R-128, R-134, R-135, R-137) `packages/core/src/codemap/codemap.test.ts`, `packages/core/src/codemap/extract.test.ts` — which file an import leads to, where none is given, and what was not read
- AC-36, AC-46 (R-132, R-133) `packages/core/src/architecture/rules.test.ts`, `packages/core/src/architecture/rule_output.test.ts`, `packages/core/src/architecture/describe.test.ts`, `packages/core/src/architecture/describe_rule_check.test.ts`, `packages/core/src/engine/rule_check.test.ts` — a rule that the output names at no place is neither broken nor met, and what a rule that is met rests on
- AC-33 (R-136) `packages/core/src/engine/architecture.test.ts` — the length of a file of more than 1 MB, and the check that names what it could not judge
- AC-41 (R-138, R-141) `packages/core/src/engine/map_proposals.test.ts` — a reading is possibly out of date once the text of its rule changes; the 500 readings are written in one step
- AC-37 (R-149, R-151, R-152) `packages/viewer/src/web/architecture_diagram.test.tsx`, `packages/viewer/src/web/architecture_layout.test.ts` — where a level opens, lines and corners, the step in the middle
- AC-4, AC-5, AC-38 (R-153, R-155, R-163) `packages/viewer/src/web/architecture_use.test.tsx`, `packages/viewer/src/web/architecture_page.test.tsx` — the view a person moved to is kept, and the card of a chosen step comes to the middle again
- AC-60 (R-150) `packages/viewer/src/work.test.ts`, `packages/viewer/src/server.test.ts` — one application is asked after the other, each for 5 seconds at most
- AC-60 (R-154, R-160) `packages/viewer/src/wide_reads.test.ts` — what waited behind a thread that died is read by the next one, once
- AC-60 (R-157) `packages/viewer/src/web/client.test.ts` — a refused stream of changes is opened again after 5 seconds
- AC-21, AC-36 (R-126, R-127, R-132, R-133, R-159) `packages/viewer/src/web/architecture_page.test.tsx`, `packages/viewer/src/architecture.test.ts` — the same on the page, in words
- AC-16, AC-38 (R-165, R-166) `packages/viewer/src/web/app_css.test.ts`, `packages/viewer/src/web/architecture_use.test.tsx` — text sizes follow the browser’s setting; a row of the sidebar shrinks
- AC-47 (R-167) `packages/viewer/src/act_shown.test.ts` — why an agreement was refused is said as it was
- R-142: 16 of the 17 changes in the reviewer’s log that no test noticed are now noticed by one, shown in a copy. The other makes no difference to any answer. The review says eighteen; its log holds 17.
- R-145: the tests of `findRulesFiles` in `packages/core/src/architecture/rules.test.ts` ask `readRules` the same.
- R-162: the stand-in for a page of a browser is written once, in `packages/viewer/src/testing/page.ts`.

No test was skipped or removed. Three names that the findings make false were corrected, with what they expect: in `packages/core/src/architecture/view.test.ts`, "are counted where they could be of a file here, those that are relative too" and "hold the one for long files where its length could not be measured"; in `packages/core/src/architecture/graph.test.ts`, "is an import with a name in it that is a folder or a file anywhere". Words and values that the findings change were corrected in the older tests of the files above.

Not covered by a test: R-119, R-124, R-143, R-144 and R-158, which correct what documents and comments say; R-120, R-146, R-147, R-156 and R-161, which delete or move code; whether a row of the sidebar shrinks in a real browser (R-166), measured in the verify phase.

Corrected on the second visit after the fourth code review. No name was changed, and no test skipped or removed.

- AC-21 (R-134) `packages/core/src/architecture/absences.test.ts` — the npm workspace now names a path by a pattern, which `exports` does not settle; the path it named before is found
- AC-54 (R-126) `packages/core/src/architecture/describe.test.ts` — the text that just fits the limit is shorter by the 56 characters its fixed words grew
- AC-36 (R-132) `packages/viewer/src/web/architecture_page.test.tsx` — a type only
- AC-21 (R-127) `packages/core/src/architecture/graph.test.ts` — "is named among what is not read, with its language as people write it"
- AC-47 (R-121) `apps/cli/src/cli_definitions.test.ts` — `sync` "names each file without the control characters of its name"

Added on the visit after the fifth code review (R-168 to R-205). Tests whose name became false have a new one, told here.

- AC-21, AC-33, AC-54 (R-178 to R-183, R-187, R-193) `packages/core/src/architecture/import_forms.test.ts`, new — "an import that is not settled"; "an import that exactly one file here fits"; "an import that is known to be from outside"; "an ordinary workspace in TypeScript"
- AC-21 (R-185, R-194) `packages/core/src/architecture/doubt.test.ts` — "an index by an earlier version …"; "a folder with the name of tests"; "a file in a folder named specs …"
- AC-21 (R-188, R-194) `packages/core/src/architecture/graph.test.ts`, `advice.test.ts` — "a file of tests", with a test for each change that none had noticed. Now named "is a relative import, or one with a name in it that is a folder or a file anywhere", since the row for a relative name counts too
- AC-23 (R-184) `packages/core/src/architecture/topics.test.ts` — "packages that only a test connects"
- AC-54 (R-190) `packages/core/src/architecture/describe.test.ts` — the languages in the words people write
- AC-46 (R-180, R-181, R-191, R-192) `packages/core/src/engine/rule_check.test.ts`, `packages/core/src/architecture/rules.test.ts`, `rule_output.test.ts` — "a rule whose text names the tool that enforces it"; "a rule whose text names a check of its command"; "the tool a rule names, where its command only hands on or is the tool itself"; "text that is struck out"; "are found in whatever case …"
- AC-21 (R-186, R-187) `packages/core/src/codemap/codemap.test.ts`, `extract.test.ts` — "an import whose meaning a manifest changes …"; "are only those that name a file, beside calls and comments that look like them". Now named "none, where it can be one source or another", since conditions that differ settle nothing
- AC-47 (R-169, R-170) `packages/core/src/project/would_run.test.ts`, `packages/shared/src/text.test.ts` — what a person is shown before they agree
- AC-47 (R-171, R-174, R-176) `packages/core/src/project/definitions.test.ts` — "the text of a definition"; "the cases a gate is tried on"; "stays what it was for every kind of text"
- AC-47 (R-172) `packages/core/src/project/definitions_callers.test.ts` — "a definition that differs from the base where git says that nothing changed"
- AC-47 (R-173, R-174) `packages/core/src/loop/gates.test.ts`, `runner.test.ts`, `packages/core/src/project/trust.test.ts`, `gate_modules.test.ts` — commands started after the answer; a test for each guard
- AC-47 (R-170, R-171) `packages/harness/src/sync.test.ts`, `apps/cli/src/cli_definitions.test.ts` — what is written out is what was agreed to
- AC-47 (R-168, R-175) `packages/harness/src/gates_never_ran.test.ts` — "a shipped gate, for each command it runs"; "the reason a command never ran"
- No criterion asks for it (R-195 to R-199, R-202): `packages/viewer/src/server.test.ts`, `wide_reads_worker.test.ts` (new), `wide_reads.test.ts`, `live_runs.test.ts`, `act_shown.test.ts` — how the checkouts are listed and told. Now named "are listed afresh for a page that opens after none watched, which is told of one change once they are"
- AC-16 (R-200, R-203) `packages/viewer/src/web/architecture_use.test.tsx`, `architecture_diagram.test.tsx`, `architecture_layout.test.ts`, `app_css.test.ts`, `run_graph_stage.test.ts` (new) — the opening view and the text at every size; the widths in four names follow the new zoom
- AC-11 (R-201, R-204, R-205) `packages/viewer/src/web/client.test.ts`, `architecture_use.test.tsx` — the whole page at a part, changed by the stream; a stream that is refused

Added on the visit after those findings were built, for what was found while they were.

- AC-54 (R-179) `packages/core/src/architecture/absences.test.ts` — the packages of an npm workspace now give an entry that cannot be followed: one in `dist` can be, so the example no longer showed what the test is about. No test changed its name or what it expects
- AC-47 (R-171) `packages/viewer/src/act_shown.test.ts` — "are given, as they were agreed to, to what is done after the agreement"
- AC-47 (R-172) `packages/core/src/project/definitions_callers.test.ts` — "a change judged by a person at a terminal inside the sandbox"
- AC-46 (R-180) `packages/viewer/src/architecture.test.ts` — "keeps the tools that a rule names and its command was not seen to run"; `packages/viewer/src/web/architecture_page.test.tsx` — "a rule whose text names a tool that its command was not seen to run"
- AC-16 (R-200) `packages/viewer/src/web/architecture_use.test.tsx` — "opens anew where the text gets another size and nobody has moved it"; "stays where a person moved it, though the text gets another size"

Added on the visit after the sixth code review (R-206 to R-230).

- AC-21, AC-33 (R-206, R-210, R-212, R-213) `packages/core/src/architecture/import_forms.test.ts` — "an import that is not settled"; "an import that exactly one file here fits"
- AC-46 (R-207, R-214) `packages/core/src/engine/rule_check.test.ts` — "what the commands of a rule check run"; "the tool a rule names, where its command only hands on or is the tool itself"
- AC-21 (R-208) `packages/core/src/architecture/doubt.test.ts` — "source in a folder that is named like built output"
- AC-21 (R-209, R-210) `packages/core/src/codemap/extract.test.ts`, `codemap.test.ts` — "an import in Rust from a module that is written inside the file"; `mock.module`; an index by the version before is made again
- AC-21, AC-46 (R-211) `packages/core/src/architecture/import_forms.test.ts`, `doubt.test.ts`, `rules.test.ts`, `rule_output.test.ts`, `view.test.ts`, `packages/core/src/codemap/codemap.test.ts`, `extract.test.ts`, `packages/core/src/profile/manifests.test.ts`, `packages/core/src/engine/rule_check.test.ts` — one for each change that none had noticed; that `perhapsTests` also holds tests changes no result
- AC-47 (R-215) `packages/core/src/project/landing.test.ts` — "landBranches, where a definition is not where its name says", with "prepares and judges in that folder" for a project in a folder of its repository
- AC-18 (R-216) `packages/shared/src/text.test.ts`, `apps/cli/src/cli_map.test.ts` — each character that nobody sees is shown as its code
- AC-47 (R-217) `apps/cli/src/cli_definitions.test.ts` — "writes none that nobody agreed to, though the disk holds it by then", now for each reading in turn
- AC-47 (R-218) `packages/core/src/project/definitions_callers.test.ts` — "a definition that a branch changed from the base"
- AC-47 (R-220, R-221) `packages/core/src/project/would_run.test.ts` — a case that cannot be read; a number that JSON has no form for; the folder a command runs in
- No criterion asks for it (R-222, R-224, R-227, R-230): `packages/viewer/src/wide_reads_merge.test.ts`, new; `wide_reads_worker.test.ts`, whose rows "of %i … the first %i" now hold the 1,000 that the thread lists; `server.test.ts`
- AC-47 (R-223) `packages/viewer/src/act_shown.test.ts` — "are listed with the digest of the ones listed, and no other", now after each reading in turn
- AC-11 (R-225, R-229) `packages/viewer/src/web/client.test.ts` — a stream that is refused twice; a page that is gone
- AC-16 (R-226, R-228) `packages/viewer/src/web/run_graph_stage.test.ts`, `architecture_use.test.tsx` — the names beside each other at 32 pixels; a card in a narrow frame

Added on the visit after those findings were built, for what was found while they were.

- AC-33 (R-206) `packages/core/src/architecture/absences.test.ts` — "Python in a folder of its own" gives a folder that is a package now: without that the import is settled, so the example no longer showed what the test is about. No test changed its name or what it expects
- AC-21, AC-33 (R-206) `packages/core/src/architecture/import_forms.test.ts` — "a name in Python that fits only a file of a package above it, and is one of its own too"; "a name in Python that fits only a file in src, where src is a package"
- AC-47 (R-215) `packages/core/src/project/landing.test.ts` — "refuses a candidate that adds %s", for a project in a folder that is written in other letters or replaced by a link; "refuses where .lilcaddie/%s is one that this checkout could not follow", also for `Skills`
- AC-18 (R-216) `packages/core/src/architecture/describe.test.ts` — "shows each character nobody sees as its code, in the names of parts too"; "shows such a character so where the part asked for does not exist"; "stays within 20,000 characters", for each of the two, where an id shown so is too long

Added on the visit after the seventh code review (R-231 to R-246).

- AC-46 (R-231) `packages/core/src/engine/rule_check.test.ts` — "the map where git tracks the record of what a person approved"
- AC-47 (R-232) `packages/core/src/project/trust.test.ts` — "a folder of definitions that is a link"
- AC-46 (R-233, R-242) `packages/core/src/engine/rule_check.test.ts` — "what the commands of a rule check run": a script by each way to start one; a configuration at the top without a package.json; a package that became a link; a linked configuration, where the system lets a test make a link to a file; a folder that cannot be listed
- AC-21, AC-33 (R-234, R-245) `packages/core/src/codemap/codemap.test.ts` — "a module that comes with Python"; "a package of Python"; an index by the version before is made again
- AC-21, AC-33 (R-234, R-245) `packages/core/src/architecture/import_forms.test.ts` — "an import that is not settled"; "an import that is known to be from outside"
- AC-18, AC-46 (R-235) `packages/core/src/architecture/describe_rule_check.test.ts` — "a character that nobody sees"
- AC-21 (R-243) `packages/core/src/codemap/extract.test.ts` — `t.mock.module`
- AC-21 (R-244, R-245) `packages/core/src/architecture/doubt.test.ts` — "source in a folder that is named like built output"
- AC-16 (R-238) `packages/ui/src/text_sizes.test.ts`, `apps/clubhouse-web/src/app/text_sizes.test.ts`, both new — no class sets text in pixels
- AC-16 (R-239) `packages/viewer/src/web/kit.test.tsx`, new — "is a status, so that a screen reader says what is being read"
- AC-16 (R-239) `packages/viewer/src/web/app_css.test.ts` — "is 13 pixels for a block of code at both sizes, in a browser nobody set" now reads the styles of the dashboard, where that size goes back to; what it expects is unchanged
- R-236 and R-240 change no answer, only when the rules are read: "a proposal for the map" and the map's own tests hold for both. The limit of the command line's test stays as it is
- R-237, R-241 and R-246 are documents: no test decides them

Added on the visit after those findings were built, for what was found while they were.

- AC-46 (R-233) `packages/core/src/engine/rule_check.test.ts` — "what the commands of a rule check run", now with a pattern of pnpm
- AC-47 (R-232) `packages/core/src/project/definitions_callers.test.ts` — "is not judged with where a folder that is a link leads to it": where git keeps the link as one, on Linux and macOS, the folder is now what is named, for what it leads to is not read; on Windows still the file. The change is refused on each, as before
- AC-16 (R-239) `packages/viewer/src/web/open_kit.test.ts` — "announces each loading mark the pages had before the change": the kit of the dashboard joins the list, for its `Loading` is a status now. No file left the list

Added on the visit after the eighth code review (R-247 to R-259).

- AC-21 (R-247, R-248, R-249) `packages/core/src/codemap/codemap.test.ts` — "a module that comes with Python"; "a module inside a package that has the name of one that comes with Python"
- AC-21 (R-249, R-251) `packages/core/src/codemap/python_modules.test.ts`, new — each of the 290 names is known; those of the interpreter are exactly 45; a name with a dot is told by its first part
- AC-21, AC-33 (R-247 to R-250) `packages/core/src/architecture/import_forms.test.ts` — "an import that is not settled"; "an import that is known to be from outside"
- AC-27, AC-28, AC-30, AC-33 (R-250) `packages/core/src/architecture/doubt.test.ts` — "an import of a module that comes with Python"
- AC-46 (R-253, R-254) `packages/core/src/engine/rule_check.test.ts` — "what the commands of a rule check run": 25 ways to reach the script of a package, six to reach one of the same package, a package that is no member, and eight commands that other scripts do not touch
- AC-46 (R-254, R-257) `packages/core/src/engine/rule_check.test.ts` — "the map where the record of what a person approved cannot be read"
- AC-55 (R-257) `packages/core/src/engine/map_proposals.test.ts` — "is taken without a look at who approved the rule packs, where it is no reading of a rule"
- AC-47 (R-252, R-255) `packages/core/src/project/definitions.test.ts` — "a definition that is a link": each folder of what is loaded, each file of settings
- AC-47 (R-255) `packages/core/src/project/trust.test.ts` — "a file of settings that is a link"
- AC-47 (R-252) `packages/core/src/project/definitions_callers.test.ts` — "is not judged with where a folder that is a link leads to it": the project is now refused as it is loaded, with the name of the folder, on every system. It was named among the changed definitions before; the change is still not judged
- AC-47 (R-252) `apps/cli/src/cli_definitions.test.ts` — "is checked by nobody where the folder of the skills is a link, which is named", and of the commands
- AC-16 (R-258, R-259) `packages/viewer/src/web/app_css.test.ts` — "is found in pixels where a style sets it so"; the search stands once, in `packages/testing/src/text_sizes.ts`, and the tests of the kit and of the Clubhouse page use it. The dashboard's test reads only its own components now, for the kit's test reads the kit
- R-256 is a document: no test decides it

Added on the visit after those findings were built, for what was found while they were.

- AC-47 (R-255) `packages/core/src/engine/signing.test.ts` — "refuses a list that is a link to a folder"; "refuses a list that is a link to a file that is not there, and does not make that file"
- AC-47 (R-252) `apps/cli/src/cli_definitions.test.ts` — "is checked by nobody where a folder of a skill is a link, which is named"; "is checked by nobody where a command is a link, which is named"
- AC-47 (R-252) `packages/core/src/project/definitions_callers.test.ts` — "is not judged with where a folder that is a link leads to it" now reads the refusal with the advice that follows it

Added on the visit after the ninth code review (R-260 to R-273).

- AC-47 (R-260) `packages/harness/src/hooks.test.ts` — "pre-tool, where a link keeps the project from loading"
- AC-46 (R-261, R-262) `packages/core/src/engine/rule_check.test.ts` — "what the commands of a rule check run": ten more ways a script may be started, `npm test` and `pnpm start`, an entry that is no text, a package without scripts, a package that became a link. The row `yarn code` moved to the ways that must mark a result, since a name without `run` may be a command of yarn; `yarn run code` took its place
- AC-1 (R-263) `packages/core/src/profile/manifests.test.ts` — "the text of a manifest"; `packages/harness/src/commands.test.ts` — "an agents.toml that is no ordinary file"
- AC-47 (R-264) `packages/core/src/project/trust.test.ts` — "a linked folder of definitions that is named in other letters"
- AC-21 (R-265, R-266) `packages/core/src/codemap/codemap.test.ts` — "a module that comes with Python" and "a module inside a package that has the name of one that comes with Python": three rows and two titles expected a file to be taken, and are corrected; `packages/core/src/architecture/import_forms.test.ts` — "an import that is not settled"
- AC-46 (R-267) `packages/core/src/codemap/codemap.test.ts` — "the folders of the packages that were found"
- AC-30 (R-268) `packages/core/src/architecture/doubt.test.ts` — "an import of a module that comes with Python"
- AC-15 (R-270, R-271) `packages/viewer/src/web/architecture_page.test.tsx` — "a part that is being opened"; "what a person is told in words"; `packages/viewer/src/web/architecture_use.test.tsx` — "the wheel of a mouse over the diagram"; "what the keyboard reaches on the diagram". The page the tests stand on gives the focus only to what can take it, as a browser does
- AC-15 (R-366) `packages/viewer/src/web/architecture_use.test.tsx` — "has the page scroll to the middle of the diagram, where it then is, when the keyboard reaches it"; "scrolls nothing when the mouse gives it the focus"; "stands on a page that has its title, though there is no part to show"
- AC-16 (R-272, R-273) `packages/viewer/src/web/app_css.test.ts` — "is found in pixels where a class sets it so"
- R-269 is a document: no test decides it

Added on the visit after the tenth code review (R-274 to R-288).

- AC-47 (R-274 to R-277, R-279, R-280) `packages/harness/src/hooks.test.ts` — "pre-tool, where a link keeps the project from loading": eight more; "refuses a write it could not check, and still lets a read through" asks for a discarding git command too
- AC-46 (R-280) `packages/core/src/engine/rule_check.test.ts` — "what the commands of a rule check run": two more ways; `packages/core/src/profile/manifests.test.ts` — "the scripts of a package.json"
- AC-1 (R-283) `packages/core/src/profile/profile.test.ts` — "offers the commands that stand beside an entry of scripts that is no text"
- AC-47 (R-281) `packages/core/src/project/definitions.test.ts` — "is refused by name where it is the folder of a template, and leads out"
- AC-33 (R-278) `packages/core/src/standards/judging.test.ts` — "the profile of a project"
- AC-21 (R-282) `packages/core/src/codemap/codemap.test.ts` — "a file that an older extractor indexed", 8 and 9; "a connection that an older extractor made and this one does not". R-284: "a module inside a package that has the name of one that comes with Python" lost a column that said the same in every row
- AC-10 (R-286) `packages/viewer/src/web/client.test.ts` — "shows no failure where a person leaves a run before its detail came"
- AC-8, AC-31, AC-32 (R-287) `packages/viewer/src/web/architecture_page.test.tsx` — "what sets one thing apart from another"
- AC-16 (R-288) `packages/viewer/src/web/app_css.test.ts` — "is found in pixels where a class sets it so": two more samples
- R-285 is a matter of documents: no test decides it

Added on the visit after the eleventh code review (R-289 to R-305).

- AC-47 (R-289) `apps/cli/src/cli_sandbox.test.ts` — "where a link among the definitions keeps the project from loading"
- AC-47 (R-290, R-291, R-304) `packages/harness/src/hooks.test.ts` — "names the git command it refuses and why it could not check it"; "lets a git command that throws changes away through where it only watches"; "refuses a change of the session’s name, even where it only watches"; "pre-tool, where the whole folder of the settings is a link"
- AC-60 (R-292) `packages/core/src/codemap/extract.test.ts` — "many reference comments in one file"
- AC-60 (R-293, R-294) `packages/core/src/architecture/rules.test.ts` — "a line made to be slow to read"; "a word that stands before what enforces a rule"
- AC-60 (R-295) `packages/core/src/profile/manifests.test.ts` — "a table of a TOML manifest"
- AC-60 (R-296) `packages/core/src/codemap/codemap.test.ts` — "a file that takes too long to read"; `packages/core/src/architecture/graph.test.ts` — "a file that took too long to read"
- AC-1 (R-297) `packages/core/src/profile/profile.test.ts` — "is made again where an earlier version made it of the same manifests"
- AC-47 (R-300, R-301) `packages/viewer/src/act.test.ts` — "agrees to nothing where the request does not say what was shown"; `packages/viewer/src/act_shown.test.ts` — "are given, as they were agreed to, to what is done after the agreement", whose file now changes once and stays changed
- AC-1 (R-302) `packages/viewer/src/architecture.test.ts` — "makes no record in a checkout that has none"
- AC-32 (R-303) `packages/viewer/src/web/architecture_page.test.tsx` — "draws the mark of any other state of a rule in a colour of its own"
- R-298, R-299 and R-305 are matters of documents: no test decides them

Added on the visit after the twelfth code review (R-306 to R-322).

- AC-47 (R-306, R-310, R-311, R-312) `packages/harness/src/hooks.test.ts` — "pre-tool, for the files that hold the settings"
- AC-47 (R-307, R-308) `apps/cli/src/cli_sandbox.test.ts` — "a hook called from a folder outside the repository"; "does not run the write guard here for %s, which is no link"
- AC-47 (R-308) `packages/harness/src/hooks.test.ts` — "a hook that fails, where the record is kept in the sandbox"
- AC-60 (R-314, R-315) `packages/core/src/codemap/codemap.test.ts` — "a file that takes too long to read", with five more tests; "a file whose grammar was missing"
- AC-60 (R-315, R-316) `packages/core/src/codemap/extract.test.ts` — "a file that is stopped for taking too long"; "a rare space"
- AC-60 (R-316) `packages/core/src/architecture/graph.test.ts` — "names an indexed file that was not parsed by the reason: it %s"; `packages/core/src/profile/manifests.test.ts` — "an entry of pnpm-workspace.yaml"
- R-318 `packages/viewer/src/web/client.test.ts` — "%s the detail of a run the viewer does not answer for %i ms"
- R-319 `packages/viewer/src/server.test.ts` — "are listed afresh for a page that opens after none watched, which is told of one change once they are", in which less time passes now
- R-320 `packages/viewer/src/web/architecture_layout.test.ts` — "a level that is only a little wider than it may be"
- AC-32 (R-322) `packages/viewer/src/web/architecture_page.test.tsx` — "draws the mark of text that may be out of date in the colour of a caution"; `packages/viewer/src/web/architecture_diagram.test.tsx` — "a card with a broken rule"
- R-309, R-313, R-317 and R-321 are matters of a comment or a document: no test decides them

Added on the visit after the thirteenth code review (R-323 to R-330).

- AC-47 (R-323) `apps/cli/src/testing/run.ts`, the set-up of every test that runs a command: its input is empty for whoever reads it second, as a real one is
- AC-47 (R-324) `apps/cli/src/cli_sandbox.test.ts` — "goes by the folder its input names before the one it runs in"; `packages/harness/src/hooks.test.ts` — "goes by no project where the folder it was called in has none and no session is named"
- AC-47 (R-325, R-326, R-327) `packages/harness/src/hooks.test.ts` — "takes the long form of a path on a share for the path itself"; "where a file is named in other letters: %s"; "refuses it on Windows where the file is named %s", with three more names; "reads a name of many dots in time that does not grow with their square"
- AC-60 (R-328) `packages/core/src/codemap/codemap.test.ts` — "is counted no more once it is removed, or changes to one that is read"; "is named by the number of them where there are more"; "is read by the next refresh once the grammar is there", which now holds a file of more than 1 MB too
- R-330 `apps/cli/src/cli_sandbox.test.ts` — "says of a broken setting what puts it right"
- R-329 is a matter of a document: no test decides it

Added on the visit after the fourteenth code review (R-331 to R-361).

- AC-34 (R-331, R-339) `packages/shared/src/outside_links.test.ts` — "a path on another share, on Windows"; "a link that leads to another share"; "leadsOutside"
- AC-34 (R-338) `packages/shared/src/outside_links.test.ts` — "readSmallFile"; `packages/core/src/store/store.test.ts` — "the marker of a sandbox"; `packages/core/src/hub/hub.test.ts` — "the note a hub leaves"; `packages/harness/src/sandbox.test.ts` — "a sandbox setting that is no small ordinary file"
- AC-60 (R-333) `packages/core/src/profile/manifests.test.ts` — "workspace patterns that take long to match"
- AC-60 (R-347) `packages/core/src/profile/manifests.test.ts` — "the dependencies of a package.json that was read before"
- AC-34, AC-60 (R-331, R-334, R-335, R-336, R-345, R-346) `packages/core/src/architecture/rules.test.ts` — "a document that an instruction file names"; "the documents that one instruction file names"; "a file of rules that has two names"; "the rules of all written files together"; "marks of inline code"; "the rules of packs that were read before"
- AC-60 (R-344) `packages/core/src/architecture/view.test.ts` — "the state of each of very many rules"; "a rule that a command found broken more than once"
- AC-60 (R-348) `packages/core/src/architecture/graph.test.ts` — "the files of a very deep folder"
- AC-34 (R-337) `packages/core/src/engine/standards_record.test.ts`, every test
- AC-34 (R-339, R-346) `packages/core/src/standards/judging.test.ts` — "the files of a project’s standards folder"; `packages/core/src/engine/rule_check.test.ts` — "the map of a project with rule packs"; "a manifest that git lists behind a link out of the repository"
- AC-60 (R-339 to R-343, R-349, R-355, R-356) `packages/core/src/codemap/refresh_limits.test.ts`, every test
- AC-60 (R-360) `packages/core/src/codemap/extract.test.ts` — "a text that is nested very deeply"; `packages/core/src/codemap/codemap.test.ts` — the note on files that were stopped names the depth too
- AC-60 (R-350) `packages/core/src/engine/map_proposals.test.ts` — "the text of a rule"
- AC-47 (R-351) `packages/core/src/orchestrator/config_programs.test.ts`, every test
- AC-34 (R-352) `packages/core/src/engine/signing.test.ts` — "a list of approvers that is there and cannot be read"
- AC-47 (R-353) `packages/harness/src/hooks.test.ts` — "a payload with a field of a wrong kind"
- AC-47 (R-354) `packages/shared/src/outside_links.test.ts` — "ignoresCase"; `packages/core/src/work/reservations.test.ts` — "a reservation of a file whose name differs in letter case"
- R-357 `apps/cli/src/setup.test.ts` — "says after the code map what the map left out, as `index` does"
- AC-60 (R-345) `packages/viewer/src/web/architecture_page.test.tsx` — "a closed list of rules"
- AC-60 (R-358) `packages/viewer/src/web/markdown.test.ts` — the lines made to be slow to read, and what a link and a table hold
- AC-47 (R-359) `packages/harness/src/flows.test.ts` — "a link where a file of a flow would be written"; `packages/harness/src/sync.test.ts` — two more on links
- AC-34, AC-47 (R-362) `packages/shared/src/outside_links.test.ts` — "a project behind a link to a share"; `packages/harness/src/hooks.test.ts` — "a write in a project behind a link to a share"
- AC-47 (R-363) `packages/harness/src/hooks.test.ts` — "is refused where a link leads to what says where the record is"
- R-332 was met by the fix that came with `develop`, whose tests hold it
- R-361 `packages/core/src/engine/evidence_method.test.ts` and `packages/core/src/engine/waivers.test.ts` have the time limit of long tests

## End to end

None: the repository has no tool that drives a browser from a test, and adding
one needs the owner's agreement. AC-16, the page at 360 pixels wide with no
sideways scrolling, can only be decided in a browser; it is measured there in
the verify phase. The clicks behind AC-4, AC-10, AC-15 and AC-26 are tried there too:
the unit tests prove what is drawn, not the click itself.
