import {
  HttpClient,
  HttpErrorResponse,
  HttpStatusCode,
} from '@angular/common/http';
import {inject, Injectable, signal, type Signal} from '@angular/core';
import {Router} from '@angular/router';
import {
  catchError,
  firstValueFrom,
  switchMap,
  throwError,
  type Observable,
} from 'rxjs';
import {z} from 'zod';

// Zod would otherwise try to make code from text, which the server's policy blocks and reports.
z.config({jitless: true});

const ANSWER_LIMIT_MS = 30_000;

const NO_ANSWER = 0;
const OK = HttpStatusCode.Ok;
const NOT_SIGNED_IN: number = HttpStatusCode.Unauthorized;
const NOT_ALLOWED: number = HttpStatusCode.Forbidden;
const TOLD_TO_WAIT: number = HttpStatusCode.TooManyRequests;

/** The statuses the server refuses with while saying why in words for the reader. */
const REFUSALS: ReadonlySet<number> = new Set([
  HttpStatusCode.BadRequest,
  NOT_ALLOWED,
  HttpStatusCode.NotFound,
  HttpStatusCode.Conflict,
]);
const REASON_LIMIT = 500;
const NOT_TO_BE_ASKED_AGAIN: ReadonlySet<number> = new Set([OK, TOLD_TO_WAIT]);

