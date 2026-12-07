import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useDateRange, useMessages, useTimezone } from '@/components/hooks';
import { useWebsiteStatsQuery } from '@/components/hooks/queries/useWebsiteStatsQuery';
import { MetricCard } from '@/components/metrics/MetricCard';
import { MetricsBar } from '@/components/metrics/MetricsBar';
import { selectMetrics } from '@/components/metrics/selectMetrics';
import { formatLongNumber } from '@/lib/format';

export function PixelMetricsBar({
  pixelId,
  metrics: selectedMetrics,
}: {
  pixelId: string;
  showChange?: boolean;
  compareMode?: boolean;
  metrics?: string[];
}) {
  const { timezone } = useTimezone();
  const { isAllTime, hasComparison } = useDateRange({ timezone });
  const { t, labels } = useMessages();
  const { data, isLoading, isFetching, error } = useWebsiteStatsQuery({ websiteId: pixelId });

  const { pageviews, visitors, visits, comparison } = data || {};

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
            id: 'pageviews',
            value: pageviews,
            label: t(labels.views),
            change: pageviews - comparison.pageviews,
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
      error={error}
      minHeight="136px"
    >
      <MetricsBar>
        {metrics?.map(({ id, label, value, prev, change, formatValue, reverseColors }: any) => {
          return (
            <MetricCard
              key={id}
              value={value}
              previousValue={prev}
              label={label}
              change={change}
              formatValue={formatValue}
              reverseColors={reverseColors}
              showChange={!isAllTime && hasComparison}
            />
          );
        })}
      </MetricsBar>
    </LoadingPanel>
  );
}
