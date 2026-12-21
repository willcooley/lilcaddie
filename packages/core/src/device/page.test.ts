import * as vm from 'node:vm';
import {describe, expect, it} from 'vitest';

import {DEVICE_SCRIPT} from './page.js';

/** What the page puts in front of the person, in the order it does so. */
const BUTTON_SHOWN = '[the approve button is shown]';

/**
 * A stand-in for the browser the device page runs in: only the outside it
 * needs, a document, `fetch` and the passkey API. Every piece of text the page
 * puts on screen is written to `shown`, and so is the moment it shows its
 * button.
 */
class Element {
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  readonly classList = {
    add: (): void => undefined,
    remove: (): void => undefined,
  };
  disabled = false;
  /** The elements attached to this one with `appendChild`, in order. */
  readonly children: Element[] = [];
  private text = '';
  private isHidden = true;

  constructor(
    private readonly shown: string[],
    readonly id: string | null
  ) {}

  get textContent(): string {
    return this.text;
  }
  set textContent(value: string) {
    this.text = value;
    this.shown.push(this.text);
  }
  get innerText(): string {
    return this.text;
  }
  set innerText(value: string) {
    this.textContent = value;
  }
  get innerHTML(): string {
    return this.text;
  }
  set innerHTML(value: string) {
    this.textContent = value;
  }
  get hidden(): boolean {
    return this.isHidden;
  }
  set hidden(value: boolean) {
    this.isHidden = value;
    if (this.id === 'act' && !value) this.shown.push(BUTTON_SHOWN);
  }
  appendChild<T>(child: T): T {
    if (child instanceof Element) this.children.push(child);
    return child;
  }
  append(...children: unknown[]): void {
    for (const child of children) {
      if (typeof child === 'string') this.shown.push(child);
    }
  }
  prepend(...children: unknown[]): void {
    this.append(...children);
  }
  replaceChildren(...children: unknown[]): void {
    this.append(...children);
  }
  insertBefore<T>(child: T): T {
    return child;
  }
  before(...children: unknown[]): void {
    this.append(...children);
  }
  after(...children: unknown[]): void {
    this.append(...children);
  }
  setAttribute(): void {
    return undefined;
  }
  removeAttribute(): void {
    return undefined;
  }
  addEventListener(): void {
    return undefined;
  }
}

/** The page after its script ran: what it showed, in order, and its elements by id. */
interface OpenedPage {
  readonly shown: readonly string[];
  readonly byId: ReadonlyMap<string, Element>;
}

/** Runs the device page's script on a task as `/api/task` sends it; gives what it showed, in order. */
async function showPage(task: unknown): Promise<string[]> {
  const {shown} = await openPage(task);
  return [...shown];
}

/** Runs the device page's script on a task as `/api/task` sends it; gives what it showed and its elements by id. */
async function openPage(task: unknown): Promise<OpenedPage> {
  const shown: string[] = [];
  const byId = new Map<string, Element>();
  const document = {
    body: new Element(shown, 'body'),
    getElementById: (id: string): Element => {
      const found = byId.get(id) ?? new Element(shown, id);
      byId.set(id, found);
      return found;
    },
    querySelector: (): Element => new Element(shown, null),
    createElement: (): Element => new Element(shown, null),
    createTextNode: (text: string): Element => {
      shown.push(text);
      return new Element(shown, null);
    },
  };
  const credentials = {
    get: (): Promise<never> => new Promise<never>(() => undefined),
    create: (): Promise<never> => new Promise<never>(() => undefined),
  };
  vm.runInNewContext(DEVICE_SCRIPT, {
    document,
    window: {PublicKeyCredential: {}},
    navigator: {credentials},
    fetch: (): Promise<unknown> =>
      Promise.resolve({ok: true, json: () => Promise.resolve(task)}),
    btoa,
    atob,
    crypto: globalThis.crypto,
  });
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }
  return {shown, byId};
}

/** A run that waits for approval, as `/api/task` sends it, without its residue. */
const waiting = {
  kind: 'approve',
  challenge: 'Y2hhbGxlbmdl',
  rpId: 'localhost',
  credentialId: 'Y3JlZGVudGlhbA',
  summary: {
    device: 'phone',
    project: 'shop',
    run: 'r_aaaaaaaaaaaa',
    loop: 'ship',
    phase: 'ship',
    goal: null,
    note: null,
  },
} as const;

