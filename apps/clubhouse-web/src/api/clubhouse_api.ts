import {z} from 'zod';

import {ServerClock} from './server_clock.js';

// Zod would otherwise try to make code from text, which the server's policy blocks and reports.
z.config({jitless: true});

const ANSWER_LIMIT_MS = 30_000;

const NO_ANSWER = 0;
const OK = 200;
const SERVICE_UNAVAILABLE = 503;
const NOT_VALID = 400;
const NOT_SIGNED_IN = 401;
const NOT_ALLOWED = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const TOLD_TO_WAIT = 429;
const TOO_LARGE = 413;

/** The statuses the server refuses with while saying why in words for the reader. */
const REFUSALS: ReadonlySet<number> = new Set([
  NOT_VALID,
  NOT_ALLOWED,
  NOT_FOUND,
  CONFLICT,
  TOLD_TO_WAIT,
  TOO_LARGE,
  SERVICE_UNAVAILABLE,
]);
const REASON_LIMIT = 1_000;
/** How many characters the secret of a setup link has. */
const SECRET_LENGTH = 43;
const NOT_TO_BE_ASKED_AGAIN: ReadonlySet<number> = new Set([OK, TOLD_TO_WAIT]);

const PROBLEMS: ReadonlyMap<number, string> = new Map([
  [
    NO_ANSWER,
    'The server did not answer. Check that you can reach it, then try again.',
  ],
  [OK, 'The server gave an answer this page does not understand.'],
  [
    NOT_VALID,
    'The server did not accept what was typed. Change it, then try again.',
  ],
  [NOT_SIGNED_IN, 'You need to sign in to see this.'],
  [NOT_ALLOWED, 'You are signed in, but you may not do this.'],
  [NOT_FOUND, 'The server holds nothing at this address.'],
  [
    TOLD_TO_WAIT,
    'The server was asked too often. Wait a minute, then try again.',
  ],
]);
const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';
const REVOKED_NOT_LOADED_AGAIN =
  'The checkout was revoked, but the page could not load it again. Reload the page to see it as it is now.';

/** What a name the server takes has to match: it is not spaces alone. */
export const NOT_SPACES_ALONE = '.*\\S.*';

const KEY_ROLES = ['administrator', 'reader'] as const;
export const ROLES = [...KEY_ROLES, 'member'] as const;
export const WAYS = ['company', 'keys'] as const;
const LEVELS = ['results', 'full'] as const;
const MARKS = ['verified', 'signed', 'not verified'] as const;
/** The states a record can leave its run in. */
const STATES = [
  'active',
  'paused',
  'escalated',
  'completed',
  'failed',
  'aborted',
] as const;
/** The states a ticket can be in, in the order work moves through them. */
export const TICKET_STATES = ['open', 'in progress', 'done'] as const;
const REASONS_FOR_ATTENTION = [
  'a run is waiting for a person',
  'a run failed',
  'a run could not be verified',
] as const;

const KEY_ROLE = z.enum(KEY_ROLES);
const ROLE = z.enum(ROLES);
const WAY = z.enum(WAYS);
const LEVEL = z.enum(LEVELS);
const MARK = z.enum(MARKS);
const STATE = z.enum(STATES);
const ID = z.string().min(1);
const TIME = z.iso.datetime();
const NEXT = z.string().min(1).nullable();
const COUNT = z.number().int().nonnegative();
/** A ticket's key: `T-` and a whole number from 1 to 999,999,999, with no leading zero. */
const TICKET_KEY = z.string().regex(/^T-[1-9]\d{0,8}$/);

const REFUSAL = z.object({reason: z.string().min(1).max(REASON_LIMIT)});

const SIGNED_IN_BY_KEY = z.object({role: KEY_ROLE});
const CALLER = z.object({
  role: ROLE,
  name: z.string().nullable(),
  /** Whether an account of the server's own is signed in, and not a key or a company account. */
  account: z.boolean(),
});
const SIGNED_IN_BY_PASSWORD = CALLER.pick({role: true});
const SESSION = z.object({way: WAY, caller: CALLER.nullable()});
const LINK_CODE = z.object({code: z.string().min(1), expiresAt: TIME});
const NOTHING_TO_READ = z.object({}).nullable();

