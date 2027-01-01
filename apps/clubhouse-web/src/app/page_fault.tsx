import {Button} from '@lilcaddie/ui';
import {Component, type ReactNode} from 'react';

import {PageFrame, Problem} from '../components/page_parts.js';

interface Props {
  /** The page, which is taken away where drawing it fails. */
  readonly children: ReactNode;
}

interface State {
  readonly failed: boolean;
}

/**
 * Says that a page could not be shown where drawing it fails, which would
 * otherwise leave the document empty. React writes the error to the console.
 * A class, since React offers this to nothing else.
 */
export class PageFault extends Component<Props, State> {
  override readonly state: State = {failed: false};

  static getDerivedStateFromError(): State {
    return {failed: true};
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <PageFrame title="This page could not be shown">
        <Problem>
          Something went wrong in Clubhouse itself. Load the page again, or go
          to another one. If it goes on, tell whoever runs this server.
        </Problem>
        <div>
          <Button
            variant="outline"
            onClick={() => {
              window.location.reload();
            }}
          >
            Load the page again
          </Button>
        </div>
      </PageFrame>
    );
  }
}
