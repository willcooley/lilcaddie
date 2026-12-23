import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';

const forwardDir = fileURLToPath(new URL('./', import.meta.url));

function importsOf(file: string): readonly string[] {
  return [
    ...fs
      .readFileSync(path.join(forwardDir, file), 'utf8')
      .matchAll(/from '([^']+)'/g),
  ].map(match => match[1] ?? '');
}

describe('the forward folder', () => {
  it('imports nothing from project, which stands above the engine', () => {
    // Arrange
    const files = fs
      .readdirSync(forwardDir)
      .filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .sort();

    // Act
    const upward = files.flatMap(file =>
      importsOf(file)
        .filter(name => name.startsWith('../project/'))
        .map(name => `${file} imports ${name}`)
    );

    // Assert
    expect(files.length).toBeGreaterThan(0);
    expect(upward).toEqual([]);
  });
});