const ACCOUNT = z.object({
  id: ID,
  name: z.string(),
  email: z.string(),
  on: z.boolean(),
  passwordSet: z.boolean(),
  lastSignedInAt: TIME.nullable(),
  /** Whether it is the account the caller is signed in with. */
  own: z.boolean(),
});

const ACCOUNT_LIST = z.object({accounts: z.array(ACCOUNT)});

const SETUP_LINK = z.object({
  secret: z.base64url().length(SECRET_LENGTH),
  expiresAt: TIME,
});

const ACCOUNT_ADDED = SETUP_LINK.extend({id: ID});

const SETUP_LINK_OPENED = ACCOUNT.pick({name: true, email: true});

const CHECKOUT_LIST = z.object({
  role: ROLE,
  repositories: z.array(
    z.object({
      name: z.string(),
      checkouts: z.array(
        z.object({
          id: ID,
          level: LEVEL.nullable(),
          lastRecordAt: TIME.nullable(),
          revoked: z.boolean(),
        })
      ),
    })
  ),
  projects: COUNT.nullable(),
  next: NEXT,
});

/** A run as a list of runs gives it: what it is and how it stands, without its phases. */
const RUN_ROW = z.object({
  id: ID,
  loop: z.string(),
  state: STATE,
  mark: MARK,
  receivedAt: TIME,
  checkedAt: TIME,
});

/** A run of any checkout, saying which checkout and repository it came from. */
const RUN_EVERYWHERE = RUN_ROW.extend({checkout: ID, repository: z.string()});

const RUNS_EVERYWHERE = z.object({
  runs: z.array(RUN_EVERYWHERE),
  next: NEXT,
});

const PROJECT_MADE = z.object({id: ID, name: z.string()});

const PROJECT = PROJECT_MADE.extend({
  repositories: z.array(z.string()),
  people: z.array(z.string()),
  latestRuns: z.array(RUN_EVERYWHERE),
  // The page shows each reason as it comes, so one it does not know is refused, as a mark it does not know is.
  attention: z.array(z.enum(REASONS_FOR_ATTENTION)),
});

const PROJECT_LIST = z.object({projects: z.array(PROJECT)});

/** A ticket as the list of tickets gives it: without its description and its runs. */
const LISTED_TICKET = z.object({
  key: TICKET_KEY,
  title: z.string(),
  state: z.enum(TICKET_STATES),
  assignee: z.string().nullable(),
  /** Whether the ticket's project names the assignee now; not where it has none. */
  assigneeInProject: z.boolean(),
  project: PROJECT_MADE,
  // A server from before there was a board gives neither with a ticket.
  changedAt: TIME.nullable().default(null),
  /** The run on the ticket that was received most recently; none where no run is on it. */
  latestRun: RUN_EVERYWHERE.nullable().default(null),
});

const TICKET_LIST = z.object({tickets: z.array(LISTED_TICKET), next: NEXT});

const TICKET_MADE = LISTED_TICKET.pick({key: true});

const TICKET = LISTED_TICKET.extend({
  description: z.string(),
  madeBy: z.string(),
  madeAt: TIME,
  changedAt: TIME,
  /** Counts the changes to the ticket's words and state; a change names the one it was made on. */
  version: z.number().int().positive(),
  runs: z.array(RUN_EVERYWHERE),
});

const ADDABLE_RUNS = RUNS_EVERYWHERE.pick({runs: true});

/** What the record of use can say was done to a ticket. */
export const TICKET_ACTIVITY_KINDS = [
  'ticket-made',
  'ticket-changed',
  'ticket-assigned',
  'ticket-run-added',
  'ticket-run-removed',
] as const;

const TICKET_ACTIVITY = z.object({
  activity: z.array(
    z.object({
      at: TIME,
      /** Who did it, as the record of use names a caller; nobody where a run's record did it. */
      who: z.string().nullable(),
      kind: z.enum(TICKET_ACTIVITY_KINDS),
      what: z.string(),
    })
  ),
});

