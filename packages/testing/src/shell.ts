/**
 * Shell commands for tests, written to behave the same under cmd.exe and sh.
 *
 * Tests deliberately do NOT launch `node` as a stand-in command. On at least
 * one Windows machine `node.exe` was measured crashing at startup with an
 * access violation (exit code 0xC0000005) in roughly 0.2–0.9% of launches
 * under parallel load, with or without a shell and regardless of spawn
 * options. A test that launches node therefore fails now and then for a
 * reason unrelated to the code under test. Shell built-ins never did.
 *
 * It lives in the internal testing package, which is never shipped.
 */
const WINDOWS = process.platform === 'win32';

/** Exits with `code`, printing nothing. */
export function exitWith(code: number): string {
  return `exit ${code}`;
}

/** Prints `text` (letters, digits and spaces only) to stdout, then exits. */
export function printThenExit(text: string, code: number): string {
  return `echo ${text}&& exit ${code}`;
}

/** Does nothing for about `seconds`, then exits 0. */
export function sleepFor(seconds: number): string {
  // ping waits one second between echoes, so n+1 echoes take n seconds.
  return WINDOWS ? `ping -n ${seconds + 1} 127.0.0.1 >nul` : `sleep ${seconds}`;
}

/** Prints the value of an environment variable. */
export function printEnv(name: string): string {
  return WINDOWS ? `echo %${name}%` : `echo $${name}`;
}

/** Prints a file's contents. `file` must not contain quotes. */
export function printFile(file: string): string {
  return WINDOWS ? `type "${file}"` : `cat "${file}"`;
}

/**
 * Exits 0 when `file` holds `text` (letters, digits and spaces only), and
 * non-zero when it does not. Prints nothing. `file` must not contain quotes.
 */
export function fileContains(file: string, text: string): string {
  return WINDOWS
    ? `findstr /C:"${text}" "${file}" >nul`
    : `grep -q "${text}" "${file}"`;
}
