import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {toPosix} from '@lilcaddie/shared';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {selfCommands} from './self.js';

describe('selfCommands', () => {
  let root = '';

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-self-'));
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  function touch(relative: string): string {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, '');
    return toPosix(file);
  }

  it('finds the MCP server beside the bundle, as an installed package has it', () => {
    const cli = touch('package/dist/lilcaddie.js');
    const mcp = touch('package/dist/lilcaddie-mcp.js');

    const self = selfCommands(path.join(root, 'package/dist'));

    expect(self.located).toBe(true);
    expect(self.scripts).toEqual({cli, mcp});
    expect(self.mcp).toEqual({command: 'node', args: [mcp]});
  });

  it("prefers the clone's own MCP build to the bundled copy", () => {
    touch('apps/cli/dist/lilcaddie.js');
    touch('apps/cli/dist/lilcaddie-mcp.js');
    const mcp = touch('apps/mcp/dist/bin.js');

    const self = selfCommands(path.join(root, 'apps/cli/dist'));

    expect(self.mcp).toEqual({command: 'node', args: [mcp]});
  });

  it('falls back to the commands by name when neither file is there', () => {
    const self = selfCommands(path.join(root, 'nowhere'));

    expect(self.located).toBe(false);
    expect(self.scripts).toBeNull();
    expect(self.cli).toBe('lilcaddie');
    expect(self.mcp).toEqual({command: 'lilcaddie-mcp', args: []});
  });
});
