'use client';
import { useState } from 'react';
import type { InsightsGrowthResponse, InsightsSummaryResponse } from '@/app/api/insights/schemas';
import type { PanelDefinition } from '@/lib/insights/panels';
import { MoreButton } from './BreakdownPanel';
import { ChartTable, type ColumnSeries, ColumnsChart } from './charts';
import { useInsightsContext } from './context';
import { useInsights, useWidth } from './data';
import { formatExact, formatHour, isStillFilling, nameBucket } from './format';
import { Loaded, Panel } from './Panel';
import { IconButton, Notice, Segments } from './pieces';
import styles from './timePanels.module.css';

function TableToggle({ isTable, onToggle }: { isTable: boolean; onToggle: () => void }) {
  return (
    <IconButton
      icon={isTable ? 'chart' : 'table'}
      label={isTable ? 'Show as a chart' : 'Show as a table'}
      onClick={onToggle}
    />
  );
}

const REST = 'Other versions';

/** A point on the ramp from the newest version, at 0, to the oldest, at 1. */
function getShade(age: number) {
  const step = Math.min(3, Math.floor(age * 4));
  const between = Math.round((age * 4 - step) * 100);

  return `color-mix(in oklab, var(--ramp-${step + 2}) ${between}%, var(--ramp-${step + 1}))`;
}

/** Newest darkest, so a release can be watched taking over. What is too small to draw is gray. */
function getVersionSeries(versions: InsightsSummaryResponse['versions']): ColumnSeries[] {
  const last = Math.max(1, versions.filter(({ label }) => label !== REST).length - 1);

  return versions.map(({ label, series }, index) => ({
    label,
    values: series,
    color: label === REST ? 'var(--ramp-rest)' : getShade(index / last),
  }));
}

export function VersionHistoryPanel({ panel }: { panel: PanelDefinition }) {
  const { summary } = useInsightsContext();
  const [isTable, setIsTable] = useState(false);

  return (
    <Panel
      panel={panel}
      actions={<TableToggle isTable={isTable} onToggle={() => setIsTable(!isTable)} />}
    >
      <Loaded query={summary}>
        {({ range, versions }) => {
          const series = getVersionSeries(versions ?? []);
          const isFilling = isStillFilling(range);

          if (!series.length) {
            return <Notice>Nothing in this range.</Notice>;
          }

          return isTable ? (
            <ChartTable
              heading="When"
              columns={series.map(({ label }) => label)}
              rows={range.buckets
                .map((bucket, index) => ({
                  name: nameBucket(bucket, range.unit),
                  values: series.map(({ values }) => formatExact(values[index])),
                }))
                .reverse()}
            />
          ) : (
            <ColumnsChart
              label="Users on each version"
              bucketUnit={range.unit}
              buckets={range.buckets}
              series={series}
              total="users in all"
              legend={<RampLegend from="Older" to="Newer" />}
              note={index => (isFilling && index === range.buckets.length - 1 ? ', so far' : null)}
              height={236}
            />
          );
        }}
      </Loaded>
    </Panel>
  );
}

function useGrowth() {
  const { app, query, view } = useInsightsContext();

  return useInsights<InsightsGrowthResponse>(app, 'growth', {
    timezone: query.timezone,
    ...view.filters,
  });
}

export function GrowthPanel({ panel }: { panel: PanelDefinition }) {
  const growth = useGrowth();
  const [unit, setUnit] = useState<'weekly' | 'monthly'>('weekly');
  const [isTable, setIsTable] = useState(false);

  return (
    <Panel
      panel={panel}
      actions={
        <>
          <Segments
            label="Count by"
            options={[
              { value: 'weekly', label: 'Weeks' },
              { value: 'monthly', label: 'Months' },
            ]}
            value={unit}
            onChange={setUnit}
          />
          <TableToggle isTable={isTable} onToggle={() => setIsTable(!isTable)} />
        </>
      }
    >
      <Loaded query={growth}>
        {data => {
          const periods = data[unit];
          const bucketUnit = unit === 'weekly' ? 'week' : 'month';

          if (!periods.length) {
            return <Notice>No installs to count yet.</Notice>;
          }

          return isTable ? (
            <ChartTable
              heading={unit === 'weekly' ? 'Week of' : 'Month'}
              columns={['New', 'Returning', 'Active']}
              rows={periods
                .map(({ start, active, new: added }) => ({
                  name: nameBucket(start, bucketUnit).replace('Week of ', ''),
                  values: [
                    added === null ? '-' : formatExact(added),
                    added === null ? '-' : formatExact(active - added),
                    formatExact(active),
                  ],
                }))
                .reverse()}
            />
          ) : (
            <ColumnsChart
              label="New and returning installs"
              bucketUnit={bucketUnit}
              buckets={periods.map(({ start }) => start)}
              series={[
                {
                  label: 'New',
                  color: 'var(--ramp-2)',
                  values: periods.map(period => period.new ?? 0),
                },
                {
                  label: 'Returning',
                  color: 'var(--ramp-5)',
                  values: periods.map(({ active, new: added }) => active - (added ?? 0)),
                },
              ]}
              total="active"
              note={index =>
                periods[index].new === null
                  ? ', when counting began'
                  : index === periods.length - 1
                    ? ', so far'
                    : null
              }
            />
          );
        }}
      </Loaded>
    </Panel>
  );
}

const SHOWN_WEEKS = 12;

/** What the retention table's two label columns take, and each week beside them. */
const LABELS_WIDTH = 158;
const WEEK_WIDTH = 42;

