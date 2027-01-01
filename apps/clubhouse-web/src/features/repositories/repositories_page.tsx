import {Badge, Button, CommandLine, Empty, Part, Section} from '@lilcaddie/ui';
import {FolderGit2Icon, PlusIcon} from 'lucide-react';
import {useId, useState, type ReactElement} from 'react';

import {
  type CheckoutList,
  type Level,
  type LinkCode,
  NOT_SPACES_ALONE,
  problemText,
  type Role,
} from '../../api/clubhouse_api.js';
import {type Column, DataTable} from '../../components/data_table.js';
import {
  BusyButton,
  Done,
  Field,
  Identifier,
  PageFrame,
  Shown,
  When,
} from '../../components/page_parts.js';
import {ShowMore, useMore} from '../../components/show_more.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';
import {HOW_TO_GET_A_LINK_CODE, IN_NO_PROJECT} from '../../lib/role_words.js';
import {checkoutPageOf} from '../../routing/addresses.js';

const WHAT_LEAVES: Readonly<Record<Level, string>> = {
  results: 'results: what ran and what passed, without written text',
  full: 'full: every event, with the text written in it',
};

const WHAT_A_CHECKOUT_IS =
  'A checkout is one working copy of a repository. Each one linked here sends this server the records of the work done in it.';

type Checkout = CheckoutList['repositories'][number]['checkouts'][number];

const COLUMNS: ReadonlyArray<Column<Checkout>> = [
  {
    name: 'Checkout',
    cell: ({id, revoked}) => (
      <>
        <a
          href={checkoutPageOf(id)}
          className="font-mono font-medium break-all text-accent-strong underline-offset-4 hover:underline"
        >
          {id}
        </a>
        {revoked && (
          <span className="mt-1 flex flex-wrap items-center gap-x-2 text-muted-foreground">
            <Badge variant="destructive">revoked</Badge> nothing more is taken
            from it
          </span>
        )}
      </>
    ),
  },
  {
    name: 'What it last sent',
    cell: ({level}) => (level === null ? 'nothing yet' : WHAT_LEAVES[level]),
  },
  {
    name: 'Last record',
    cell: ({lastRecordAt}) =>
      lastRecordAt === null ? 'none received' : <When at={lastRecordAt} />,
  },
];

/** Adds the next page; a repository whose checkouts fall on both stays one. */
function joined(shown: CheckoutList, more: CheckoutList): CheckoutList {
  const checkoutsOf = new Map(
    shown.repositories.map(({name, checkouts}) => [name, checkouts])
  );
  for (const {name, checkouts} of more.repositories) {
    checkoutsOf.set(name, [...(checkoutsOf.get(name) ?? []), ...checkouts]);
  }
  return {
    ...more,
    repositories: [...checkoutsOf].map(([name, checkouts]) => ({
      name,
      checkouts,
    })),
  };
}

/** Asks for a link code, and shows the command it is used in; taken off the page, it forgets both. */
function LinkACheckout(): ReactElement {
  const {api} = useClubhouse();
  const [repository, setRepository] = useState('');
  const [making, setMaking] = useState(false);
  const [linkCode, setLinkCode] = useState<LinkCode | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const makeCode = async (): Promise<void> => {
    if (making) return;
    setMaking(true);
    setRefusal(null);
    setLinkCode(null);
    try {
      setLinkCode(await api.makeLinkCode(repository.trim()));
    } catch (error) {
      setRefusal(problemText(error));
    } finally {
      setMaking(false);
    }
  };

  return (
    <Section
      title="New link code"
      description="A link code lets one checkout link itself to this server. It works once, until the time shown with it."
    >
      <form
        className="flex max-w-md flex-col items-start gap-4"
        onSubmit={submitted => {
          submitted.preventDefault();
          void makeCode();
        }}
      >
        <Field
          label="Repository"
          hint="The name to list the checkout under"
          name="repository"
          autoComplete="off"
          required
          pattern={NOT_SPACES_ALONE}
          className="w-full"
          value={repository}
          refusal={refusal}
          onChange={typed => {
            setRepository(typed.target.value);
          }}
        />
        <BusyButton type="submit" size="lg" busy={making}>
          Make a link code
        </BusyButton>
      </form>
      <div className={linkCode === null ? 'sr-only' : 'mt-4'}>
        <Done>
          {linkCode !== null && (
            <div className="flex min-w-0 flex-col items-start gap-2">
              <p>
                Run this in the checkout before <When at={linkCode.expiresAt} />
                . The code is shown only once.
              </p>
              <CommandLine
                text={`lilcaddie clubhouse link ${window.location.origin} ${linkCode.code}`}
              />
              <p>Then run this there:</p>
              <CommandLine text="lilcaddie trust" />
            </div>
          )}
        </Done>
      </div>
    </Section>
  );
}

