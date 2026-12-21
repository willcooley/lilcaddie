import {DOCUMENT} from '@angular/common';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
  type Signal,
} from '@angular/core';

const SCHEMES = ['light', 'dark'] as const;
type Scheme = (typeof SCHEMES)[number];

/** The viewer keeps its choice under the same key, so on one address the two pages share it. */
const KEPT_UNDER = 'lilcaddie.theme';
const SYSTEM_PREFERS_DARK = '(prefers-color-scheme: dark)';

/** The colour scheme of the page: the one chosen in this browser, or the system's where none was. */
@Injectable({providedIn: 'root'})
export class ColourScheme {
  private readonly document = inject(DOCUMENT);
  private readonly window = windowOf(this.document);
  private readonly preference = this.window.matchMedia(SYSTEM_PREFERS_DARK);
  private readonly systemDark = signal(this.preference.matches);
  private readonly chosen = signal(this.kept());

  readonly shown: Signal<Scheme> = computed(
    () => this.chosen() ?? (this.systemDark() ? 'dark' : 'light')
  );

  constructor() {
    const chosen = this.chosen();
    if (chosen !== null) this.apply(chosen);

    const follow = (): void => {
      this.systemDark.set(this.preference.matches);
    };
    this.preference.addEventListener('change', follow);
    inject(DestroyRef).onDestroy(() => {
      this.preference.removeEventListener('change', follow);
    });
  }

  /** Chooses the scheme not shown, and keeps that choice where the browser allows it. */
  toggle(): void {
    const other = this.shown() === 'dark' ? 'light' : 'dark';
    this.chosen.set(other);
    this.apply(other);
    this.keep(other);
  }

  private apply(scheme: Scheme): void {
    this.document.documentElement.dataset['theme'] = scheme;
  }

  private kept(): Scheme | null {
    let kept: string | null;
    try {
      kept = this.window.localStorage.getItem(KEPT_UNDER);
    } catch {
      // A browser that refuses storage has kept no choice, so the system's preference is shown.
      return null;
    }
    return SCHEMES.find(scheme => scheme === kept) ?? null;
  }

  private keep(scheme: Scheme): void {
    try {
      this.window.localStorage.setItem(KEPT_UNDER, scheme);
    } catch {
      // A browser that refuses storage still shows the choice, until the page is closed.
    }
  }
}

function windowOf(document: Document): Window {
  if (document.defaultView === null) {
    throw new Error(
      'The page is in no window, so its colour scheme cannot be known. Open it in a browser window.'
    );
  }
  return document.defaultView;
}
