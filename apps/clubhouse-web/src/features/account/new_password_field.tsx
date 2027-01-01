import type {ReactElement} from 'react';

import {isNotValid, isTooLarge, problemText} from '../../api/clubhouse_api.js';
import {Field} from '../../components/page_parts.js';

const SHORTEST_PASSWORD = 15;
const LONGEST_PASSWORD = 128;
export const LENGTH_RULE = `A password has ${SHORTEST_PASSWORD} to ${LONGEST_PASSWORD} characters.`;
const RULES = `${LENGTH_RULE} It cannot be a commonly used one, your email address or your name.`;

/** Counted as the server counts: in code points, of the composed form. */
export function isTooLongForPassword(text: string): boolean {
  return Array.from(text.normalize('NFC')).length > LONGEST_PASSWORD;
}

/** Why a password was not set or changed: what is wrong with the new one, or else what stopped the request. */
interface PasswordRefusal {
  readonly newPassword: string | null;
  readonly request: string | null;
}

export const NOT_REFUSED: PasswordRefusal = {newPassword: null, request: null};

export function passwordRefusalOf(error: unknown): PasswordRefusal {
  if (isTooLarge(error)) return {newPassword: LENGTH_RULE, request: null};
  const text = problemText(error);
  return isNotValid(error)
    ? {newPassword: text, request: null}
    : {newPassword: null, request: text};
}

/** The field for a new password, to put in a form: it states the rules beforehand, and shows a refusal beside itself. */
export function NewPasswordField({
  typed,
  onTyped,
  refusal,
}: {
  readonly typed: string;
  readonly onTyped: (typed: string) => void;
  readonly refusal: string | null;
}): ReactElement {
  return (
    <Field
      label="New password"
      hint={RULES}
      refusal={refusal}
      type="password"
      name="new-password"
      autoComplete="new-password"
      required
      value={typed}
      onChange={event => {
        onTyped(event.target.value);
      }}
    />
  );
}
