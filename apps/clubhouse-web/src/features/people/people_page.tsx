import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Empty,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Part,
  Section,
  ToneBadge,
} from '@lilcaddie/ui';
import {
  CopyIcon,
  EllipsisIcon,
  LinkIcon,
  PowerIcon,
  PowerOffIcon,
  UserPlusIcon,
  UsersIcon,
} from 'lucide-react';
import {useEffect, useRef, useState, type ReactElement} from 'react';

import {
  type Account,
  type AccountList,
  isConflict,
  isNotFound,
  problemText,
  type SetupLink,
} from '../../api/clubhouse_api.js';
import {type Column, DataTable} from '../../components/data_table.js';
import {
  type Asking,
  AskingDialog,
  BusyButton,
  Done,
  Field,
  PageFrame,
  Problem,
  Shown,
  When,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';
import {focusOn, pageHeading} from '../../hooks/heading_focus.js';
import {isEmailAddress, NOT_AN_ADDRESS} from '../../lib/email_address.js';
import {setupLinkPathOf} from '../../routing/addresses.js';

const WHAT_AN_ACCOUNT_IS =
  'An account lets one person sign in to this server with their email address and a password that only they know.';

const ADDED_NOT_LOADED_AGAIN =
  'The account was added, but the list could not be loaded again.';
const SWITCHED_NOT_LOADED_AGAIN =
  'The account was switched, but the list could not be loaded again.';

/** The most characters a person's name has, as the server limits it. */
const LONGEST_NAME = 100;
/** With `u` a character is a code point, as the server counts them. */
const A_NAME = new RegExp(`^.{1,${LONGEST_NAME}}$`, 'su');
const NOT_A_NAME = `Give a name of 1 to ${LONGEST_NAME} characters.`;

const COPIED = 'The link is copied.';
const NOT_COPIED =
  'The link could not be copied. Select it and copy it yourself.';

/** A setup link as the page shows it: whose account it is for, and the address that opens it. */
interface LinkShown {
  readonly account: string;
  readonly name: string;
  readonly address: string;
  readonly expiresAt: string;
}

/** Why something asked of one account was not done. */
interface AccountProblem {
  readonly account: string;
  readonly text: string;
}

/** Why an account was not added. */
interface NotAdded {
  readonly text: string;
  /** The address asked for, in lower case as the server keeps it, where an account may have it already. */
  readonly mayBeTaken: string | null;
}

/** What the page says of the last thing done. Each has its own number, so that the same words said twice are read out twice. */
interface Said {
  readonly number: number;
  readonly text: string;
  readonly done: boolean;
}

const askingToSwitchOff = (name: string): Asking => ({
  title: 'Switch off the account of',
  name,
  identifier: false,
  sentences:
    'will be signed out everywhere, and cannot sign in until the account is switched on again. A setup link made for the account stops working, and so does every unused one its owner made for others.',
  confirm: 'Switch off',
});

/** Asks for a new person's name and address. What was typed stays while a refusal says what to change. */
function AddPersonForm({
  accounts,
  busy,
  onAdd,
  onCancel,
}: {
  /** The accounts listed by now, by which to tell a taken address from a full server: both are refused alike, but for the words. */
  readonly accounts: readonly Account[];
  readonly busy: boolean;
  readonly onAdd: (
    name: string,
    email: string,
    refused: (error: unknown) => void
  ) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [nameProblem, setNameProblem] = useState<string | null>(null);
  const [emailProblem, setEmailProblem] = useState<string | null>(null);
  const [notAdded, setNotAdded] = useState<NotAdded | null>(null);
  const addressTaken =
    notAdded !== null &&
    accounts.some(account => account.email === notAdded.mayBeTaken);

  const add = (): void => {
    if (busy) return;
    const givenName = name.trim();
    const givenEmail = email.trim();
    const isName = A_NAME.test(givenName);
    const isAddress = isEmailAddress(givenEmail);
    setNameProblem(isName ? null : NOT_A_NAME);
    setEmailProblem(isAddress ? null : NOT_AN_ADDRESS);
    setNotAdded(null);
    if (!isName || !isAddress) return;
    onAdd(givenName, givenEmail, error => {
      setNotAdded({
        text: problemText(error),
        mayBeTaken: isConflict(error) ? givenEmail.toLowerCase() : null,
      });
    });
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={event => {
        event.preventDefault();
        add();
      }}
    >
      <Field
        label="Name"
        refusal={nameProblem}
        name="name"
        autoComplete="off"
        required
        value={name}
        onChange={event => {
          setName(event.target.value);
        }}
      />
      <Field
        label="Email address"
        refusal={emailProblem ?? (addressTaken ? notAdded.text : null)}
        type="text"
        name="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        autoComplete="off"
        required
        value={email}
        onChange={event => {
          setEmail(event.target.value);
        }}
      />
      {notAdded !== null && !addressTaken && <Problem>{notAdded.text}</Problem>}
      <div className="flex flex-wrap justify-end gap-2">
        <BusyButton variant="outline" size="lg" busy={busy} onClick={onCancel}>
          Cancel
        </BusyButton>
        <BusyButton type="submit" size="lg" busy={busy}>
          Add a person
        </BusyButton>
      </div>
    </form>
  );
}

/** What may be done to one account, behind one button, which stays and keeps the focus while the account changes. */
function AccountActions({
  account,
  busy,
  buttonRef,
  onMakeLink,
  onSwitchOff,
  onSwitchOn,
}: {
  readonly account: Account;
  readonly busy: boolean;
  readonly buttonRef: (button: HTMLButtonElement | null) => void;
  readonly onMakeLink: () => void;
  readonly onSwitchOff: () => void;
  readonly onSwitchOn: () => void;
}): ReactElement {
  const {name, on, own} = account;
  return (
    <Menu>
      <MenuTrigger
        ref={buttonRef}
        render={
          <Button variant="ghost" size="icon-lg" className="-my-1 -ml-2.5" />
        }
        aria-label={`Actions for ${name}`}
      >
        <EllipsisIcon aria-hidden />
      </MenuTrigger>
      <MenuContent align="end">
        {on && (
          <MenuItem
            aria-label={`Make a setup link for ${name}`}
            disabled={busy}
            onClick={onMakeLink}
          >
            <LinkIcon aria-hidden />
            Make a setup link
          </MenuItem>
        )}
        {on && !own && (
          <MenuItem
            aria-label={`Switch off ${name}`}
            disabled={busy}
            onClick={onSwitchOff}
          >
            <PowerOffIcon aria-hidden />
            Switch off
          </MenuItem>
        )}
        {!on && (
          <MenuItem
            aria-label={`Switch on ${name}`}
            disabled={busy}
            onClick={onSwitchOn}
          >
            <PowerIcon aria-hidden />
            Switch on
          </MenuItem>
        )}
      </MenuContent>
    </Menu>
  );
}

/** Loads the accounts, again after each change; where that fails after a change, the problem says the change was made. */
function useAccounts(dialogOpen: boolean): {
  readonly list: ReturnType<typeof useAsked<AccountList>>;
  readonly loadAgain: (notLoadedAgain?: string) => void;
} {
  const {api} = useClubhouse();
  /** What to say where the list cannot be loaded again after a change; nothing once a list with the change has come. */
  const changedNotLoadedAgain = useRef<string | null>(null);
  /** How many times the list was to be loaded again, by which a load knows that it was asked for too early. */
  const timesOutOfDate = useRef(0);
  /** Whether the list was asked for again and has yet to settle, which may take away what holds the focus. */
  const focusMayGo = useRef(false);
  /** What held the focus as the last answer came, before the page was drawn by it. */
  const held = useRef<Element | null>(null);

  const list = useAsked<AccountList>('accounts', async () => {
    try {
      let came: AccountList;
      let asked: number;
      do {
        asked = timesOutOfDate.current;
        came = await api.accounts();
      } while (asked !== timesOutOfDate.current);
      changedNotLoadedAgain.current = null;
      return came;
    } catch (error) {
      if (changedNotLoadedAgain.current === null) throw error;
      throw new Error(changedNotLoadedAgain.current, {cause: error});
    } finally {
      held.current = document.activeElement;
    }
  });

  const {loading, value, error} = list;
  useEffect(() => {
    if (loading || !focusMayGo.current) return;
    focusMayGo.current = false;
    // A dialog holds the focus or is about to, and says where it goes once it closes.
    if (dialogOpen) return;
    // Where nothing held the focus, as after a click beside every control, none can be lost.
    if (held.current === null || held.current === document.body) return;
    if (document.activeElement === document.body) focusOn(pageHeading());
  }, [loading, value, error, dialogOpen]);

  return {
    list,
    loadAgain: notLoadedAgain => {
      if (notLoadedAgain !== undefined) {
        changedNotLoadedAgain.current = notLoadedAgain;
      }
      focusMayGo.current = true;
      timesOutOfDate.current += 1;
      // Does nothing while a load is under way, which then asks once more by itself.
      list.again();
    },
  };
}

export function PeoplePage(): ReactElement {
  const {api} = useClubhouse();
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<Account | null>(null);
  const {list, loadAgain} = useAccounts(adding || asking !== null);
  const accounts = list.value?.accounts;

  /** Whether a change is asked for: one at a time, so that no setup link takes the place of one nobody has seen. */
  const [changing, setChanging] = useState(false);
  const underWay = useRef(false);
  const [notDone, setNotDone] = useState<AccountProblem | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const timesSaid = useRef(0);
  /** The setup link made last, which nothing but this page holds. */
  const [link, setLink] = useState<LinkShown | null>(null);
  /** How many times the list's problem was drawn anew once a dialog closed: while one is open, the page behind it is hidden from screen readers. */
  const [timesTold, setTimesTold] = useState(0);

  const addButton = useRef<HTMLButtonElement>(null);
  const linkField = useRef<HTMLInputElement>(null);
  const actionButtons = useRef(new Map<string, HTMLButtonElement>());
  const listArea = useRef<HTMLDivElement>(null);
  const triedAgain = useRef(false);

  /** Names what takes the focus once the page is drawn anew; the page's heading does where that is not there. */
  const focusNext = useRef<(() => HTMLElement | null | undefined) | null>(null);
  useEffect(() => {
    const next = focusNext.current;
    if (next === null) return;
    focusNext.current = null;
    focusOn(next() ?? pageHeading());
  });

  useEffect(() => {
    if (list.loading || !triedAgain.current) return;
    triedAgain.current = false;
    // The button that asked again went while the answer was on its way, and another stands in its place.
    if (list.error === undefined || document.activeElement !== document.body) {
      return;
    }
    focusOn(listArea.current?.querySelector('button'));
  }, [list.loading, list.error]);

  const say = (text: string, done = true): void => {
    timesSaid.current += 1;
    setSaid({number: timesSaid.current, text, done});
  };

  const showLink = (
    {id, name}: Pick<Account, 'id' | 'name'>,
    {secret, expiresAt}: SetupLink
  ): void => {
    setLink({
      account: id,
      name,
      address: `${window.location.origin}${setupLinkPathOf(secret)}`,
      expiresAt,
    });
    focusNext.current = () => linkField.current;
  };

  const change = async (
    ask: () => Promise<void>,
    refused: (error: unknown) => void
  ): Promise<void> => {
    if (underWay.current) return;
    underWay.current = true;
    setChanging(true);
    // A setup link stays, since it cannot be shown again.
    setSaid(null);
    setNotDone(null);
    try {
      await ask();
    } catch (error) {
      refused(error);
      // The accounts are then no longer as the page lists them.
      if (isNotFound(error) || isConflict(error)) loadAgain();
    } finally {
      underWay.current = false;
      setChanging(false);
    }
  };

  const changeAccount = (account: Account, ask: () => Promise<void>): void => {
    // The menu or the dialog it was asked in closes over a few frames, in which an answer may come.
    focusNext.current = () => actionButtons.current.get(account.id);
    void change(ask, error => {
      setNotDone({account: account.id, text: problemText(error)});
    });
  };

  const add = (
    name: string,
    email: string,
    refused: (error: unknown) => void
  ): void => {
    void change(async () => {
      const added = await api.addAccount(name, email);
      setAdding(false);
      showLink({id: added.id, name}, added);
      say(`${name} was added.`);
      loadAgain(ADDED_NOT_LOADED_AGAIN);
    }, refused);
  };

  const stopAdding = (): void => {
    if (underWay.current) return;
    setAdding(false);
    if (list.error !== undefined) setTimesTold(times => times + 1);
    focusNext.current = () => addButton.current;
  };

  const makeLink = (account: Account): void => {
    changeAccount(account, async () => {
      showLink(account, await api.makeSetupLink(account.id));
    });
  };

  const switchOn = (account: Account): void => {
    changeAccount(account, async () => {
      await api.switchOn(account.id);
      say(`${account.name} was switched on.`);
      loadAgain(SWITCHED_NOT_LOADED_AGAIN);
    });
  };

  const answered = (confirmed: boolean): void => {
    if (asking === null) return;
    const account = asking;
    setAsking(null);
    focusNext.current = () => actionButtons.current.get(account.id);
    if (!actionButtons.current.has(account.id)) {
      // The list went while the dialog asked, and with it the place to say why the account was not switched off.
      setTimesTold(times => times + 1);
      if (confirmed) {
        say(
          `${account.name} was not switched off: the list could not be loaded again.`,
          false
        );
      }
      return;
    }
    if (!confirmed) return;
    changeAccount(account, async () => {
      await api.switchOff(account.id);
      // The server takes no setup link made before.
      setLink(now => (now?.account === account.id ? null : now));
      say(`${account.name} was switched off.`);
      loadAgain(SWITCHED_NOT_LOADED_AGAIN);
    });
  };

  const copy = async (address: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(address);
      say(COPIED);
    } catch {
      // Why the browser refuses makes no difference to what the reader can do, which the page says.
      say(NOT_COPIED, false);
    }
  };

  /** Why the last change was not made, where the row that would say so is not shown. */
  const problemWithoutPlace =
    notDone !== null &&
    accounts?.some(({id}) => id === notDone.account) !== true
      ? notDone.text
      : null;

  const columns: ReadonlyArray<Column<Account>> = [
    {
      name: 'Person',
      cell: account => (
        <div className="flex flex-col gap-0.5">
          <span className="font-medium break-words">{account.name}</span>{' '}
          <span className="break-all text-muted-foreground">
            {account.email}
          </span>
          {notDone?.account === account.id && (
            <div className="mt-2 max-w-md">
              <Problem>{notDone.text}</Problem>
            </div>
          )}
        </div>
      ),
    },
    {
      name: 'Account',
      cell: ({on}) => (
        <ToneBadge tone={on ? 'proceed' : 'caution'}>
          {on ? 'On' : 'Off'}
        </ToneBadge>
      ),
    },
    {
      name: 'Password',
      cell: ({passwordSet}) =>
        passwordSet ? 'Password set' : 'No password yet',
    },
    {
      name: 'Sign-in',
      cell: ({lastSignedInAt}) =>
        lastSignedInAt === null ? (
          'Never signed in'
        ) : (
          <>
            Last signed in <When at={lastSignedInAt} />
          </>
        ),
    },
    {
      name: 'Actions',
      cell: account => (
        <AccountActions
          account={account}
          busy={changing}
          buttonRef={button => {
            if (button === null) actionButtons.current.delete(account.id);
            else actionButtons.current.set(account.id, button);
          }}
          onMakeLink={() => {
            makeLink(account);
          }}
          onSwitchOff={() => {
            setAsking(account);
          }}
          onSwitchOn={() => {
            switchOn(account);
          }}
        />
      ),
    },
  ];

  return (
    <PageFrame
      title="People"
      help={
        <div className="flex flex-col gap-2">
          <p>{WHAT_AN_ACCOUNT_IS}</p>
          <p>
            They choose the password themselves, by a setup link you send them.
            Make a new link for somebody who lost theirs or forgot their
            password.
          </p>
          <p>
            Switching an account off signs its person out and keeps them out.
            Switched on again, it takes the password it had.
          </p>
        </div>
      }
      actions={
        accounts !== undefined && (
          <Button
            ref={addButton}
            size="lg"
            onClick={() => {
              setAdding(true);
            }}
          >
            <UserPlusIcon aria-hidden />
            Add a person
          </Button>
        )
      }
    >
      {link !== null && (
        <Section title="A new setup link">
          <div className="flex max-w-2xl flex-col items-start gap-4">
            <p className="text-sm break-words text-muted-foreground">
              Send this link to {link.name}, who sets their password with it. It
              is shown only now, and any link made for them before no longer
              works.
            </p>
            <Field
              ref={linkField}
              label={`Setup link for ${link.name}`}
              hint={
                <>
                  It works once and for 72 hours, until{' '}
                  <When at={link.expiresAt} />.
                </>
              }
              className="w-full"
              readOnly
              autoComplete="off"
              value={link.address}
            />
            <Button
              variant="outline"
              size="lg"
              onClick={() => {
                void copy(link.address);
              }}
            >
              <CopyIcon aria-hidden />
              Copy
            </Button>
          </div>
        </Section>
      )}
      <Done>{said?.done === true && <p key={said.number}>{said.text}</p>}</Done>
      {said?.done === false && <Problem key={said.number}>{said.text}</Problem>}
      {problemWithoutPlace !== null && <Problem>{problemWithoutPlace}</Problem>}

      <div ref={listArea} className="flex min-w-0 flex-col gap-6">
        <Shown
          key={timesTold}
          asked={{
            ...list,
            again: () => {
              triedAgain.current = list.again();
              return triedAgain.current;
            },
          }}
          loading="Loading the accounts…"
        >
          {({accounts: listed}) =>
            listed.length > 0 ? (
              <Part
                label="Everyone with an account"
                title="Accounts"
                count={listed.length}
              >
                <DataTable
                  label="Accounts"
                  columns={columns}
                  rows={listed}
                  keyOf={({id}) => id}
                />
              </Part>
            ) : (
              <Section>
                <Empty
                  icon={<UsersIcon aria-hidden />}
                  title="Nobody has an account yet"
                >
                  <p>{WHAT_AN_ACCOUNT_IS}</p>
                  <p>Add the first person above.</p>
                </Empty>
              </Section>
            )
          }
        </Shown>
      </div>

      <Dialog
        open={adding}
        onOpenChange={open => {
          if (!open) stopAdding();
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={false}>
          <DialogTitle>Add a person</DialogTitle>
          <DialogDescription>
            You get a setup link to send them, by which they choose their own
            password.
          </DialogDescription>
          <AddPersonForm
            accounts={accounts ?? []}
            busy={changing}
            onAdd={add}
            onCancel={stopAdding}
          />
        </DialogContent>
      </Dialog>
      <AskingDialog
        asking={asking === null ? null : askingToSwitchOff(asking.name)}
        onAnswer={answered}
      />
    </PageFrame>
  );
}
