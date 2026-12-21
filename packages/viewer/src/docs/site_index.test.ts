import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {bundledLibrary, exampleBindings, openProject} from '@lilcaddie/core';
import {lf} from '@lilcaddie/shared';
import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {DOCS, findDoc} from './index.js';
import {librarySummary} from './library_summary.js';

/** The project's front page, with every run of white space as one space: a sentence there may be wrapped over lines. */
function frontPage(): string {
  return lf(
    fs.readFileSync(
      new URL('../../../../site/index.html', import.meta.url),
      'utf8'
    )
  ).replace(/\s+/g, ' ');
}

/** The numbers a count of conformance checks is written in. */
const NUMBER_WORDS: Readonly<Record<number, string>> = {
  9: 'nine',
  10: 'ten',
  11: 'eleven',
  12: 'twelve',
  13: 'thirteen',
};

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-site-index-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

describe("the project's front page", () => {
  it('says eleven numbered checks, as the guide does, and not ten', () => {
    // Arrange
    const page = frontPage();

    // Act
    const says = {
      eleven: page.includes('eleven numbered checks'),
      ten: page.includes('ten numbered checks'),
    };

    // Assert
    expect(says).toEqual({eleven: true, ten: false});
  });

  it('counts as many numbered checks as `lilcaddie conformance` runs', () => {
    // Arrange
    const session = openProject(root, {actor: 'test'});
    let checks: number;
    try {
      checks = session.engine.conformance().length;
    } finally {
      session.close();
    }

    // Act
    const counted = /\b([a-z]+) numbered checks\b/.exec(frontPage())?.[1];

    // Assert
    expect(checks).toBe(11);
    expect(counted).toBe(NUMBER_WORDS[checks]);
  });

  it('counts the rules, patterns and frameworks the library has, pack by pack', () => {
    // Arrange
    const {packs, patterns, frameworks} = librarySummary(
      bundledLibrary().library,
      exampleBindings()
    );
    const rules = packs.flatMap(pack => pack.rules).length;
    const automatic = patterns.filter(one => one.auto).length;
    const page = frontPage();

    // Act
    const missing = [
      `${rules} security rules`,
      `All ${rules} rules`,
      `${patterns.length} architecture patterns`,
      `${automatic} apply by the project's size`,
      `The other ${patterns.length - automatic} are chosen`,
      `examples for ${frameworks.length} frameworks`,
      ...packs.map(
        pack => `<td>${pack.title}</td> <td>${pack.rules.length}</td>`
      ),
    ].filter(words => !page.includes(words));

    // Assert
    expect(missing).toEqual([]);
  });

  it('links only to parts of the guide that exist', () => {
    // Act
    const missing = [...frontPage().matchAll(/href="docs\.html#([^"]+)"/g)]
      .map(found => found[1] ?? '')
      .filter(id => findDoc(DOCS, id) === null);

    // Assert
    expect(missing).toEqual([]);
  });
});