const RUN_LIST = z.object({
  role: ROLE,
  checkout: z.object({id: ID, repository: z.string(), revoked: z.boolean()}),
  runs: z.array(RUN_ROW),
  refusals: z.array(z.object({at: TIME, reason: z.string()})),
  next: NEXT,
});

const WAIVER_STANDINGS = [
  'waiting',
  'confirmed',
  'refused',
  'revoked',
] as const;

/** An approval, a waiver, a break-glass or a protected change let through. What the record does not tell is null. */
const ACT = z.object({
  kind: z.enum(['approval', 'waiver', 'break-glass', 'change-let-through']),
  at: TIME.nullable(),
  by: z.string().nullable(),
  phase: z.string().nullable(),
  check: z.string().nullable(),
  standing: z.enum(WAIVER_STANDINGS).nullable(),
  settled: z.array(
    z.object({
      standing: z.enum(WAIVER_STANDINGS),
      at: TIME.nullable(),
      by: z.string().nullable(),
    })
  ),
  until: TIME.nullable(),
  texts: z.array(
    z.object({
      of: z.enum(['note', 'reason', 'rule', 'file', 'text', 'path']),
      text: z.string(),
      cut: z.boolean(),
    })
  ),
  paths: z.object({first: z.array(z.string()), total: COUNT}).nullable(),
});

const RUN = RUN_ROW.extend({
  level: LEVEL,
  goal: z.string().nullish(),
  phases: z.array(
    z.object({
      name: z.string(),
      checks: z.array(
        z.object({
          name: z.string(),
          passed: z.boolean(),
          // An older server does not tell advice from what is required.
          required: z.boolean().default(true),
          // An older server does not say which checks could not be judged.
          evaluated: z.boolean().default(true),
        })
      ),
    })
  ),
  // Null where the server cannot read the record, and left out by an older server.
  acts: z.object({total: COUNT, latest: z.array(ACT)}).nullish(),
  // A server from before there were tickets gives none with a run.
  tickets: z.array(LISTED_TICKET.pick({key: true, title: true})).default([]),
});

const CHECK_ANSWER = RUN.pick({mark: true, checkedAt: true});

export type Role = (typeof ROLES)[number];
export type Way = (typeof WAYS)[number];
export type Level = (typeof LEVELS)[number];
export type Mark = (typeof MARKS)[number];
export type State = (typeof STATES)[number];
export type LinkCode = z.infer<typeof LINK_CODE>;
export type CheckoutList = z.infer<typeof CHECKOUT_LIST>;
export type Session = z.infer<typeof SESSION>;
export type ProjectList = z.infer<typeof PROJECT_LIST>;
export type Project = z.infer<typeof PROJECT>;
export type RunEverywhere = z.infer<typeof RUN_EVERYWHERE>;
type RunsEverywhere = z.infer<typeof RUNS_EVERYWHERE>;
export type Account = z.infer<typeof ACCOUNT>;
export type AccountList = z.infer<typeof ACCOUNT_LIST>;
export type SetupLink = z.infer<typeof SETUP_LINK>;
type SetupLinkOpened = z.infer<typeof SETUP_LINK_OPENED>;
type AccountAdded = z.infer<typeof ACCOUNT_ADDED>;
type SignedInByKey = z.infer<typeof SIGNED_IN_BY_KEY>;
type SignedInByPassword = z.infer<typeof SIGNED_IN_BY_PASSWORD>;
export type Caller = z.infer<typeof CALLER>;
type ProjectMade = z.infer<typeof PROJECT_MADE>;
type RunList = z.infer<typeof RUN_LIST>;
type CheckAnswer = z.infer<typeof CHECK_ANSWER>;
export type TicketState = (typeof TICKET_STATES)[number];
export type ListedTicket = z.infer<typeof LISTED_TICKET>;
export type TicketList = z.infer<typeof TICKET_LIST>;
type TicketMade = z.infer<typeof TICKET_MADE>;
export type Ticket = z.infer<typeof TICKET>;
type AddableRuns = z.infer<typeof ADDABLE_RUNS>;
export type TicketActivity = z.infer<typeof TICKET_ACTIVITY>;
export type TicketActivityKind = (typeof TICKET_ACTIVITY_KINDS)[number];
export type Run = z.infer<typeof RUN>;

