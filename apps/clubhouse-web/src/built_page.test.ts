import {existsSync, readdirSync, readFileSync} from 'node:fs';
import * as path from 'node:path';

import {describe, expect, it} from 'vitest';

/** What the build leaves for the server to serve; Turborepo builds it before these tests, which run in the package's folder. */
const DIST = path.resolve('dist');

const built = (name: string): string =>
  readFileSync(path.join(DIST, name), 'utf8');

/** The files of its own the document names. */
const filesNamed = (): string[] =>
  [...built('index.html').matchAll(/(?:href|src)="([^"]+)"/g)].map(
    ([, address = '']) => address
  );

describe('the page as it is built', () => {
  it('names a script, a style sheet and an icon that are there, each by a name that changes with what is in it', () => {
    const files = filesNamed();

    expect(files).toEqual([
      expect.stringMatching(/^\/media\/icon-[\da-f]{8}\.svg$/),
      expect.stringMatching(/^\/app-[\dA-Z]{8}\.css$/),
      expect.stringMatching(/^\/app-[\dA-Z]{8}\.js$/),
    ]);
    expect(files.filter(file => !existsSync(path.join(DIST, file)))).toEqual(
      []
    );
  });

  it('leaves the server the places its nonce goes, and nothing else to fill in', () => {
    const places = [...built('index.html').matchAll(/\{\{(\w+)\}\}/g)].map(
      ([, name]) => name
    );

    expect(new Set(places)).toEqual(new Set(['nonce']));
  });

  it('leaves no script that writes code from text, which the server’s policy refuses', () => {
    const scripts = readdirSync(DIST).filter(file => file.endsWith('.js'));

    expect(scripts).toHaveLength(1);
    expect(
      scripts.filter(file => /\bnew Function\(|\beval\(/.test(built(file)))
    ).toEqual([]);
  });

  it('goes with the licences of what is built into it', () => {
    const notices = built('THIRD_PARTY_LICENSES.txt');
    const missing = [
      'react',
      'react-dom',
      '@base-ui/react',
      'lucide-react',
      'zod',
    ].filter(name => !notices.includes(name));

    expect(missing).toEqual([]);
    expect(built('LICENSE-shadcn-ui.txt')).toContain('MIT License');
  });
});
