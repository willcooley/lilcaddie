import * as fs from 'node:fs';
import {describe, expect, it} from 'vitest';

const document = (relative: string): string =>
  fs.readFileSync(new URL(`../../../${relative}`, import.meta.url), 'utf8');

/** The rows of the first table under a heading, each as its cells. */
function tableUnder(text: string, heading: string): string[][] {
  const lines = text.slice(text.indexOf(`\n${heading}\n`)).split(/\r?\n/);
  const first = lines.findIndex(line => line.startsWith('| '));
  const rows: string[][] = [];
  for (const line of lines.slice(first)) {
    if (!line.startsWith('|')) break;
    rows.push(
      line
        .split('|')
        .slice(1, -1)
        .map(cell => cell.trim())
    );
  }
  return rows.slice(2);
}

describe('what the documents say of the sizes of flow', () => {
  it('the README’s first run starts work with a goal and names no flow (AC-38)', () => {
    // Arrange
    const starts = document('README.md')
      .split(/\r?\n/)
      .filter(line => line.startsWith('lilcaddie start '));

    // Assert
    expect(starts[0]).toMatch(/^lilcaddie start --goal "/);
  });

  it('the guide’s first run starts work with a goal and names no flow (AC-38)', () => {
    // Arrange
    const starts = document('docs/GUIDE.md')
      .split(/\r?\n/)
      .filter(line => line.startsWith('lilcaddie start '));

    // Assert
    expect(starts[0]).toMatch(/^lilcaddie start --goal "/);
  });

  it('the guide lists quick, task and feature before the other flows (AC-39)', () => {
    // Arrange
    const rows = tableUnder(document('docs/GUIDE.md'), '## Flows');

    // Assert
    expect(rows.slice(0, 3).map(row => row[0])).toEqual([
      '`quick`',
      '`task`',
      '`feature`',
    ]);
  });

  it('the guide says of quick and task the size of change each is for (AC-39)', () => {
    // Arrange
    const rows = tableUnder(document('docs/GUIDE.md'), '## Flows');

    // Assert
    expect(rows[0]?.[1]).toContain('at most ten files');
    expect(rows[1]?.[1]).toContain('at most 25 files');
  });

  it('the guide’s status table says the task flow is built and not run by a model (AC-40)', () => {
    // Arrange
    const row = document('docs/GUIDE.md')
      .split(/\r?\n/)
      .find(line => line.startsWith('| `task` flow'));

    // Assert
    expect(row).toMatch(/\| Built; /);
    expect(row).toMatch(/\*\*not run by a model\*\*/);
  });

  it('the guide and the web page count the flows that ship: seventeen', () => {
    // Assert
    expect(document('docs/GUIDE.md')).toContain('lilcaddie ships seventeen.');
    expect(document('site/index.html')).toContain('lilcaddie ships seventeen.');
  });
});
