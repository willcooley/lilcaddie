/** A command to run in a terminal, with a button that copies it. */
import {CheckIcon, CopyIcon} from 'lucide-react';
import {useEffect, useRef, useState, type ReactElement} from 'react';

import {cx} from './cx.js';

export interface CommandLineProps {
  readonly text: string;
  readonly className?: string | undefined;
  /** Told whether the command was copied, each time the button is pressed; whoever is told says so to a screen reader. */
  readonly onCopied?: (copied: boolean) => void;
}

/** What the button says for a moment after it was pressed. */
const SAID = {copied: 'Copied', refused: 'Not copied'} as const;

const TOLD = {
  copied: 'The command was copied.',
  refused: 'The command could not be copied. It is selected: copy it yourself.',
} as const;

/** Puts a text on the clipboard; a browser gives a page it does not hold for secure none to put it on. */
async function isCopied(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CommandLine({
  text,
  className,
  onCopied,
}: CommandLineProps): ReactElement {
  const [said, setSaid] = useState<keyof typeof SAID | null>(null);
  const command = useRef<HTMLElement>(null);
  useEffect(() => {
    if (said === null) return;
    const reset = window.setTimeout(() => {
      setSaid(null);
    }, 1500);
    return () => {
      window.clearTimeout(reset);
    };
  }, [said]);
  const copy = async (): Promise<void> => {
    const copied = await isCopied(text);
    setSaid(copied ? 'copied' : 'refused');
    if (!copied && command.current !== null) {
      window.getSelection()?.selectAllChildren(command.current);
    }
    onCopied?.(copied);
  };
  return (
    <span
      className={cx(
        'inline-flex max-w-full min-w-0 items-center gap-2 rounded-lg bg-[var(--board)] py-1 pr-1 pl-3 align-middle text-[var(--board-ink)] ring-1 ring-black/10 ring-inset',
        className
      )}
      title="Copy this, then run it in a terminal"
    >
      <span aria-hidden className="font-mono text-sm text-[var(--board-soft)]">
        $
      </span>
      <code
        ref={command}
        tabIndex={0}
        className="min-w-0 overflow-x-auto font-mono text-sm whitespace-nowrap"
      >
        {text}
      </code>
      <button
        type="button"
        onClick={() => {
          void copy();
        }}
        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs font-semibold text-on-accent transition duration-100 hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {said === 'copied' ? (
          <CheckIcon className="size-3.5" aria-hidden />
        ) : (
          <CopyIcon className="size-3.5" aria-hidden />
        )}
        {said === null ? 'Copy' : SAID[said]}
      </button>
      {onCopied === undefined && (
        <span role="status" className="sr-only">
          {said !== null && TOLD[said]}
        </span>
      )}
    </span>
  );
}
