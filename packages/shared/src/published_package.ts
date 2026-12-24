import * as fs from 'node:fs';
import * as path from 'node:path';

import {LilCaddieError} from './errors.js';

const REGISTRY = 'https://registry.npmjs.org';

/** What a published package must not carry: what only this repository uses. */
const LEFT_OUT = new Set(['devDependencies', 'publishConfig', 'scripts']);

export interface LockedPackage {
  readonly name: string;
  readonly version: string;
  readonly integrity: string;
  readonly license: string | undefined;
  readonly dependencies: Readonly<Record<string, string>>;
  readonly engines: Readonly<Record<string, string>>;
  /** Whether it says that npm is not to compile it for the `binding.gyp` it holds. */
  readonly refusesGyp: boolean;
}

function refuse(problem: string, hint: string, cause?: unknown): never {
  throw new LilCaddieError(problem, {code: 'E_INVALID_INPUT', hint, cause});
}

function readManifest(directory: string): object {
  const file = path.join(directory, 'package.json');
  let manifest: unknown;
  try {
    manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    refuse(
      `Could not read ${file}.`,
      'Install the dependencies (pnpm install) and pack again.',
      error
    );
  }
  if (typeof manifest !== 'object' || manifest === null) {
    refuse(`${file} is not a JSON object.`, 'Reinstall the dependencies.');
  }
  return manifest;
}

function textOf(manifest: object, key: string): string | undefined {
  const value: unknown = Reflect.get(manifest, key);
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function textsOf(manifest: object, key: string): Record<string, string> {
  const value: unknown = Reflect.get(manifest, key);
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  );
}

function integrityIn(lockfile: string, name: string, version: string): string {
  const lines = lockfile.split(/\r?\n/);
  const id = `${name}@${version}`;
  const at = lines.findIndex(
    line => line === `  ${id}:` || line === `  '${id}':`
  );
  const found = /integrity: (sha512-[A-Za-z0-9+/=]+)/.exec(lines[at + 1] ?? '');
  if (at === -1 || found?.[1] === undefined) {
    refuse(
      `pnpm-lock.yaml gives no integrity for ${id}.`,
      'Run pnpm install so that the lockfile and node_modules agree, and pack again.'
    );
  }
  return found[1];
}

/**
 * The packages that `names`, installed in `directory`, bring with them, at
 * the versions installed there and with the hashes pnpm's lockfile gives.
 */
export function lockedPackages(
  directory: string,
  names: readonly string[],
  lockfile: string
): LockedPackage[] {
  const found = new Map<string, LockedPackage>();
  const add = (modules: string, name: string): void => {
    let real: string;
    try {
      real = fs.realpathSync(path.join(modules, name));
    } catch (error) {
      refuse(
        `${name} is not installed beside ${modules}.`,
        'Install the dependencies (pnpm install) and pack again.',
        error
      );
    }
    const manifest = readManifest(real);
    const version = textOf(manifest, 'version') ?? '';
    const before = found.get(name);
    if (before?.version === version) return;
    if (before !== undefined) {
      refuse(
        `The published package would need two versions of ${name}: ${before.version} and ${version}.`,
        'The lockfile written for it holds one of each. Bring the two together, or teach shrinkwrap() to nest them.'
      );
    }
    const dependencies = textsOf(manifest, 'dependencies');
    found.set(name, {
      name,
      version,
      integrity: integrityIn(lockfile, name, version),
      license: textOf(manifest, 'license'),
      dependencies,
      engines: textsOf(manifest, 'engines'),
      refusesGyp: Reflect.get(manifest, 'gypfile') === false,
    });
    // pnpm keeps a package's dependencies beside it.
    const beside = path.join(real, ...name.split('/').map(() => '..'));
    for (const dependency of Object.keys(dependencies)) add(beside, dependency);
  };
  for (const name of names) add(path.join(directory, 'node_modules'), name);
  return [...found.values()].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  );
}

/**
 * The package.json to publish: no development dependencies, no scripts, and
 * each dependency at the exact version that was tested. Claude Code installs
 * a plugin's dependencies only where package.json and the lockfile agree.
 */
export function publishedManifest(
  manifest: object,
  locked: readonly LockedPackage[],
  files: readonly string[]
): Record<string, unknown> {
  const dependencies = Object.fromEntries(
    Object.keys(textsOf(manifest, 'dependencies')).map(name => {
      const at = locked.find(each => each.name === name);
      if (at === undefined) {
        refuse(
          `No installed version was found for ${name}.`,
          'Give lockedPackages() every dependency of the package.'
        );
      }
      return [name, at.version];
    })
  );
  return {
    ...Object.fromEntries(
      Object.entries(manifest).filter(([key]) => !LEFT_OUT.has(key))
    ),
    files: [...files],
    dependencies,
  };
}

function tarball(name: string, version: string): string {
  const bare = name.split('/').at(-1) ?? name;
  return `${REGISTRY}/${name}/-/${bare}-${version}.tgz`;
}

/** The npm-shrinkwrap.json for `manifest`, as `publishedManifest` gives it. */
export function shrinkwrap(
  manifest: Readonly<Record<string, unknown>>,
  locked: readonly LockedPackage[]
): Record<string, unknown> {
  const {name, version, license, bin, dependencies, engines} = manifest;
  return {
    name,
    version,
    lockfileVersion: 3,
    requires: true,
    packages: {
      '': {name, version, license, dependencies, bin, engines},
      ...Object.fromEntries(
        locked.map(each => [
          `node_modules/${each.name}`,
          {
            version: each.version,
            resolved: tarball(each.name, each.version),
            integrity: each.integrity,
            license: each.license,
            ...(Object.keys(each.dependencies).length === 0
              ? {}
              : {dependencies: each.dependencies}),
            engines: each.engines,
            // npm goes by this entry, not by the package's own manifest, and compiles where nothing here says not to.
            ...(each.refusesGyp ? {gypfile: false} : {}),
          },
        ])
      ),
    },
  };
}
