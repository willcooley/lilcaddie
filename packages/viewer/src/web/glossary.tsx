/**
 * The words the viewer uses, each in a sentence: opened from the bar at the
 * top of every page, so nobody has to already know what a phase or a check
 * is to read one. The words are the guide's (src/docs/sections/terms.ts), so
 * the two cannot disagree; the guide's Terminology section has the rest.
 *
 * An Untitled UI modal, on react-aria, in looprig's theme.
 */
import {BookOpen01} from '@untitledui/icons';
import type {ReactElement} from 'react';
import {Dialog, Heading, Modal, ModalOverlay} from 'react-aria-components';

import {GLOSSARY} from '../docs/index.js';
import {formatRoute} from './route.js';
import {Button, CloseButton} from './ui/index.js';

export interface GlossaryProps {
  readonly onClose: () => void;
}

/** The glossary, over the page. */
export function Glossary({onClose}: GlossaryProps): ReactElement {
  return (
    <ModalOverlay
      isOpen
      isDismissable
      onOpenChange={open => {
        if (!open) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-overlay/70 backdrop-blur-[6px] sm:items-center sm:p-4 entering:animate-in entering:fade-in entering:duration-150 exiting:animate-out exiting:fade-out exiting:duration-100"
    >
      <Modal className="w-full max-w-xl">
        <Dialog
          aria-label="What the words on this page mean"
          className="relative flex max-h-[85vh] flex-col overflow-hidden rounded-t-2xl bg-primary shadow-xl ring-1 ring-secondary outline-hidden sm:rounded-2xl"
        >
          {({close}) => (
            <>
              <header className="flex items-start gap-4 px-4 pt-5 pb-4 sm:px-6">
                <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-secondary text-fg-brand-primary ring-8 ring-brand-primary">
                  <BookOpen01 className="size-6" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <Heading
                    slot="title"
                    className="text-lg font-semibold text-primary"
                  >
                    What the words mean
                  </Heading>
                  <p className="text-sm text-tertiary">
                    The words this dashboard uses, in the order you meet them.
                  </p>
                </div>
                <CloseButton size="md" onPress={close} />
              </header>
              <dl className="grid gap-4 overflow-y-auto border-t border-secondary px-4 py-5 sm:px-6">
                {GLOSSARY.map(([term, meaning]) => (
                  <div key={term}>
                    <dt className="text-sm font-semibold text-primary">
                      {term}
                    </dt>
                    <dd className="mt-0.5 text-sm text-tertiary">{meaning}</dd>
                  </div>
                ))}
              </dl>
              <footer className="flex flex-col gap-3 border-t border-secondary bg-secondary px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="text-sm text-tertiary">
                  This viewer only shows. To approve, start or end something,
                  copy the command a page gives you and run it in a terminal.
                </p>
                <Button
                  color="secondary"
                  size="sm"
                  href={formatRoute({
                    page: 'docs',
                    section: 'terms',
                    topic: null,
                  })}
                  onPress={close}
                >
                  Every term
                </Button>
              </footer>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
