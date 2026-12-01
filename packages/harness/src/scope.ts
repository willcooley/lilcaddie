import {userHome} from '@lilcaddie/shared';

export const INSTALL_SCOPES = ['user', 'project'] as const;
export type InstallScope = (typeof INSTALL_SCOPES)[number];

export function scopeBase(scope: InstallScope, root: string): string {
  return scope === 'user' ? userHome() : root;
}

export function shownPath(scope: InstallScope, relative: string): string {
  return scope === 'user' ? `~/${relative}` : relative;
}
