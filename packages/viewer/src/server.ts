/**
 * The viewer's server: a page that shows the project's loops, and the few
 * things that page reads.
 *
 * It is local and read-only by construction, not by convention:
 *
 * - it listens on the loopback address only;
 * - it answers `GET` and nothing else, so nothing can be changed through it —
 *   approving, rejecting and aborting stay in the CLI, where a person is;
 * - it refuses a request whose `Host` is not the address it is listening on,
 *   which is what stops a web page elsewhere from reading it by pointing a
 *   name of its own at 127.0.0.1;
 * - it answers nothing under `/api/` without the key it made when it
 *   started, which the address it prints carries once: another user of the
 *   machine, or a container that can reach the port, can send any `Host`.
 *
 * Like the MCP server, it opens the project for each answer and closes it
 * again, so it never holds the store between requests and always sees the
 * project's current definitions.
 *
 * FAILURE DIRECTION: a request never brings the server down. A project that
 * cannot be read becomes an error the page shows; the page keeps what it had.
 */
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import type {AddressInfo} from 'node:net';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  findProjectRoot,
  hubHealth,
  openProject,
  openRecord,
  recentMessages,
} from '@looprig/core';
import {
  LooprigError,
  errorChain,
  errorCode,
  isLooprigError,
  nowIso,
} from '@looprig/shared';

import {agentsView} from './agents.js';
import {applicationsView, readableRoots} from './applications.js';
import {
  API,
  CHECKOUT_PARAM,
  SCREENSHOT_PARAM,
  type AgentsView,
  type ProblemView,
} from './api.js';
import {recordsView, runDetailView, stateView} from './snapshot.js';
import {teachView} from './teach.js';
import {readScreenshot} from './visuals.js';
import {resolveCheckout, workView} from './work.js';
import {readWorktrunk} from './worktrunk.js';

/** The port asked for when none is given. */
export const DEFAULT_PORT = 4747;
const HOST = '127.0.0.1';
/** How often the ledger is checked for something new while a page is open. */
const POLL_MS = 1_000;
/** A comment line this often keeps an idle stream from being closed. */
const KEEPALIVE_MS = 20_000;
/** The newest messages the Agents page is built from (ENGINEERING.md D10). */
const AGENT_MESSAGES = 300;
/** Pages watching at once; more are refused (ENGINEERING.md D10). */
const MAX_WATCHERS = 32;
/** How long a caller has to send its request line and headers (D10). */
const HEADERS_TIMEOUT_MS = 10_000;
/** How long a caller has to send a whole request (D10). */
const REQUEST_TIMEOUT_MS = 30_000;
/** Everything the page reads is under this; all of it needs the key. */
const API_PREFIX = '/api/';
/** The name the key travels under in the address looprig prints. */
const KEY_PARAM = 'key';
const KEY_BYTES = 32;
const NOT_THIS_VIEWER =
  'This viewer answers only a page opened from the address looprig printed when it started, which carries its key. Open that address (run `looprig view` again if you no longer have it).';

/** Compares two secrets without the time taken saying where they differ. */
function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string): Buffer =>
    createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * Where the built page may be, relative to this file: beside the package when
 * it runs from its own files, or beside the file when everything has been
 * bundled into one. The same arrangement as the migrations in the store.
 */
const ASSET_LOCATIONS = ['../web', './viewer'] as const;

/**
 * The typefaces the page is set in. The page runs with no network, so they
 * ship with it, in `fonts/` beside the stylesheet that names them.
 */
const FONT_FILES = [
  'overpass-latin-400-normal.woff2',
  'overpass-latin-600-normal.woff2',
  'overpass-latin-800-normal.woff2',
  'overpass-mono-latin-400-normal.woff2',
  'overpass-mono-latin-600-normal.woff2',
  'architects-daughter-latin-400-normal.woff2',
] as const;

/** The files of the page, by URL path. Beside them only a screenshot a run
 * recorded is ever read from disk (visuals.ts). */
const ASSETS: Readonly<Record<string, {file: string; type: string}>> = {
  '/': {file: 'index.html', type: 'text/html; charset=utf-8'},
  '/app.js': {file: 'app.js', type: 'text/javascript; charset=utf-8'},
  '/app.css': {file: 'app.css', type: 'text/css; charset=utf-8'},
  ...Object.fromEntries(
    FONT_FILES.map(file => [
      `/fonts/${file}`,
      {file: `fonts/${file}`, type: 'font/woff2'},
    ])
  ),
};

