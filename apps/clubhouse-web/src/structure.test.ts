import * as fs from 'node:fs';
import * as path from 'node:path';

import {describe, expect, it} from 'vitest';

/** The tests run in the folder of the package. */
const SOURCE = path.resolve('src');

/** The folders of the page, lowest first: each may import those before it, and none after it. */
const LAYERS = [
  'api',
  'lib',
  'routing',
  'hooks',
  'components',
  'features',
  'app',
] as const;

/** The features, each with the others it may import. Keep it free of circles: a feature names only those above it here. */
const FEATURES: ReadonlyMap<string, readonly string[]> = new Map([
  ['account', []],
  ['people', []],
  ['runs', []],
  ['projects', ['runs']],
  ['repositories', ['runs']],
  ['tickets', ['projects', 'runs']],
  ['board', ['runs', 'tickets']],
  ['needs_you', ['runs', 'tickets']],
]);

const RELATIVE_IMPORT = /(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g;

const foldersIn = (folder: string): string[] =>
  fs
    .readdirSync(folder, {withFileTypes: true})
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();

/** The code of the page by its paths from `src`, without the tests. */
const codeFiles = (): string[] =>
  LAYERS.flatMap(layer =>
    fs
      .readdirSync(path.join(SOURCE, layer), {
        recursive: true,
        encoding: 'utf8',
      })
      .map(file => path.posix.join(layer, file.replaceAll('\\', '/')))
      .filter(file => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  );

/** What a file imports from the page's own code, by paths from `src`. */
const importsOf = (file: string): string[] =>
  [
    ...fs
      .readFileSync(path.join(SOURCE, file), 'utf8')
      .matchAll(RELATIVE_IMPORT),
  ].map(([, specifier = '']) =>
    path.posix.join(path.posix.dirname(file), specifier)
  );

function mayImport(file: string, imported: string): boolean {
  const [layer = '', feature = ''] = file.split('/');
  const [otherLayer = '', otherFeature = ''] = imported.split('/');
  if (layer === 'features' && otherLayer === 'features') {
    return (
      feature === otherFeature ||
      (FEATURES.get(feature)?.includes(otherFeature) ?? false)
    );
  }
  const layers: readonly string[] = LAYERS;
  const at = layers.indexOf(otherLayer);
  return at !== -1 && at <= layers.indexOf(layer);
}

describe('the folders of the page', () => {
  it('are the layers and the features this test knows, so that a new one is given its place here', () => {
    expect(foldersIn(SOURCE)).toEqual([...LAYERS, 'testing'].sort());
    expect(foldersIn(path.join(SOURCE, 'features'))).toEqual(
      [...FEATURES.keys()].sort()
    );
  });

  it('import only what stands below them, and of another feature only what is agreed here', () => {
    const files = codeFiles();

    const wrong = files.flatMap(file =>
      importsOf(file)
        .filter(imported => !mayImport(file, imported))
        .map(imported => `${file} imports ${imported}`)
    );

    expect(files).toContain('features/runs/run_page.tsx');
    expect(importsOf('app/pages.tsx')).toContain('features/runs/run_page.js');
    expect(wrong).toEqual([]);
  });

  it('leave no circle between features', () => {
    const names = [...FEATURES.keys()];

    const upward = [...FEATURES].flatMap(([name, others]) =>
      others
        .filter(other => names.indexOf(other) >= names.indexOf(name))
        .map(other => `${name} imports ${other}`)
    );

    expect(upward).toEqual([]);
  });
});
