import * as fs from 'node:fs';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';
import {
  clearLilCaddieEnv,
  stubHome,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {
  addToUserPath,
  removeFromUserPath,
  setPathRegistryForTests,
  userPathPlace,
  type PathRegistry,
} from './user_path.js';

const BIN = '/home/pat/.lilcaddie/bin';
const WINDOWS_BIN = 'C:/Users/Pat/.lilcaddie/bin';
const LINE = `export PATH="${BIN}:$PATH" # added by lilcaddie install --add-to-path`;

let home: string;
let own: string;
let held: string;
let writes: number;

const registry: PathRegistry = {
  read: () => held,
  write: value => {
    held = value;
    writes += 1;
  },
};

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  own = path.join(home, '.lilcaddie');
  held = '';
  writes = 0;
  setPathRegistryForTests(registry);
});

afterEach(() => {
  setPathRegistryForTests(null);
  vi.unstubAllEnvs();
  fs.rmSync(home, {recursive: true, force: true});
});

const inHome = (relative: string): string =>
  fs.readFileSync(path.join(home, relative), 'utf8');
const recorded = (): boolean => fs.existsSync(path.join(own, 'path.json'));

describe('on Windows, where your PATH is in the registry', () => {
  const windows = {platform: 'win32'} as const;

  it('adds the folder after what is there, leaving names such as %USERPROFILE% unexpanded', () => {
    held = '%USERPROFILE%\\go\\bin;C:\\Tools;';

    const result = addToUserPath(own, WINDOWS_BIN, windows);

    expect(result).toEqual({
      change: 'added',
      where: 'your own PATH, in the registry',
    });
    expect(held).toBe(
      '%USERPROFILE%\\go\\bin;C:\\Tools;C:\\Users\\Pat\\.lilcaddie\\bin'
    );
    expect(recorded()).toBe(true);
  });

  it('writes nothing where the folder is already there, however it is spelled', () => {
    held = 'C:\\Tools;c:\\users\\pat\\.lilcaddie\\BIN\\';

    expect(addToUserPath(own, WINDOWS_BIN, windows).change).toBe('present');
    expect(writes).toBe(0);
    expect(recorded()).toBe(false);
  });

  it('takes out the folder it added and nothing else', () => {
    held = '%USERPROFILE%\\go\\bin;C:\\Tools';
    addToUserPath(own, WINDOWS_BIN, windows);

    const from = removeFromUserPath(own, WINDOWS_BIN);

    expect(from).toBe('your own PATH, in the registry');
    expect(held).toBe('%USERPROFILE%\\go\\bin;C:\\Tools');
    expect(recorded()).toBe(false);
  });

  it('does not open the registry to remove what it never added', () => {
    setPathRegistryForTests({
      read: () => {
        throw new Error('the registry was read');
      },
      write: () => {
        throw new Error('the registry was written');
      },
    });

    expect(removeFromUserPath(own, WINDOWS_BIN)).toBeNull();
  });

  it('keeps no record of an addition the registry refused, so nothing is taken out later', () => {
    setPathRegistryForTests({
      read: () => 'C:\\Tools',
      write: () => {
        throw new Error('access denied');
      },
    });

    expect(thrownBy(() => addToUserPath(own, WINDOWS_BIN, windows))).toEqual(
      new Error('access denied')
    );
    expect(recorded()).toBe(false);
  });
});

describe('elsewhere, where a shell profile sets your PATH', () => {
  const zsh = {platform: 'linux', shell: '/usr/bin/zsh'} as const;

  it('adds one marked line to the profile of the shell in use, keeping what the file holds', () => {
    writeFixture(home, '.zshrc', 'export EDITOR=vim');

    const result = addToUserPath(own, BIN, zsh);

    expect(result).toEqual({change: 'added', where: '~/.zshrc'});
    expect(inHome('.zshrc')).toBe(`export EDITOR=vim\n${LINE}\n`);
  });

  it('adds the line once, however often it is asked', () => {
    addToUserPath(own, BIN, zsh);
    const once = inHome('.zshrc');

    expect(addToUserPath(own, BIN, zsh).change).toBe('present');
    expect(inHome('.zshrc')).toBe(once);
  });

  it('takes its line out again and leaves the rest of the profile', () => {
    writeFixture(home, '.zshrc', 'export EDITOR=vim\n');
    addToUserPath(own, BIN, zsh);
    fs.appendFileSync(path.join(home, '.zshrc'), 'alias ll="ls -l"\n');

    expect(removeFromUserPath(own, BIN)).toBe('~/.zshrc');
    expect(inHome('.zshrc')).toBe('export EDITOR=vim\nalias ll="ls -l"\n');
    expect(removeFromUserPath(own, BIN)).toBeNull();
  });

  it('chooses the file each shell reads', () => {
    expect(userPathPlace({platform: 'linux', shell: '/bin/bash'})).toBe(
      '~/.bashrc'
    );
    expect(userPathPlace({platform: 'darwin', shell: '/bin/bash'})).toBe(
      '~/.bash_profile'
    );
    expect(userPathPlace({platform: 'linux', shell: '/bin/dash'})).toBe(
      '~/.profile'
    );
  });

  it('refuses a shell whose profile it does not know, and writes nothing', () => {
    const error = thrownBy(() =>
      addToUserPath(own, BIN, {platform: 'linux', shell: '/usr/bin/fish'})
    );

    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(String(error)).toContain('fish_add_path');
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('refuses a folder whose name would break out of the quoted line', () => {
    const error = thrownBy(() =>
      addToUserPath(own, '/home/pat/$(rm -rf ~)/bin', zsh)
    );

    expect(isLilCaddieError(error, 'E_INVALID_INPUT')).toBe(true);
    expect(fs.readdirSync(home)).toEqual([]);
  });

  it('takes nothing out on the word of a record that names another file', () => {
    writeFixture(home, '.ssh/config', `${LINE}\n`);
    writeFixture(own, 'path.json', {
      version: 1,
      place: 'profile',
      file: '.ssh/config',
    });

    expect(removeFromUserPath(own, BIN)).toBeNull();
    expect(inHome('.ssh/config')).toBe(`${LINE}\n`);
  });
});

describe('inside an agent process', () => {
  it('refuses to add to the PATH, or to take off it what a person added', () => {
    const zsh = {platform: 'linux', shell: '/usr/bin/zsh'} as const;
    addToUserPath(own, BIN, zsh);
    const before = inHome('.zshrc');
    vi.stubEnv('CLAUDECODE', '1');

    const adding = thrownBy(() => addToUserPath(own, '/other/bin', zsh));
    const removing = thrownBy(() => removeFromUserPath(own, BIN));

    expect(isLilCaddieError(adding, 'E_HUMAN_ONLY')).toBe(true);
    expect(isLilCaddieError(removing, 'E_HUMAN_ONLY')).toBe(true);
    expect(inHome('.zshrc')).toBe(before);
    expect(recorded()).toBe(true);
  });
});
