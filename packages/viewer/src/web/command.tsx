/**
 * The viewer's one way of acting: a command to run in a terminal.
 *
 * The viewer is read-only by design. Approving, rejecting, starting and
 * ending are done from the command line, by a person. So wherever a page
 * says "do this", it shows the command the same way: as a terminal line with
 * a button that copies it.
 */
import {useState, type ReactElement} from 'react';

/** A command to run in a terminal, with a button that copies it. */
export function Command({text}: {readonly text: string}): ReactElement {
  const [copied, setCopied] = useState(false);
  return (
    <span className="command" title="Copy this, then run it in a terminal">
      <span className="command-prompt" aria-hidden="true">
        $
      </span>
      <code>{text}</code>
      <button
        type="button"
        className="copy"
        onClick={() => {
          // Where the clipboard is not allowed, the command is still on
          // screen to select by hand.
          void navigator.clipboard
            .writeText(text)
            .then(() => {
              setCopied(true);
            })
            .catch(() => {
              setCopied(false);
            });
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}
