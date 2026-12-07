import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useDateRange, useMessages, useTimezone } from '@/components/hooks';
import { useEventStatsQuery } from '@/components/hooks/queries/useEventStatsQuery';
import { MetricCard } from '@/components/metrics/MetricCard';
import { MetricsBar } from '@/components/metrics/MetricsBar';
import { selectMetrics } from '@/components/metrics/selectMetrics';
import { formatLongNumber } from '@/lib/format';

export function EventsMetricsBar({
  websiteId,
  metrics: selectedMetrics,
}: {
  websiteId: string;
  metrics?: string[];
}) {
  const { timezone } = useTimezone();
  const { isAllTime, hasComparison } = useDateRange({ timezone });
  const { t, labels, getErrorMessage } = useMessages();
  const { data, isLoading, isFetching, error } = useEventStatsQuery({
    websiteId,
  });

  const { events, visitors, visits, uniqueEvents, comparison } = data || {};

  const metrics = data
    ? selectMetrics(
        [
          {
            id: 'visitors',
            value: visitors,
            label: t(labels.visitors),
            change: visitors - comparison.visitors,
            formatValue: formatLongNumber,
          },
          {
            id: 'visits',
            value: visits,
            label: t(labels.visits),
            change: visits - comparison.visits,
            formatValue: formatLongNumber,
          },
          {
            id: 'events',
            value: events,
            label: t(labels.events),
            change: events - comparison.events,
            formatValue: formatLongNumber,
          },
          {
            id: 'uniqueEvents',
            value: uniqueEvents,
            label: t(labels.uniqueEvents),
            change: uniqueEvents - comparison.uniqueEvents,
            formatValue: formatLongNumber,
          },
        ],
        selectedMetrics,
      )
    : null;

  return (
    <LoadingPanel
      data={metrics}
      isLoading={isLoading}
      isFetching={isFetching}
      error={getErrorMessage(error)}
      minHeight="136px"
    >
      <MetricsBar>
        {metrics?.map(({ id, label, value, change, formatValue }) => {
          return (
            <MetricCard
              key={id}
              value={value}
              label={label}
              change={change}
              formatValue={formatValue}
              showChange={!isAllTime && hasComparison}
            />
          );
        })}
      </MetricsBar>
    </LoadingPanel>
  );
}
