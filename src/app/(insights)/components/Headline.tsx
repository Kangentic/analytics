'use client';
import { useState } from 'react';
import type { InsightsMetricResponse, InsightsRangeResponse } from '@/app/api/insights/schemas';
import { ChartTable, TrendChart } from './charts';
import { useInsightsContext } from './context';
import {
  describeChange,
  formatExact,
  formatRange,
  formatValue,
  isStillFilling,
  nameBucket,
} from './format';
import styles from './Headline.module.css';
import { Loaded } from './Panel';
import { Hint, IconButton, Notice } from './pieces';

function Metric({
  metric,
  isPicked,
  isComparable,
  onPick,
}: {
  metric: InsightsMetricResponse;
  isPicked: boolean;
  isComparable: boolean;
  onPick: () => void;
}) {
  const { label, value, previous, unit } = metric;
  const change = isComparable ? describeChange(value, previous, metric) : null;

  return (
    <button type="button" className={styles.metric} aria-pressed={isPicked} onClick={onPick}>
      <span className={styles.name}>{label}</span>
      <span
        className={styles.value}
        title={unit === 'count' && value !== null ? formatExact(value) : undefined}
      >
        {formatValue(value, unit)}
      </span>
      <span className={styles.change} data-tone={change?.tone}>
        {change?.text}
      </span>
    </button>
  );
}

function describeSince(since: string | null, range: InsightsRangeResponse) {
  if (!since || since <= range.startAt) {
    return null;
  }

  const date = new Date(since).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: range.timezone,
  });

  return `Counting began on ${date}.`;
}

/** The numbers the page leads with, and the picked one over time. */
export function Headline() {
  const { summary } = useInsightsContext();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [isTable, setIsTable] = useState(false);

  return (
    <section className={styles.headline} aria-label="Overview">
      <Loaded query={summary} rows={10}>
        {({ metrics, range, since }) => {
          const metric = metrics.find(({ id }) => id === pickedId) ?? metrics[0];
          const { buckets, unit } = range;
          // Before counting began there is nothing to draw, or to name in the key.
          const previous = since && range.previous?.endAt <= since ? null : range.previous;
          const isFilling = isStillFilling(range);

          return (
            <>
              <fieldset className={styles.metrics}>
                <legend className="sr-only">What the chart shows</legend>
                {metrics.map(each => (
                  <Metric
                    key={each.id}
                    metric={each}
                    isPicked={each === metric}
                    isComparable={previous?.isComplete ?? false}
                    onPick={() => setPickedId(each.id)}
                  />
                ))}
              </fieldset>
              <div className={styles.chart}>
                <div className={styles.caption}>
                  <h2>{metric.label}</h2>
                  <Hint>{metric.help}</Hint>
                  <p>
                    <i />
                    {formatRange(range)}
                  </p>
                  {previous && (
                    <p>
                      <i data-earlier />
                      {formatRange({ ...range, ...previous })}
                    </p>
                  )}
                  <IconButton
                    icon={isTable ? 'chart' : 'table'}
                    label={isTable ? 'Show as a chart' : 'Show as a table'}
                    onClick={() => setIsTable(!isTable)}
                  />
                </div>
                {isTable ? (
                  <ChartTable
                    heading="When"
                    columns={[metric.label, ...(previous ? ['Before'] : [])]}
                    rows={buckets
                      .map((bucket, index) => ({
                        name: nameBucket(bucket, unit),
                        values: [
                          formatValue(metric.series[index], metric.unit),
                          ...(previous
                            ? [formatValue(metric.previousSeries[index] ?? null, metric.unit)]
                            : []),
                        ],
                      }))
                      .reverse()}
                  />
                ) : (
                  <TrendChart
                    label={metric.label.toLowerCase()}
                    unit={metric.unit}
                    bucketUnit={unit}
                    buckets={buckets}
                    values={metric.series}
                    earlier={previous ? metric.previousSeries : []}
                    earlierBuckets={previous?.buckets ?? []}
                    isFilling={isFilling}
                  />
                )}
                {describeSince(since, range) && <Notice>{describeSince(since, range)}</Notice>}
              </div>
            </>
          );
        }}
      </Loaded>
    </section>
  );
}
