import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import type {AddressInfo} from 'node:net';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  describeReport,
  findProjectRoot,
  hubHealth,
  openProject,
  listGitWorktrees,
  openRecord,
  resolveStoreFile,
  recentMessages,
  type Engine,
} from '@lilcaddie/core';
import {
  LilCaddieError,
  errorChain,
  agentEnvMarker,
  errorCode,
  isLilCaddieError,
  nowIso,
} from '@lilcaddie/shared';

import {actingView, perform, type ViewerActions} from './act.js';
import {agentsView} from './agents.js';
import {applicationsView, canonical, readableRoots} from './applications.js';
import {liveRunsOf} from './live_runs.js';
import {
  API,
  CHECKOUT_PARAM,
  DOCUMENT_PARAM,
  PART_PARAM,
  SCREENSHOT_PARAM,
  actSchema,
  sandboxActSchema,
  sandboxAskSchema,
  type ActedView,
  type AgentsView,
  type ProblemView,
  type ReportView,
  type SandboxPlanView,
} from './api.js';
import {architectureAnswer} from './architecture.js';
import {readDocument} from './documents.js';
import {fleetView} from './fleet.js';
import {sandboxView, type SandboxDesk} from './sandbox.js';
import {recordsView, runDetailView, stateView} from './snapshot.js';
import {teachView} from './teach.js';
import {usageView} from './usage.js';
import {VIEWER_KEY_PATTERN} from './key.js';
import {readScreenshot} from './visuals.js';
import {keptCheckouts, resolveCheckout, workView} from './work.js';
import {readWorktrunk} from './worktrunk.js';

export const DEFAULT_PORT = 4747;
const HOST = '127.0.0.1';
const POLL_MS = 1_000;
const KEEPALIVE_MS = 20_000;
const AGENT_MESSAGES = 300;
const MAX_WATCHERS = 32;
const WIDE_POLL_MS = 3_000;
const WIDE_LIST_MS = 9_000;
const MAX_WATCHED_CHECKOUTS = 50;
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
const API_PREFIX = '/api/';
const KEY_PARAM = 'key';
const KEY_BYTES = 32;
const KEPT_COOKIE_SECONDS = 30 * 24 * 60 * 60;
const MAX_HOSTS = 8;
const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?(?::\d{1,5})?$/;
const MAX_ACT_BYTES = 16 * 1024;
const JSON_TYPE = 'application/json';
const NOT_ACTING_HERE =
  'This viewer only shows: its buttons are off. Run the command the page gives you in a terminal, or start `lilcaddie view` yourself, at a terminal, on the machine the repository is on.';
const NOT_THIS_VIEWER =
  'This viewer answers only a page opened from the address lilcaddie printed when it started, which carries its key. Open that address (run `lilcaddie view` again if you no longer have it).';

function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string): Buffer =>
    createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

const ASSET_LOCATIONS = ['../web', './viewer'] as const;

const FONT_FILES = [
  'overpass-latin-400-normal.woff2',
  'overpass-latin-600-normal.woff2',
  'overpass-latin-800-normal.woff2',
  'overpass-mono-latin-400-normal.woff2',
  'overpass-mono-latin-600-normal.woff2',
  'architects-daughter-latin-400-normal.woff2',
] as const;

const ASSETS: Readonly<Record<string, {file: string; type: string}>> = {
  '/': {file: 'index.html', type: 'text/html; charset=utf-8'},
  '/app.js': {file: 'app.js', type: 'text/javascript; charset=utf-8'},
  '/diagrams.js': {
    file: 'diagrams.js',
    type: 'text/javascript; charset=utf-8',
  },
  '/app.css': {file: 'app.css', type: 'text/css; charset=utf-8'},
  '/manifest.webmanifest': {
    file: 'manifest.webmanifest',
    type: 'application/manifest+json; charset=utf-8',
  },
  '/icon.svg': {file: 'icon.svg', type: 'image/svg+xml'},
  ...Object.fromEntries(
    FONT_FILES.map(file => [
      `/fonts/${file}`,
      {file: `fonts/${file}`, type: 'font/woff2'},
    ])
  ),
};

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
};

