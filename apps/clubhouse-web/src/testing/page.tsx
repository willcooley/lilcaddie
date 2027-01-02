import {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach} from 'vitest';

import {App} from '../app/app.js';

import {type Asking, StandInServer} from './server.js';
import {inAnotherTurn} from './turns.js';

/** More turns than the kit takes frames, each a turn of its own here, to take a closed dialog away and give the focus back. */
const TURNS = 10;

/** Lets everything the page does by itself after an answer, a press or typing happen, and be drawn. */
export async function settled(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < TURNS; turn++) {
      await new Promise<void>(resolve => {
        inAnotherTurn(resolve);
      });
    }
  });
}

/** Runs what the reader or the server does, then lets the page follow it. */
export async function done(what: () => void): Promise<void> {
  act(what);
  await settled();
}

/** The whole page in a document of its own, with a server the test answers. */
export interface OpenPage {
  readonly server: StandInServer;
  /** The element the page is drawn in; dialogs and menus are drawn beside it, in the document's body. */
  readonly root: HTMLElement;
  /** Each address a document was loaded for. */
  readonly loaded: readonly string[];
  /** Has every later `GET /api/session` answered with this; null leaves it to the test. */
  readonly says: (session: object | null) => void;
  /** Goes to another address, as following a link does. */
  readonly go: (address: string) => Promise<void>;
  /** Answers the one request that fits, and lets the page show it. */
  readonly answer: (
    wanted: Parameters<StandInServer['expectOne']>[0],
    ...answer: Parameters<Asking['flush']>
  ) => Promise<void>;
}

/** What {@link openPage} is told of who is signed in: what `GET /api/session` is answered with; null leaves it to the test. */
export interface Opening {
  readonly session: object | null;
  /** What the server holds of a run's documents: nothing, unless a test says; null leaves each asking to the test. */
  readonly documents?: object | null;
}

/** What the server says of the documents of a run whose checkout sent none. */
const NO_DOCUMENTS = {receivedAt: null, documents: [], leftOut: []};

const DOCUMENTS_OF_A_RUN = /^\/api\/checkouts\/[^/]+\/runs\/[^/]+\/documents$/;

let open: {root: Root; element: HTMLElement} | null = null;

/** Takes the page away, as closing the tab does. */
export function closePage(): void {
  if (open === null) return;
  const {root, element} = open;
  open = null;
  act(() => {
    root.unmount();
  });
  element.remove();
  document.body.replaceChildren();
}

afterEach(closePage);

/** Opens the page at an address, and lets it settle with its own first requests waiting. */
export async function openPage(
  address: string,
  {session, documents = NO_DOCUMENTS}: Opening
): Promise<OpenPage> {
  closePage();
  window.history.replaceState(null, '', address);
  let said = session;
  const server = new StandInServer(({method, url}) => {
    if (method !== 'GET') return null;
    if (url === '/api/session') return said;
    return DOCUMENTS_OF_A_RUN.test(url) ? documents : null;
  });
  const loaded: string[] = [];
  const element = document.createElement('div');
  document.body.append(element);
  const root = createRoot(element);
  open = {root, element};
  act(() => {
    root.render(
      <App
        loadAnew={() => {
          loaded.push('/');
        }}
      />
    );
  });
  await settled();
  return {
    server,
    root: element,
    loaded,
    says: next => {
      said = next;
    },
    go: async to => {
      await done(() => {
        const link = document.createElement('a');
        link.href = to;
        document.body.append(link);
        link.click();
        link.remove();
      });
    },
    answer: async (wanted, ...answer) => {
      await done(() => {
        server.expectOne(wanted).flush(...answer);
      });
    },
  };
}
