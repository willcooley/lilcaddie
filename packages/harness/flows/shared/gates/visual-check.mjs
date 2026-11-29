// Gate: work with a user interface is shown to work, in pictures looprig can
// vouch for.
//
//   {"type": "custom", "name": "visual-check", "options": {
//     "min": 1,                         screenshots required
//     "command": "npx playwright test", optional: the command that takes them
//     "report": "reports/visual.json",  optional: the report that command writes
//     "dir": "docs/features/<slug>/screenshots",  optional; this is the default
//     "minWidth": 200, "minHeight": 200           optional; these are the defaults
//   }}
//
// Whether the work has an interface is the run's `has_ui` output. Without one
// this gate passes: there is nothing to photograph.
//
// Every screenshot is opened and must be a real image of at least the minimum
// size that is not one flat colour: an empty page, a blank capture and a text
// file renamed to .png all fail. The result lists each image with its size
// and SHA-256, so what was looked at can be checked later.
//
// WITH A COMMAND looprig takes the pictures itself. It runs the command (a
// person writes it in the loop file), requires it to exit 0, reads its report
// if one is set and requires that no test in it failed, and counts only
// images written during that run. A picture made earlier, or by hand, does
// not count. Where the command compares against baseline images, as
// Playwright's `toHaveScreenshot` does, a visual difference fails the command
// and so the gate. The result says `basis: "command"`.
//
// WITHOUT A COMMAND the gate can only check that the images are real. Who
// took them, and of what, rests on the agent's word, and the result says so
// (`basis: "files"`).
import * as fs from 'node:fs';
import * as path from 'node:path';

import {inspectImage} from './lib/images.mjs';
import {
  clearReport,
  listed,
  readTestReport,
  reportPath,
} from './lib/reports.mjs';
import {workFolder} from './lib/work.mjs';

const IMAGE = /\.(png|jpe?g|webp|gif)$/i;
const TWENTY_MINUTES = 20 * 60 * 1000;

function tail(output, lines) {
  return output.trimEnd().split(/\r?\n/).slice(-lines).join('\n');
}

/** Every image under `directory`, as paths relative to it. */
function imagesIn(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, {recursive: true, encoding: 'utf8'})
    .map(name => name.replaceAll('\\', '/'))
    .filter(name => IMAGE.test(name))
    .sort();
}

