'use client';
import { useState } from 'react';
import type {
  InsightsLiveResponse,
  InsightsSessionResponse,
  InsightsSessionsResponse,
  InsightsSessionTimelineResponse,
} from '@/app/api/insights/schemas';
import type { InsightsApp } from '@/lib/insights/apps';
import { formatDuration } from '@/lib/insights/duration';
import type { PanelDefinition } from '@/lib/insights/panels';
import styles from './activityPanels.module.css';
import { MoreButton, Pager } from './BreakdownPanel';
import { useInsightsContext } from './context';
import { useInsights } from './data';
import { formatAgo, formatClock, formatExact, formatMoment } from './format';
import { Loaded, Panel } from './Panel';
import { Dialog, LiveDot, Notice, ValueIcon } from './pieces';

/** Shared by the header's count and the panel, which ask once between them. */
export function useLive(app: InsightsApp) {
  return useInsights<InsightsLiveResponse>(app, 'live', {}, { refetchInterval: 30_000 });
}

export function describeWindow(minutes: number) {
  return minutes === 60 ? 'in the last hour' : `in the last ${minutes} minutes`;
}

/** What an event says about where it happened, which is not the same thing in every app. */
const PLACE: Record<InsightsApp, string> = {
  website: 'Page',
  desktop: 'Version',
  mobile: 'Screen',
};

const LATEST_ROWS = 8;