const PROBLEMS: ReadonlyMap<number, string> = new Map([
  [
    NO_ANSWER,
    'The server did not answer. Check that you can reach it, then try again.',
  ],
  [OK, 'The server gave an answer this page does not understand.'],
  [
    HttpStatusCode.BadRequest,
    'The server did not accept what was typed. Change it, then try again.',
  ],
  [NOT_SIGNED_IN, 'You need to sign in to see this.'],
  [NOT_ALLOWED, 'You are signed in, but you may not do this.'],
  [HttpStatusCode.NotFound, 'The server holds nothing at this address.'],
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
const ROLES = [...KEY_ROLES, 'member'] as const;
const WAYS = ['company', 'keys'] as const;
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

const REFUSAL = z.object({reason: z.string().min(1).max(REASON_LIMIT)});

const SIGNED_IN = z.object({role: KEY_ROLE});
const CALLER = z.object({role: ROLE, name: z.string().nullable()});
const SESSION = z.object({way: WAY, caller: CALLER.nullable()});
const LINK_CODE = z.object({code: z.string().min(1), expiresAt: TIME});
const NOTHING_TO_READ = z.object({}).nullable();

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

const RUN_LIST = z.object({
  role: ROLE,
  checkout: z.object({id: ID, repository: z.string(), revoked: z.boolean()}),
  runs: z.array(RUN_ROW),
  refusals: z.array(z.object({at: TIME, reason: z.string()})),
  next: NEXT,
});

const RUN = RUN_ROW.extend({
  level: LEVEL,
  goal: z.string().nullish(),
  phases: z.array(
    z.object({
      name: z.string(),
      checks: z.array(z.object({name: z.string(), passed: z.boolean()})),
    })
  ),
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
type SignedIn = z.infer<typeof SIGNED_IN>;
type Caller = z.infer<typeof CALLER>;
type ProjectMade = z.infer<typeof PROJECT_MADE>;
type RunList = z.infer<typeof RUN_LIST>;
type Run = z.infer<typeof RUN>;
type CheckAnswer = z.infer<typeof CHECK_ANSWER>;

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

/** The status a request failed with, or none where the server did not answer. */
const statusOf = (error: unknown): number =>
  error instanceof HttpErrorResponse ? error.status : NO_ANSWER;

/** The reason the server gave with a refusal, where it gave one. */
function reasonOf(error: unknown): string | undefined {
  if (!(error instanceof HttpErrorResponse)) return undefined;
  if (!REFUSALS.has(error.status)) return undefined;
  return REFUSAL.safeParse(error.error).data?.reason;
}

/** Whether the server refused because the caller holds a session and may not do this. */
const isNotAllowed = (error: unknown): boolean =>
  error instanceof ServerProblem && error.status === NOT_ALLOWED;

/** Whether the error is the one this client throws for any request that failed. */
export function isServerProblem(error: unknown): boolean {
  return error instanceof ServerProblem;
}

/** Whether the server refused because the caller holds no session. */
export function isNotSignedIn(error: unknown): boolean {
  return error instanceof ServerProblem && error.status === NOT_SIGNED_IN;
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

/** Calls the server, and lets through no answer of another shape than agreed. */
@Injectable({providedIn: 'root'})
export class ClubhouseApi {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly sessionHeld = signal(false);
  private readonly callerTold = signal<Caller | null>(null);
  private readonly wayTold = signal<Way | null>(null);
  private sessionAsked: Promise<Session> | null = null;

  readonly signedIn = this.sessionHeld.asReadonly();
  /** Who the server last said is signed in; nobody until `session` has asked it. */
  readonly caller: Signal<Caller | null> = this.callerTold.asReadonly();
  /** How the server last said people sign in here; unknown until `session` has asked it. */
  readonly way: Signal<Way | null> = this.wayTold.asReadonly();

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

  async signIn(key: string): Promise<SignedIn> {
    const session = await this.parsed(
      this.post('/api/session', {key}),
      SIGNED_IN
    );
    this.sessionHeld.set(true);
    return session;
  }

  /** Ends the session; one the server no longer holds is ended already. */
  async signOut(): Promise<void> {
    try {
      await this.parsed(
        this.http.delete('/api/session', {timeout: ANSWER_LIMIT_MS}),
        NOTHING_TO_READ
      );
    } catch (error) {
      if (!isNotSignedIn(error)) throw error;
    }
  }

  async checkouts(after?: string): Promise<CheckoutList> {
    return this.ask(this.get('/api/checkouts', after), CHECKOUT_LIST);
  }

  async runs(checkout: string, after?: string): Promise<RunList> {
    return this.ask(this.get(runsAddress(checkout), after), RUN_LIST);
  }

  /** The runs of every checkout the caller may see, newest first, one page after `after`. */
  async runsEverywhere(after?: string): Promise<RunsEverywhere> {
    return this.ask(this.get('/api/runs', after), RUNS_EVERYWHERE);
  }

  async run(checkout: string, run: string): Promise<Run> {
    return this.ask(this.get(runAddress(checkout, run)), RUN);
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
   * Revokes a checkout, then gives its runs as the server lists them now.
   * Where only that reload fails, the problem says the revocation was made.
   */
  async revoke(checkout: string): Promise<RunList> {
    return this.ask(
      this.post(`${checkoutAddress(checkout)}/revocation`, {}).pipe(
        switchMap(() =>
          this.get(runsAddress(checkout)).pipe(
            catchError((error: unknown) =>
              throwError(
                () =>
                  new ServerProblem(
                    statusOf(error),
                    error,
                    REVOKED_NOT_LOADED_AGAIN
                  )
              )
            )
          )
        )
      ),
      RUN_LIST,
      REVOKED_NOT_LOADED_AGAIN
    );
  }

  private async askSession(): Promise<Session> {
    const session = await this.parsed(this.get('/api/session'), SESSION);
    this.callerTold.set(session.caller);
    this.wayTold.set(session.way);
    return session;
  }

  private get(address: string, after?: string): Observable<unknown> {
    return this.http.get(address, {
      params: after === undefined ? {} : {after},
      timeout: ANSWER_LIMIT_MS,
    });
  }

  private post(address: string, body: object): Observable<unknown> {
    return this.http.post(address, body, {timeout: ANSWER_LIMIT_MS});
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
    request: Observable<unknown>,
    shape: z.ZodType<T>,
    unreadable?: string
  ): Promise<T> {
    try {
      const answer = await this.parsed(request, shape, unreadable);
      this.sessionHeld.set(true);
      return answer;
    } catch (error) {
      if (isNotAllowed(error)) this.sessionHeld.set(true);
      if (isNotSignedIn(error)) {
        this.sessionHeld.set(false);
        this.callerTold.set(null);
        await this.router.navigateByUrl('/sign-in', {skipLocationChange: true});
      }
      throw error;
    }
  }

  private async parsed<T>(
    request: Observable<unknown>,
    shape: z.ZodType<T>,
    unreadable?: string
  ): Promise<T> {
    let answer: unknown;
    try {
      answer = await firstValueFrom(request);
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

const projectAddress = (project: string): string =>
  `/api/projects/${encodeURIComponent(project)}`;

const repositoriesAddress = (project: string): string =>
  `${projectAddress(project)}/repositories`;

const peopleAddress = (project: string): string =>
  `${projectAddress(project)}/people`;
