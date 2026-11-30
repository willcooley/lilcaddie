const NOT_FOUND_CODES = new Set([127, 9009]);
const NOT_FOUND_TEXT =
  /command not found|is not recognized as an internal or external command|not found$/im;

const COLOUR = /\u001b\[[0-9;]*m/g;

export function tail(output, lines) {
  return output
    .replace(COLOUR, '')
    .trimEnd()
    .split(/\r?\n/)
    .slice(-lines)
    .join('\n');
}

export function couldNotStart(result) {
  return (
    NOT_FOUND_CODES.has(result.code) ||
    (result.code !== 0 && NOT_FOUND_TEXT.test(result.output))
  );
}
