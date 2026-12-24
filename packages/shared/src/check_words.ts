/** What each check of the advice on an architecture looks for, as people and agents read it. */
export const CHECK_WORDS = {
  circle: 'circles',
  hub: 'files too much depends on',
  'long-file': 'long files',
  untested: 'modules without tests',
} as const;

type Check = keyof typeof CHECK_WORDS;

function wordsFor(checks: readonly Check[]): string {
  return checks.map(check => CHECK_WORDS[check]).join(', ');
}

export function foundNothing(checks: readonly Check[]): string {
  return `Found nothing: ${wordsFor(checks)}`;
}

export function notJudged(checks: readonly Check[]): string {
  return `Not judged: ${wordsFor(checks)}. Something that could not be read or followed could hide it.`;
}

/** Why a rule does not count as met whose text names tools that its commands were not seen to run. */
export function toolsNotSeen(
  tools: ReadonlyArray<{readonly command: string; readonly name: string}>
): string {
  const said = tools.map(
    ({command, name}) =>
      `${name} was not seen among what the ${command} command runs`
  );
  return `${said.join(', and ')}, so the rule does not count as met.`;
}
