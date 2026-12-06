import {parseArgs} from 'node:util';

import {type Options} from './command.js';

const MOST_GUESSES = 3;
const SHORT_WORD = 4;
const PREFIX_AT_LEAST = 3;

// Edits between two words, a swap of neighbours counting as one (optimal string alignment).
export function editDistance(from: string, to: string): number {
  const rows: number[][] = Array.from({length: from.length + 1}, (_, row) =>
    Array.from({length: to.length + 1}, (_, column) =>
      row === 0 ? column : column === 0 ? row : 0
    )
  );
  const at = (row: number, column: number): number =>
    rows[row]?.[column] ?? Number.POSITIVE_INFINITY;
  for (let row = 1; row <= from.length; row++) {
    const cells = rows[row] ?? [];
    for (let column = 1; column <= to.length; column++) {
      const same = from[row - 1] === to[column - 1] ? 0 : 1;
      let best = Math.min(
        at(row - 1, column) + 1,
        at(row, column - 1) + 1,
        at(row - 1, column - 1) + same
      );
      if (
        row > 1 &&
        column > 1 &&
        from[row - 1] === to[column - 2] &&
        from[row - 2] === to[column - 1]
      ) {
        best = Math.min(best, at(row - 2, column - 2) + 1);
      }
      cells[column] = best;
    }
  }
  return at(from.length, to.length);
}

// The names a mistyped word was most likely meant to be: near in spelling, or begun by it.
export function closest(
  typed: string,
  names: readonly string[]
): readonly string[] {
  const allowed = typed.length <= SHORT_WORD ? 1 : 2;
  return names
    .map(name => ({name, distance: editDistance(typed, name)}))
    .filter(
      ({name, distance}) =>
        distance <= allowed ||
        (typed.length >= PREFIX_AT_LEAST && name.startsWith(typed))
    )
    .sort((left, right) =>
      left.distance === right.distance
        ? left.name.localeCompare(right.name)
        : left.distance - right.distance
    )
    .slice(0, MOST_GUESSES)
    .map(({name}) => name);
}

export function didYouMean(guesses: readonly string[]): string | undefined {
  return guesses.length === 0
    ? undefined
    : `Did you mean ${guesses.map(guess => `\`${guess}\``).join(' or ')}?`;
}

// What is wrong with a command's options, said plainly; undefined when nothing can be named.
export function optionProblem(
  args: readonly string[],
  options: Options
): string | undefined {
  const {tokens} = parseArgs({
    args: [...args],
    options,
    allowPositionals: true,
    strict: false,
    tokens: true,
  });
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    const option = Object.hasOwn(options, token.name)
      ? options[token.name]
      : undefined;
    if (option === undefined) {
      const known = Object.keys(options).map(name => `--${name}`);
      return [
        `this command has no option ${token.rawName}.`,
        didYouMean(closest(token.rawName, known)) ??
          (known.length === 0
            ? undefined
            : `It takes ${known.sort().join(', ')}.`),
      ]
        .filter(part => part !== undefined)
        .join(' ');
    }
    if (option.type === 'string' && token.value === undefined) {
      return `${token.rawName} needs a value, as in ${token.rawName} <value>.`;
    }
    if (option.type === 'boolean' && token.value !== undefined) {
      return `${token.rawName} takes no value: write ${token.rawName} alone.`;
    }
  }
  return undefined;
}
