# Template: a test file

- **Name:** `<name>.test.ts`, beside `<name>.ts` (R-25).
- **Rules:** R-13, R-18, R-19.
- **Taken from:** `packages/core/src/store/store.test.ts`.

The setup below is that file's own. Copy it, then change the names.

```ts
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {errorChain, isLilCaddieError} from '@lilcaddie/shared';
import {thrownBy} from '@lilcaddie/testing';

import {openStore, type Store} from './store.js';

let dir: string;
let store: Store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-store-'));
  store = openStore(path.join(dir, 'state', 'lilcaddie.db'));
});

afterEach(() => {
  store.close();
  fs.rmSync(dir, {recursive: true, force: true});
});
```

What to keep when you change it:

- A real store in `fs.mkdtempSync(path.join(os.tmpdir(), …))`, closed and
  removed in `afterEach`. No mock of the database. A handle left open fails
  the removal on Windows, which is how a leak is found.
- `path.join` and `os.tmpdir()`; never `/tmp` or a separator written out.
- One behaviour per `it`, named with a sentence that states it.
- A refusal is asserted by its cause: catch it with `thrownBy`, then
  `isLilCaddieError(error, '<code>')` or a match on `errorChain(error)`.
  Never a bare `toThrow()`.
- For a function that takes a resource: one test with bad input, and one
  that makes it fail after the resource is taken.
- If the tests run shell commands, git or whole lilcaddie commands, call
  `allowLongTests()` from `@lilcaddie/testing` once, at the top of the file
  (as `apps/cli/src/cli.test.ts` does). Never give one test a timeout of its
  own, and never launch `node` as a stand-in for a command.