const CHECKOUTS_FRESH_MS = 8_000;
const MAX_KEPT = 64;

export interface ViewerOptions {
  readonly cwd: string;
  readonly port?: number | undefined;
  readonly listen?: string | undefined;
  readonly hosts?: readonly string[] | undefined;
  readonly key?: string | undefined;
  readonly assetsDir?: string | undefined;
  /**
   * Given only by a person who started the viewer at a terminal: its pages
   * then offer buttons that act as that person. Left out, it only shows.
   */
  readonly actions?: ViewerActions | undefined;
  /**
   * How to ask about the sandbox's containers and have them tidied. Left
   * out, the Sandbox page says it is not available here.
   */
  readonly sandbox?: SandboxDesk | undefined;
}

export interface Viewer {
  /** Whether its pages offer buttons that act. */
  readonly acting: boolean;
  readonly url: string;
  readonly openUrl: string;
  readonly remoteUrls: readonly string[];
  readonly key: string;
  readonly port: number;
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
    throw new LilCaddieError(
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
  const status = isLilCaddieError(error, 'E_NOT_FOUND')
    ? 404
    : isLilCaddieError(error, 'E_INVALID_INPUT')
      ? 400
      : 500;
  return {status, body: {error: errorChain(error)}};
}

function refusal(error: unknown): {status: number; body: ProblemView} {
  if (!isLilCaddieError(error)) return problem(error);
  const status = isLilCaddieError(error, 'E_NOT_FOUND')
    ? 404
    : isLilCaddieError(error, 'E_INVALID_INPUT')
      ? 400
      : isLilCaddieError(error, 'E_HUMAN_ONLY')
        ? 403
        : 409;
  return {status, body: {error: errorChain(error)}};
}

function readBody(
  request: http.IncomingMessage,
  limit: number
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Past the limit the rest is read and dropped, so the answer arrives.
      if (size <= limit) chunks.push(chunk);
    });
    request.on('end', () => {
      resolve(size > limit ? null : Buffer.concat(chunks).toString('utf8'));
    });
    request.on('error', reject);
  });
}

function reportView(engine: Engine): ReportView {
  const report = engine.report();
  return {
    generatedAt: report.generatedAt,
    hours: report.hours,
    text: describeReport(report),
  };
}

async function readAgents(root: string): Promise<AgentsView> {
  const health = await hubHealth(root);
  return agentsView(
    recentMessages(root, AGENT_MESSAGES),
    health === null ? null : health.subscribers
  );
}