describe('the device approval page', () => {
  it('lists the run’s residue before it offers to approve with the passkey', async () => {
    // Arrange
    const task = {
      kind: 'approve',
      challenge: 'Y2hhbGxlbmdl',
      rpId: 'localhost',
      credentialId: 'Y3JlZGVudGlhbA',
      summary: {
        device: 'phone',
        project: 'shop',
        run: 'r_aaaaaaaaaaaa',
        loop: 'checked',
        phase: 'check',
        goal: 'Ship it',
        note: null,
      },
      residue: {
        entries: [
          'What this run rested on (1):',
          `- gate: "tested" passed, basis: reported (the agent's word)`,
        ],
        readable: true,
      },
    };

    // Act
    const shown = await showPage(task);

    // Assert
    const button = shown.indexOf(BUTTON_SHOWN);
    const header = shown.findIndex(text =>
      text.includes('What this run rested on (1):')
    );
    const gate = shown.findIndex(text =>
      text.includes(
        `- gate: "tested" passed, basis: reported (the agent's word)`
      )
    );
    expect(button).toBeGreaterThan(-1);
    expect(header).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(-1);
    expect(header).toBeLessThan(button);
    expect(gate).toBeLessThan(button);
  });

  it('lists the one line saying the run rested on nothing before it offers to approve, where the residue is empty', async () => {
    // Arrange
    const task = {
      kind: 'approve',
      challenge: 'Y2hhbGxlbmdl',
      rpId: 'localhost',
      credentialId: 'Y3JlZGVudGlhbA',
      summary: {
        device: 'phone',
        project: 'shop',
        run: 'r_aaaaaaaaaaaa',
        loop: 'ship',
        phase: 'ship',
        goal: null,
        note: null,
      },
      residue: {
        entries: [
          'The run rested on no exceptions, and on no reported or exit-code-only passes.',
        ],
        readable: true,
      },
    };

    // Act
    const shown = await showPage(task);

    // Assert
    const button = shown.indexOf(BUTTON_SHOWN);
    const none = shown.findIndex(text =>
      text.includes(
        'The run rested on no exceptions, and on no reported or exit-code-only passes.'
      )
    );
    expect(button).toBeGreaterThan(-1);
    expect(none).toBeGreaterThan(-1);
    expect(none).toBeLessThan(button);
  });

  it('lists why the run’s residue could not be read, says so, and does not offer to approve, where it is not readable', async () => {
    // Arrange
    const why =
      "The run's residue could not be read: The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.";
    const task = {
      ...waiting,
      residue: {entries: [why], readable: false},
    };

    // Act
    const shown = await showPage(task);

    // Assert
    expect(shown).toContain(why);
    expect(shown).toContain(
      'What the run rested on could not be read, so this page does not offer to approve it.'
    );
    expect(shown).not.toContain(BUTTON_SHOWN);
  });

  it('says the residue could not be read, and does not offer to approve, where the residue does not say whether it could be read', async () => {
    // Arrange
    const task = {
      ...waiting,
      residue: {
        entries: [
          'The run rested on no exceptions, and on no reported or exit-code-only passes.',
        ],
      },
    };

    // Act
    const shown = await showPage(task);

    // Assert
    expect(shown).toContain(
      'What the run rested on could not be read, so this page does not offer to approve it.'
    );
    expect(shown).not.toContain(BUTTON_SHOWN);
  });

  it('says it was not sent what the run rested on, and does not offer to approve, where the residue is missing', async () => {
    // Arrange
    const task = {...waiting};

    // Act
    const shown = await showPage(task);

    // Assert
    expect(shown).toContain(
      'This page was not sent what the run rested on, so it does not offer to approve it.'
    );
    expect(shown).not.toContain(BUTTON_SHOWN);
  });

  it('shows the residue’s section, holding one line per entry in order, where the residue could be read', async () => {
    // Arrange
    const entries = [
      'What this run rested on (1):',
      `- gate: "tested" passed, basis: reported (the agent's word)`,
    ];
    const task = {...waiting, residue: {entries, readable: true}};

    // Act
    const {byId} = await openPage(task);

    // Assert
    const residue = byId.get('residue');
    expect(residue?.hidden).toBe(false);
    expect(residue?.children.map(line => line.textContent)).toEqual([
      'What this run rested on (1):',
      `- gate: "tested" passed, basis: reported (the agent's word)`,
    ]);
    expect(byId.get('act')?.hidden).toBe(false);
  });

  it('shows the residue’s section, holding the lines that say why, where the residue could not be read', async () => {
    // Arrange
    const entries = [
      "The run's residue could not be read: The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.",
      'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.',
    ];
    const task = {...waiting, residue: {entries, readable: false}};

    // Act
    const {byId} = await openPage(task);

    // Assert
    const residue = byId.get('residue');
    expect(residue?.hidden).toBe(false);
    expect(residue?.children.map(line => line.textContent)).toEqual([
      "The run's residue could not be read: The record of a break-glass made by event #1 cannot be read, so the residue of its run cannot be given whole.",
      'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.',
    ]);
    expect(byId.get('act')?.hidden).toBe(true);
  });

  it('offers to make a passkey, with no residue line and no refusal, on an enrolment, which carries no residue', async () => {
    // Arrange
    const task = {
      kind: 'enroll',
      challenge: 'Y2hhbGxlbmdl',
      rpId: 'localhost',
      summary: {
        device: 'phone',
        project: 'shop',
        run: null,
        loop: null,
        phase: null,
        goal: null,
        note: null,
      },
    };

    // Act
    const {shown, byId} = await openPage(task);

    // Assert
    expect(shown).toEqual([
      'Make this device an approver',
      'Device',
      'phone',
      'Repository',
      'shop',
      'This makes a passkey on this device. Nothing is enrolled until you confirm it at the terminal.',
      'Make a passkey on this device',
      BUTTON_SHOWN,
    ]);
    expect(byId.get('residue')?.hidden).toBe(true);
    expect(byId.get('residue')?.children).toEqual([]);
    expect(byId.get('act')?.hidden).toBe(false);
  });
});