/** The weeks that fit. Week 0 is the first to go, being 100% in every row, and then the last ones. */
export function getFittingWeeks(count: number, width: number) {
  const room = Math.max(1, Math.floor((width - LABELS_WIDTH) / WEEK_WIDTH));
  const first = Number(room < count && count > 1);

  return Array.from({ length: Math.min(room, count - first) }, (_, index) => index + first);
}

function RetentionTable({ cohorts }: { cohorts: InsightsGrowthResponse['cohorts'] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const count = Math.max(0, ...cohorts.map(({ retained }) => retained.length));
  const weeks = getFittingWeeks(count, width);
  const last = weeks.at(-1);

  return (
    <div ref={ref}>
      {width > 0 && (
        <table className={styles.retention}>
          <thead>
            <tr>
              <th scope="col">First seen</th>
              <th scope="col">Installs</th>
              {weeks.map(week => (
                <th key={week} scope="col">
                  {week ? `+${week}` : 'Week 0'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cohorts.map(({ start, size, retained, isBaseline }) => (
              <tr key={start}>
                <th scope="row">
                  {nameBucket(start, 'day').replace(/^\w+,? /, '')}
                  {isBaseline && <small>Already here</small>}
                </th>
                <td>{formatExact(size)}</td>
                {weeks.map(week => {
                  const active = retained[week];
                  const share = active === undefined ? null : (active / size) * 100;
                  const isOpen = week > 0 && week === retained.length - 1;

                  return (
                    <td key={week}>
                      {share !== null && (
                        <span
                          data-open={isOpen || undefined}
                          data-strong={share >= 55 || undefined}
                          style={{ '--share': `${share.toFixed(0)}%` } as React.CSSProperties}
                          title={`${formatExact(active)} of ${formatExact(size)}${
                            isOpen ? ', this week so far' : ''
                          }`}
                        >
                          {share.toFixed(0)}%
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {width > 0 && last < count - 1 && (
        <p className={styles.caption}>
          Up to week {last} of {count - 1}. A wider window shows the rest.
        </p>
      )}
    </div>
  );
}

export function RetentionPanel({ panel }: { panel: PanelDefinition }) {
  const growth = useGrowth();
  const [isAll, setIsAll] = useState(false);
  const cohorts = growth.data?.cohorts ?? [];

  return (
    <Panel
      panel={panel}
      footer={
        cohorts.length > SHOWN_WEEKS && (
          <MoreButton onClick={() => setIsAll(!isAll)}>
            {isAll ? `Last ${SHOWN_WEEKS} weeks` : `All ${cohorts.length} weeks`}
          </MoreButton>
        )
      }
    >
      <Loaded query={growth}>
        {data => {
          const shown = (isAll ? data.cohorts : data.cohorts.slice(-SHOWN_WEEKS)).toReversed();

          return shown.length ? (
            <RetentionTable cohorts={shown} />
          ) : (
            <Notice>No installs to follow yet.</Notice>
          );
        }}
      </Loaded>
    </Panel>
  );
}

function RampLegend({ from, to }: { from: string; to: string }) {
  return (
    <p className={styles.scale}>
      {from}
      {[1, 0.75, 0.5, 0.25, 0].map(age => (
        <i key={age} style={{ background: getShade(age) }} />
      ))}
      {to}
    </p>
  );
}

/**
 * How dark each hour is, from the quietest to the busy ones. One burst, such as a launch day, would
 * otherwise fade the rest of the week to the same pale shade, so the top twentieth all read as full.
 */
export function getHourShares(hours: number[][]) {
  const sorted = hours.flat().sort((first, second) => first - second);
  const quiet = sorted[0];
  const busy = Math.max(quiet + 1, sorted[Math.floor(sorted.length * 0.95)]);

  return hours.map(row =>
    row.map(users => (users ? 8 + Math.min(1, (users - quiet) / (busy - quiet)) * 92 : 0)),
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function HoursPanel({ panel }: { panel: PanelDefinition }) {
  const { summary, people } = useInsightsContext();
  const [active, setActive] = useState<{ day: number; hour: number } | null>(null);

  return (
    <Panel panel={panel}>
      <Loaded query={summary}>
        {({ hours }) => {
          const shares = getHourShares(hours);

          return (
            <>
              <table className={styles.hours} onPointerLeave={() => setActive(null)}>
                <thead>
                  <tr>
                    <th>
                      <span className="sr-only">Day</span>
                    </th>
                    {hours[0].map((_, hour) => (
                      <th key={hour} scope="col">
                        <span className={hour % 6 ? 'sr-only' : undefined}>{formatHour(hour)}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {hours.map((row, day) => (
                    <tr key={DAYS[day]}>
                      <th scope="row">{DAYS[day]}</th>
                      {row.map((users, hour) => (
                        <td
                          key={hour}
                          style={
                            {
                              '--share': `${shares[day][hour].toFixed(0)}%`,
                            } as React.CSSProperties
                          }
                          onPointerEnter={() => setActive({ day, hour })}
                        >
                          <span className="sr-only">{users}</span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={styles.caption}>
                {active ? (
                  <>
                    <b>{formatExact(hours[active.day][active.hour])}</b> {people.toLowerCase()},{' '}
                    {DAYS[active.day]} {formatHour(active.hour)} to {formatHour(active.hour + 1)}
                  </>
                ) : (
                  <span className={styles.scale}>
                    Fewer
                    {[8, 31, 54, 77, 100].map(share => (
                      <i key={share} style={{ '--share': `${share}%` } as React.CSSProperties} />
                    ))}
                    More
                  </span>
                )}
              </p>
            </>
          );
        }}
      </Loaded>
    </Panel>
  );
}