export async function startViewer(options: ViewerOptions): Promise<Viewer> {
  const port = options.port ?? DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new LilCaddieError(`"${String(port)}" is not a port.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Use a whole number from 1 to 65535, or 0 to let the system choose.',
    });
  }
  const hosts = (options.hosts ?? []).map(host => host.trim().toLowerCase());
  const badHost = hosts.find(host => !HOST_PATTERN.test(host));
  if (badHost !== undefined || hosts.length > MAX_HOSTS) {
    throw new LilCaddieError(
      badHost === undefined
        ? `A viewer answers to at most ${MAX_HOSTS} other names; ${hosts.length} were given.`
        : `"${badHost}" is not a host name.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Give the name this machine has on your own network, e.g. `box.tailnet.ts.net`, with `:<port>` only if the page is reached at one. No `https://` and no path.',
      }
    );
  }
  if (options.key !== undefined && !VIEWER_KEY_PATTERN.test(options.key)) {
    throw new LilCaddieError('That is not a viewer key.', {
      code: 'E_INVALID_INPUT',
      hint: 'A key is 64 hexadecimal characters. Leave it out to have one made.',
    });
  }
  const root = findProjectRoot(options.cwd);
  const assets = options.assetsDir ?? assetsDir();

  const watchers = new Map<http.ServerResponse, string>();
  const lastHeads = new Map<string, number>();
  let allowedHosts: ReadonlySet<string> = new Set();
  let ownHosts: ReadonlySet<string> = new Set();

  const readHead = (watched: string): number | null => {
    try {
      const record = openRecord(watched, {createStore: false});
      try {
        return record.ledgerHead();
      } finally {
        record.close();
      }
    } catch {
      return null;
    }
  };

  const hasRecord = (tree: string): boolean => {
    try {
      return fs.existsSync(resolveStoreFile(tree));
    } catch {
      // Not a project any more: nothing to watch there.
      return false;
    }
  };

  // Every checkout, across the applications: a run going in any of them belongs on the first page.
  // It asks git and the disk only, where the applications view opens every record: this runs while the server waits.
  // A checkout with no record yet is kept apart: one made a moment ago gets its record when its run starts.
  const listCheckouts = (): {
    readonly recorded: string[];
    readonly unrecorded: string[];
    readonly mains: string[];
  } => {
    const recorded: string[] = [];
    const unrecorded: string[] = [];
    const mains: string[] = [];
    for (const application of readableRoots(root)) {
      if (!fs.existsSync(application)) continue;
      const listed = listGitWorktrees(application);
      const main = listed?.find(tree => tree.main)?.path;
      if (main !== undefined) mains.push(main);
      const trees = listed
        ?.filter(tree => !tree.prunable)
        .map(tree => tree.path) ?? [application];
      for (const tree of trees) {
        const into = hasRecord(tree) ? recorded : unrecorded;
        if (into.length < MAX_WATCHED_CHECKOUTS) into.push(tree);
      }
    }
    return {recorded, unrecorded, mains};
  };

  // When git last added or took away a worktree of each repository: its own folder of them changes then.
  const worktreesStamp = (mains: readonly string[]): string =>
    mains
      .map(main => {
        try {
          return fs.statSync(path.join(main, '.git', 'worktrees')).mtimeMs;
        } catch {
          return 0;
        }
      })
      .join(',');

  let wideCheckouts: readonly string[] = [];
  let wideUnrecorded: readonly string[] = [];
  let wideMains: readonly string[] = [];
  let wideStamp = '';
  let wideListedAt = 0;
  let wideReadAt = 0;
  let wideHeads: ReadonlyMap<string, number | null> | null = null;

  // The checkouts whose record moved, appeared or went since the last look, each named as `canonical` names it.
  const movedCheckouts = (now: number): readonly string[] => {
    if (now - wideReadAt < WIDE_POLL_MS) return [];
    wideReadAt = now;
    if (
      now - wideListedAt >= WIDE_LIST_MS ||
      wideHeads === null ||
      worktreesStamp(wideMains) !== wideStamp
    ) {
      wideListedAt = now;
      const listed = listCheckouts();
      wideCheckouts = listed.recorded;
      wideUnrecorded = listed.unrecorded;
      wideMains = listed.mains;
      wideStamp = worktreesStamp(wideMains);
    } else {
      const arrived = wideUnrecorded.filter(hasRecord);
      if (arrived.length > 0) {
        wideCheckouts = [...wideCheckouts, ...arrived].slice(
          0,
          MAX_WATCHED_CHECKOUTS
        );
        wideUnrecorded = wideUnrecorded.filter(tree => !arrived.includes(tree));
      }
    }
    const heads = new Map(
      wideCheckouts.map(checkout => [canonical(checkout), readHead(checkout)])
    );
    const before = wideHeads;
    wideHeads = heads;
    if (before === null) return [];
    return [
      ...[...heads]
        .filter(([checkout, head]) => before.get(checkout) !== head)
        .map(([checkout]) => checkout),
      ...[...before.keys()].filter(checkout => !heads.has(checkout)),
    ];
  };

  const poll = setInterval(() => {
    let changed = false;
    for (const watched of new Set(watchers.values())) {
      const head = readHead(watched);
      if (head === null || head === lastHeads.get(watched)) continue;
      lastHeads.set(watched, head);
      changed = true;
      for (const [watcher, checkout] of watchers) {
        if (checkout !== watched) continue;
        watcher.write(`event: change\ndata: ${JSON.stringify({head})}\n\n`);
      }
    }
    for (const watched of lastHeads.keys()) {
      if (![...watchers.values()].includes(watched)) lastHeads.delete(watched);
    }
    if (watchers.size === 0) {
      wideHeads = null;
      return;
    }
    const moved = movedCheckouts(Date.parse(nowIso()));
    if (moved.length > 0) {
      changed = true;
      for (const [watcher, checkout] of watchers) {
        // Its own checkout's change was announced to it above, by the watcher that looks each second.
        const own = canonical(checkout);
        if (moved.every(elsewhere => elsewhere === own)) continue;
        const head = lastHeads.get(checkout) ?? 0;
        watcher.write(`event: change\ndata: ${JSON.stringify({head})}\n\n`);
      }
    }
    if (changed) kept.clear();
  }, POLL_MS);
  const keepalive = setInterval(() => {
    for (const watcher of watchers.keys()) watcher.write(': still here\n\n');
  }, KEEPALIVE_MS);
  poll.unref();
  keepalive.unref();

  const kept = new Map<string, {readonly at: number; readonly view: unknown}>();
  // Kept across changes, where `lately` forgets everything: a change in one checkout has only that one read again.
  const keptWork = keptCheckouts();
  const lately = <T>(key: string, work: () => T): T => {
    const now = Date.parse(nowIso());
    const found = kept.get(key);
    if (found !== undefined && now - found.at < CHECKOUTS_FRESH_MS) {
      return found.view as T;
    }
    const view = work();
    if (kept.size >= MAX_KEPT) kept.clear();
    kept.set(key, {at: now, view});
    return view;
  };

  const actions = agentEnvMarker() === undefined ? options.actions : undefined;
  const key = options.key ?? randomBytes(KEY_BYTES).toString('hex');
  const cookieLife =
    options.key === undefined ? '' : `; Max-Age=${KEPT_COOKIE_SECONDS}`;
  let listeningOn = 0;
  const cookieName = (): string => `lilcaddie_viewer_${listeningOn}`;
  const carriesKey = (request: http.IncomingMessage): boolean => {
    const bearer = /^Bearer (.+)$/.exec(request.headers.authorization ?? '');
    if (bearer?.[1] !== undefined && sameSecret(bearer[1], key)) return true;
    return (request.headers.cookie ?? '').split(';').some(part => {
      const [name, value] = part.trim().split('=');
      return name === cookieName() && sameSecret(value ?? '', key);
    });
  };

  const checkoutOf = (id: string | null): string =>
    id === null || id === '' ? root : resolveCheckout(readableRoots(root), id);

  // What every request that acts must carry, whichever button sent it.
  const askedToAct = async (
    request: http.IncomingMessage
  ): Promise<
    | {readonly refused: {status: number; body: ProblemView}}
    | {readonly given: unknown; readonly actions: ViewerActions}
  > => {
    const refuse = (
      status: number,
      error: string
    ): {readonly refused: {status: number; body: ProblemView}} => ({
      refused: {status, body: {error}},
    });
    if (!carriesKey(request)) return refuse(401, NOT_THIS_VIEWER);
    const host = (request.headers.host ?? '').toLowerCase();
    if (actions === undefined || !ownHosts.has(host)) {
      return refuse(403, NOT_ACTING_HERE);
    }
    if (request.headers.origin !== `http://${host}`) {
      return refuse(403, 'Only this viewer’s own page may ask it to act.');
    }
    const type = (request.headers['content-type'] ?? '').split(';')[0];
    if (type?.trim().toLowerCase() !== JSON_TYPE) {
      return refuse(415, 'A request to act is JSON.');
    }
    const raw = await readBody(request, MAX_ACT_BYTES);
    if (raw === null) return refuse(413, 'That request is too large.');
    try {
      return {given: JSON.parse(raw) as unknown, actions};
    } catch {
      return refuse(400, 'That request is not JSON.');
    }
  };

  const NOT_KNOWN = {
    status: 400,
    body: {error: 'That is not a request this viewer knows how to act on.'},
  } as const;

  const act = async (
    request: http.IncomingMessage,
    checkout: string | null
  ): Promise<{status: number; body: ActedView | ProblemView}> => {
    const told = await askedToAct(request);
    if ('refused' in told) return told.refused;
    const asked = actSchema.safeParse(told.given);
    if (!asked.success) return NOT_KNOWN;
    const said = perform(checkoutOf(checkout), told.actions, asked.data);
    kept.clear();
    return {status: 200, body: {said}};
  };

  const NO_SANDBOX = {
    status: 404,
    body: {
      error:
        'This viewer was not given a way to ask Docker about the sandbox. Use `lilcaddie sandbox usage` and `lilcaddie sandbox clear` in a terminal.',
    },
  } as const;

  const planSandbox = async (
    request: http.IncomingMessage
  ): Promise<{status: number; body: SandboxPlanView | ProblemView}> => {
    const told = await askedToAct(request);
    if ('refused' in told) return told.refused;
    if (options.sandbox === undefined) return NO_SANDBOX;
    const asked = sandboxAskSchema.safeParse(told.given);
    if (!asked.success) return NOT_KNOWN;
    return {status: 200, body: await options.sandbox.plan(asked.data)};
  };

  const actOnSandbox = async (
    request: http.IncomingMessage
  ): Promise<{status: number; body: ActedView | ProblemView}> => {
    const told = await askedToAct(request);
    if ('refused' in told) return told.refused;
    if (options.sandbox === undefined) return NO_SANDBOX;
    const asked = sandboxActSchema.safeParse(told.given);
    if (!asked.success) return NOT_KNOWN;
    return {status: 200, body: {said: await options.sandbox.act(asked.data)}};
  };

  const answerLater = (
    response: http.ServerResponse,
    work: Promise<{status: number; body: unknown}>,
    failed: (error: unknown) => {status: number; body: ProblemView}
  ): void => {
    void work
      .then(({status, body}) => {
        sendJson(response, status, body);
      })
      .catch((error: unknown) => {
        const {status, body} = failed(error);
        sendJson(response, status, body);
      });
  };

  const answer = (
    request: http.IncomingMessage,
    response: http.ServerResponse
  ): void => {
    if (!allowedHosts.has((request.headers.host ?? '').toLowerCase())) {
      sendJson(response, 403, {
        error: 'This viewer answers only at the address it printed.',
      } satisfies ProblemView);
      return;
    }
    const {pathname, searchParams} = new URL(
      request.url ?? '/',
      `http://${HOST}`
    );
    if (request.method === 'POST' && pathname === API.act) {
      answerLater(
        response,
        act(request, searchParams.get(CHECKOUT_PARAM)),
        refusal
      );
      return;
    }
    if (request.method === 'POST' && pathname === API.sandboxPlan) {
      answerLater(response, planSandbox(request), refusal);
      return;
    }
    if (request.method === 'POST' && pathname === API.sandboxAct) {
      answerLater(response, actOnSandbox(request), refusal);
      return;
    }
    if (request.method !== 'GET') {
      response.setHeader('allow', 'GET');
      sendJson(response, 405, {
        error:
          'The viewer answers reads, and one kind of request that acts: a button on its own page. Use the lilcaddie command line to act.',
      } satisfies ProblemView);
      return;
    }
    const offered = pathname === '/' ? searchParams.get(KEY_PARAM) : null;
    if (offered !== null) {
      if (!sameSecret(offered, key)) {
        sendJson(response, 403, {error: NOT_THIS_VIEWER} satisfies ProblemView);
        return;
      }
      const asked = (request.headers.host ?? '').toLowerCase();
      const secure = hosts.includes(asked) && !asked.includes(':');
      response.writeHead(302, {
        ...SECURITY_HEADERS,
        location: '/',
        'set-cookie': `${cookieName()}=${key}; HttpOnly; SameSite=Strict; Path=/${cookieLife}${secure ? '; Secure' : ''}`,
      });
      response.end();
      return;
    }
    if (pathname.startsWith(API_PREFIX) && !carriesKey(request)) {
      sendJson(response, 401, {error: NOT_THIS_VIEWER} satisfies ProblemView);
      return;
    }
    const asked = (): string => checkoutOf(searchParams.get(CHECKOUT_PARAM));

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
      const checkout = asked();
      sendJson(
        response,
        200,
        lately(`work:${checkout}`, () =>
          workView(checkout, checkout, readWorktrunk(checkout), root, keptWork)
        )
      );
      return;
    }

    if (pathname === API.live) {
      sendJson(
        response,
        200,
        lately('live', () =>
          liveRunsOf(
            lately('applications', () => applicationsView(root, keptWork))
          )
        )
      );
      return;
    }

    if (pathname === API.applications) {
      sendJson(
        response,
        200,
        lately('applications', () => applicationsView(root, keptWork))
      );
      return;
    }

    if (pathname === API.usage) {
      sendJson(
        response,
        200,
        lately('usage', () => usageView(root))
      );
      return;
    }

    if (pathname === API.fleet) {
      sendJson(
        response,
        200,
        lately('fleet', () => fleetView(root))
      );
      return;
    }

    if (pathname === API.architecture) {
      const checkout = asked();
      const part = searchParams.get(PART_PARAM) ?? '';
      sendJson(
        response,
        200,
        lately(`architecture:${JSON.stringify([checkout, part])}`, () =>
          architectureAnswer(checkout, part)
        )
      );
      return;
    }

    if (pathname === API.agents) {
      answerLater(
        response,
        readAgents(asked()).then(body => ({status: 200, body})),
        problem
      );
      return;
    }

    if (pathname === API.sandbox) {
      answerLater(
        response,
        sandboxView(options.sandbox).then(body => ({status: 200, body})),
        problem
      );
      return;
    }

    if (
      pathname === API.state ||
      pathname === API.records ||
      pathname === API.teach ||
      pathname === API.report ||
      pathname.startsWith(API.run)
    ) {
      const checkout = asked();
      const session = openProject(checkout, {
        actor: 'viewer',
        createStore: false,
      });
      try {
        sendJson(
          response,
          200,
          pathname === API.state
            ? stateView(
                session.engine,
                checkout,
                actingView(checkout, actions !== undefined)
              )
            : pathname === API.records
              ? recordsView(session.engine)
              : pathname === API.teach
                ? teachView(session.engine, checkout)
                : pathname === API.report
                  ? reportView(session.engine)
                  : runDetailView(
                      session.engine,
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
      const checkout = asked();
      const session = openProject(checkout, {
        actor: 'viewer',
        createStore: false,
      });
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

    if (pathname.startsWith(API.document)) {
      const checkout = asked();
      const session = openProject(checkout, {
        actor: 'viewer',
        createStore: false,
      });
      try {
        sendJson(
          response,
          200,
          readDocument(
            session.engine,
            checkout,
            safeDecode(pathname.slice(API.document.length)),
            searchParams.get(DOCUMENT_PARAM) ?? ''
          )
        );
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
      if (response.headersSent) {
        response.end();
        return;
      }
      const {status, body} = problem(error);
      sendJson(response, status, body);
    }
  });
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
    throw new LilCaddieError(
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
  ownHosts = new Set([`${HOST}:${listening}`, `localhost:${listening}`]);
  allowedHosts = new Set([...ownHosts, ...hosts]);
  let closed = false;
  const url = `http://${HOST}:${listening}/`;
  return {
    acting: actions !== undefined,
    url,
    openUrl: `${url}?${KEY_PARAM}=${key}`,
    remoteUrls: hosts.map(
      host =>
        `${host.includes(':') ? 'http' : 'https'}://${host}/?${KEY_PARAM}=${key}`
    ),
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
        server.closeAllConnections();
      });
    },
  };
}
