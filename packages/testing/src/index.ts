/**
 * Mechanical helpers shared by looprig's test suites.
 *
 * Only helpers with no opinion about what is being tested belong here:
 * writing a fixture file, capturing a thrown value, clearing the environment.
 * A test's own fixtures and assertions stay in the test, where a reader can
 * see them (ENGINEERING.md R5).
 *
 * `@looprig/shared` cannot use this package — this package depends on it — so
 * its tests keep their own copy of `thrownBy`.
 */
export * from './env.js';
export * from './fetch.js';
export * from './files.js';
export * from './shell.js';
export * from './slow.js';
export * from './thrown.js';
