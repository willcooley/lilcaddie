import * as path from 'node:path';

import {
  DESIGN_FILE,
  buildDesign,
  checkDesignFile,
  checkProjectDesign,
  designSettingsOf,
  findProjectRoot,
  forTerminal,
  type Design,
  type DesignCheck,
  type DesignSettings,
} from '@lilcaddie/core';
import {
  LilCaddieError,
  PROJECT_DIR,
  assertNever,
  counted,
} from '@lilcaddie/shared';

import {EXIT_NOT_YET, EXIT_OK, type CliIo, type Command} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';

type Finding = DesignCheck['problems'][number] | DesignCheck['notes'][number];

/** The repository's root and its settings where lilcaddie is set up in it, and else the folder the command was given in. */
function placeOf(cwd: string): {
  readonly root: string;
  readonly settings: DesignSettings | null;
} {
  let root: string;
  try {
    root = findProjectRoot(cwd);
  } catch (error) {
    if (
      !(error instanceof LilCaddieError) ||
      error.code !== 'E_NOT_INITIALIZED'
    ) {
      throw error;
    }
    return {root: cwd, settings: null};
  }
  return {root, settings: designSettingsOf(root)};
}

function holds(design: Design): string {
  const names = [...design.colours.keys()];
  const colours = design.dual
    ? names.filter(name => !name.startsWith('dark.'))
    : names;
  return [
    `${counted(colours.length, 'colour')}${design.dual ? ' in light and dark' : ''}`,
    counted(design.typography.size, 'text style'),
    counted(design.components.size, 'component'),
  ].join(', ');
}

function printFindings(
  io: CliIo,
  findings: readonly Finding[],
  more: number
): void {
  for (const {rule, line, about, message} of findings) {
    const where = [line === null ? '' : `line ${line}`, forTerminal(about)]
      .filter(part => part !== '')
      .join(', ');
    io.out(`  ${where === '' ? '' : `${where}: `}${forTerminal(message)}`);
    io.out(`    ${rule}`);
  }
  if (more > 0) io.out(`  And ${more} more.`);
}

function said(finding: Finding): Readonly<Record<string, unknown>> {
  return {
    rule: finding.rule,
    line: finding.line,
    about: agentText(finding.about),
    message: agentText(finding.message),
  };
}

function asJson(check: DesignCheck): Readonly<Record<string, unknown>> {
  return {
    pass: check.pass,
    problems: check.problems.map(said),
    moreProblems: check.moreProblems,
    notes: check.notes.map(said),
    moreNotes: check.moreNotes,
  };
}

function printProblems(io: CliIo, file: string, check: DesignCheck): void {
  const {problems, moreProblems} = check;
  io.out(`${file} has ${counted(problems.length + moreProblems, 'problem')}.`);
  printFindings(io, problems, moreProblems);
  if (check.design === null) {
    io.out('Contrast is checked once the file can be read.');
  }
}

const SETTING_EXAMPLE = '"design": {"file": "src/theme.css", "format": "css"}';

export const DESIGN_COMMANDS: Readonly<Record<string, Command>> = {
  'design check': {
    usage: 'lilcaddie design check [<file>]',
    summary: `Reads a site’s theme, ${DESIGN_FILE} at the root of the repository or the file you name, and says what is wrong with it: YAML that does not read, references that lead nowhere, values of the wrong kind, light and dark that differ, and text without enough contrast. Where the theme is built for Tailwind, names Tailwind has another use for too. It changes nothing.`,
    needs: 'nothing',
    json: true,
    run: ({io, args}) => {
      const [given] = args.positionals;
      const file = given ?? DESIGN_FILE;
      const {root, settings} = placeOf(io.cwd);
      const check =
        given === undefined
          ? checkProjectDesign(root, settings?.format)
          : checkDesignFile(path.resolve(io.cwd, given), settings?.format);
      const {pass, notes, moreNotes, design} = check;
      const code = pass ? EXIT_OK : EXIT_NOT_YET;
      if (wantsJson(args)) {
        printJson(io, 'design', {file, ...asJson(check)});
        return code;
      }
      if (pass) {
        io.out(`${file} passes${design === null ? '' : `: ${holds(design)}`}.`);
      } else {
        printProblems(io, file, check);
      }
      if (notes.length > 0) {
        io.out('Worth a look, and no reason to fail:');
        printFindings(io, notes, moreNotes);
      }
      return code;
    },
  },
  'design build': {
    usage: 'lilcaddie design build',
    summary: `Writes the CSS of the site’s theme from ${DESIGN_FILE}, to the file and in the format set under \`design\` in ${PROJECT_DIR}/config.json: custom properties, or a theme for Tailwind. A theme with a problem writes nothing, and a file lilcaddie did not write is left alone.`,
    needs: 'nothing',
    json: true,
    run: ({io, args}) => {
      const root = findProjectRoot(io.cwd);
      const settings = designSettingsOf(root);
      if (settings === null) {
        throw new LilCaddieError(
          `${PROJECT_DIR}/config.json does not say where the theme’s CSS goes.`,
          {
            code: 'E_INVALID_INPUT',
            hint: `A person adds ${SETTING_EXAMPLE} to it, with "tailwind" as the format for Tailwind 4, and runs \`lilcaddie trust\` after.`,
          }
        );
      }
      const {state, check} = buildDesign(root, settings);
      const code = state === 'refused' ? EXIT_NOT_YET : EXIT_OK;
      if (wantsJson(args)) {
        printJson(io, 'design-build', {...settings, state, ...asJson(check)});
        return code;
      }
      switch (state) {
        case 'refused':
          printProblems(io, DESIGN_FILE, check);
          io.out(`${settings.file} was not written.`);
          return code;
        case 'unchanged':
          io.out(`${settings.file} is what ${DESIGN_FILE} builds already.`);
          return code;
        case 'written':
          io.out(`Wrote ${settings.file} from ${DESIGN_FILE}.`);
          return code;
        default:
          return assertNever(state, 'design build state');
      }
    },
  },
};
