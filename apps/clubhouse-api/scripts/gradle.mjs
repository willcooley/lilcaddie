// Runs this application's Gradle wrapper for the workspace's scripts, so that
// `pnpm build` and `pnpm test` reach it on Windows and Linux alike.
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const WANTED_JAVA = 25;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..');

const java = process.env.JAVA_HOME
  ? path.join(process.env.JAVA_HOME, 'bin', 'java')
  : 'java';

function javaMajor() {
  const ran = spawnSync(java, ['-version'], {encoding: 'utf8'});
  const said = /version "(\d+)/.exec(`${ran.stderr ?? ''}${ran.stdout ?? ''}`);
  return said === null ? null : Number(said[1]);
}

const found = javaMajor();
if (found !== WANTED_JAVA) {
  console.error(
    `Building the Clubhouse server needs JDK ${WANTED_JAVA}, and ${found === null ? 'no Java was found' : `Java ${found} was found`}. Run \`mise install\` at the root of the repository, or install Temurin ${WANTED_JAVA} and set JAVA_HOME to it.`
  );
  process.exit(1);
}

const wrapper = path.join(APP, 'gradle', 'wrapper', 'gradle-wrapper.jar');
const built = spawnSync(
  java,
  ['-jar', wrapper, '--console=plain', ...process.argv.slice(2)],
  {cwd: APP, stdio: 'inherit'}
);
process.exit(built.status ?? 1);
