'use client';
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import type {
  InsightsBreakdownPageResponse,
  InsightsBreakdownResponse,
} from '@/app/api/insights/schemas';
import { DIMENSIONS, isPropertyDimension, MAX_BREAKDOWN_ROWS } from '@/lib/insights/dimensions';
import type { PanelDefinition } from '@/lib/insights/panels';
import styles from './BreakdownPanel.module.css';
import { useInsightsContext } from './context';
import { useInsights } from './data';
import { formatCount, formatExact } from './format';
import { Loaded, Panel } from './Panel';
import { Dialog, Icon, IconButton, Notice, Placeholder, ValueIcon } from './pieces';

const WorldMap = lazy(() => import('./WorldMap'));

const PAGE_SIZE = 50;

export function BreakdownList({
  breakdown,
  most,
  onPick,
}: {
  breakdown: InsightsBreakdownResponse;
  /** The largest number of people in the whole list, when these rows do not start at the top. */
  most?: number;
  onPick?: () => void;
}) {
  const { people, view, toggleFilter } = useInsightsContext();
  const { id, heading, counts, rows } = breakdown;
  const widest = most ?? Math.max(1, ...rows.map(({ users }) => users));

  return (
    <div className={styles.list} data-counted={counts ? true : undefined}>
      <div className={styles.columns}>
        <span>{heading}</span>
        {counts && <span>{counts}</span>}
        <span>{people}</span>
      </div>
      <ul>
        {rows.map(({ value, label, users, count }) => {
          const isPicked = value !== null && view.filters[id] === value;

          return (
            <li key={value ?? ''}>
              <button
                type="button"
                className={styles.row}
                disabled={value === null}
                aria-pressed={isPicked}
                title={isPicked ? `${label}. Click to stop filtering by it.` : label}
                onClick={() => {
                  toggleFilter(id, value);
                  onPick?.();
                }}
              >
                <span
                  className={styles.bar}
                  style={{ inlineSize: `${Math.max(0.6, (users / widest) * 100)}%` }}
                />
                <span className={styles.label}>
                  {isPicked ? <Icon name="check" /> : <ValueIcon dimension={id} value={value} />}
                  <span>{label}</span>
                </span>
                {counts && (
                  <span className={styles.count} title={formatExact(count)}>
                    {formatCount(count)}
                  </span>
                )}
                <span className={styles.users} title={formatExact(users)}>
                  {formatCount(users)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function BreakdownPanel({ panel }: { panel: PanelDefinition }) {
  const { app, summary, properties } = useInsightsContext();
  const [isOpen, setIsOpen] = useState(false);
  const [isMap, setIsMap] = useState(false);
  const query = isPropertyDimension(DIMENSIONS[app][panel.id]) ? properties : summary;
  const shown = query.data?.breakdowns.find(({ id }) => id === panel.id);

  return (
    <Panel
      panel={panel}
      actions={
        panel.id === 'country' && (
          <IconButton
            icon="map"
            label="Show on a map"
            isPressed={isMap}
            onClick={() => setIsMap(!isMap)}
          />
        )
      }
      footer={
        shown?.total > shown?.rows.length && (
          <MoreButton onClick={() => setIsOpen(true)}>
            {shown.total < MAX_BREAKDOWN_ROWS ? 'All' : 'Top'} {formatExact(shown.total)}
          </MoreButton>
        )
      }
    >
      <Loaded<unknown> query={query}>
        {() =>
          isMap ? (
            <Suspense fallback={<Placeholder />}>
              <WorldMap />
            </Suspense>
          ) : shown?.rows.length ? (
            <BreakdownList breakdown={shown} />
          ) : (
            <Notice>Nothing in this range.</Notice>
          )
        }
      </Loaded>
      {isOpen && <BreakdownDialog panel={panel} onClose={() => setIsOpen(false)} />}
    </Panel>
  );
}

/** One breakdown as far as it is kept, with search. */
function BreakdownDialog({ panel, onClose }: { panel: PanelDefinition; onClose: () => void }) {
  const { app, query } = useInsightsContext();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [most, setMost] = useState<number>();
  const breakdown = useInsights<InsightsBreakdownPageResponse>(app, 'breakdown', {
    ...query,
    dimension: panel.id,
    limit: String(PAGE_SIZE),
    offset: String((page - 1) * PAGE_SIZE),
    ...(search && { search }),
  });
  const { data } = breakdown;

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(text.trim());
      setPage(1);
    }, 200);

    return () => clearTimeout(timer);
  }, [text]);

  // The bars keep the first page's scale, so a later page does not start again at full width.
  useEffect(() => {
    if (data?.offset === 0 && !breakdown.isPlaceholderData) {
      setMost(Math.max(1, ...data.rows.map(({ users }) => users)));
    }
  }, [data, breakdown.isPlaceholderData]);

  return (
    <Dialog title={panel.title} onClose={onClose}>
      {close => (
        <>
          <label className={styles.search}>
            <Icon name="search" />
            <span className="sr-only">Search {panel.title.toLowerCase()}</span>
            <input
              type="search"
              placeholder="Search"
              value={text}
              onChange={event => setText(event.target.value)}
            />
          </label>
          <div className={styles.scroll}>
            <Loaded query={breakdown} rows={12}>
              {({ rows, ...rest }) =>
                rows.length ? (
                  <BreakdownList breakdown={{ ...rest, rows }} most={most} onPick={close} />
                ) : (
                  <Notice>Nothing matches that.</Notice>
                )
              }
            </Loaded>
          </div>
          {data?.total > PAGE_SIZE && (
            <Pager
              page={page}
              hasMore={page * PAGE_SIZE < data.total}
              onPage={setPage}
              note={`${formatExact((page - 1) * PAGE_SIZE + 1)} to ${formatExact(
                Math.min(page * PAGE_SIZE, data.total),
              )} of ${formatExact(data.total)}`}
            />
          )}
        </>
      )}
    </Dialog>
  );
}

/** Under anything that is cut short: shows the whole of it. */
export function MoreButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={styles.more} onClick={onClick}>
      {children}
    </button>
  );
}

export function Pager({
  page,
  hasMore,
  note,
  onPage,
}: {
  page: number;
  hasMore: boolean;
  note: string;
  onPage: (page: number) => void;
}) {
  return (
    <div className={styles.pager}>
      <span>{note}</span>
      <IconButton
        icon="left"
        label="Page before"
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      />
      <IconButton
        icon="right"
        label="Next page"
        disabled={!hasMore}
        onClick={() => onPage(page + 1)}
      />
    </div>
  );
}
