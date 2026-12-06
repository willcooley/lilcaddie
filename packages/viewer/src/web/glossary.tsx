import {BookOpenIcon, XIcon} from 'lucide-react';
import type {ReactElement} from 'react';

import {GLOSSARY} from '../docs/index.js';
import {formatRoute} from './route.js';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/index.js';

export interface GlossaryProps {
  readonly onClose: () => void;
}

export function Glossary({onClose}: GlossaryProps): ReactElement {
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <header className="flex items-start gap-4 px-4 pt-5 pb-4 sm:px-6">
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/14 text-primary ring-8 ring-primary/8">
            <BookOpenIcon className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg">What the words mean</DialogTitle>
            <DialogDescription>
              The words this dashboard uses, in the order you meet them.
            </DialogDescription>
          </div>
          <DialogClose
            render={<Button variant="ghost" size="icon" aria-label="Close" />}
          >
            <XIcon aria-hidden />
          </DialogClose>
        </header>
        <dl
          tabIndex={0}
          className="grid gap-4 overflow-y-auto border-t border-border px-4 py-5 sm:px-6"
        >
          {GLOSSARY.map(([term, meaning]) => (
            <div key={term}>
              <dt className="text-sm font-semibold text-foreground">{term}</dt>
              <dd className="mt-0.5 text-sm text-muted-foreground">
                {meaning}
              </dd>
            </div>
          ))}
        </dl>
        <footer className="flex flex-col gap-3 border-t border-border bg-background px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-sm text-muted-foreground">
            Where a page gives a command, copy it and run it in a terminal. A
            viewer you started yourself also has a button for approving,
            rejecting, ending a run and agreeing to definitions.
          </p>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={
              <a
                href={formatRoute({
                  page: 'docs',
                  section: 'terms',
                  topic: null,
                })}
              />
            }
            onClick={onClose}
          >
            Every term
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
