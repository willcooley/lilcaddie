import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  AGENT_ENV_MARKERS,
  errorChain,
  isLilCaddieError,
} from '@lilcaddie/shared';
import {clearLilCaddieEnv, thrownBy} from '@lilcaddie/testing';

import {readClubhouseSetting, setLevel, setServer} from './setting.js';

let directory: string;
const file = (): string => path.join(directory, 'clubhouse.json');

beforeEach(() => {
  clearLilCaddieEnv();
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-setting-'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(directory, {recursive: true, force: true});
});

describe('the level of a repository', () => {
  it('is off where no level was chosen', () => {
    // Arrange: the folder is empty.

    // Act
    const setting = readClubhouseSetting(directory);

    // Assert
    expect(setting).toEqual({level: 'off', server: null});
  });

  it('is off where only the server is named', () => {
    // Arrange
    fs.writeFileSync(file(), '{"server": "https://c.example"}');

    // Act
    const setting = readClubhouseSetting(directory);

    // Assert
    expect(setting).toEqual({level: 'off', server: 'https://c.example'});
  });

  it.each(['off', 'results', 'full'] as const)(
    'keeps "%s" in the file shared with the repository',
    level => {
      // Arrange
      setServer(directory, 'https://c.example');

      // Act
      setLevel(directory, level);

      // Assert
      expect(JSON.parse(fs.readFileSync(file(), 'utf8'))).toEqual({
        level,
        server: 'https://c.example',
      });
    }
  );

  it('names the three levels where the file holds another', () => {
    // Arrange
    fs.writeFileSync(file(), '{"level": "everything"}');

    // Act
    const refused = thrownBy(() => readClubhouseSetting(directory));

    // Assert
    expect(isLilCaddieError(refused, 'E_INVALID_DEFINITION')).toBe(true);
    expect(errorChain(refused)).toMatch(/off.*results.*full/s);
  });

  it('is left as it was when an agent tries to set it', () => {
    // Arrange
    setLevel(directory, 'results');
    vi.stubEnv(AGENT_ENV_MARKERS[0] ?? '', '1');

    // Act
    const refused = thrownBy(() => {
      setLevel(directory, 'full');
    });

    // Assert
    expect(isLilCaddieError(refused, 'E_HUMAN_ONLY')).toBe(true);
    expect(readClubhouseSetting(directory).level).toBe('results');
  });
});
