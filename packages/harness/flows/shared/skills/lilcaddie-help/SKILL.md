---
name: lilcaddie-help
description: 'Use when someone asks how to use lilcaddie itself: which command does something, how to write or change a loop, a gate or a flow, how to set a repository up, what a lilcaddie term or error means, or why a run is stuck.'
---

# Answering a question about lilcaddie

lilcaddie has a guide, and a command that searches it. Answer from what that
command prints, not from what such a tool usually does: lilcaddie's commands
and file formats are its own, and a plausible guess is usually wrong.

Follow these steps exactly, in order.

1. Run `lilcaddie ask "<the question, in the user's words>"` in a terminal. It
   prints the part of the guide that fits and the commands that go with it.
   If the `lilcaddie` command is not found, this repository's harness settings
   show the full command lilcaddie is run with here (the MCP entry or the
   hooks, for example `.mcp.json` or `.claude/settings.json`): run that
   program with `ask` instead.
2. If the answer is cut short and you need the rest, run it again with
   `--more`. If it says nothing fits, ask once more using the guide's own
   words: loop, phase, gate, flow, evidence, output, hook, sandbox, ledger.
3. If the question is about this repository and not about lilcaddie in
   general, also call `loop_status`, and read the file in question under
   `.lilcaddie/`: a loop in `.lilcaddie/loops/`, the schema it must follow in
   `.lilcaddie/schema/`, a custom gate in `.lilcaddie/gates/`.
4. If the question is why something failed, ask the user to run
   `lilcaddie doctor` (it checks the whole setup and says what to fix) or
   `lilcaddie validate` (it checks the definitions, with line numbers), or run
   it yourself and read what it prints.
5. Answer in this order: the direct answer in one or two sentences; the exact
   command or the exact lines of a file to write, in a code block; then
   anything the user must know before relying on it, such as a command only
   a person may run.

Rules:

- You MUST NOT invent a command, an option, a gate type or a file format.
  If the guide does not say, say that it does not, and name the nearest
  thing it does say.
- You MUST NOT run `lilcaddie approve`, `lilcaddie reject`, `lilcaddie abort`,
  `lilcaddie break-glass`, `lilcaddie repin` or `lilcaddie hooks install`: they
  are a person's to run. Tell the user the command instead.
- You MUST NOT change any file or start, advance or end a run while
  answering. This skill only reads.
