import {type CliIo} from './command.js';

/** The name in block letters, and under it a loop: phases (●) with a gate (◆) between each. */
export const BANNER = [
  '█ ▀ █              █    █ ▀',
  '█ █ █ ▄▀▀▀ ▄▀▀█ ▄▀▀█ ▄▀▀█ █ ▄██▄',
  '█ █ █ ▀▄▄▄ ▀▄▄█ ▀▄▄█ ▀▄▄█ █ ▀▄▄▄',
  '●━━━◆━━━●━━━◆━━━●━━━◆━━━●━━━◆━━●',
] as const;

const BANNER_INDENT = '  ';
const BANNER_LINES: ReadonlySet<string> = new Set(BANNER);

export function isBannerLine(line: string): boolean {
  return (
    line.startsWith(BANNER_INDENT) &&
    BANNER_LINES.has(line.slice(BANNER_INDENT.length))
  );
}

/** Shows the banner to a person at a terminal; a pipe, a file or a harness gets nothing. */
export function showBanner(io: CliIo): void {
  if (io.terminal !== true) return;
  io.out('');
  for (const line of BANNER) io.out(`${BANNER_INDENT}${line}`);
  io.out('');
}
