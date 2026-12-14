import type {DriftReport, DriftedNote, Gone} from '@lilcaddie/core';
import {oneLine} from '@lilcaddie/shared';

import type {Finding} from './readiness.js';

/**
 * The health check's words for notes that no longer match the code. A drift
 * report is data; every word a person reads about it is here. Whatever comes
 * from a note (its key, its text, a name found in it) is an agent's text and
 * goes through `oneLine` before it is printed.
 */

const MAX_SHOWN_TEXT_CHARS = 80;
const MAX_SHOWN_NAME_CHARS = 120;
const INDENT = '    ';

const WHAT_TO_DO =
  'lilcaddie memory list  (shows each note; correct one by writing it again under its key: lilcaddie memory add <text> --key <key>; retire one that no longer holds: lilcaddie memory retire <id> --reason <text>, which a person runs)';

const NO_MAP =
  'Symbols and file names without a folder were not checked: there is no code map yet (lilcaddie index builds it).';

const WHY_GONE: Readonly<Record<Gone['what'], string>> = {
  path: 'not in the repository',
  file: 'no file of that name in the code map',
  symbol: 'the code map does not define it',
};

/** What to add about the code map, or nothing when it is up to date. */
function aboutMap(report: DriftReport): string | null {
  switch (report.map) {
    case 'none':
      return NO_MAP;
    case 'behind':
      return `The code map is behind the files (${report.mapBehind} changed since it was built), so what it says of symbols and file names may be out of date: lilcaddie index brings it up to date.`;
    case 'unknown':
      return 'The code map holds too many files to compare with the disk here, so it may be behind them: lilcaddie index brings it up to date.';
    case 'current':
      return null;
  }
}

/** An agent's text on one line, cut to a length with a mark that it was cut. */
function shown(text: string, max: number): string {
  const line = oneLine(text);
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

function label(note: DriftedNote): string {
  if (note.key !== null) return `[${oneLine(note.key)}]`;
  return `"${shown(note.content, MAX_SHOWN_TEXT_CHARS)}"`;
}

function noteLine(note: DriftedNote): string {
  const things = note.gone.map(
    thing =>
      `${shown(thing.name, MAX_SHOWN_NAME_CHARS)} (${WHY_GONE[thing.what]})`
  );
  const more = note.goneTotal - note.gone.length;
  if (more > 0) things.push(`and ${more} more`);
  return `${INDENT}${label(note)} (${oneLine(note.id)}) names ${things.join('; ')}`;
}

export function driftFindings(report: DriftReport): Finding[] {
  const map = aboutMap(report);
  if (report.driftedTotal === 0) {
    if (report.checked === 0) {
      return [
        {
          verdict: 'ok',
          text: 'No notes are kept here yet, so there was nothing to check against the code.',
        },
      ];
    }
    const none =
      report.map === 'none'
        ? 'none names a file that is gone.'
        : 'none names a file or a symbol that is gone.';
    return [
      {
        verdict: 'ok',
        text: `${report.checked} note(s) checked against the code: ${none}${map === null ? '' : ` ${map}`}`,
      },
    ];
  }
  const lines = [
    `${report.driftedTotal} of ${report.checked} note(s) name a file or a symbol that is gone:`,
    ...report.drifted.map(noteLine),
  ];
  const more = report.driftedTotal - report.drifted.length;
  if (more > 0) lines.push(`${INDENT}… and ${more} more.`);
  if (map !== null) lines.push(`${INDENT}${map}`);
  return [{verdict: 'note', text: lines.join('\n'), fix: WHAT_TO_DO}];
}
