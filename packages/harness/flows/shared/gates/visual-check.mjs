import * as fs from 'node:fs';
import * as path from 'node:path';

import {neverRan, notRun} from './lib/commands.mjs';
import {inspectImage} from './lib/images.mjs';
import {
  clearReport,
  listed,
  readTestReport,
  reportPath,
} from './lib/reports.mjs';
import {
  BASIS_EXIT_CODE,
  BASIS_REPORT,
  BASIS_REPORTED,
  notApplicableByOutput,
  workFolder,
} from './lib/work.mjs';

const IMAGE = /\.(png|jpe?g|webp|gif)$/i;
const TWENTY_MINUTES = 20 * 60 * 1000;

function tail(output, lines) {
  return output.trimEnd().split(/\r?\n/).slice(-lines).join('\n');
}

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
    return notApplicableByOutput(
      'No user interface, so no screenshots needed.',
      'has_ui',
      hasUi
    );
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
  const evidence = {
    basis: command === '' ? BASIS_REPORTED : BASIS_EXIT_CODE,
    dir: relDir,
  };
  const problems = [];
  let before = null;

  if (command !== '') {
    let where = null;
    const report = String(options.report ?? '').trim();
    if (report !== '') {
      where = reportPath(context, report);
      if (!where.ok) return {pass: false, message: where.message};
      context.wrote?.(where.file);
      const cleared = clearReport(where.file, where.rel);
      if (!cleared.ok) return {pass: false, message: cleared.message};
    }
    before = new Map(
      imagesIn(directory).map(name => [
        name,
        fs.statSync(path.join(directory, name)).mtimeMs,
      ])
    );
    const result = await context.exec(command, {
      timeoutMs: Number(options.timeoutMs ?? TWENTY_MINUTES),
    });
    if (neverRan(result)) return notRun(command, result);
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
          basis: BASIS_REPORT,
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
