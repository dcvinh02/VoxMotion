import type { ComponentType } from 'react';
import type { IconName } from '../components/Icon';

/** Main sections shown in the sidebar, in order. */
export const NAV_ROUTES = [
  { id: 'home', icon: 'home', group: 'create' },
  { id: 'projects', icon: 'film', group: 'create' },
  { id: 'batch', icon: 'list', group: 'create' },
  { id: 'library', icon: 'library', group: 'create' },
  { id: 'brand', icon: 'brand', group: 'publish' },
  { id: 'posts', icon: 'posts', group: 'publish' },
  { id: 'ai', icon: 'sparkle', group: 'system' },
  { id: 'costs', icon: 'coins', group: 'system' },
  { id: 'settings', icon: 'settings', group: 'system' },
] as const satisfies readonly {
  id: string;
  icon: IconName;
  group: 'create' | 'publish' | 'system';
}[];

export type MainRouteId = (typeof NAV_ROUTES)[number]['id'];
export type NavRoute = (typeof NAV_ROUTES)[number];
/** Sections that still show a placeholder page. */
export type PlaceholderRouteId = Exclude<
  MainRouteId,
  'home' | 'settings' | 'costs' | 'projects' | 'ai' | 'brand' | 'posts' | 'batch'
>;

export const DEFAULT_ROUTE: MainRouteId = 'home';

/** The hidden Logs tab (SPEC 9): shown only when enabled in Settings or with Ctrl/Cmd+Shift+L. */
export const LOGS_ROUTE = { id: 'logs', icon: 'list' } as const satisfies {
  id: string;
  icon: IconName;
};

/** A page that only exists in development builds (e.g. the UI gallery). */
export interface DevPage {
  id: 'gallery';
  icon: IconName;
  Component: ComponentType;
}

export function routeHref(id: string): string {
  return `#/${id}`;
}

export function parseRoute(hash: string): string {
  return hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '';
}