/** The last things that happened, cut short like every other list, with who is here in its heading. */
export function LivePanel({ panel }: { panel: PanelDefinition }) {
  const { app } = useInsightsContext();
  const live = useLive(app);
  const [isOpen, setIsOpen] = useState(false);
  const { data } = live;

  return (
    <Panel
      panel={panel}
      actions={
        data && (
          <p className={styles.now} title={describeWindow(data.minutes)}>
            <LiveDot isOn={data.users > 0} />
            <b>{formatExact(data.users)}</b> active now
          </p>
        )
      }
      footer={
        data?.events.length > LATEST_ROWS && (
          <MoreButton onClick={() => setIsOpen(true)}>
            Latest {formatExact(data.events.length)}
          </MoreButton>
        )
      }
    >
      <Loaded query={live}>
        {({ events }) =>
          events.length ? (
            <EventList events={events.slice(0, LATEST_ROWS)} />
          ) : (
            <Notice>Nothing has happened yet.</Notice>
          )
        }
      </Loaded>
      {isOpen && (
        <Dialog isFitted title={panel.title} onClose={() => setIsOpen(false)}>
          <div className={styles.here}>
            <p className={styles.now}>
              <LiveDot isOn={data.users > 0} />
              <b>{formatExact(data.users)}</b> active {describeWindow(data.minutes)}
            </p>
            {data.countries.length > 0 && (
              <ul aria-label="Countries">
                {data.countries.map(({ value, label, users }) => (
                  <li key={value ?? ''} title={label}>
                    <ValueIcon dimension="country" value={value} />
                    <span className="sr-only">{label}</span>
                    {!value && 'Not known'} {formatExact(users)}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={styles.whole} tabIndex={0} role="group" aria-label="Events">
            <EventList events={data.events} isWhole />
          </div>
        </Dialog>
      )}
    </Panel>
  );
}

function EventList({
  events,
  isWhole,
}: {
  events: InsightsLiveResponse['events'];
  /** Shown in full, where there is room for the time itself. */
  isWhole?: boolean;
}) {
  const { app } = useInsightsContext();

  return (
    <div className={styles.latest}>
      <div>
        <span>Event</span>
        <span>{PLACE[app]}</span>
        <span>When</span>
      </div>
      <ol>
        {events.map(({ at, label, where, country, countryName }, index) => (
          <li
            key={`${at} ${index}`}
            title={[label, where, countryName, formatMoment(at)].filter(Boolean).join(', ')}
          >
            <span>
              <ValueIcon dimension="country" value={country} />
              {countryName && <span className="sr-only">{countryName}</span>}
            </span>
            <span>{label}</span>
            <span>{where}</span>
            <time dateTime={at}>{isWhole ? formatMoment(at) : formatAgo(at)}</time>
          </li>
        ))}
      </ol>
    </div>
  );
}

const WORDS = {
  desktop: { agentSessions: 'Agents', tasks: 'Tasks' },
  mobile: { agentSessions: 'Messages', tasks: 'Prompts' },
  website: { agentSessions: '', tasks: '' },
} satisfies Record<InsightsApp, { agentSessions: string; tasks: string }>;

function SessionLength({ seconds, isExact }: InsightsSessionResponse) {
  if (!isExact && !seconds) {
    return 'Not known';
  }

  return isExact ? (
    formatDuration(seconds)
  ) : (
    <span title="At least this long: nothing said when it ended">{formatDuration(seconds)}+</span>
  );
}

const PAGE_SIZE = 10;

export function SessionsPanel({ panel }: { panel: PanelDefinition }) {
  const { app, query } = useInsightsContext();
  const key = JSON.stringify(query);
  const [at, setAt] = useState({ key, page: 1 });
  const [openId, setOpenId] = useState<string | null>(null);
  // A new range or filter starts again from the newest.
  const page = at.key === key ? at.page : 1;
  const sessions = useInsights<InsightsSessionsResponse>(app, 'sessions', {
    ...query,
    limit: String(PAGE_SIZE),
    offset: String((page - 1) * PAGE_SIZE),
  });
  const words = WORDS[app];

  return (
    <Panel
      panel={panel}
      footer={
        sessions.data?.sessions.length > 0 && (
          <Pager
            page={page}
            hasMore={sessions.data.hasMore}
            note={`Page ${page}`}
            onPage={to => setAt({ key, page: to })}
          />
        )
      }
    >
      <Loaded query={sessions} rows={10}>
        {({ sessions: rows }) =>
          rows.length ? (
            <table className={styles.sessions}>
              <thead>
                <tr>
                  <th scope="col">Started</th>
                  <th scope="col">Where</th>
                  <th scope="col" data-wide>
                    System
                  </th>
                  <th scope="col" data-wide>
                    Version
                  </th>
                  <th scope="col" data-number>
                    Length
                  </th>
                  <th scope="col" data-number data-middle>
                    {words.agentSessions}
                  </th>
                  <th scope="col" data-number data-middle>
                    {words.tasks}
                  </th>
                  <th scope="col" data-number data-middle>
                    Errors
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(session => (
                  <tr key={session.id}>
                    <td>
                      <button type="button" onClick={() => setOpenId(session.id)}>
                        {formatMoment(session.startedAt)}
                      </button>
                    </td>
                    <td>
                      <span className={styles.place}>
                        <ValueIcon dimension="country" value={session.country} />
                        <span>{session.place}</span>
                      </span>
                    </td>
                    <td data-wide>{session.system}</td>
                    <td data-wide>{session.version}</td>
                    <td data-number>
                      <SessionLength {...session} />
                      {session.ending === 'crashed' && <small>Crashed</small>}
                    </td>
                    <td data-number data-middle>
                      <Tally value={session.agentSessions} />
                    </td>
                    <td data-number data-middle>
                      <Tally value={session.tasks} />
                    </td>
                    <td data-number data-middle>
                      <Tally value={session.errors} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Notice>No sessions in this range.</Notice>
          )
        }
      </Loaded>
      {openId && <SessionDialog id={openId} onClose={() => setOpenId(null)} />}
    </Panel>
  );
}

function Tally({ value }: { value: number }) {
  return value ? formatExact(value) : <span className={styles.none}>0</span>;
}

type SessionEvent = InsightsSessionTimelineResponse['events'][number];

/** Runs of the same event with nothing to tell apart become one line with a count. */
export function groupEvents(events: SessionEvent[]) {
  const groups: (SessionEvent & { times: number })[] = [];

  for (const event of events) {
    const last = groups.at(-1);

    if (last?.name === event.name && !last.details.length && !event.details.length) {
      last.times += 1;
    } else {
      groups.push({ ...event, times: 1 });
    }
  }

  return groups;
}

function SessionDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { app } = useInsightsContext();
  const timeline = useInsights<InsightsSessionTimelineResponse>(app, `sessions/${id}`);

  return (
    <Dialog isSheet title="Session" onClose={onClose}>
      <div className={styles.timeline}>
        <Loaded query={timeline} rows={10}>
          {({ session, events, isCut }) => (
            <>
              <dl className={styles.facts}>
                {[
                  ['Started', formatMoment(session.startedAt)],
                  ['Length', <SessionLength key="length" {...session} />],
                  ['Ended', { clean: 'Closed', crashed: 'Crashed' }[session.ending] ?? 'Not known'],
                  ['Where', session.place],
                  ['System', session.system],
                  ['Version', session.version ?? 'Not known'],
                ].map(([label, value]) => (
                  <div key={String(label)}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <ol>
                {groupEvents(events).map(({ at, label, details, times }, index) => (
                  <li key={`${at} ${index}`}>
                    <time dateTime={at}>{formatClock(at)}</time>
                    <div>
                      {label}
                      {times > 1 && <small> {times} times</small>}
                      {details.length > 0 && (
                        <p>
                          {details.map(detail => `${detail.label}: ${detail.value}`).join(', ')}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
              {isCut && <Notice>There is more. These are the first {events.length} events.</Notice>}
            </>
          )}
        </Loaded>
      </div>
    </Dialog>
  );
}