/** Why a document of a run was not sent, as its checkout says. */
const LEFT_OUT_WHYS = [
  'size',
  'not-text',
  'number',
  'gone',
  'name',
  'set-size',
] as const;
const DOCUMENTS_OF_RUN = z.object({
  /** Null where the server received none. */
  receivedAt: TIME.nullable(),
  documents: z.array(
    z.object({file: z.string().min(1), bytes: z.number().int().min(0)})
  ),
  leftOut: z.array(
    z.object({file: z.string().min(1), why: z.enum(LEFT_OUT_WHYS)})
  ),
});
export type DocumentsOfRun = z.infer<typeof DOCUMENTS_OF_RUN>;

const DOCUMENT_TEXT = z.object({file: z.string(), text: z.string()});
export type DocumentText = z.infer<typeof DOCUMENT_TEXT>;

/** Which tickets a list is asked for: those in one state, those whose title holds a text or whose key it is. */
export interface TicketFilter {
  readonly state?: TicketState;
  readonly q?: string;
}

/** A change to a ticket's words and state, made on the version it was read at. */
interface TicketChange {
  readonly version: number;
  readonly title: string;
  readonly description: string;
  readonly state: TicketState;
}

/** Why the server did not do what was asked, in words for the reader. */
class ServerProblem extends Error {
  override readonly name = 'ServerProblem';

  constructor(
    readonly status: number,
    cause: unknown,
    text = PROBLEMS.get(status) ?? OTHER_PROBLEM
  ) {
    super(text, {cause});
  }
}

/** An answer that refuses what was asked, or that is no JSON: its status, and what it held where that was JSON. */
class Refused extends Error {
  override readonly name = 'Refused';

  constructor(
    readonly status: number,
    readonly body: unknown,
    cause?: unknown
  ) {
    super(`The server answered with status ${status}.`, {cause});
  }
}

/** The status a request failed with, or none where the server did not answer. */
const statusOf = (error: unknown): number =>
  error instanceof Refused ? error.status : NO_ANSWER;

/** The reason the server gave with a refusal, where it gave one. */
function reasonOf(error: unknown): string | undefined {
  if (!(error instanceof Refused)) return undefined;
  if (!REFUSALS.has(error.status)) return undefined;
  return REFUSAL.safeParse(error.body).data?.reason;
}

/** The cookie the server hands its token against forged requests in, and the header that gives it back with a change. */
const FORGERY_COOKIE = 'XSRF-TOKEN';
const FORGERY_HEADER = 'X-XSRF-TOKEN';

function forgeryToken(): string | null {
  const held = document.cookie
    .split(';')
    .map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(`${FORGERY_COOKIE}=`));
  return held === undefined
    ? null
    : decodeURIComponent(held.slice(FORGERY_COOKIE.length + 1));
}

/** What an answer held: JSON, or nothing where its body was empty. */
function parsedBody(text: string): unknown {
  if (text === '') return null;
  const held: unknown = JSON.parse(text);
  return held;
}

/** Asks the server, and gives what it answered; rejects where it refused, gave no JSON, or did not answer in time. */
async function send(
  method: 'DELETE' | 'GET' | 'POST',
  address: string,
  clock: ServerClock,
  body?: object
): Promise<unknown> {
  const headers = new Headers({Accept: 'application/json'});
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const token = method === 'GET' ? null : forgeryToken();
  if (token !== null) headers.set(FORGERY_HEADER, token);
  const answer = await fetch(address, {
    method,
    headers,
    signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
    ...(body === undefined ? {} : {body: JSON.stringify(body)}),
  });
  clock.hear(answer.headers.get('date'));
  const text = await answer.text();
  let held: unknown;
  try {
    held = parsedBody(text);
  } catch (error) {
    throw new Refused(answer.status, null, error);
  }
  if (!answer.ok) throw new Refused(answer.status, held);
  return held;
}

