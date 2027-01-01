import {useEffect, useRef, useState, type ReactElement} from 'react';

import {
  type Caller,
  isNotAllowed,
  isTooLarge,
  problemText,
} from '../../api/clubhouse_api.js';
import {
  NarrowPage,
  BusyButton,
  Done,
  Field,
  Loading,
  Problem,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';

import {
  isTooLongForPassword,
  LENGTH_RULE,
  NewPasswordField,
  NOT_REFUSED,
  passwordRefusalOf,
} from './new_password_field.js';

/** What is wrong with the present password that was sent, or null where the refusal is not about it. */
function presentRefusalOf(
  error: unknown,
  present: string,
  caller: Caller | null
): string | null {
  if (isTooLarge(error) && isTooLongForPassword(present)) return LENGTH_RULE;
  // A 403 is for a wrong present password, or for a caller who has no account and so no password to change.
  return isNotAllowed(error) && caller?.account !== false
    ? problemText(error)
    : null;
}

function ChangePasswordForm(): ReactElement {
  const {api} = useClubhouse();
  const [present, setPresent] = useState('');
  const [password, setPassword] = useState('');
  const [presentRefusal, setPresentRefusal] = useState<string | null>(null);
  const [refusal, setRefusal] = useState(NOT_REFUSED);
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const underWay = useRef(false);

  const change = async (): Promise<void> => {
    if (underWay.current) return;
    underWay.current = true;
    setBusy(true);
    setPresentRefusal(null);
    setRefusal(NOT_REFUSED);
    setChanged(false);
    try {
      await api.changePassword(present, password);
      setPresent('');
      setPassword('');
      setChanged(true);
    } catch (error) {
      const ofPresent = presentRefusalOf(error, present, api.stands().caller);
      setPresentRefusal(ofPresent);
      if (ofPresent === null) setRefusal(passwordRefusalOf(error));
    } finally {
      underWay.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <form
        className="flex flex-col gap-4"
        onSubmit={event => {
          event.preventDefault();
          void change();
        }}
      >
        <Field
          label="Present password"
          refusal={presentRefusal}
          type="password"
          name="present-password"
          autoComplete="current-password"
          required
          value={present}
          onChange={event => {
            setPresent(event.target.value);
          }}
        />
        <NewPasswordField
          typed={password}
          onTyped={setPassword}
          refusal={refusal.newPassword}
        />
        {refusal.request !== null && <Problem>{refusal.request}</Problem>}
        <BusyButton type="submit" size="lg" className="w-full" busy={busy}>
          Change password
        </BusyButton>
      </form>
      <Done>{changed && 'Your password was changed.'}</Done>
    </>
  );
}

/**
 * This page asks the server for nothing as it opens, so where nobody has been named yet it asks who is signed in,
 * and shows the sign-in page where nobody is. Where the server does not say, the form is shown, and what it asks for
 * later says what is wrong.
 */
export function ChangePasswordPage(): ReactElement {
  const {api, router} = useClubhouse();
  const [namedBefore] = useState(() => api.stands().caller !== null);
  const {value, error} = useAsked(namedBefore ? null : 'session', () =>
    api.session()
  );
  const nobodySignedIn = value?.caller === null;
  useEffect(() => {
    if (nobodySignedIn) router.needSignIn();
  }, [nobodySignedIn, router]);
  const shown =
    namedBefore ||
    error !== undefined ||
    (value !== undefined && !nobodySignedIn);

  return (
    <NarrowPage
      title="Change your password"
      lead="You stay signed in here. Wherever else you are signed in, you have to sign in again with the new password."
    >
      {shown ? (
        <ChangePasswordForm />
      ) : (
        <Loading text="Loading who is signed in…" />
      )}
    </NarrowPage>
  );
}
