import {describe, expect, it} from 'vitest';

import type {AppProfile} from '../profile/profile.js';
import {buildGraph, type Graph} from './graph.js';
import {topicsOf, type Topic} from './topics.js';

const PROFILE: AppProfile = {
  version: 1,
  name: 'shop',
  packageManager: 'pnpm',
  packages: [
    {
      name: '@shop/api',
      dir: 'api',
      ecosystem: 'node',
      manifest: 'api/package.json',
      description: null,
      entries: ['api/dist/bin.js'],
      scripts: [],
    },
    {
      name: '@shop/store',
      dir: 'store',
      ecosystem: 'node',
      manifest: 'store/package.json',
      description: null,
      entries: [],
      scripts: [],
    },
  ],
  commands: [{purpose: 'test', run: 'pnpm run test', source: 'script'}],
  docs: [],
};

function shop(): Graph {
  return buildGraph({
    packages: PROFILE.packages,
    files: ['api/server.ts', 'store/db.ts', 'store/db.test.ts'].map(path => ({
      path,
      language: 'typescript',
      size: 10,
      sha256: path,
    })),
    imports: [
      {from: 'api/server.ts', to: 'store/db.ts'},
      {from: 'store/db.test.ts', to: 'store/db.ts'},
    ],
    unresolved: [{file: 'store/db.ts', target: 'better-sqlite3'}],
  });
}

function factsOn(topics: readonly Topic[], name: Topic['topic']): string {
  return (topics.find(one => one.topic === name)?.facts ?? []).join('\n');
}

describe('the topics of an application', () => {
  it('are always the same eight, in the same order', () => {
    // Arrange
    const graph = shop();

    // Act
    const topics = topicsOf({
      graph,
      profile: PROFILE,
      rules: {total: 0, broken: 0},
    });

    // Assert
    expect(topics.map(one => one.topic)).toEqual([
      'entry-points',
      'layers',
      'most-depended-on',
      'stored-data',
      'outside-services',
      'trust-boundaries',
      'tests',
      'rules',
    ]);
  });

  it('give what was measured about each', () => {
    // Arrange
    const graph = shop();

    // Act
    const topics = topicsOf({
      graph,
      profile: PROFILE,
      rules: {total: 12, broken: 2},
    });

    // Assert
    expect(factsOn(topics, 'entry-points')).toContain('api/dist/bin.js');
    expect(factsOn(topics, 'layers')).toBe('1. @shop/api\n2. @shop/store');
    expect(factsOn(topics, 'most-depended-on')).toContain(
      'store/db.ts: 2 files import it'
    );
    expect(factsOn(topics, 'stored-data')).toContain('better-sqlite3');
    expect(factsOn(topics, 'tests')).toContain('1 test file');
    expect(factsOn(topics, 'rules')).toContain('12 rules, 2 broken');
  });

  it('have no facts where nothing is known, rather than a guess', () => {
    // Arrange
    const graph = shop();

    // Act
    const topics = topicsOf({
      graph,
      profile: PROFILE,
      rules: {total: 0, broken: 0},
    });

    // Assert
    expect(topics.find(one => one.topic === 'trust-boundaries')).toEqual({
      topic: 'trust-boundaries',
      facts: [],
    });
  });
});
