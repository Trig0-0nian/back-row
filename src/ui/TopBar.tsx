import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { href, useRoute, type Page } from '../state/route.ts';
import { setTheme, useUi } from '../state/ui.ts';
import { Mark } from './Chrome.tsx';
import { MenuIcon, MoonIcon, SearchIcon, SunIcon } from './icons.tsx';
import { Button } from './kit.tsx';

const MAIN: Array<{ page: Page; label: string; note: string }> = [
  { page: '', label: 'Room', note: 'Hear any seat and fix the room' },
  { page: 'test', label: 'Listening test', note: 'Eighteen words. Can you pass?' },
  { page: 'live', label: 'Live wall', note: 'Watch noise eat the lesson' },
  { page: 'school', label: 'School', note: 'One budget, every room' },
  { page: 'check', label: 'Class check', note: 'Let the class measure the room' },
];
const MORE: typeof MAIN = [
  { page: 'sit', label: 'Sit in the room', note: 'In 3D, from any seat' },
  { page: 'rota', label: 'Fair seating', note: 'Share the bad seats out' },
  { page: 'year', label: 'A year from this seat', note: 'What the gaps add up to' },
  { page: 'report', label: 'Print the request', note: 'One page for the budget holder' },
  { page: 'notes', label: 'Notes & Proofs', note: 'How it works and how far to trust it' },
];

/** The same bar on every page. On narrow screens the links fold into a sheet. */
export function TopBar({ children, name }: { children?: ReactNode; name?: ReactNode }): ReactElement {
  const { page } = useRoute();
  const theme = useUi((s) => s.theme);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = menu.current;
    if (el?.matches(':popover-open')) el.hidePopover();
  }, [page]);
  const link = (l: (typeof MAIN)[number]): ReactElement => (
    <a key={l.page} href={href(l.page)} aria-current={page === l.page ? 'page' : undefined}>{l.label}</a>
  );
  return (
    <header className="top">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); (document.querySelector<HTMLElement>('.seat[tabindex="0"]') ?? document.querySelector<HTMLElement>('main button, main a, main input'))?.focus(); }}>Skip to the content</a>
      <Mark />
      {name}
      <nav className="links" aria-label="Main">{MAIN.map(link)}</nav>
      <div className="tools">
        {children}
        <Button tone="plain" className="icon wide" aria-label={theme === 'dark' ? 'Lights on' : 'Lights off'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </Button>
        <Button tone="plain" className="icon" aria-label="Find a command" aria-keyshortcuts="Control+K Meta+K" onClick={() => useUi.setState({ palette: true })}><SearchIcon /></Button>
        <button type="button" className="btn btn-plain icon" aria-label="All pages" popoverTarget="pages"><MenuIcon /></button>
      </div>
      <div id="pages" popover="auto" ref={menu} className="pages">
        <nav aria-label="All pages">
          {[...MAIN, ...MORE].map((l) => (
            <a key={l.page} href={href(l.page)} aria-current={page === l.page ? 'page' : undefined}>
              <strong>{l.label}</strong>
              <small>{l.note}</small>
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
