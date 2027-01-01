import {
  type ClubhouseApi,
  isNotToBeAskedAgain,
  isToldToWait,
} from '../api/clubhouse_api.js';

/** How often in a row, at most, the server is asked again who is signed in after it failed to say. */
const ASKED_AGAIN_AT_MOST = 3;
/** How long the first of those waits; each one after it waits twice as long. */
const ASKED_AGAIN_AFTER_MS = 250;
/** How long after the server said to wait, with status 429, a page shown starts no new round of asking. */
const TOLD_TO_WAIT_MS = 60_000;

/**
 * Asks who is signed in once the first page is shown, unless the server has said already, and again whenever a
 * session is lost, or gained while the server has named nobody, and on each page shown while a session is held and
 * the server has named nobody. A failure stays unshown: the server is asked again a few times, unless its answer
 * leaves no use in that, and the frame says less until it answers. Once the last asking ended in such an answer, a
 * page shown starts no asking either: for good after an answer in another shape, and after a 429 until a minute has
 * passed since it was answered.
 */
export class WhoIsSignedIn {
  private asked = 0;
  private waitsForAnswer = false;
  private failure: unknown = undefined;
  private askedAgain = 0;
  private sessionWasHeld = false;
  private nextAsking: ReturnType<typeof setTimeout> | undefined = undefined;
  /** Runs out a minute after the server last said to wait; none while no such minute runs. */
  private toldToWait: ReturnType<typeof setTimeout> | undefined = undefined;

  constructor(private readonly api: ClubhouseApi) {}

  /** Follows whether a session is held, until what it gives back is called. */
  readonly follow = (): (() => void) => {
    const unwatch = this.api.watch(() => {
      const {signedIn, caller} = this.api.stands();
      if (signedIn === this.sessionWasHeld) return;
      this.sessionWasHeld = signedIn;
      // Where the server has already named who is signed in, a session gained tells the frame nothing new.
      if (signedIn && caller !== null) return;
      this.startAsking();
    });
    return () => {
      unwatch();
      clearTimeout(this.nextAsking);
      clearTimeout(this.toldToWait);
    };
  };

  readonly pageShown = (): void => {
    const {signedIn, caller, way} = this.api.stands();
    const firstAsking = this.asked === 0 && way === null;
    const nobodyNamed =
      signedIn &&
      caller === null &&
      !this.waitsForAnswer &&
      this.mayStartAsking();
    if (firstAsking || nobodyNamed) this.startAsking();
  };

  private mayStartAsking(): boolean {
    if (!isNotToBeAskedAgain(this.failure)) return true;
    return isToldToWait(this.failure) && this.toldToWait === undefined;
  }

  /** Starts a round of asking, which may ask again as often as the first round. */
  private startAsking(): void {
    this.askedAgain = 0;
    void this.ask();
  }

  private async ask(): Promise<void> {
    clearTimeout(this.nextAsking);
    const own = ++this.asked;
    this.waitsForAnswer = true;
    let failure: unknown = undefined;
    try {
      await this.api.session();
    } catch (error) {
      failure = error;
      if (isToldToWait(error)) this.waitAsTold();
    }
    if (own !== this.asked) return;
    this.waitsForAnswer = false;
    this.failure = failure;
    if (failure !== undefined && !isNotToBeAskedAgain(failure)) this.askLater();
  }

  private askLater(): void {
    if (this.askedAgain >= ASKED_AGAIN_AT_MOST) return;
    this.nextAsking = setTimeout(
      () => {
        this.askedAgain++;
        void this.ask();
      },
      ASKED_AGAIN_AFTER_MS * 2 ** this.askedAgain
    );
  }

  /** Starts the minute in which a page shown starts no round of asking, anew where one runs. */
  private waitAsTold(): void {
    clearTimeout(this.toldToWait);
    this.toldToWait = setTimeout(() => {
      this.toldToWait = undefined;
    }, TOLD_TO_WAIT_MS);
  }
}