export default async (context, gate) => {
  const hasUi = context.outputs().has_ui;
  if (hasUi === false) {
    return {
      pass: true,
      message: 'No user interface, so no screenshots needed.',
    };
  }
  if (hasUi !== true) {
    return {
      pass: false,
      message:
        'Whether this work has a user interface is not recorded. It is the `has_ui` output, set in an earlier phase.',
    };
  }
  const folder = workFolder(context, gate);
  if (!folder.ok) return {pass: false, message: folder.message};
  const options = gate.options;
  const relDir =
    typeof options.dir === 'string' && options.dir.trim() !== ''
      ? options.dir.trim().replaceAll('\\', '/')
      : `${folder.rel}/screenshots`;
  const directory = path.resolve(context.root, relDir);
  const inside = path.relative(context.root, directory);
  if (inside.startsWith('..') || path.isAbsolute(inside)) {
    return {
      pass: false,
      message: `This gate's "dir" option is ${JSON.stringify(options.dir)}, which is outside the repository. A person must fix it in the loop file. Stop and tell the user.`,
    };
  }
  const command =
    typeof options.command === 'string' ? options.command.trim() : '';
  const wanted = Number(options.min ?? 1);
  const minWidth = Number(options.minWidth ?? 200);
  const minHeight = Number(options.minHeight ?? 200);
  const evidence = {basis: command === '' ? 'files' : 'command', dir: relDir};
  const problems = [];
  // With a command: when each image there was last written, before it ran.
  let before = null;

  if (command !== '') {
    let where = null;
    const report = String(options.report ?? '').trim();
    if (report !== '') {
      where = reportPath(context, report);
      if (!where.ok) return {pass: false, message: where.message};
      const cleared = clearReport(where.file, where.rel);
      if (!cleared.ok) return {pass: false, message: cleared.message};
    }
    // An image counts only if the command wrote it: it is new, or its time
    // of writing moved. A picture put there beforehand, a second ago or a
    // year ago, is not one the command took.
    before = new Map(
      imagesIn(directory).map(name => [
        name,
        fs.statSync(path.join(directory, name)).mtimeMs,
      ])
    );
    const result = await context.exec(command, {
      timeoutMs: Number(options.timeoutMs ?? TWENTY_MINUTES),
    });
    Object.assign(evidence, {command, code: result.code});
    if (result.timedOut) {
      return {
        pass: false,
        message: `\`${command}\` did not finish in time. Find what hangs.\n${tail(result.output, 20)}`,
        evidence,
      };
    }
    if (where !== null) {
      const read = readTestReport(where.file, where.rel);
      if (!read.ok) {
        problems.push(
          `\`${command}\` exited ${result.code}, and ${read.message}`
        );
      } else {
        Object.assign(evidence, {
          report: where.rel,
          reportSha256: read.sha256,
          passed: read.passed.length,
          failed: read.failed.length,
          skipped: read.skipped.length,
        });
        if (read.failed.length > 0) {
          problems.push(
            `${read.failed.length} visual or functional check(s) failed: ${listed(read.failed)}`
          );
        } else if (read.passed.length === 0) {
          problems.push(`no check in ${where.rel} ran and passed`);
        }
      }
    }
    if (result.code !== 0 && problems.length === 0) {
      problems.push(`\`${command}\` failed (exit ${result.code})`);
    }
    if (problems.length > 0) {
      return {
        pass: false,
        message: `Visual check: ${problems.join(' | ')}. Fix the interface. Do not update a baseline image to make a difference go away: a person decides that.\n${tail(result.output, 30)}`,
        evidence,
      };
    }
  }

  const images = [];
  const rejected = [];
  let stale = 0;
  for (const name of imagesIn(directory)) {
    const file = path.join(directory, name);
    if (before !== null && before.get(name) === fs.statSync(file).mtimeMs) {
      stale++;
      continue;
    }
    const image = inspectImage(file);
    if (!image.ok) {
      rejected.push(`${name} ${image.reason}`);
    } else if (image.blank === true) {
      rejected.push(`${name} is one flat colour: a blank capture`);
    } else if (
      image.width !== null &&
      (image.width < minWidth || image.height < minHeight)
    ) {
      rejected.push(
        `${name} is ${image.width}×${image.height}, smaller than ${minWidth}×${minHeight}`
      );
    } else {
      images.push({
        name,
        type: image.type,
        width: image.width,
        height: image.height,
        sha256: image.sha256,
      });
    }
  }
  Object.assign(evidence, {images, rejected});
  if (images.length >= wanted) {
    return {
      pass: true,
      message:
        command === ''
          ? `${images.length} real screenshot(s) in ${relDir}/. No command is set to take them, so that they show this work rests on the agent's word.`
          : `\`${command}\` passed and wrote ${images.length} screenshot(s) into ${relDir}/.`,
      evidence,
    };
  }
  const why = [
    `This work has a user interface, so it needs at least ${wanted} screenshot(s) in ${relDir}/ and has ${images.length} that count.`,
    rejected.length > 0 ? `Not counted: ${listed(rejected)}.` : '',
    stale > 0
      ? `${stale} image(s) there were not written by this run of \`${command}\`, so they are not counted.`
      : '',
    command === ''
      ? 'Run the work, capture what a user sees, and refer to each image in verification.md.'
      : `Make \`${command}\` save its screenshots there.`,
  ];
  return {
    pass: false,
    message: why.filter(part => part !== '').join(' '),
    evidence,
  };
};
