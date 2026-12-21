const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const prettier = require('prettier');

const PACKAGE = path.join(__dirname, '..', '..');
const COMMITTED = path.join(PACKAGE, 'flows');
const HAND_WRITTEN = ['shared/gates'];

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

async function main(check, quiet = false) {
  const say = quiet ? () => {} : console.log;
  const complain = quiet ? () => {} : console.error;
  const target = check
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-flows-'))
    : COMMITTED;
  try {
    process.env.LILCADDIE_FLOWS_OUT = target;
    require('./lib.cjs');
    require('./bug-migration-debt.cjs');
    require('./incident.cjs');
    require('./product-idea.cjs');
    require('./security.cjs');
    require('./onboard.cjs');
    require('./bind.cjs');
    require('./teach.cjs');
    require('./tune.cjs');
    require('./perf.cjs');
    require('./spike.cjs');
    require('./testing.cjs');
    require('./visual.cjs');
    require('./person.cjs');
    require('./quick.cjs');
    require('./task.cjs');
    require('./pr-sync.cjs');
    require('./agent-instructions.cjs');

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
        '\nThe flows are generated. Make the change in packages/harness/scripts/flows/, then run: pnpm --filter @lilcaddie/harness flows:generate'
    );
    return {code: 1, files: generated.length, problems};
  } finally {
    if (check) fs.rmSync(target, {recursive: true, force: true});
  }
}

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