function FirstCheckout({role}: {readonly role: Role}): ReactElement {
  return (
    <Section title="Link the first checkout">
      <Empty
        icon={<FolderGit2Icon aria-hidden />}
        title="No checkout is linked yet, so there is nothing to show."
      >
        <p>{WHAT_A_CHECKOUT_IS}</p>
      </Empty>
      <div className="mx-auto max-w-prose text-sm">
        <ol className="flex list-decimal flex-col gap-4 pl-6">
          <li>{HOW_TO_GET_A_LINK_CODE[role]}</li>
          <li>
            <p>
              In the checkout, run this command. The address is this server’s,{' '}
              <Identifier>{window.location.origin}</Identifier>, and the code
              works until the time shown with it.
            </p>
            <CommandLine
              className="mt-2"
              text="lilcaddie clubhouse link <address> <code>"
            />
          </li>
          <li>
            <p>
              Choose how much may be sent, since nothing is until you do. This
              sends what ran and what passed, without written text:
            </p>
            <CommandLine
              className="mt-2"
              text="lilcaddie clubhouse level results"
            />
          </li>
          <li>
            <p>
              Agree to what that changed in the repository. Nothing is sent
              before:
            </p>
            <CommandLine className="mt-2" text="lilcaddie trust" />
          </li>
        </ol>
        <p className="mt-4 text-muted-foreground">
          The checkout is listed here as soon as it is linked.
        </p>
      </div>
    </Section>
  );
}

function Checkouts({shown}: {readonly shown: CheckoutList}): ReactElement {
  if (shown.repositories.length > 0) {
    return (
      <>
        {shown.repositories.map(({name, checkouts}) => (
          <Part key={name} label={name} title={<Identifier>{name}</Identifier>}>
            <DataTable
              label={`Checkouts of ${name}`}
              columns={COLUMNS}
              rows={checkouts}
              keyOf={({id}) => id}
            />
          </Part>
        ))}
      </>
    );
  }
  if (shown.projects === 0) {
    return (
      <Section>
        <Empty icon={<FolderGit2Icon aria-hidden />} title={IN_NO_PROJECT}>
          <p>{WHAT_A_CHECKOUT_IS}</p>
        </Empty>
      </Section>
    );
  }
  return <FirstCheckout role={shown.role} />;
}

export function RepositoriesPage(): ReactElement {
  const {api} = useClubhouse();
  const asked = useAsked('checkouts', () => api.checkouts());
  const more = useMore(
    'checkouts',
    () => api.checkouts(asked.value?.next ?? undefined),
    next => {
      asked.change(shown => joined(shown, next));
    }
  );
  const [linking, setLinking] = useState(false);
  const linkingId = useId();
  const mayLink = asked.value?.role === 'administrator';

  return (
    <PageFrame
      title="Repositories"
      help={WHAT_A_CHECKOUT_IS}
      actions={
        mayLink && (
          <Button
            size="lg"
            variant={linking ? 'outline' : 'default'}
            aria-expanded={linking}
            aria-controls={linkingId}
            onClick={() => {
              setLinking(!linking);
            }}
          >
            <PlusIcon aria-hidden />
            Link a checkout
          </Button>
        )
      }
    >
      <Shown asked={asked} loading="Loading the checkouts…">
        {shown => (
          <>
            {mayLink && (
              <div id={linkingId} hidden={!linking}>
                {linking && <LinkACheckout />}
              </div>
            )}
            <Checkouts shown={shown} />
            <ShowMore things="checkouts" next={shown.next} more={more} />
          </>
        )}
      </Shown>
    </PageFrame>
  );
}
