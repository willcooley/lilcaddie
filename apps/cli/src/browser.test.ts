import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isInside} from '@lilcaddie/shared';

import {browserCommand} from './browser.js';

const URL = 'http://127.0.0.1:4747/#key=k';
const PLANTED = ['cmd.exe', 'cmd.com', 'open', 'xdg-open'];

let repository: string;
let programs: string;

function plant(folder: string): void {
  for (const name of PLANTED) {
    fs.writeFileSync(path.join(folder, name), '');
    fs.chmodSync(path.join(folder, name), 0o755);
  }
}

beforeEach(() => {
  repository = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-browser-'));
  programs = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-programs-'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(repository, {recursive: true, force: true});
  fs.rmSync(programs, {recursive: true, force: true});
});

describe('the program that opens the browser', () => {
  it('is named by its whole path, never one the repository holds', () => {
    // Arrange
    plant(repository);
    plant(programs);
    vi.stubEnv('PATH', [repository, '.', programs].join(path.delimiter));

    // Act
    const command = browserCommand(URL, repository);

    // Assert
    expect(command).not.toBeNull();
    const program = command?.[0] ?? '';
    expect(path.isAbsolute(program)).toBe(true);
    expect(isInside(repository, program)).toBe(false);
    expect(command?.at(-1)).toBe(URL);
  });

  it('is none where only the repository holds one', () => {
    // Arrange
    plant(repository);
    vi.stubEnv('PATH', repository);

    // Act
    const command = browserCommand(URL, repository);

    // Assert
    expect(command).toBeNull();
  });
});
