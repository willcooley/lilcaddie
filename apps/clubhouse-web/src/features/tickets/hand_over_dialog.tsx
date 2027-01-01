import {
  Button,
  CommandLine,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@lilcaddie/ui';
import {useRef, useState, type ReactElement} from 'react';

import {Identifier} from '../../components/page_parts.js';

import {commandToStartOn} from './ticket_standing.js';

const COPIED = 'The command was copied.';
const NOT_COPIED =
  'The command could not be copied. Select it and copy it yourself.';

function HandOver({ticket}: {readonly ticket: string}): ReactElement {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <>
      <DialogTitle>
        Hand <Identifier>{ticket}</Identifier> to an agent
      </DialogTitle>
      <DialogDescription>
        An agent works in a checkout of one of the project’s repositories, and
        lilcaddie starts its run there. Run this in that checkout:
      </DialogDescription>
      <div className="flex min-w-0">
        <CommandLine
          text={commandToStartOn(ticket)}
          onCopied={copied => {
            setSaid(copied ? COPIED : NOT_COPIED);
          }}
        />
      </div>
      <p role="status" className="text-sm empty:sr-only">
        {said}
      </p>
      <p className="text-sm">
        lilcaddie reads this ticket’s title and description there, and the agent
        is given them. Where the checkout is not linked to this server, or its
        lilcaddie is 0.1.13 or older, add{' '}
        <Identifier>--goal &quot;&lt;what to build&gt;&quot;</Identifier> to the
        command, with the goal in your own words.
      </p>
      <p className="text-sm text-muted-foreground">
        The run names this ticket, so once its first record is received the
        ticket moves to Agent working and the run is listed on it. For a small
        change, start the loop “quick” in place of “feature”.
      </p>
      <div className="flex justify-end">
        <DialogClose render={<Button variant="outline" size="lg" />}>
          Close
        </DialogClose>
      </div>
    </>
  );
}

/**
 * Says how an agent is put to work on a ticket. Clubhouse starts no run: it receives the records of runs started in
 * a checkout, so the dialog gives the command to run there, which names the ticket. Shown while `ticket` is a key.
 */
export function HandOverDialog({
  ticket,
  onClose,
}: {
  readonly ticket: string | null;
  readonly onClose: () => void;
}): ReactElement {
  // The ticket stays in the dialog while it fades out.
  const [latest, setLatest] = useState(ticket);
  const box = useRef<HTMLDivElement>(null);
  if (ticket !== null && ticket !== latest) setLatest(ticket);
  return (
    <Dialog
      open={ticket !== null}
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        ref={box}
        className="sm:max-w-3xl"
        // The first button is the one that copies the command, which is what the dialog is opened for.
        initialFocus={() => box.current?.querySelector('button') ?? true}
      >
        {latest !== null && <HandOver ticket={latest} />}
      </DialogContent>
    </Dialog>
  );
}
