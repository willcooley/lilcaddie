import {useEffect, useRef, useState, type ReactElement} from 'react';

import {areaPageOf, BOARD, REPOSITORIES} from './addresses.js';
import {useClubhouse} from './clubhouse.js';
import {focusOn, pageHeading} from './heading_focus.js';
import {Loading, PageFrame} from './page_parts.js';
import {RepositoriesPage} from './repositories_page.js';

/**
 * Sends whoever is signed in to the page of their role: the reader key to Repositories, anyone else to the Board.
 * Where nobody is signed in, or the server does not say who is, the home address shows the Repositories page, which
 * asks for a session itself and shows the sign-in page or the server's problem in its place.
 */
export function HomePage(): ReactElement {
  const {api, router} = useClubhouse();
  const [nobodyNamed, setNobodyNamed] = useState(false);
  const headingHeldFocus = useRef(false);
  useEffect(() => {
    let here = true;
    const send = async (): Promise<void> => {
      let caller = null;
      try {
        ({caller} = await api.session());
      } catch {
        // The frame asks again who is signed in and says less until it is told; this page needs only somewhere to go.
      }
      if (!here) return;
      if (caller === null) {
        const heading = pageHeading();
        headingHeldFocus.current =
          heading !== null && heading === document.activeElement;
        setNobodyNamed(true);
        return;
      }
      const home = caller.role === 'reader' ? REPOSITORIES : BOARD;
      router.go(areaPageOf(home), {replace: true});
    };
    void send();
    return () => {
      here = false;
    };
  }, [api, router]);
  useEffect(() => {
    // The heading that held the focus went with the page that said Clubhouse was opening.
    if (nobodyNamed && headingHeldFocus.current) {
      focusOn(pageHeading(), {preventScroll: true});
    }
  }, [nobodyNamed]);
  if (nobodyNamed) return <RepositoriesPage />;
  return (
    <PageFrame title="Opening Clubhouse">
      <Loading text="Finding your start page…" />
    </PageFrame>
  );
}
