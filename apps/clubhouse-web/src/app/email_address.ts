/** The most characters an email address has, as the server limits it. */
const LONGEST_ADDRESS = 254;

export const NOT_AN_ADDRESS = `An email address is text, one @, text, with no space, and at most ${LONGEST_ADDRESS} characters.`;

/** One @ with text on both sides of it, and nowhere a space or a character a reader would not see: the server's own rule. */
const ADDRESS = /^[^@\p{Z}\p{C}]+@[^@\p{Z}\p{C}]+$/u;

/** Whether the server would take `text` as an email address; it measures the address in lower case, as it keeps it. */
export function isEmailAddress(text: string): boolean {
  const written = text.toLowerCase();
  return written.length <= LONGEST_ADDRESS && ADDRESS.test(written);
}
