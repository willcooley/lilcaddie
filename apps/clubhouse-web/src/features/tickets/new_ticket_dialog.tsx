import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Label,
  Select,
} from '@lilcaddie/ui';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
  type SubmitEvent,
} from 'react';

import {problemText} from '../../api/clubhouse_api.js';
import {BusyButton, Problem} from '../../components/page_parts.js';
import {useClubhouse} from '../../hooks/clubhouse.js';

import {
  isRefused,
  NO_WORDS_REFUSED,
  refusalsOf,
  WordsFields,
} from './ticket_parts.js';
import {titleIn} from './ticket_words.js';

/** A project a ticket can be made in. */
interface OfferedProject {
  readonly id: string;
  readonly name: string;
}

interface NewTicket {
  readonly projects: readonly OfferedProject[];
  /** The project chosen at first, where it is offered; else the first offered is. */
  readonly chosen: string | undefined;
  /** Told the new ticket's key once the server has made it. */
  readonly onMade: (key: string) => void;
}

function NewTicketForm({
  projects,
  chosen,
  onMade,
  onClose,
  titleRef,
}: NewTicket & {
  readonly onClose: () => void;
  readonly titleRef: RefObject<HTMLInputElement | null>;
}): ReactElement {
  const {api} = useClubhouse();
  const chooser = useId();
  const [project, setProject] = useState(
    () => (projects.find(each => each.id === chosen) ?? projects[0])?.id
  );
  const [typed, setTyped] = useState({title: '', description: ''});
  const [refused, setRefused] = useState(NO_WORDS_REFUSED);
  const [making, setMaking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Whether the dialog this form is in has not been left. */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const make = async (submitted: SubmitEvent): Promise<void> => {
    submitted.preventDefault();
    if (making || project === undefined) return;
    setProblem(null);
    const refusals = refusalsOf(typed);
    setRefused(refusals);
    const title = titleIn(typed.title);
    if (title === null || isRefused(refusals)) return;
    setMaking(true);
    try {
      const {key} = await api.makeTicket(project, title, typed.description);
      onMade(key);
      // Somebody who left while it was being made can have opened the dialog anew, which then stays.
      if (here.current) onClose();
    } catch (error) {
      setProblem(problemText(error));
      setMaking(false);
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={event => {
        void make(event);
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={chooser}>Project</Label>
        <Select
          id={chooser}
          name="project"
          required
          className="w-full"
          value={project ?? ''}
          choices={projects.map(({id, name}) => ({value: id, label: name}))}
          onChoose={setProject}
        />
      </div>
      <WordsFields
        typed={typed}
        refused={refused}
        titleRef={titleRef}
        readOnly={making}
        onType={setTyped}
      />
      {problem !== null && <Problem>{problem}</Problem>}
      <div className="flex flex-wrap justify-end gap-2">
        <DialogClose render={<Button variant="outline" size="lg" />}>
          Cancel
        </DialogClose>
        <BusyButton type="submit" size="lg" busy={making}>
          Make the ticket
        </BusyButton>
      </div>
    </form>
  );
}

/** Makes a ticket without leaving the page: the project, a title and a description. */
export function NewTicketDialog({
  open,
  onClose,
  ...asked
}: NewTicket & {
  readonly open: boolean;
  /** Called where the dialog is left, and once the ticket is made. */
  readonly onClose: () => void;
}): ReactElement {
  const titleRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={shown => {
        if (!shown) onClose();
      }}
    >
      <DialogContent initialFocus={titleRef}>
        <DialogTitle>New ticket</DialogTitle>
        <DialogDescription>
          Write what is wanted as you would brief a colleague: an agent works
          from the title and the description.
        </DialogDescription>
        <NewTicketForm {...asked} onClose={onClose} titleRef={titleRef} />
      </DialogContent>
    </Dialog>
  );
}
