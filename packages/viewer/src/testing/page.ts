type Listener = (event: PageEvent) => void;

interface Heard {
  readonly type: string;
  readonly listener: Listener;
  readonly capture: boolean;
}

/** A finger on a touch screen, as a browser tells of it. */
export interface Finger {
  readonly identifier: number;
  readonly clientX: number;
  readonly clientY: number;
}

/** Something a person does on the page, as a browser tells of it. */
export class PageEvent {
  readonly bubbles = true;
  readonly cancelable = true;
  readonly button = 0;
  readonly timeStamp = 0;
  currentTarget: PageNode | null = null;
  defaultPrevented = false;
  stopped = false;

  constructor(
    readonly type: string,
    readonly target: PageNode,
    readonly touches: readonly Finger[] = []
  ) {}

  get changedTouches(): readonly Finger[] {
    return this.touches;
  }

  preventDefault(): void {
    this.defaultPrevented = true;
  }

  stopPropagation(): void {
    this.stopped = true;
  }

  stopImmediatePropagation(): void {
    this.stopped = true;
  }
}

/** The size, in pixels, of an element whose style does not say it. */
export interface PageFrame {
  readonly width: number;
  readonly height: number;
}

/** The style of an element, as far as the diagram sets and these tests read it. */
interface PageStyle {
  readonly setProperty: () => void;
  readonly width?: string;
  readonly height?: string;
  readonly transform?: string;
}

/**
 * As much of an element of a browser's page as React and the library of the
 * diagram need to draw one, and to hear what a person does with it. As in a
 * browser, a removed element that held the focus leaves it to the page itself.
 */
export class PageNode {
  readonly style: PageStyle = {setProperty: () => undefined};
  readonly attributes = new Map<string, string>();
  parentNode: PageNode | null = null;
  nodeValue: string | null = null;
  readonly clientLeft = 0;
  readonly clientTop = 0;
  private children: readonly PageNode[] = [];
  private text = '';
  private heard: readonly Heard[] = [];

  constructor(
    readonly nodeType: number,
    readonly nodeName: string,
    readonly ownerDocument: PageDocument,
    readonly namespaceURI = 'http://www.w3.org/1999/xhtml'
  ) {}

  get tagName(): string {
    return this.nodeName;
  }

  get textContent(): string {
    const inside = this.children.map(child => child.textContent).join('');
    return `${this.nodeValue ?? ''}${this.text}${inside}`;
  }

  set textContent(text: string) {
    this.text = text;
  }

  get offsetWidth(): number {
    return pixels(this.style.width) ?? this.ownerDocument.frame.width;
  }

  get offsetHeight(): number {
    return pixels(this.style.height) ?? this.ownerDocument.frame.height;
  }

  get clientWidth(): number {
    return this.offsetWidth;
  }

  get clientHeight(): number {
    return this.offsetHeight;
  }

  getBoundingClientRect(): object {
    return {
      left: 0,
      top: 0,
      width: this.offsetWidth,
      height: this.offsetHeight,
    };
  }

