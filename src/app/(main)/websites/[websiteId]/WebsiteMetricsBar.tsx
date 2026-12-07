import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useDateRange, useMessages, useTimezone } from '@/components/hooks';
import { useWebsiteStatsQuery } from '@/components/hooks/queries/useWebsiteStatsQuery';
import { MetricCard } from '@/components/metrics/MetricCard';
import { MetricsBar } from '@/components/metrics/MetricsBar';
import { selectMetrics } from '@/components/metrics/selectMetrics';
import { formatLongNumber, formatShortTime } from '@/lib/format';

interface WebsiteMetric {
  id: string;
  label: string;
  value: number;
  prev?: number;
  change: number;
  formatValue: (n: number) => string;
  reverseColors?: boolean;
}

export function WebsiteMetricsBar({
  websiteId,
  compareMode,
  metrics: selectedMetrics,
}: {
  websiteId: string;
  showChange?: boolean;
  compareMode?: boolean;
  metrics?: string[];
}) {
  const { timezone } = useTimezone();
  const { isAllTime, dateCompare, hasComparison } = useDateRange({ timezone });
  const { t, labels, getErrorMessage } = useMessages();
  const { data, isLoading, isFetching, error } = useWebsiteStatsQuery({
    websiteId,
    compare: compareMode ? dateCompare?.compare : undefined,
  });

  const { pageviews, visitors, visits, bounces, totaltime, comparison } = data || {};

  const metrics: WebsiteMetric[] | null = data
    ? selectMetrics<WebsiteMetric>(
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
          {
            id: 'bounceRate',
            label: t(labels.bounceRate),
            value: (Math.min(visits, bounces) / visits) * 100,
            prev: (Math.min(comparison.visits, comparison.bounces) / comparison.visits) * 100,
            change:
              (Math.min(visits, bounces) / visits) * 100 -
              (Math.min(comparison.visits, comparison.bounces) / comparison.visits) * 100,
            formatValue: n => `${Math.round(+n)}%`,
            reverseColors: true,
          },
          {
            id: 'visitDuration',
            label: t(labels.visitDuration),
            value: totaltime / visits,
            prev: comparison.totaltime / comparison.visits,
            change: totaltime / visits - comparison.totaltime / comparison.visits,
            formatValue: n =>
              `${+n < 0 ? '-' : ''}${formatShortTime(Math.abs(~~n), ['m', 's'], ' ')}`,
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
        {metrics?.map(({ id, label, value, prev, change, formatValue, reverseColors }) => {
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
