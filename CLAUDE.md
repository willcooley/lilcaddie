@AGENTS.md

<!-- lilcaddie:begin — written by `lilcaddie setup` and `lilcaddie update`. Change what is outside these two markers, not what is between them. -->

## Working here with lilcaddie

lilcaddie holds this repository’s loop state, gates, memory and code map outside the agent harness. Its tools come from the `lilcaddie` MCP server.

1. Call `loop_status` first, in every session and after any context reset. It says what to do now.
2. Call `app_context` before working on the code. It says what this application is, how it is built and tested, and what earlier sessions learned about it.
3. Before reading or searching source files, ask the code map: `map_search` finds where something is defined, `map_file` outlines a file, `map_affected` lists what depends on it.
4. When you learn something a later session needs, record it with `memory_write`.

Commands, as they stood when this block was written (`app_context` has them as they are now):

- build: `pnpm run build`
- test: `pnpm run test`
- lint: `pnpm run lint`
- typecheck: `pnpm run typecheck`
- format: `pnpm run format`
- verify: `pnpm run verify`

<!-- lilcaddie:end -->
