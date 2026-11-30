/**
 * Generates the built-in flows into `packages/harness/flows/`, or checks that
 * what is committed there is exactly what would be generated.
 *
 *   node scripts/flows/generate.cjs            write the flows
 *   node scripts/flows/generate.cjs --check    exit 1 if any file has drifted
 *
 * WHY A GENERATOR: the six flows share most of their phases. A rule such as
 * "you MUST NOT declare this phase finished" appears in ninety skills; the
 * build phase is the same text in five flows with the nouns changed. Here
 * that text is written once (feature-specs.cjs) and each flow says only how
 * it differs. Edit these scripts, never the generated files: `--check` runs
 * with the package's tests and fails on any file edited by hand.
 *
 * WHAT IS NOT GENERATED: `flows/shared/gates/`. The gates are ordinary source
 * files, written and tested by hand.
 *
 * In the scripts, § stands for a backtick, so Markdown can be written inside
 * template literals without escaping.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const prettier = require('prettier');

const PACKAGE = path.join(__dirname, '..', '..');
const COMMITTED = path.join(PACKAGE, 'flows');
/** Folders under flows/ that hold hand-written files, never generated ones. */
const HAND_WRITTEN = ['shared/gates'];

/** Every file under `directory`, as forward-slash paths relative to it. */
function filesIn(directory, prefix = '') {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory()
      ? filesIn(path.join(directory, entry.name), relative)
      : [relative];
  });
}

const isHandWritten = relative =>
  HAND_WRITTEN.some(
    folder => relative === folder || relative.startsWith(`${folder}/`)
  );

/**
 * Generates the flows, or checks them.
 *
 * @param {boolean} check True to generate into a temporary folder and compare
 *     with what is committed, changing nothing.
 * @param {boolean} quiet True to print nothing: the caller reads the result.
 * @returns {Promise<{code: number, files: number, problems: string[]}>}
 */
async function main(check, quiet = false) {
  const say = quiet ? () => {} : console.log;
  const complain = quiet ? () => {} : console.error;
  const target = check
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-flows-'))
    : COMMITTED;
  try {
    // The scripts write as they are loaded; lib.cjs reads where to.
    process.env.LOOPRIG_FLOWS_OUT = target;
    require('./lib.cjs');
    require('./bug-migration-debt.cjs');
    require('./product-idea.cjs');
    require('./security.cjs');
    require('./onboard.cjs');
    require('./teach.cjs');
    require('./visual.cjs');

    // Format exactly as `pnpm format` would, so a generated file never fails
    // the repository's format check and never differs from itself.
    const config = await prettier.resolveConfig(
      path.join(PACKAGE, 'package.json')
    );
    const generated = filesIn(target).filter(
      relative => !isHandWritten(relative)
    );
    for (const relative of generated) {
      const file = path.join(target, relative);
      const formatted = await prettier.format(fs.readFileSync(file, 'utf8'), {
        ...config,
        // Formatted as the committed file would be, wherever it was written.
        filepath: path.join(COMMITTED, relative),
      });
      fs.writeFileSync(file, formatted);
    }
    if (!check) {
      say(
        `Generated ${generated.length} files into ${path.relative(process.cwd(), COMMITTED)}.`
      );
      return {code: 0, files: generated.length, problems: []};
    }

    const committed = filesIn(COMMITTED).filter(
      relative => !isHandWritten(relative)
    );
    const read = (root, relative) =>
      fs
        .readFileSync(path.join(root, relative), 'utf8')
        .replaceAll('\r\n', '\n');
    const problems = [
      ...generated
        .filter(relative => !committed.includes(relative))
        .map(relative => `missing: ${relative}`),
      ...committed
        .filter(relative => !generated.includes(relative))
        .map(
          relative =>
            `not generated (delete it, or add it to the scripts): ${relative}`
        ),
      ...generated
        .filter(relative => committed.includes(relative))
        .filter(
          relative => read(target, relative) !== read(COMMITTED, relative)
        )
        .map(relative => `edited by hand, or out of date: ${relative}`),
    ];
    if (problems.length === 0) {
      say(`flows: ${generated.length} generated files are up to date.`);
      return {code: 0, files: generated.length, problems};
    }
    complain(
      `flows: ${problems.length} file(s) under packages/harness/flows differ from what scripts/flows generates:\n` +
        problems.map(problem => `  ${problem}`).join('\n') +
        '\nThe flows are generated. Make the change in packages/harness/scripts/flows/, then run: pnpm --filter @looprig/harness flows:generate'
    );
    return {code: 1, files: generated.length, problems};
  } finally {
    if (check) fs.rmSync(target, {recursive: true, force: true});
  }
}

/**
 * What differs between the committed flows and what the scripts generate;
 * empty when nothing does. For the test that keeps the two in step. The
 * scripts write as they are loaded, so this works once in a process.
 */
async function drift() {
  const result = await main(true, true);
  return {files: result.files, problems: result.problems};
}

module.exports = {drift};

if (require.main === module) {
  main(process.argv.includes('--check')).then(
    result => {
      process.exitCode = result.code;
    },
    error => {
      console.error(error);
      process.exitCode = 1;
    }
  );
}
