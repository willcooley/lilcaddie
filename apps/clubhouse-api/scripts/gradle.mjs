// Runs this application's Gradle wrapper for the workspace's scripts, so that
// `pnpm build` and `pnpm test` reach it on Windows and Linux alike.
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const WANTED_JAVA = 25;
const WANTED_CONTAINERS = 'linux';
const ANSWER_WITHIN_MS = 30_000;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..');

const java = process.env.JAVA_HOME
  ? path.join(process.env.JAVA_HOME, 'bin', 'java')
  : 'java';

function ask(program, args) {
  // Only ever `java` or `docker`, named in this file, with arguments written here; no shell is used.
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
  return spawnSync(program, args, {
    encoding: 'utf8',
    timeout: ANSWER_WITHIN_MS,
  });
}

function javaProblem() {
  const ran = ask(java, ['-version']);
  const said = /version "(\d+)/.exec(`${ran.stderr ?? ''}${ran.stdout ?? ''}`);
  const found = said === null ? null : Number(said[1]);
  if (found === WANTED_JAVA) return null;
  return `Building the Clubhouse server needs JDK ${WANTED_JAVA}, and ${found === null ? 'no Java was found' : `Java ${found} was found`}. Run \`mise install\` at the root of the repository, or install Temurin ${WANTED_JAVA} and set JAVA_HOME to it.`;
}

function dockerProblem() {
  const needs =
    "The Clubhouse server's tests need a running Docker with Linux containers";
  const ran = ask('docker', ['version', '--format', '{{.Server.Os}}']);
  if (ran.error?.code === 'ENOENT') {
    return `${needs}, and no \`docker\` was found. Install Docker Desktop, or Docker Engine on Linux, and start it.`;
  }
  if (ran.error?.code === 'ETIMEDOUT') {
    return `${needs}, and Docker did not answer within ${ANSWER_WITHIN_MS / 1000} seconds. Restart it, then run this again.`;
  }
  if (ran.status !== 0) {
    const said = (ran.stderr || ran.error?.message || '').trim();
    return `${needs}, and Docker did not answer. Start it, then run this again. It said: ${said || 'nothing'}`;
  }
  const containers = ran.stdout.trim();
  if (containers === WANTED_CONTAINERS) return null;
  return `${needs}, and this one runs ${containers || 'unnamed'} containers. Switch Docker to Linux containers, then run this again.`;
}

// Tests picked by name may need no container; one that does fails by itself.
function runsEveryTest(args) {
  const picked = args.some(
    arg => arg === '--tests' || arg.startsWith('--tests=')
  );
  return args.includes('test') && !picked;
}

const gradleArgs = process.argv.slice(2);
const problem =
  javaProblem() ?? (runsEveryTest(gradleArgs) ? dockerProblem() : null);
if (problem !== null) {
  console.error(problem);
  process.exit(1);
}

const wrapper = path.join(APP, 'gradle', 'wrapper', 'gradle-wrapper.jar');
const built = spawnSync(
  java,
  ['-jar', wrapper, '--console=plain', ...gradleArgs],
  {cwd: APP, stdio: 'inherit'}
);
process.exit(built.status ?? 1);
