const SCHEMES = ['light', 'dark'] as const;
export type Scheme = (typeof SCHEMES)[number];

/** The dashboard keeps its choice under the same key, so on one address the two pages share it. */
const KEPT_UNDER = 'lilcaddie.theme';
const SYSTEM_PREFERS_DARK = '(prefers-color-scheme: dark)';

/** The colour scheme of the page: the one chosen in this browser, or the system's where none was. */
export class ColourScheme {
  private readonly preference = window.matchMedia(SYSTEM_PREFERS_DARK);
  private chosen = kept();
  private readonly watching = new Set<() => void>();

  constructor() {
    this.apply();
  }

  readonly shown = (): Scheme =>
    this.chosen ?? (this.preference.matches ? 'dark' : 'light');

  /** Calls `watcher` whenever another scheme is shown, until what it gives back is called. */
  readonly watch = (watcher: () => void): (() => void) => {
    const follow = (): void => {
      this.apply();
      watcher();
    };
    this.watching.add(follow);
    this.preference.addEventListener('change', follow);
    return () => {
      this.watching.delete(follow);
      this.preference.removeEventListener('change', follow);
    };
  };

  /** Chooses the scheme not shown, and keeps that choice where the browser allows it. */
  toggle(): void {
    this.chosen = this.shown() === 'dark' ? 'light' : 'dark';
    keep(this.chosen);
    this.apply();
    for (const follow of this.watching) follow();
  }

  /** The kit's dark classes ask for the scheme on the document, so it is there whichever way it was come by. */
  private apply(): void {
    document.documentElement.dataset['theme'] = this.shown();
  }
}

function kept(): Scheme | null {
  let stored: string | null;
  try {
    stored = window.localStorage.getItem(KEPT_UNDER);
  } catch {
    // A browser that refuses storage has kept no choice, so the system's preference is shown.
    return null;
  }
  return SCHEMES.find(scheme => scheme === stored) ?? null;
}

function keep(scheme: Scheme): void {
  try {
    window.localStorage.setItem(KEPT_UNDER, scheme);
  } catch {
    // A browser that refuses storage still shows the choice, until the page is closed.
  }
}
