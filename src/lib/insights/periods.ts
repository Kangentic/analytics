import type { InsightsApp } from './apps';

/** The date ranges the page offers, all ending now. A custom range uses startAt and endAt. */
export const INSIGHTS_PERIODS = ['24h', '7d', '30d', '90d', '12mo'] as const;

export type InsightsPeriod = (typeof INSIGHTS_PERIODS)[number];

export const DEFAULT_INSIGHTS_PERIOD: InsightsPeriod = '24h';

export const INSIGHTS_COMPARE = ['prev', 'yoy', 'none'] as const;

export type InsightsCompare = (typeof INSIGHTS_COMPARE)[number];

export const INSIGHTS_UNITS = ['hour', 'day', 'week', 'month'] as const;

export type InsightsUnit = (typeof INSIGHTS_UNITS)[number];

/**
 * How recently someone must have been seen to count as here now. The desktop app reports about once
 * an hour while it runs, so five minutes would miss nearly everyone who has it open.
 */
export const LIVE_MINUTES: Record<InsightsApp, number> = { website: 5, desktop: 60, mobile: 5 };