/** Whether the server refused because the caller holds a session and may not do this. */
export function isNotAllowed(error: unknown): boolean {
  return error instanceof ServerProblem && error.status === NOT_ALLOWED;
}

/** Whether the server holds nothing of what was asked for, or says so. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ServerProblem && error.status === NOT_FOUND;
}

/** Whether the server refused a change that does not go with what it holds by now. */
export function isConflict(error: unknown): boolean {
  return error instanceof ServerProblem && error.status === CONFLICT;
}

/** Whether the error is the one this client throws for any request that failed. */
export function isServerProblem(error: unknown): boolean {
  return error instanceof ServerProblem;
}

/** Whether the server refused because the caller holds no session. */
export function isNotSignedIn(error: unknown): boolean {
  return error instanceof ServerProblem && error.status === NOT_SIGNED_IN;
}

/** Whether the server refused what was sent as not valid. */
export function isNotValid(error: unknown): boolean {
  return error instanceof ServerProblem && error.status === NOT_VALID;
}

/** Whether the server found the request larger than it reads, as it does one that carries a password of thousands of characters. */
export function isTooLarge(error: unknown): boolean {
  return error instanceof ServerProblem && error.status === TOO_LARGE;
}

/** Whether asking the same again soon is of no use: the server said to wait, or answered in another shape than agreed. */
export function isNotToBeAskedAgain(error: unknown): boolean {
  return (
    error instanceof ServerProblem && NOT_TO_BE_ASKED_AGAIN.has(error.status)
  );
}

/** Whether the server said to wait before asking again. */
export function isToldToWait(error: unknown): boolean {
  return error instanceof ServerProblem && error.status === TOLD_TO_WAIT;
}

export function problemText(error: unknown): string {
  return error instanceof ServerProblem ? error.message : OTHER_PROBLEM;
}

/** Who asks for what a page shows: a person who opened it or did something on it, or the page by itself. */
export type Asker = 'page' | 'person';

/** What the server has said of who is signed in. */
export interface Standing {
  /** Whether a session is held, as the last answer to a call that needs one showed. */
  readonly signedIn: boolean;
  /** Who the server last said is signed in; nobody until `session` has asked it. */
  readonly caller: Caller | null;
  /** How the server last said people sign in here; unknown until `session` has asked it. */
  readonly way: Way | null;
}

/** Somebody is known where a session is held or the server names who is signed in, whatever became of the page's own request. */
export const isSomebodyKnown = ({signedIn, caller}: Standing): boolean =>
  signedIn || caller !== null;

/** Calls the server, and lets through no answer of another shape than agreed. */
export class ClubhouseApi {
  private standing: Standing = {signedIn: false, caller: null, way: null};
  private readonly watching = new Set<() => void>();
  private sessionAsked: Promise<Session> | null = null;

  /**
   * `needSignIn` is called where the server says a call needs a session and none is held.
   * `clock` is told the time at the server by each answer.
   */
  constructor(
    private readonly needSignIn: () => void,
    readonly clock = new ServerClock()
  ) {}

  /**
   * The client for what `asker` asks. What a page asks by itself fails where no session is held, and never brings the
   * sign-in page: that would take away what a person is writing.
   */
  readonly askedBy = (asker: Asker): ClubhouseApi =>
    asker === 'person' ? this : new ClubhouseApi(() => undefined, this.clock);

  /** What the server has said of who is signed in; another object each time it says something new. */
  readonly stands = (): Standing => this.standing;

  /** Calls `watcher` whenever {@link stands} gives something new, until what it gives back is called. */
  readonly watch = (watcher: () => void): (() => void) => {
    this.watching.add(watcher);
    return () => {
      this.watching.delete(watcher);
    };
  };

  private told(news: Partial<Standing>): void {
    this.standing = {...this.standing, ...news};
    for (const watcher of this.watching) watcher();
  }

  private holdsSession(signedIn: boolean): void {
    if (this.standing.signedIn !== signedIn) this.told({signedIn});
  }

