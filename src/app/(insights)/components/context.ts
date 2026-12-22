import type { UseQueryResult } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import type {
  InsightsPropertiesResponse,
  InsightsSummaryResponse,
} from '@/app/api/insights/schemas';
import type { InsightsApp } from '@/lib/insights/apps';
import type { InsightsError } from './data';
import type { useView } from './view';

export interface InsightsContextValue extends ReturnType<typeof useView> {
  app: InsightsApp;
  /** What everyone counted is called: visitors on the website, users of an app. */
  people: 'Visitors' | 'Users';
  /** The range and the filters, as every ranged request sends them. */
  query: Record<string, string>;
  summary: UseQueryResult<InsightsSummaryResponse, InsightsError>;
  properties: UseQueryResult<InsightsPropertiesResponse, InsightsError>;
}

export const InsightsContext = createContext<InsightsContextValue>(null);

export const useInsightsContext = () => useContext(InsightsContext);
