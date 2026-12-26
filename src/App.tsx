import { Suspense, useEffect, type ReactElement } from 'react';
import { Workspace } from './pages/Workspace.tsx';
import { go, useRoute } from './state/route.ts';
import { setShape, setTheme, toast, useUi, type Panel } from './state/ui.ts';
import { Guard, Toasts } from './ui/Chrome.tsx';
import { ear, landmark } from './ui/ear.ts';
import { Skeleton } from './ui/kit.tsx';
import { stopPlaying, togglePlaying } from './ui/listen.ts';
import { Palette, redo, undo } from './ui/Palette.tsx';
import { share } from './ui/share.ts';
import { endTour } from './ui/tour.ts';
import { later } from './ui/later.tsx';

const Notes = later(() => import('./pages/Notes.tsx'));
const Report = later(() => import('./pages/Report.tsx'));
const Check = later(() => import('./pages/Check.tsx'));
const Join = later(() => import('./pages/Join.tsx'));
const Sheet = later(() => import('./pages/Sheet.tsx'));
const Sit = later(() => import('./pages/Sit.tsx'));
const Test = later(() => import('./pages/Test.tsx'));
const Live = later(() => import('./pages/Live.tsx'));
const School = later(() => import('./pages/School.tsx'));
const RotaPage = later(() => import('./pages/Rota.tsx'));
const Year = later(() => import('./pages/Year.tsx'));

const PANELS: Panel[] = ['seat', 'room', 'noise', 'fix', 'measure'];

function useKeys(home: boolean): void {
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'k') {
        e.preventDefault();
        useUi.setState((s) => ({ palette: !s.palette }));
        return;
      }
      const t = e.target as HTMLElement;
      const typing = t.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select') || t.isContentEditable;
      if (typing || useUi.getState().palette) return;
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (key === 'escape') endTour();
      if (mod || e.altKey || !home) return;
      if (key === ' ' && !t.matches('button, a, input, summary')) {
        e.preventDefault();
        togglePlaying();
      } else if (key === 'f') ear.sit(landmark('front'));
      else if (key === 'b') ear.sit(landmark('back'));
      else if (key === 's') useUi.setState((s) => ({ hearing: s.hearing === 'average' ? 'student' : 'average' }));
      else if (key === 'l') void share();
      else if (key === 'd') setTheme(useUi.getState().theme === 'dark' ? 'light' : 'dark');
      else if (key === 'm') setShape(useUi.getState().shape === 'plan' ? 'model' : 'plan');
      else if (key === 'v') go(location.hash.startsWith('#/sit') ? '' : 'sit');
      else if (/^[1-5]$/.test(key)) useUi.setState((s) => ({ panel: s.panel === PANELS[Number(key) - 1] ? null : PANELS[Number(key) - 1] }));
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [home]);
}

export function App(): ReactElement {
  const { page, known } = useRoute();
  const theme = useUi((s) => s.theme);
  const home = page === '';
  useKeys(home || page === 'sit');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#17203f' : '#f1f4f1');
  }, [theme]);
  useEffect(() => {
    if (!known) {
      toast('That page does not exist, so here is the classroom');
      go('');
    }
  }, [known]);
  useEffect(() => {
    if (!home) {
      if (page !== 'sit') stopPlaying();
      if (!useUi.getState().touring) useUi.setState({ toast: null });
    }
    window.scrollTo(0, 0);
  }, [home, page]);

  const wait = <div className="page"><Skeleton rows={6} /></div>;
  return (
    <>
      <Guard what="This page" key={page}>
        {home ? (
          <Workspace />
        ) : (
          <Suspense fallback={wait}>
            {page === 'notes' && <Notes />}
            {page === 'report' && <Report />}
            {page === 'check' && <Check />}
            {page === 'join' && <Join />}
            {page === 'sheet' && <Sheet />}
            {page === 'sit' && <Sit />}
            {page === 'test' && <Test />}
            {page === 'live' && <Live />}
            {page === 'school' && <School />}
            {page === 'rota' && <RotaPage />}
            {page === 'year' && <Year />}
          </Suspense>
        )}
      </Guard>
      <Palette />
      <Toasts />
    </>
  );
}