/** A path segment with its escapes read, or as it stands when it has none. */
function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    // `%zz` and the like are not escapes at all.
    return segment;
  }
}

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  // React Flow positions its nodes with inline styles.
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
};

/** How long what was worked out about checkouts is given again. */
const CHECKOUTS_FRESH_MS = 8_000;
/** Answers kept at once, before they are all let go (ENGINEERING.md D10). */
const MAX_KEPT = 64;

export interface ViewerOptions {
  /** A directory in the project to show. */
  readonly cwd: string;
  /** The port to listen on; 0 lets the system choose. Defaults to 4747. */
  readonly port?: number | undefined;
  /**
   * The address to listen on. Defaults to this machine's loopback address.
   * In the sandbox it is every address of the container, whose port Docker
   * publishes on the host's loopback address only; requests are still held
   * to the loopback names they must be asked for by.
   */
  readonly listen?: string | undefined;
  /** Where the built page is. Only tests pass it. */
  readonly assetsDir?: string | undefined;
}

export interface Viewer {
  /** The address the page is at, ending in `/`. */
  readonly url: string;
  /**
   * The address to open in a browser: `url` with this viewer's key, which
   * the server takes once, keeps in a cookie the page cannot read, and
   * sends the browser on to `url` without.
   */
  readonly openUrl: string;
  /**
   * What a request for anything under `/api/` must carry, as that cookie or
   * as `Authorization: Bearer <key>`. Made anew each time the viewer starts.
   */
  readonly key: string;
  readonly port: number;
  /** Stops listening and ends every open connection. Safe to call twice. */
  close(): Promise<void>;
}

function assetsDir(): string {
  const candidates = ASSET_LOCATIONS.map(location =>
    fileURLToPath(new URL(location, import.meta.url))
  );
  const found = candidates.find(candidate =>
    fs.existsSync(path.join(candidate, 'index.html'))
  );
  if (found === undefined) {
    throw new LooprigError(
      `The viewer's page is missing (looked in ${candidates.join(' and ')}).`,
      {
        code: 'E_STORE',
        hint: 'The installation is incomplete. Rebuild it with `pnpm build`.',
      }
    );
  }
  return found;
}

function send(
  response: http.ServerResponse,
  status: number,
  type: string,
  body: string | Buffer
): void {
  response.writeHead(status, {...SECURITY_HEADERS, 'content-type': type});
  response.end(body);
}

function sendJson(
  response: http.ServerResponse,
  status: number,
  body: unknown
): void {
  send(
    response,
    status,
    'application/json; charset=utf-8',
    JSON.stringify(body)
  );
}

function problem(error: unknown): {status: number; body: ProblemView} {
  const status = isLooprigError(error, 'E_NOT_FOUND')
    ? 404
    : isLooprigError(error, 'E_INVALID_INPUT')
      ? 400
      : 500;
  return {status, body: {error: errorChain(error)}};
}

/** The Agents page's view of the project at `root`, as it is now. */
async function readAgents(root: string): Promise<AgentsView> {
  const health = await hubHealth(root);
  return agentsView(
    recentMessages(root, AGENT_MESSAGES),
    health === null ? null : health.subscribers
  );
}

/**
 * Starts the viewer.
 *
 * @throws LooprigError `E_NOT_INITIALIZED` when `cwd` is in no project,
 *     `E_INVALID_INPUT` for a port that is not one, and `E_STORE` when the
 *     page is missing or the port is taken. Nothing is left listening.
 */
