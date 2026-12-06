import * as fs from 'node:fs';
import * as path from 'node:path';

import {LilCaddieError} from './errors.js';

/** A package whose code a build bundled, with the licence it came under. */
export interface BundledPackage {
  readonly name: string;
  readonly version: string;
  readonly license: string | undefined;
  readonly licenceTexts: readonly string[];
}

const LICENCE_FILE = /^(licen[cs]e|copying|notice)(\.|-|$)/i;
const NODE_MODULES = 'node_modules';

/**
 * The folders of the packages that a build's input files came from: each
 * input under `node_modules` names one, the innermost, with its scope.
 * Inputs from the workspace itself are not third-party and are left out.
 */
export function packageDirsOf(inputs: Iterable<string>): readonly string[] {
  const dirs = new Set<string>();
  for (const input of inputs) {
    const parts = path.resolve(input).split(path.sep);
    const at = parts.lastIndexOf(NODE_MODULES);
    if (at === -1) continue;
    const width = parts[at + 1]?.startsWith('@') === true ? 2 : 1;
    if (at + width >= parts.length) continue;
    dirs.add(parts.slice(0, at + 1 + width).join(path.sep));
  }
  return [...dirs];
}

/** The licence, copying and notice files at the top of a folder, sorted. */
export function licenceFilesIn(dir: string): readonly string[] {
  return fs
    .readdirSync(dir)
    .filter(file => LICENCE_FILE.test(file))
    .sort();
}

function manifestText(record: object, key: string, dir: string): string {
  const value: unknown = Reflect.get(record, key);
  if (typeof value !== 'string' || value === '') {
    throw new LilCaddieError(
      `${path.join(dir, 'package.json')} has no "${key}".`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Every bundled package needs a name and a version to be credited. Reinstall the dependencies; if it persists, the package is broken.',
      }
    );
  }
  return value;
}

/** Reads a bundled package's name, version, licence and licence texts. */
export function readBundledPackage(dir: string): BundledPackage {
  const file = path.join(dir, 'package.json');
  let manifest: unknown;
  try {
    manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new LilCaddieError(`Could not read ${file}.`, {
      code: 'E_INVALID_INPUT',
      hint: 'A bundled package has no readable package.json. Reinstall the dependencies and build again.',
      cause: error,
    });
  }
  if (typeof manifest !== 'object' || manifest === null) {
    throw new LilCaddieError(`${file} is not a JSON object.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Reinstall the dependencies and build again.',
    });
  }
  const license: unknown = Reflect.get(manifest, 'license');
  return {
    name: manifestText(manifest, 'name', dir),
    version: manifestText(manifest, 'version', dir),
    license: typeof license === 'string' ? license : undefined,
    licenceTexts: licenceFilesIn(dir).map(name =>
      fs.readFileSync(path.join(dir, name), 'utf8').trim()
    ),
  };
}

/**
 * The text of a THIRD_PARTY_LICENSES file: `intro`, then for each package,
 * one to a name and version and in name order, its licence and licence texts.
 */
export function thirdPartyNotices(
  packages: readonly BundledPackage[],
  intro: string
): string {
  const seen = new Map<string, BundledPackage>();
  for (const bundled of packages) {
    seen.set(`${bundled.name}@${bundled.version}`, bundled);
  }
  const rule = '-'.repeat(72);
  const sections = [...seen.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, {name, version, license, licenceTexts}]) =>
      [
        rule,
        `${name} ${version}`,
        `License: ${license ?? 'not stated in its package.json'}`,
        '',
        licenceTexts.length > 0
          ? licenceTexts.join('\n\n')
          : missingLicenceText(license),
      ].join('\n')
    );
  return [intro.trim(), '', ...sections, ''].join('\n');
}

const SPDX_ID = /^[A-Za-z0-9.+-]+$/;

/**
 * What to say for a package that ships no licence file: where the full
 * text of its licence is, when its manifest names a single SPDX licence.
 */
function missingLicenceText(license: string | undefined): string {
  const where =
    license !== undefined && SPDX_ID.test(license)
      ? `The full text of ${license} is at https://spdx.org/licenses/${license}.html.`
      : 'See its own repository for its terms.';
  return `The package ships no licence file. ${where}`;
}

/**
 * Writes THIRD_PARTY_LICENSES.txt into `outDir` for every package whose
 * code a build took in (`inputs`: the file paths the bundler read), so that
 * whoever passes the output on passes the notices on with it.
 */
export function writeThirdPartyNotices(
  inputs: Iterable<string>,
  outDir: string,
  intro: string
): number {
  const packages = packageDirsOf(inputs).map(readBundledPackage);
  fs.writeFileSync(
    path.join(outDir, 'THIRD_PARTY_LICENSES.txt'),
    thirdPartyNotices(packages, intro)
  );
  return packages.length;
}
