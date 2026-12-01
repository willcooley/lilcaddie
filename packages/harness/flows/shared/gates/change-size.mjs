const DEFAULT_MAX_FILES = 10;

const DEFAULT_SENSITIVE = [
  '.lilcaddie/',
  '.github/',
  '.gitlab-ci.yml',
  'package.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'yarn.lock',
  'Cargo.toml',
  'Cargo.lock',
  'go.mod',
  'go.sum',
  'requirements.txt',
  'pyproject.toml',
  'poetry.lock',
  'Gemfile',
  'Gemfile.lock',
  'migrations/',
  'infra/',
  'terraform/',
  'Dockerfile',
  '.env',
  '*.pem',
  '*.key',
];

const MAX_NAMED = 10;

export function covers(pattern, file) {
  if (typeof pattern !== 'string' || pattern === '') return false;
  if (pattern.endsWith('/')) {
    return file.startsWith(pattern) || file.includes(`/${pattern}`);
  }
  if (pattern.startsWith('*.')) return file.endsWith(pattern.slice(1));
  return file === pattern || file.endsWith(`/${pattern}`);
}

const strings = (value, fallback) =>
  Array.isArray(value)
    ? value.filter(item => typeof item === 'string')
    : fallback;

const named = files =>
  files.length > MAX_NAMED
    ? `${files.slice(0, MAX_NAMED).join(', ')} and ${files.length - MAX_NAMED} more`
    : files.join(', ');

export default (context, gate) => {
  const options = gate.options ?? {};
  const changed = context.changes();
  if (changed === null) {
    return {
      pass: false,
      evaluated: false,
      message:
        'What this phase changed cannot be told: this is not a git working tree, or how the tree stood when the phase began was not recorded. A short flow needs that to know the change is small. Run `git init` and commit, then start the work again.',
    };
  }
  const ignore = strings(options.ignore, []);
  const sensitive = strings(options.sensitive, DEFAULT_SENSITIVE);
  const limit = Number.isInteger(options.maxFiles)
    ? options.maxFiles
    : DEFAULT_MAX_FILES;
  const counted = changed.filter(
    file => !ignore.some(pattern => covers(pattern, file))
  );
  const reached = counted.filter(file =>
    sensitive.some(pattern => covers(pattern, file))
  );
  const evidence = {files: counted.length, limit, sensitive: reached};
  if (reached.length > 0) {
    return {
      pass: false,
      evidence,
      message: `This change touches ${named(reached)}: what is installed, deployed, kept secret or run on someone's behalf. That is not a short change, whatever its size. Stop and tell the person: they end this run and start the full flow for it. Do not move the edit elsewhere to get past this.`,
    };
  }
  if (counted.length > limit) {
    return {
      pass: false,
      evidence,
      message: `This change touches ${counted.length} files; a short change touches at most ${limit}. It has outgrown this flow. Stop and tell the person: they end this run and start the full flow, or you make this change smaller and leave the rest for another run.`,
    };
  }
  return {
    pass: true,
    evidence,
    message: `${counted.length} file(s) changed, at most ${limit} allowed, and none of them sensitive.`,
  };
};