  /**
   * Asks how people sign in here and who is signed in, which anyone may ask.
   * `signedIn` does not follow from it: only an answer to a call that needs a session shows one is held.
   * A call made while the server has yet to answer an earlier one shares that answer.
   */
  async session(): Promise<Session> {
    this.sessionAsked ??= this.askSession().finally(() => {
      this.sessionAsked = null;
    });
    return this.sessionAsked;
  }

  async signIn(key: string): Promise<SignedInByKey> {
    return this.openSession({key}, SIGNED_IN_BY_KEY);
  }

  /** Signs in with an account of the server's own; the server answers every wrong attempt alike, with a 401. */
  async signInWithPassword(
    email: string,
    password: string
  ): Promise<SignedInByPassword> {
    return this.openSession({email, password}, SIGNED_IN_BY_PASSWORD);
  }

  /** Ends the session; one the server no longer holds is ended already. */
  async signOut(): Promise<void> {
    try {
      await this.parsed(
        send('DELETE', '/api/session', this.clock),
        NOTHING_TO_READ
      );
    } catch (error) {
      if (!isNotSignedIn(error)) throw error;
    }
  }

  async checkouts(after?: string): Promise<CheckoutList> {
    return this.ask(this.get('/api/checkouts', {after}), CHECKOUT_LIST);
  }

  async runs(checkout: string, after?: string): Promise<RunList> {
    return this.ask(this.get(runsAddress(checkout), {after}), RUN_LIST);
  }

  /** The runs of every checkout the caller may see, newest first, one page after `after`. */
  async runsEverywhere(after?: string): Promise<RunsEverywhere> {
    return this.ask(this.get('/api/runs', {after}), RUNS_EVERYWHERE);
  }

  async run(checkout: string, run: string): Promise<Run> {
    return this.ask(this.get(runAddress(checkout, run)), RUN);
  }

  /** Which documents the server holds of a run, without their texts. */
  async documentsOf(checkout: string, run: string): Promise<DocumentsOfRun> {
    return this.ask(
      this.get(documentsAddress(checkout, run)),
      DOCUMENTS_OF_RUN
    );
  }

  async documentText(
    checkout: string,
    run: string,
    file: string
  ): Promise<DocumentText> {
    return this.ask(
      this.get(`${documentsAddress(checkout, run)}/text`, {file}),
      DOCUMENT_TEXT
    );
  }

  async checkAgain(checkout: string, run: string): Promise<CheckAnswer> {
    return this.ask(
      this.post(`${runAddress(checkout, run)}/check`, {}),
      CHECK_ANSWER
    );
  }

  async makeLinkCode(repository: string): Promise<LinkCode> {
    return this.ask(this.post('/api/link-codes', {repository}), LINK_CODE);
  }

  async projects(): Promise<ProjectList> {
    return this.ask(this.get('/api/projects'), PROJECT_LIST);
  }

  async makeProject(name: string): Promise<ProjectMade> {
    return this.ask(this.post('/api/projects', {name}), PROJECT_MADE);
  }

  async project(project: string): Promise<Project> {
    return this.ask(this.get(projectAddress(project)), PROJECT);
  }

  async addRepository(project: string, name: string): Promise<void> {
    await this.change(repositoriesAddress(project), {name});
  }

  async removeRepository(project: string, name: string): Promise<void> {
    await this.change(`${repositoriesAddress(project)}/removal`, {name});
  }

  async addPerson(project: string, email: string): Promise<void> {
    await this.change(peopleAddress(project), {email});
  }

  async removePerson(project: string, email: string): Promise<void> {
    await this.change(`${peopleAddress(project)}/removal`, {email});
  }

  /**
   * The tickets the caller may read, newest first, one page after `after`; those of one project where one is given,
   * and only those `filter` asks for where it asks.
   */
  async tickets(
    project?: string,
    after?: string,
    filter: TicketFilter = {}
  ): Promise<TicketList> {
    const {state, q} = filter;
    return this.ask(
      this.get(TICKETS_ADDRESS, {project, after, state, q}),
      TICKET_LIST
    );
  }

