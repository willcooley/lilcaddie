import {ButtonLink} from '@lilcaddie/ui';
import {useEffect, useRef, useState, type ReactElement} from 'react';

import {isNotFound, isSomebodyKnown} from '../../api/clubhouse_api.js';
import {
  NarrowPage,
  BusyButton,
  Done,
  Problem,
  Shown,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse, useStanding} from '../../hooks/clubhouse.js';
import {focusOn, pageHeading} from '../../hooks/heading_focus.js';
import {SET_PASSWORD_PAGE} from '../../routing/addresses.js';

import {
  NewPasswordField,
  NOT_REFUSED,
  passwordRefusalOf,
} from './new_password_field.js';

const NO_SECRET =
  'This link cannot be used. Ask an administrator for a new one. If you loaded this page anew, open the link again from where it was sent: it works while it is unused.';

/** The secret of the setup link in the address, which follows its `#`; null where the address holds none. */
function secretInAddress(): string | null {
  const secret = window.location.hash.slice(1);
  return secret === '' ? null : secret;
}

/** Sets the password of the account one setup link is for. Give it the secret as its key, so that it starts anew with another link. */
function SetPasswordForm({
  secret,
  onSet,
}: {
  readonly secret: string;
  readonly onSet: () => void;
}): ReactElement {
  const {api} = useClubhouse();
  const account = useAsked(secret, () => api.openSetupLink(secret));
  const [password, setPassword] = useState('');
  const [refusal, setRefusal] = useState(NOT_REFUSED);
  const [busy, setBusy] = useState(false);
  const underWay = useRef(false);

  const set = async (): Promise<void> => {
    if (underWay.current) return;
    underWay.current = true;
    setBusy(true);
    setRefusal(NOT_REFUSED);
    try {
      await api.setPassword(secret, password);
      onSet();
    } catch (error) {
      setRefusal(passwordRefusalOf(error));
    } finally {
      underWay.current = false;
      setBusy(false);
    }
  };

  if (isNotFound(account.error)) {
    return <Problem>{account.error?.message}</Problem>;
  }
  return (
    <Shown asked={account} loading="Loading whose account this link is for…">
      {({name, email}) => (
        <form
          className="flex flex-col gap-4"
          onSubmit={event => {
            event.preventDefault();
            void set();
          }}
        >
          <p className="text-sm break-words text-muted-foreground">
            This is the account of{' '}
            <span className="font-medium text-foreground">{name}</span>, who
            signs in with the email address{' '}
            <span className="font-medium text-foreground">{email}</span>.
          </p>
          <NewPasswordField
            typed={password}
            onTyped={setPassword}
            refusal={refusal.newPassword}
          />
          {refusal.request !== null && <Problem>{refusal.request}</Problem>}
          <BusyButton type="submit" size="lg" className="w-full" busy={busy}>
            Set password
          </BusyButton>
        </form>
      )}
    </Shown>
  );
}

/** The setup link the page was opened by, until its password is set. */
interface Link {
  readonly secret: string | null;
  readonly done: boolean;
}

export function SetPasswordPage(): ReactElement {
  const {router} = useClubhouse();
  const somebodyKnown = isSomebodyKnown(useStanding());
  const [{secret, done}, setLink] = useState<Link>(() => ({
    secret: secretInAddress(),
    done: false,
  }));

  useEffect(() => {
    /** Takes the secret, where the address holds one, out of the address and of the browser's history. */
    const takeSecret = (): void => {
      // The page is told of a new address before it is taken away for another page.
      if (router.at().path !== SET_PASSWORD_PAGE) return;
      const held = secretInAddress();
      if (held === null) return;
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`
      );
      setLink({secret: held, done: false});
    };
    takeSecret();
    // A setup link opened over this page changes only what follows the "#", so the page is not made anew.
    return router.watch(takeSecret);
  }, [router]);

  useEffect(() => {
    // The button that held the focus goes with the form.
    if (done) focusOn(pageHeading());
  }, [done]);

  return (
    <NarrowPage title="Set your password">
      <Done>
        {done &&
          (somebodyKnown
            ? 'Your password is set. Sign out, then sign in with it.'
            : 'Your password is set. You can sign in with it now.')}
      </Done>
      {done ? (
        !somebodyKnown && (
          <ButtonLink href="/" size="lg" className="w-full">
            Go to the sign-in form
          </ButtonLink>
        )
      ) : secret === null ? (
        <Problem>{NO_SECRET}</Problem>
      ) : (
        <SetPasswordForm
          key={secret}
          secret={secret}
          onSet={() => {
            setLink(now =>
              now.secret === secret ? {secret: null, done: true} : now
            );
          }}
        />
      )}
    </NarrowPage>
  );
}
