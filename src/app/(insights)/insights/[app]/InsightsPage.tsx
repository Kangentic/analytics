'use client';
import { type ComponentType, useEffect, useMemo } from 'react';
import type {
  InsightsPropertiesResponse,
  InsightsSummaryResponse,
} from '@/app/api/insights/schemas';
import { type InsightsApp, LAST_INSIGHTS_APP_KEY } from '@/lib/insights/apps';
import { PANELS, type PanelDefinition, resolveLayout } from '@/lib/insights/panels';
import { setItem } from '@/lib/storage';
import { LivePanel, SessionsPanel } from '../../components/activityPanels';
import { BreakdownPanel } from '../../components/BreakdownPanel';
import { InsightsContext } from '../../components/context';
import { useInsights } from '../../components/data';
import { Headline } from '../../components/Headline';
import { WhenSeen } from '../../components/Panel';
import { Toolbar } from '../../components/Toolbar';
import { TopBar } from '../../components/TopBar';
import {
  GrowthPanel,
  HoursPanel,
  RetentionPanel,
  VersionHistoryPanel,
} from '../../components/timePanels';
import { getQuery, useView } from '../../components/view';
import styles from './InsightsPage.module.css';

/** Panels that are more than one dimension's rows. */
const SPECIAL_PANELS: Record<string, ComponentType<{ panel: PanelDefinition }>> = {
  growth: GrowthPanel,
  hours: HoursPanel,
  live: LivePanel,
  retention: RetentionPanel,
  sessions: SessionsPanel,
  versionHistory: VersionHistoryPanel,
};

/** These ask for more than the page already has, so they wait until they are nearly on screen. */
const LATE_PANELS = new Set(['growth', 'retention', 'sessions']);

const ROWS = '8';

export function InsightsPage({ app }: { app: InsightsApp }) {
  const viewState = useView(app);
  const { view } = viewState;
  const query = useMemo(() => getQuery(view), [view]);

  // Both at once, straight away: neither waits for the other or for a check of who is asking.
  const summary = useInsights<InsightsSummaryResponse>(app, 'summary', {
    ...query,
    compare: view.compare,
    limit: ROWS,
  });
  const properties = useInsights<InsightsPropertiesResponse>(app, 'properties', {
    ...query,
    limit: ROWS,
  });

  useEffect(() => setItem(LAST_INSIGHTS_APP_KEY, app), [app]);

  const panels = new Map(PANELS[app].map(panel => [panel.id, panel]));
  const layout = resolveLayout(app);

  return (
    <InsightsContext
      value={{
        ...viewState,
        app,
        query,
        summary,
        properties,
        people: app === 'website' ? 'Visitors' : 'Users',
      }}
    >
      <div className={styles.page}>
        <TopBar />
        <main>
          <Toolbar />
          <Headline />
          <div className={styles.container}>
            <div className={styles.grid}>
              {layout
                .filter(({ hidden }) => !hidden)
                .map(({ id, size }) => {
                  const Content = SPECIAL_PANELS[id] ?? BreakdownPanel;
                  const content = <Content panel={panels.get(id)} />;

                  return (
                    <div key={id} id={`panel-${id}`} data-size={size}>
                      {LATE_PANELS.has(id) ? <WhenSeen>{content}</WhenSeen> : content}
                    </div>
                  );
                })}
            </div>
          </div>
        </main>
      </div>
    </InsightsContext>
  );
}
