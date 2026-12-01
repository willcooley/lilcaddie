import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {fileURLToPath} from 'node:url';

import {allowLongTests} from '@lilcaddie/testing';
import {describe, expect, it} from 'vitest';

allowLongTests();

const script = fileURLToPath(
  new URL('../../scripts/site_graph.mjs', import.meta.url)
);
const page = fs.readFileSync(
  new URL('../../../../site/index.html', import.meta.url),
  'utf8'
);

describe("the web page's graph of a run", () => {
  it('is the committed site/run-graph.js, bundled from the viewer’s own drawing code', () => {
    const checked = spawnSync(process.execPath, [script, '--check'], {
      encoding: 'utf8',
    });

    expect(checked.stderr).toBe('');
    expect(checked.status).toBe(0);
  });

  it('has a place on the page: a picture, what a call says, and a button to play it', () => {
    const figure = /<figure[^>]*data-run-graph[\s\S]*?<\/figure>/.exec(page);

    expect(figure?.[0]).toContain('<canvas');
    expect(figure?.[0]).toContain('data-graph-caption');
    expect(figure?.[0]).toContain('data-graph-play');
    expect(figure?.[0]).toMatch(/role="img"\s+aria-label="[^"]{40,}"/);
    expect(page).toContain('<script src="run-graph.js" defer></script>');
  });
});
