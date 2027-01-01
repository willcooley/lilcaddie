import * as path from 'node:path';

import {
  DESIGN_FILE,
  checkDesignFile,
  checkProjectDesign,
  findProjectRoot,
  forTerminal,
  type Design,
  type DesignCheck,
} from '@lilcaddie/core';
import {LilCaddieError, counted} from '@lilcaddie/shared';

import {EXIT_NOT_YET, EXIT_OK, type CliIo, type Command} from '../command.js';
import {agentText, printJson, wantsJson} from '../json.js';

type Finding = DesignCheck['problems'][number] | DesignCheck['notes'][number];

/** The repository's root where lilcaddie is set up in it, and else the folder the command was given in. */
function rootOf(cwd: string): string {
  try {
    return findProjectRoot(cwd);
  } catch (error) {
    if (
      !(error instanceof LilCaddieError) ||
      error.code !== 'E_NOT_INITIALIZED'
    ) {
      throw error;
    }
    return cwd;
  }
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

export const DESIGN_COMMANDS: Readonly<Record<string, Command>> = {
  'design check': {
    usage: 'lilcaddie design check [<file>]',
    summary: `Reads a site’s theme, ${DESIGN_FILE} at the root of the repository or the file you name, and says what is wrong with it: YAML that does not read, references that lead nowhere, values of the wrong kind, light and dark that differ, and text without enough contrast. It changes nothing.`,
    needs: 'nothing',
    json: true,
    run: ({io, args}) => {
      const [given] = args.positionals;
      const file = given ?? DESIGN_FILE;
      const check =
        given === undefined
          ? checkProjectDesign(rootOf(io.cwd))
          : checkDesignFile(path.resolve(io.cwd, given));
      const {pass, problems, notes, moreProblems, moreNotes, design} = check;
      const code = pass ? EXIT_OK : EXIT_NOT_YET;
      if (wantsJson(args)) {
        printJson(io, 'design', {
          file,
          pass,
          problems: problems.map(said),
          moreProblems,
          notes: notes.map(said),
          moreNotes,
        });
        return code;
      }
      if (pass) {
        io.out(`${file} passes${design === null ? '' : `: ${holds(design)}`}.`);
      } else {
        io.out(
          `${file} has ${counted(problems.length + moreProblems, 'problem')}.`
        );
        printFindings(io, problems, moreProblems);
        if (design === null) {
          io.out('Contrast is checked once the file can be read.');
        }
      }
      if (notes.length > 0) {
        io.out('Worth a look, and no reason to fail:');
        printFindings(io, notes, moreNotes);
      }
      return code;
    },
  },
};
