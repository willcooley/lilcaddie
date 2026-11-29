/**
 * Where an installation is written: for the person, or for one repository.
 *
 *   user      the harness's own settings in the home directory, so looprig
 *             is there in every repository on the machine
 *   project   the repository's files, so everyone who clones it gets the
 *             same, and nothing outside it is touched
 *
 * Every installer takes a base directory and writes paths relative to it:
 * the home directory for `user`, the repository root for `project`. The
 * harnesses keep most things at the same relative path in both, so the
 * scope changes a path only where a harness has two layouts.
 */
import {userHome} from '@looprig/shared';

export const INSTALL_SCOPES = ['user', 'project'] as const;
export type InstallScope = (typeof INSTALL_SCOPES)[number];

/** The directory a scope's relative paths start from. */
export function scopeBase(scope: InstallScope, root: string): string {
  return scope === 'user' ? userHome() : root;
}

/** A scope's relative path, as a person would write it. */
export function shownPath(scope: InstallScope, relative: string): string {
  return scope === 'user' ? `~/${relative}` : relative;
}