  setAttribute(name: string, value: string | boolean): void {
    // React gives some of them as they are, `true` among them; a browser keeps text.
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  addEventListener(type: string, listener: Listener, options?: unknown): void {
    this.heard = [...this.heard, {type, listener, capture: capturing(options)}];
  }

  removeEventListener(
    type: string,
    listener: Listener,
    options?: unknown
  ): void {
    const capture = capturing(options);
    this.heard = this.heard.filter(
      one =>
        one.type !== type ||
        one.listener !== listener ||
        one.capture !== capture
    );
  }

  /** Tells every element around `event`'s own of it on the way in, then on the way out, until one stops it. */
  dispatchEvent(event: PageEvent): void {
    const around: PageNode[] = [];
    for (
      let node: PageNode | null = event.target;
      node !== null;
      node = node.parentNode
    ) {
      around.push(node);
    }
    const inward = [...around].reverse().map(node => ({node, capture: true}));
    const outward = around.map(node => ({node, capture: false}));
    for (const {node, capture} of [...inward, ...outward]) {
      if (event.stopped) return;
      event.currentTarget = node;
      for (const one of node.heard) {
        if (one.type === event.type && one.capture === capture) {
          one.listener.call(node, event);
        }
      }
    }
  }

  appendChild(child: PageNode): PageNode {
    return this.insertBefore(child, null);
  }

  insertBefore(child: PageNode, before: PageNode | null): PageNode {
    const others = this.children.filter(other => other !== child);
    const at = before === null ? others.length : others.indexOf(before);
    this.children = [...others.slice(0, at), child, ...others.slice(at)];
    child.parentNode = this;
    return child;
  }

  removeChild(child: PageNode): PageNode {
    if (child.contains(this.ownerDocument.activeElement)) {
      this.ownerDocument.activeElement = this.ownerDocument.body;
    }
    this.children = this.children.filter(other => other !== child);
    child.parentNode = null;
    return child;
  }

  contains(other: PageNode | null): boolean {
    return (
      other === this || (other !== null && this.contains(other.parentNode))
    );
  }

  /** As in a browser, only what a person can use, or what says so with a `tabindex`, takes the focus. */
  private get takesFocus(): boolean {
    return (
      ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'].includes(this.nodeName) ||
      (this.nodeName === 'A' && this.hasAttribute('href')) ||
      this.hasAttribute('tabindex')
    );
  }

  focus(): void {
    if (!this.takesFocus || this.ownerDocument.activeElement === this) return;
    this.ownerDocument.activeElement = this;
    this.dispatchEvent(new PageEvent('focusin', this));
  }

  /** Nothing scrolls here: the page only remembers which element it was. */
  scrollIntoView(): void {
    this.ownerDocument.shown = this;
  }

  getRootNode(): PageDocument {
    return this.ownerDocument;
  }

  /** Whether it is what `selector` names, which is one class, or the focus as the keyboard shows it. */
  matches(selector: string): boolean {
    if (selector === ':focus-visible') {
      return (
        this.ownerDocument.byKeyboard &&
        this.ownerDocument.activeElement === this
      );
    }
    const classes = this.attributes.get('class') ?? '';
    return (
      selector.startsWith('.') && classes.split(' ').includes(selector.slice(1))
    );
  }

  closest(selector: string): PageNode | null {
    return this.matches(selector)
      ? this
      : (this.parentNode?.closest(selector) ?? null);
  }

  querySelectorAll(selector: string): readonly PageNode[] {
    return this.all(node => node.matches(selector));
  }

  querySelector(selector: string): PageNode | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  /** Every element in here that `is` one looked for, in the order of the page. */
  all(is: (node: PageNode) => boolean): readonly PageNode[] {
    return this.children.flatMap(child => [
      ...(is(child) ? [child] : []),
      ...child.all(is),
    ]);
  }
}

function pixels(size: string | undefined): number | undefined {
  return size?.endsWith('px') === true ? Number(size.slice(0, -2)) : undefined;
}

function capturing(options: unknown): boolean {
  return (
    options === true ||
    (typeof options === 'object' &&
      options !== null &&
      'capture' in options &&
      options.capture === true)
  );
}

/** The document of such a page, which knows where the focus is. */
export class PageDocument {
  readonly nodeType = 9;
  readonly documentElement = new PageNode(1, 'HTML', this);
  readonly body = this.documentElement.appendChild(
    new PageNode(1, 'BODY', this)
  );
  activeElement: PageNode | null = this.body;
  /** The element last asked to be brought into sight. */
  shown: PageNode | null = null;
  /** The space that elements without a size of their own have, which a test may change. */
  frame: PageFrame = {width: 1_040, height: 560};
  /** Whether the person moves with the keyboard, so that the focus is shown. */
  byKeyboard = false;

  get defaultView(): unknown {
    return window;
  }

  addEventListener(): void {
    // Nothing is told to the document itself here.
  }

  removeEventListener(): void {
    // As above.
  }

  createElement(name: string): PageNode {
    return new PageNode(1, name.toUpperCase(), this);
  }

  createElementNS(namespace: string, name: string): PageNode {
    return new PageNode(1, name, this, namespace);
  }

  createTextNode(text: string): PageNode {
    const node = new PageNode(3, '#text', this);
    node.nodeValue = text;
    return node;
  }

  querySelector(selector: string): PageNode | null {
    return this.documentElement.querySelector(selector);
  }
}
