// What the gates that run a tool's command share: reading how it ended.
// Not a gate itself: looprig only loads the .mjs files directly inside
// .looprig/gates/.

/** Exit codes a shell gives for a command it cannot find. */
const NOT_FOUND_CODES = new Set([127, 9009]);
const NOT_FOUND_TEXT =
  /command not found|is not recognized as an internal or external command|not found$/im;

/** Colour codes a tool prints for a terminal; noise to a reader of text. */
const COLOUR = /\u001b\[[0-9;]*m/g;

/** The last `lines` lines of a command's output, without colour codes. */
export function tail(output, lines) {
  return output
    .replace(COLOUR, '')
    .trimEnd()
    .split(/\r?\n/)
    .slice(-lines)
    .join('\n');
}

/**
 * Whether a command ended because its program is not installed, or not on
 * the PATH. That is never "it found nothing": the tool did not run.
 */
export function couldNotStart(result) {
  return (
    NOT_FOUND_CODES.has(result.code) ||
    (result.code !== 0 && NOT_FOUND_TEXT.test(result.output))
  );
}
