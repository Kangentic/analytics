'use client';
import type { UseQueryResult } from '@tanstack/react-query';
import { Component, type ReactNode, useRef } from 'react';
import type { PanelDefinition } from '@/lib/insights/panels';
import { useSeen } from './data';
import styles from './Panel.module.css';
import { Hint, Notice, Placeholder } from './pieces';

export function Panel({
  panel,
  actions,
  footer,
  children,
}: {
  panel: PanelDefinition;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.panel} aria-labelledby={`${panel.id}-title`}>
      <header className={styles.header}>
        <h2 id={`${panel.id}-title`}>{panel.title}</h2>
        <Hint>{panel.help}</Hint>
        <div className={styles.actions}>{actions}</div>
      </header>
      <div className={styles.body}>{children}</div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </section>
  );
}

/**
 * Loading, failed, or here. A panel that fails says so in its own place and leaves the others
 * alone, and one that is reading again keeps its last answer on screen, dimmed.
 *
 * What is on screen also stays when reading it again fails: it may hold a form someone is halfway
 * through, or a key that is shown only once.
 */
export function Loaded<T>({
  query,
  rows,
  children,
}: {
  query: Pick<UseQueryResult<T>, 'data' | 'error' | 'isError' | 'isPlaceholderData'> & {
    refetch: () => unknown;
  };
  rows?: number;
  children: (data: T) => ReactNode;
}) {
  const { data, error, isError, isPlaceholderData, refetch } = query;

  const failure = isError && (
    <Notice onRetry={() => refetch()}>
      {data ? 'This could not be read again, so it may be out of date.' : 'This did not load.'}{' '}
      {error.message}
    </Notice>
  );

  if (!data) {
    return failure || <Placeholder rows={rows} />;
  }

  return (
    <div className={styles.loaded} data-stale={isPlaceholderData || undefined}>
      {failure}
      {children(data)}
    </div>
  );
}

interface PanelBoundaryProps {
  panel: PanelDefinition;
  children: ReactNode;
}

/** A panel that breaks on what it was given says so in its own place, and the page stays up. */
export class PanelBoundary extends Component<PanelBoundaryProps, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  render() {
    const { panel, children } = this.props;

    return this.state.hasFailed ? (
      <Panel panel={panel}>
        <Notice onRetry={() => this.setState({ hasFailed: false })}>
          This could not be shown.
        </Notice>
      </Panel>
    ) : (
      children
    );
  }
}

/** Mounts its children once they are near the screen, and with them the requests they make. */
export function WhenSeen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const isSeen = useSeen(ref);

  return <div ref={ref}>{isSeen ? children : <Placeholder />}</div>;
}
