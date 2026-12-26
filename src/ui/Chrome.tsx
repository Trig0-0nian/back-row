import { Component, type ErrorInfo, type ReactElement, type ReactNode } from 'react';
import { NAME, REPO_URL } from '../config.ts';
import { go, href } from '../state/route.ts';
import { useUi } from '../state/ui.ts';
import { startTour } from './tour.ts';
import { Trouble } from './kit.tsx';
import { refetch } from './later.tsx';

export function Mark(): ReactElement {
  return (
    <a className="mark" href={href('')} aria-label={`${NAME}, home`}>
      <svg viewBox="0 0 26 22" width="26" height="22" aria-hidden="true">
        <g fill="currentColor">
          <rect x="0" y="0" width="6" height="6" rx="1.4" opacity=".28" />
          <rect x="10" y="0" width="6" height="6" rx="1.4" opacity=".28" />
          <rect x="20" y="0" width="6" height="6" rx="1.4" opacity=".28" />
          <rect x="0" y="8" width="6" height="6" rx="1.4" opacity=".6" />
          <rect x="10" y="8" width="6" height="6" rx="1.4" opacity=".6" />
          <rect x="20" y="8" width="6" height="6" rx="1.4" opacity=".6" />
          <rect x="0" y="16" width="6" height="6" rx="1.4" />
          <rect x="20" y="16" width="6" height="6" rx="1.4" />
        </g>
        <rect x="10" y="16" width="6" height="6" rx="1.4" fill="var(--accent-primary)" />
      </svg>
      <span>{NAME}</span>
    </a>
  );
}

export function Footer(): ReactElement {
  return (
    <footer className="foot">
      <span>{NAME}</span>
      <span>MIT license</span>
      <a href={href('notes')}>Notes &amp; Proofs</a>
      {REPO_URL && <a href={REPO_URL} rel="noreferrer">Repo</a>}
      <button type="button" className="link" onClick={() => { go(''); setTimeout(() => void startTour(), 60); }}>Demo</button>
      <span className="notice">Sample rooms are synthetic. Results are estimates for planning, not a hearing test or a building survey.</span>
    </footer>
  );
}

export function Toasts(): ReactElement {
  const t = useUi((s) => s.toast);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {t && (
        <div className="toast" key={t.id}>
          <span>{t.text}</span>
          {t.action && (
            <button type="button" className="link" onClick={() => { t.action?.run(); useUi.setState({ toast: null }); }}>{t.action.label}</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Catches a crash in one part of the page and offers a way back. */
export class Guard extends Component<{ children: ReactNode; what: string }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`${this.props.what} failed`, error, info.componentStack);
  }
  override componentWillUnmount(): void {
    if (this.state.error) refetch();
  }
  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return <Trouble title={`${this.props.what} stopped working`} text="The rest of the page is fine and your room is kept." retry={() => { refetch(); this.setState({ error: null }); }} label="Load it again" />;
  }
}