export async function startViewer(options: ViewerOptions): Promise<Viewer> {
  // Everything that can be wrong is found before the port is taken.
  const port = options.port ?? DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new LooprigError(`"${String(port)}" is not a port.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Use a whole number from 1 to 65535, or 0 to let the system choose.',
    });
  }
  const root = findProjectRoot(options.cwd);
  const assets = options.assetsDir ?? assetsDir();

  /**
   * Open event streams, each a response that is never ended by us, with the
   * checkout it watches.
   */
  const watchers = new Map<http.ServerResponse, string>();
  /** The newest ledger event last seen in each checkout being watched. */
  const lastHeads = new Map<string, number>();
  let allowedHosts: ReadonlySet<string> = new Set();

  const readHead = (watched: string): number | null => {
    try {
      const record = openRecord(watched, {createStore: false});
      try {
        return record.ledgerHead();
      } finally {
        record.close();
      }
    } catch {
      // Locked for a moment, or the project is gone: try again next tick.
      return null;
    }
  };

  const poll = setInterval(() => {
    for (const watched of new Set(watchers.values())) {
      const head = readHead(watched);
      if (head === null || head === lastHeads.get(watched)) continue;
      lastHeads.set(watched, head);
      for (const [watcher, checkout] of watchers) {
        if (checkout !== watched) continue;
        watcher.write(`event: change\ndata: ${JSON.stringify({head})}\n\n`);
      }
    }
    // A checkout nobody watches any more is forgotten.
    for (const watched of lastHeads.keys()) {
      if (![...watchers.values()].includes(watched)) lastHeads.delete(watched);
    }
  }, POLL_MS);
  const keepalive = setInterval(() => {
    for (const watcher of watchers.keys()) watcher.write(': still here\n\n');
  }, KEEPALIVE_MS);
  // Neither timer should keep the process alive once the server has closed.
  poll.unref();
  keepalive.unref();

  /**
   * What was last worked out about checkouts, and when. Asking git about
   * each checkout of each repository takes a second or more, and the page
   * asks again whenever anything happens; an answer a few seconds old is
   * given again instead.
   */
  const kept = new Map<string, {readonly at: number; readonly view: unknown}>();
  const lately = <T>(key: string, work: () => T): T => {
    const now = Date.parse(nowIso());
    const found = kept.get(key);
    if (found !== undefined && now - found.at < CHECKOUTS_FRESH_MS) {
      // Kept under this key by the call below, so it is a T.
      return found.view as T;
    }
    const view = work();
    if (kept.size >= MAX_KEPT) kept.clear();
    kept.set(key, {at: now, view});
    return view;
  };

  const key = randomBytes(KEY_BYTES).toString('hex');
  let listeningOn = 0;
  // One name per port: a browser keeps cookies by host, not by port, and
  // two viewers on one machine must not take each other's.
  const cookieName = (): string => `looprig_viewer_${listeningOn}`;
  /** Whether a request carries this viewer's key, as a cookie or a header. */
  const carriesKey = (request: http.IncomingMessage): boolean => {
    const bearer = /^Bearer (.+)$/.exec(request.headers.authorization ?? '');
    if (bearer?.[1] !== undefined && sameSecret(bearer[1], key)) return true;
    return (request.headers.cookie ?? '').split(';').some(part => {
      const [name, value] = part.trim().split('=');
      return name === cookieName() && sameSecret(value ?? '', key);
    });
  };

  const answer = (
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): void => {
    if (!allowedHosts.has(request.headers.host ?? '')) {
      sendJson(response, 403, {
        error: 'This viewer answers only at the address it printed.',
      } satisfies ProblemView);
      return;
    }
    if (request.method !== 'GET') {
      response.setHeader('allow', 'GET');
      sendJson(response, 405, {
        error: 'The viewer is read-only. Use the looprig command line to act.',
      } satisfies ProblemView);
      return;
    }
    const {pathname, searchParams} = new URL(
      request.url ?? '/',
      `http://${HOST}`
    );
    const offered = pathname === '/' ? searchParams.get(KEY_PARAM) : null;
    if (offered !== null) {
      // The address looprig printed. The key is taken out of the address
      // bar at once, into a cookie no script can read and no other site's
      // request carries.
      if (!sameSecret(offered, key)) {
        sendJson(response, 403, {error: NOT_THIS_VIEWER} satisfies ProblemView);
        return;
      }
      response.writeHead(302, {
        ...SECURITY_HEADERS,
        location: '/',
        'set-cookie': `${cookieName()}=${key}; HttpOnly; SameSite=Strict; Path=/`,
      });
      response.end();
      return;
    }
    if (pathname.startsWith(API_PREFIX) && !carriesKey(request)) {
      // The record holds prompts, commands and their output. Being on this
      // machine is not enough to read it: another user is, and so is every
      // container that can reach the port.
      sendJson(response, 401, {error: NOT_THIS_VIEWER} satisfies ProblemView);
      return;
    }
    /**
     * The checkout this request is about: the one named, which has to be one
     * git lists for this repository, or the one the viewer was started in.
     */
    const asked = (): string => {
      const id = searchParams.get(CHECKOUT_PARAM);
      return id === null || id === ''
        ? root
        : resolveCheckout(readableRoots(root), id);
    };

    const asset = Object.hasOwn(ASSETS, pathname)
      ? ASSETS[pathname]
      : undefined;
    if (asset !== undefined) {
      send(
        response,
        200,
        asset.type,
        fs.readFileSync(path.join(assets, asset.file))
      );
      return;
    }

    if (pathname === API.changes) {
      const watched = asked();
      if (watchers.size >= MAX_WATCHERS) {
        sendJson(response, 503, {
          error: 'Too many pages are watching. Close one and reload.',
        } satisfies ProblemView);
        return;
      }
      response.writeHead(200, {
        ...SECURITY_HEADERS,
        'content-type': 'text/event-stream; charset=utf-8',
        connection: 'keep-alive',
      });
      response.write(': watching\n\n');
      watchers.set(response, watched);
      request.on('close', () => {
        watchers.delete(response);
      });
      return;
    }

    if (pathname === API.work) {
      // The checkouts of the repository being looked at, which is another
      // application's when the page has gone to one.
      const checkout = asked();
      sendJson(
        response,
        200,
        lately(`work:${checkout}`, () =>
          workView(checkout, checkout, readWorktrunk(checkout), root)
        )
      );
      return;
    }

    if (pathname === API.applications) {
      sendJson(
        response,
        200,
        lately('applications', () => applicationsView(root))
      );
      return;
    }

    if (pathname === API.agents) {
      // Asking the hub how it is takes a moment; everything else here is
      // read at once. A hub that does not answer counts as none running.
      void readAgents(asked())
        .then(view => {
          sendJson(response, 200, view);
        })
        .catch((error: unknown) => {
          const {status, body} = problem(error);
          sendJson(response, status, body);
        });
      return;
    }

    if (
      pathname === API.state ||
      pathname === API.records ||
      pathname === API.teach ||
      pathname.startsWith(API.run)
    ) {
      const checkout = asked();
      // Looking makes nothing: a project with no record yet is shown as
      // one, and is left without a store file.
      const session = openProject(checkout, {
        actor: 'viewer',
        createStore: false,
      });
      try {
        sendJson(
          response,
          200,
          pathname === API.state
            ? stateView(session.engine, checkout)
            : pathname === API.records
              ? recordsView(session.engine)
              : pathname === API.teach
                ? teachView(session.engine, checkout)
                : runDetailView(
                    session.engine,
                    // Left as written when its escapes are not escapes: it
                    // is then no run's id, and is answered as that.
                    safeDecode(pathname.slice(API.run.length)),
                    checkout
                  )
        );
      } finally {
        session.close();
      }
      return;
    }

    if (pathname.startsWith(API.screenshot)) {
      // The one answer that is a file of the repository's: an image the run
      // named recorded, and nothing else (see visuals.ts).
      const checkout = asked();
      const session = openProject(checkout, {actor: 'viewer'});
      try {
        const image = readScreenshot(
          session.engine,
          checkout,
          safeDecode(pathname.slice(API.screenshot.length)),
          searchParams.get(SCREENSHOT_PARAM) ?? ''
        );
        send(response, 200, image.type, image.bytes);
      } finally {
        session.close();
      }
      return;
    }

    sendJson(response, 404, {
      error: `There is nothing at ${pathname}.`,
    } satisfies ProblemView);
  };

  const server = http.createServer((request, response) => {
    try {
      answer(request, response);
    } catch (error) {
      // See FAILURE DIRECTION: the page is told, and the server carries on.
      if (response.headersSent) {
        response.end();
        return;
      }
      const {status, body} = problem(error);
      sendJson(response, status, body);
    }
  });
  // A caller that opens a connection and sends nothing, or sends a request
  // a byte at a time, is dropped. Neither applies to a stream once open.
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, options.listen ?? HOST, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    clearInterval(poll);
    clearInterval(keepalive);
    throw new LooprigError(
      errorCode(error) === 'EADDRINUSE'
        ? `Port ${port} is already in use.`
        : `The viewer could not start: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Another viewer may be running there. Open that one, or pass --port with another number (0 picks a free one).',
        cause: error,
      }
    );
  }

  const listening = (server.address() as AddressInfo).port;
  listeningOn = listening;
  allowedHosts = new Set([`${HOST}:${listening}`, `localhost:${listening}`]);
  let closed = false;
  const url = `http://${HOST}:${listening}/`;
  return {
    url,
    openUrl: `${url}?${KEY_PARAM}=${key}`,
    key,
    port: listening,
    close: async () => {
      if (closed) return;
      closed = true;
      clearInterval(poll);
      clearInterval(keepalive);
      for (const watcher of watchers.keys()) watcher.end();
      watchers.clear();
      await new Promise<void>(resolve => {
        server.close(() => {
          resolve();
        });
        // Idle keep-alive connections would otherwise hold `close` open.
        server.closeAllConnections();
      });
    },
  };
}
