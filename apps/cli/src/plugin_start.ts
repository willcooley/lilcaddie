export interface StartReply {
  readonly code: number;
  readonly out?: string;
  readonly err?: string;
}

/**
 * What the plugin answers when its SQLite package is not there. Claude Code
 * installs a plugin's packages itself and says nothing when that fails, so
 * the session-start hook is the one place a person can be told.
 */
export function withoutDatabase(
  argv: readonly string[],
  problem: string
): StartReply {
  const said = `lilcaddie’s plugin cannot start, so its hooks and tools do nothing: better-sqlite3, the package it keeps its record with, did not load (${problem.split('\n')[0] ?? ''}). Claude Code installs it with npm when it installs the plugin. Check that npm is on your PATH and that this machine reaches registry.npmjs.org, then uninstall the plugin, install it again and start a new session.`;
  if (argv[0] !== 'hook') return {code: 1, err: `lilcaddie: ${said}`};
  if (argv[2] !== 'session-start') return {code: 0};
  return {code: 0, out: JSON.stringify({systemMessage: said})};
}