  /** Makes a ticket in a project, and gives its key. */
  async makeTicket(
    project: string,
    title: string,
    description: string
  ): Promise<TicketMade> {
    return this.ask(
      this.post(TICKETS_ADDRESS, {project, title, description}),
      TICKET_MADE
    );
  }

  async ticket(key: string): Promise<Ticket> {
    return this.ask(this.get(ticketAddress(key)), TICKET);
  }

  /** Changes a ticket's words and state; the server refuses with a 409 a change made on a version no longer the ticket's. */
  async changeTicket(key: string, change: TicketChange): Promise<void> {
    const {version, title, description, state} = change;
    await this.change(ticketAddress(key), {version, title, description, state});
  }

  /** Gives a ticket to one of its project's people by their address, or to nobody. */
  async assignTicket(key: string, email: string | null): Promise<void> {
    await this.change(`${ticketAddress(key)}/assignee`, {email});
  }

  /** Moves a ticket to a state, whichever version it is at; its words stay. */
  async moveTicket(key: string, state: TicketState): Promise<void> {
    await this.change(`${ticketAddress(key)}/state`, {state});
  }

  /** What was done to a ticket and by whom, the latest first. */
  async ticketActivity(key: string): Promise<TicketActivity> {
    return this.ask(
      this.get(`${ticketAddress(key)}/activity`),
      TICKET_ACTIVITY
    );
  }

  async deleteTicket(key: string): Promise<void> {
    await this.change(`${ticketAddress(key)}/deletion`, {});
  }

  /** The runs of a ticket's project that are not on the ticket, newest first. */
  async addableRuns(key: string): Promise<AddableRuns> {
    return this.ask(
      this.get(`${runsOfTicketAddress(key)}/addable`),
      ADDABLE_RUNS
    );
  }

  async addRunToTicket(
    key: string,
    checkout: string,
    run: string
  ): Promise<void> {
    await this.change(runsOfTicketAddress(key), {checkout, run});
  }

  async removeRunFromTicket(
    key: string,
    checkout: string,
    run: string
  ): Promise<void> {
    await this.change(`${runsOfTicketAddress(key)}/removal`, {checkout, run});
  }

  /** Every account the server holds, by name and then by email address. */
  async accounts(): Promise<AccountList> {
    return this.ask(this.get('/api/accounts'), ACCOUNT_LIST);
  }

  /** Adds an account, and gives its first setup link, whose secret the server tells only this once. */
  async addAccount(name: string, email: string): Promise<AccountAdded> {
    return this.ask(this.post('/api/accounts', {name, email}), ACCOUNT_ADDED);
  }

  /** Makes a setup link in place of any before it; the server tells its secret only this once. */
  async makeSetupLink(account: string): Promise<SetupLink> {
    return this.ask(
      this.post(`${accountAddress(account)}/setup-link`, {}),
      SETUP_LINK
    );
  }

  async switchOff(account: string): Promise<void> {
    await this.change(`${accountAddress(account)}/off`, {});
  }

  async switchOn(account: string): Promise<void> {
    await this.change(`${accountAddress(account)}/on`, {});
  }

  /** Whose account a setup link is for, which whoever holds its secret may ask without a session. */
  async openSetupLink(secret: string): Promise<SetupLinkOpened> {
    return this.parsed(
      this.post('/api/setup-links/opening', {secret}),
      SETUP_LINK_OPENED
    );
  }

  /** Sets a password by a setup link, which needs no session and opens none. */
  async setPassword(secret: string, password: string): Promise<void> {
    await this.parsed(
      this.post('/api/setup-links/password', {secret, password}),
      NOTHING_TO_READ
    );
  }

  /** Changes the password of who is signed in, whose session goes on; a wrong present one is refused with a 403. */
  async changePassword(present: string, password: string): Promise<void> {
    await this.change('/api/session/password', {present, password});
  }

