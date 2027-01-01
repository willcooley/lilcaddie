import {expect, vi} from 'vitest';

const NO_CONTENT = 204;

/** The status a stand-in answer has. */
export interface AnswerStatus {
  readonly status: number;
  readonly statusText: string;
}

/** A request the page made, which waits until the test answers it. */
export class Asking {
  /** Whether the page has given up on it, or the test has answered it. */
  over = false;
  private settle: ((answer: Response) => void) | null = null;
  private fail: ((error: unknown) => void) | null = null;
  readonly answer: Promise<Response>;

  constructor(
    readonly method: string,
    /** The address with its query, as the page asked for it. */
    readonly url: string,
    /** What was sent as JSON, or null where nothing was. */
    readonly body: unknown,
    readonly headers: Headers
  ) {
    this.answer = new Promise((resolve, reject) => {
      this.settle = resolve;
      this.fail = reject;
    });
  }

  /** Answers with `body` as JSON, or with an empty body where it is null. Follow it with `settled()` to see it shown. */
  flush(
    body: object | null,
    {status, statusText}: AnswerStatus = {status: 200, statusText: 'OK'}
  ): void {
    if (this.over) throw new Error(`${this.url} was answered already.`);
    this.over = true;
    this.settle?.(
      new Response(
        status === NO_CONTENT || body === null ? null : JSON.stringify(body),
        {
          status,
          statusText,
          // A server says with each answer what time it is.
          headers: {date: vi.getMockedSystemTime()?.toUTCString() ?? ''},
        }
      )
    );
  }

  /** Has the request fail as it does where no server answers. */
  error(): void {
    this.failWith(new TypeError('Failed to fetch'));
  }

  /** Gives the request up, as a browser does, once `signal` says so. */
  giveUpOn(signal: AbortSignal): void {
    signal.addEventListener('abort', () => {
      if (!this.over) this.failWith(signal.reason);
    });
  }

  private failWith(error: unknown): void {
    this.over = true;
    this.fail?.(error);
  }
}

export interface Wanted {
  readonly method?: string;
  readonly url: string;
}

const asWanted = (wanted: Wanted | string): Wanted =>
  typeof wanted === 'string' ? {url: wanted} : wanted;

function parsed(body: BodyInit | null | undefined): unknown {
  if (typeof body !== 'string') return null;
  const held: unknown = JSON.parse(body);
  return held;
}

/** Stands in for the server: it holds each request of the page until the test answers it. */
export class StandInServer {
  private waiting: Asking[] = [];

  /**
   * Takes the place of `fetch`. What `answersAtOnce` gives something for is answered with it as soon as it is asked;
   * every other request waits for the test.
   */
  constructor(
    private readonly answersAtOnce: (asked: Asking) => object | null
  ) {
    vi.stubGlobal('fetch', this.fetch);
  }

  private readonly fetch = async (
    address: string,
    init: RequestInit = {}
  ): Promise<Response> => {
    const asked = new Asking(
      init.method ?? 'GET',
      address,
      parsed(init.body),
      new Headers(init.headers)
    );
    if (init.signal instanceof AbortSignal) asked.giveUpOn(init.signal);
    const atOnce = this.answersAtOnce(asked);
    if (atOnce === null) this.waiting.push(asked);
    else asked.flush(atOnce);
    return asked.answer;
  };

  /** Takes out every request that waits and fits. */
  match(wanted: Wanted | string): Asking[] {
    const {method, url} = asWanted(wanted);
    const fits = this.waiting.filter(
      asked =>
        !asked.over &&
        asked.url === url &&
        (method === undefined || asked.method === method)
    );
    this.waiting = this.waiting.filter(asked => !fits.includes(asked));
    return fits;
  }

  /** Takes out the one request that waits and fits; fails where there is none, or more than one. */
  expectOne(wanted: Wanted | string): Asking {
    const {method = '', url} = asWanted(wanted);
    const waits = this.requests();
    const [only, ...others] = this.match(wanted);
    if (only === undefined || others.length > 0) {
      throw new Error(
        `Expected one request ${method} ${url}. These waited: ${waits.join(', ') || 'none'}.`
      );
    }
    return only;
  }

  expectNone(wanted: Wanted | string): void {
    const {method = '', url} = asWanted(wanted);
    expect(this.match(wanted), `requests ${method} ${url}`).toHaveLength(0);
  }

  /** What waits for an answer and was not given up on, each as its method and address. */
  requests(): string[] {
    return this.waiting
      .filter(asked => !asked.over)
      .map(({method, url}) => `${method} ${url}`);
  }

  /** Fails where a request still waits for an answer. */
  verify(): void {
    expect(this.requests()).toEqual([]);
  }
}
