import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  LilCaddieError,
  errorChain,
  errorCode,
  leadsOutside,
  lf,
  stripBom,
  writeFileWhole,
} from '@lilcaddie/shared';

import {checkProjectDesign, type DesignCheck} from './check.js';
import {THEME_HEADER, themeCss, type DesignFormat} from './css.js';
import {DESIGN_FILE} from './design.js';

/** Where a project keeps the CSS of its theme, and in which form. */
export interface DesignSettings {
  /** Relative to the root of the repository. */
  readonly file: string;
  readonly format: DesignFormat;
}

export interface DesignBuild {
  /** `refused` where the theme has problems, and nothing was written. */
  readonly state: 'written' | 'unchanged' | 'refused';
  readonly check: DesignCheck;
}

/** What the theme file holds now; null where there is none. Throws for a file that is not lilcaddie's to replace. */
function themeThere(root: string, file: string): string | null {
  if (leadsOutside(root, file)) {
    throw new LilCaddieError(`${file} leads outside the project.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Name a file inside the repository under `design.file` in .lilcaddie/config.json.',
    });
  }
  let text: string;
  try {
    text = fs.readFileSync(path.join(root, file), 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null;
    throw new LilCaddieError(
      `${file} could not be read: ${errorChain(error)}`,
      {
        code: 'E_LILCADDIE',
        hint: 'Check that it is a file and can be opened. It is named under `design.file` in .lilcaddie/config.json.',
        cause: error,
      }
    );
  }
  const now = lf(stripBom(text));
  if (now.trim() !== '' && !now.startsWith(THEME_HEADER)) {
    throw new LilCaddieError(
      `${file} was not written by lilcaddie, so it was left as it is.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Move what it holds into ${DESIGN_FILE} or another file and delete it, or name another file under \`design.file\` in .lilcaddie/config.json.`,
      }
    );
  }
  return now;
}

/** Writes the CSS of a project's theme. A theme with a problem writes nothing, and neither does one already built. */
export function buildDesign(
  root: string,
  settings: DesignSettings
): DesignBuild {
  const check = checkProjectDesign(root, settings.format);
  if (!check.pass || check.design === null) return {state: 'refused', check};
  const css = themeCss(check.design, settings.format);
  if (themeThere(root, settings.file) === css) {
    return {state: 'unchanged', check};
  }
  const target = path.join(root, settings.file);
  try {
    fs.mkdirSync(path.dirname(target), {recursive: true});
    writeFileWhole(target, css);
  } catch (error) {
    throw new LilCaddieError(
      `${settings.file} could not be written: ${errorChain(error)}`,
      {
        code: 'E_LILCADDIE',
        hint: 'Check that the folder can be written to, and that nothing holds the file open.',
        cause: error,
      }
    );
  }
  return {state: 'written', check};
}
