/** The date ranges the page offers, all ending now. A custom range uses startAt and endAt. */
export const INSIGHTS_PERIODS = ['24h', '7d', '30d', '90d', '12mo'] as const;

export type InsightsPeriod = (typeof INSIGHTS_PERIODS)[number];

export const DEFAULT_INSIGHTS_PERIOD: InsightsPeriod = '30d';

export const INSIGHTS_COMPARE = ['prev', 'yoy', 'none'] as const;

export type InsightsCompare = (typeof INSIGHTS_COMPARE)[number];

export const INSIGHTS_UNITS = ['hour', 'day', 'week', 'month'] as const;

export type InsightsUnit = (typeof INSIGHTS_UNITS)[number];
