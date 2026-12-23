const NOT_FOUND_CODES = new Set([127, 9009]);
const NOT_FOUND_BY_CMD =
  /is not recognized as an internal or external command/i;
const NOT_FOUND_BY_SHELL = /command not found|not found$/im;

const REASON_LINES = 20;

const COLOUR = /\u001b\[[0-9;]*m/g;

export function tail(output, lines) {
  return output
    .replace(COLOUR, '')
    .trimEnd()
    .split(/\r?\n/)
    .slice(-lines)
    .join('\n');
}

/** Whether the command was refused or never reached a shell: its exit code is then made up, and says nothing. */
export function neverRan(result) {
  return result.ran === false;
}

export function whyNotRun(command, result) {
  return `\`${command}\` was not run. The reason given:\n${tail(result.output, REASON_LINES)}`;
}

/** What a gate answers when a command it rests on never ran. */
export function notRun(command, result) {
  return {
    pass: false,
    evaluated: false,
    message: `Nothing was judged. Stop and tell the user: ${whyNotRun(command, result)}`,
    evidence: {command},
  };
}

/** Whether the program is missing. On Windows such a command never ran either, and only what cmd printed tells the two apart. */
export function couldNotStart(result) {
  if (neverRan(result)) return NOT_FOUND_BY_CMD.test(result.output);
  return (
    NOT_FOUND_CODES.has(result.code) ||
    (result.code !== 0 &&
      (NOT_FOUND_BY_CMD.test(result.output) ||
        NOT_FOUND_BY_SHELL.test(result.output)))
  );
}
