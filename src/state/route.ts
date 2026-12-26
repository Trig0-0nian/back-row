import { useSyncExternalStore } from 'react';

export const PAGES = ['', 'notes', 'report', 'check', 'join', 'sheet', 'sit', 'test', 'live', 'school', 'rota', 'year'] as const;
export type Page = (typeof PAGES)[number];
export interface Route {
  page: Page;
  query: URLSearchParams;
  known: boolean;
}

const parse = (): Route => {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, q = ''] = raw.split('?');
  const page = path.replace(/\/$/, '');
  const known = (PAGES as readonly string[]).includes(page);
  return { page: known ? (page as Page) : '', query: new URLSearchParams(q), known };
};

let now = parse();
const subs = new Set<() => void>();
window.addEventListener('hashchange', () => {
  now = parse();
  subs.forEach((f) => f());
});

export const useRoute = (): Route =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => now,
  );

export const href = (page: Page, query = ''): string => `#/${page}${query ? `?${query}` : ''}`;
export const go = (page: Page, query = ''): void => {
  location.hash = href(page, query);
};
