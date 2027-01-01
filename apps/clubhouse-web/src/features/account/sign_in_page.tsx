import {ButtonLink, Section} from '@lilcaddie/ui';
import {useEffect, useRef, useState, type ReactElement} from 'react';

import {isNotSignedIn, problemText} from '../../api/clubhouse_api.js';
import {
  NarrowPage,
  BusyButton,
  Field,
  Problem,
  Shown,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';

const PASSWORD_REFUSED =
  'The email address or the password is not right, or the account is off.';
const KEY_REFUSED = 'The server did not take that key. Check it and try again.';

/** The server's address that begins a sign-in with a company account. */
const COMPANY_SIGN_IN = '/oauth2/authorization/company';

/** What the server puts in the page's address, under this name, where it refused a sign-in. */
const REFUSAL_MARK = 'sign-in';
const REFUSALS: ReadonlyMap<string, string> = new Map([
  [
    'refused',
    'The sign-in could not be completed. Try again, or ask whoever runs this server.',
  ],
  [
    'no-verified-email',
    'Your company account has no verified email address, so Clubhouse cannot tell who you are.',
  ],
]);

/** Why the server refused a sign-in, where the address says it did. */
function refusalInAddress(): string | null {
  const marks = new URLSearchParams(window.location.search).getAll(
    REFUSAL_MARK
  );
  const [mark, ...others] = marks;
  if (mark === undefined || others.length > 0) return null;
  return REFUSALS.get(mark) ?? null;
}

/** Takes the mark of a refused sign-in out of the address, so that a later sign-in page there does not say it again. */
function takeRefusalOutOfAddress(): void {
  const address = new URL(window.location.href);
  if (!address.searchParams.has(REFUSAL_MARK)) return;
  address.searchParams.delete(REFUSAL_MARK);
  window.history.replaceState(
    window.history.state,
    '',
    `${address.pathname}${address.search}${address.hash}`
  );
}

/** The forms that sign in: with an account of the server's own, or with a key. */
const FORMS = ['password', 'key'] as const;
type Form = (typeof FORMS)[number];

interface NotSignedIn {
  readonly form: Form;
  readonly text: string;
}

/** One sign-in at a time, by either form, and why the last one signed nobody in. */
function useSigningIn(): {
  readonly busy: boolean;
  readonly problemOf: (form: Form) => string | null;
  readonly signIn: (
    form: Form,
    asking: () => Promise<unknown>,
    refused: string
  ) => void;
} {
  const {router} = useClubhouse();
  const underWay = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<NotSignedIn | null>(null);

  const signIn = async (
    form: Form,
    asking: () => Promise<unknown>,
    refused: string
  ): Promise<void> => {
    if (underWay.current) return;
    underWay.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await asking();
      router.signedIn();
    } catch (error) {
      setProblem({
        form,
        text: isNotSignedIn(error) ? refused : problemText(error),
      });
    } finally {
      underWay.current = false;
      setBusy(false);
    }
  };
  return {
    busy,
    problemOf: form => (problem?.form === form ? problem.text : null),
    signIn: (form, asking, refused) => {
      void signIn(form, asking, refused);
    },
  };
}

export function SignInPage(): ReactElement {
  const {api} = useClubhouse();
  // Not everything that runs a page says whether it is secure.
  const secure = !('isSecureContext' in globalThis) || isSecureContext;
  const how = useAsked(secure ? 'session' : null, () => api.session());
  const [refusal] = useState(refusalInAddress);
  useEffect(takeRefusalOutOfAddress, []);
  const signingIn = useSigningIn();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [key, setKey] = useState('');
  const passwordProblem = signingIn.problemOf('password');
  const keyProblem = signingIn.problemOf('key');

  const withKey = (
    <Section title="Sign in with a key">
      <form
        className="flex flex-col gap-4"
        onSubmit={event => {
          event.preventDefault();
          signingIn.signIn('key', () => api.signIn(key), KEY_REFUSED);
        }}
      >
        <p className="text-sm text-muted-foreground">
          Whoever runs this server can give you the reader’s key, or the
          administrator’s key if you link checkouts.
        </p>
        <Field
          label="Key"
          type="password"
          name="key"
          autoComplete="current-password"
          required
          value={key}
          onChange={event => {
            setKey(event.target.value);
          }}
        />
        {keyProblem !== null && <Problem>{keyProblem}</Problem>}
        <BusyButton
          type="submit"
          variant="outline"
          size="lg"
          className="w-full"
          busy={signingIn.busy}
        >
          Sign in with a key
        </BusyButton>
      </form>
    </Section>
  );

  return (
    <NarrowPage
      title="Sign in"
      lead="Clubhouse shows what it holds only to people who are signed in."
      after={secure && how.value?.way === 'keys' && withKey}
    >
      {secure ? (
        <Shown asked={how} loading="Loading how to sign in…">
          {({way}) =>
            way === 'company' ? (
              <>
                <p className="text-sm text-muted-foreground">
                  You sign in with the account your organisation gave you.
                </p>
                {refusal !== null && <Problem>{refusal}</Problem>}
                <ButtonLink href={COMPANY_SIGN_IN} size="lg" className="w-full">
                  Sign in with your company account
                </ButtonLink>
              </>
            ) : (
              <form
                className="flex flex-col gap-4"
                onSubmit={event => {
                  event.preventDefault();
                  signingIn.signIn(
                    'password',
                    () => api.signInWithPassword(email.trim(), password),
                    PASSWORD_REFUSED
                  );
                }}
              >
                <p className="text-sm text-muted-foreground">
                  If you have no account yet, ask an administrator to add you.
                </p>
                <Field
                  label="Email address"
                  type="text"
                  name="email"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="username"
                  required
                  value={email}
                  onChange={event => {
                    setEmail(event.target.value);
                  }}
                />
                <Field
                  label="Password"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={event => {
                    setPassword(event.target.value);
                  }}
                />
                {passwordProblem !== null && (
                  <Problem>{passwordProblem}</Problem>
                )}
                <BusyButton
                  type="submit"
                  size="lg"
                  className="w-full"
                  busy={signingIn.busy}
                >
                  Sign in
                </BusyButton>
              </form>
            )
          }
        </Shown>
      ) : (
        <Problem>
          Signing in needs HTTPS. This page was opened without it, so what you
          send could be read on its way to the server. Open the address that
          starts with https:// instead, or ask whoever runs this server for it.
        </Problem>
      )}
    </NarrowPage>
  );
}