  /**
   * Revokes a checkout, then gives its runs as the server lists them now.
   * Where only that reload fails, the problem says the revocation was made.
   */
  async revoke(checkout: string): Promise<RunList> {
    return this.ask(
      this.revokedThenRead(checkout),
      RUN_LIST,
      REVOKED_NOT_LOADED_AGAIN
    );
  }

  private async revokedThenRead(checkout: string): Promise<unknown> {
    await this.post(`${checkoutAddress(checkout)}/revocation`, {});
    try {
      return await this.get(runsAddress(checkout));
    } catch (error) {
      throw new ServerProblem(statusOf(error), error, REVOKED_NOT_LOADED_AGAIN);
    }
  }

  /** Opens a session. A refusal is for the page that asked, so it leads to no sign-in page. */
  private async openSession<T>(body: object, shape: z.ZodType<T>): Promise<T> {
    const signedIn = await this.parsed(this.post('/api/session', body), shape);
    this.holdsSession(true);
    return signedIn;
  }

  private async askSession(): Promise<Session> {
    const session = await this.parsed(this.get('/api/session'), SESSION);
    this.told({caller: session.caller, way: session.way});
    return session;
  }

  /** Asks with the address's query made of the entries of `query` that have a value, in their order. */
  private get(
    address: string,
    query: Readonly<Record<string, string | undefined>> = {}
  ): Promise<unknown> {
    const asked = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) asked.set(name, value);
    }
    return send(
      'GET',
      asked.size === 0 ? address : `${address}?${asked}`,
      this.clock
    );
  }

  private post(address: string, body: object): Promise<unknown> {
    return send('POST', address, this.clock, body);
  }

  /** Asks for a change the server answers with nothing to read. */
  private async change(address: string, body: object): Promise<void> {
    await this.ask(this.post(address, body), NOTHING_TO_READ);
  }

  /**
   * Asks for what needs a session, and shows the sign-in page where there is none.
   * A caller the server refuses as not allowed holds a session, and stays signed in.
   * `unreadable` is what to say where the answer is not of the shape agreed.
   */
  private async ask<T>(
    request: Promise<unknown>,
    shape: z.ZodType<T>,
    unreadable?: string
  ): Promise<T> {
    try {
      const answer = await this.parsed(request, shape, unreadable);
      this.holdsSession(true);
      return answer;
    } catch (error) {
      if (isNotAllowed(error)) this.holdsSession(true);
      if (isNotSignedIn(error)) {
        this.told({signedIn: false, caller: null});
        this.needSignIn();
      }
      throw error;
    }
  }

  private async parsed<T>(
    request: Promise<unknown>,
    shape: z.ZodType<T>,
    unreadable?: string
  ): Promise<T> {
    let answer: unknown;
    try {
      answer = await request;
    } catch (error) {
      if (error instanceof ServerProblem) throw error;
      throw new ServerProblem(statusOf(error), error, reasonOf(error));
    }
    const result = shape.safeParse(answer);
    if (!result.success) throw new ServerProblem(OK, result.error, unreadable);
    return result.data;
  }
}

const checkoutAddress = (checkout: string): string =>
  `/api/checkouts/${encodeURIComponent(checkout)}`;

const runsAddress = (checkout: string): string =>
  `${checkoutAddress(checkout)}/runs`;

const runAddress = (checkout: string, run: string): string =>
  `${runsAddress(checkout)}/${encodeURIComponent(run)}`;

const documentsAddress = (checkout: string, run: string): string =>
  `${runAddress(checkout, run)}/documents`;

const accountAddress = (account: string): string =>
  `/api/accounts/${encodeURIComponent(account)}`;

const projectAddress = (project: string): string =>
  `/api/projects/${encodeURIComponent(project)}`;

const TICKETS_ADDRESS = '/api/tickets';

const ticketAddress = (key: string): string =>
  `${TICKETS_ADDRESS}/${encodeURIComponent(key)}`;

const runsOfTicketAddress = (key: string): string =>
  `${ticketAddress(key)}/runs`;

const repositoriesAddress = (project: string): string =>
  `${projectAddress(project)}/repositories`;

const peopleAddress = (project: string): string =>
  `${projectAddress(project)}/people`;
