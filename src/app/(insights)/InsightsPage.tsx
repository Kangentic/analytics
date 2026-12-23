'use client';
import { type ComponentType, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type {
  InsightsPropertiesResponse,
  InsightsSummaryResponse,
} from '@/app/api/insights/schemas';
import { type InsightsApp, LAST_INSIGHTS_APP_KEY } from '@/lib/insights/apps';
import { getPanelsById, type PanelDefinition, type SpecialPanelId } from '@/lib/insights/panels';
import { setItem } from '@/lib/storage';
import { LivePanel, SessionsPanel } from './components/activityPanels';
import { BreakdownPanel } from './components/BreakdownPanel';
import { InsightsContext } from './components/context';
import { useInsights } from './components/data';
import { Headline } from './components/Headline';
import { PanelBoundary, WhenSeen } from './components/Panel';
import { Icon } from './components/pieces';
import { getDeviceTimezone, usePreferences } from './components/preferences';
import { Toolbar } from './components/Toolbar';
import { TopBar } from './components/TopBar';
import {
  GrowthPanel,
  HoursPanel,
  RetentionPanel,
  VersionHistoryPanel,
} from './components/timePanels';
import { useLayout } from './components/useLayout';
import { getQuery, useView } from './components/view';
import styles from './InsightsPage.module.css';

/** Fetched when someone starts to edit, which is rarely. */
const LayoutEditor = lazy(() => import('./components/LayoutEditor'));

type PanelComponent = ComponentType<{ panel: PanelDefinition }>;

/** Panels that are more than one dimension's rows. */
const SPECIAL_PANELS: Record<SpecialPanelId, PanelComponent> = {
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
  const { timezone } = usePreferences();
  const query = useMemo(() => getQuery(view, timezone ?? getDeviceTimezone()), [view, timezone]);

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

  const panels = getPanelsById(app);
  const layout = useLayout(app);
  const [isEditing, setIsEditing] = useState(false);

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
          {isEditing ? (
            <Suspense>
              <LayoutEditor
                app={app}
                panels={layout.panels}
                onSave={layout.save}
                onClose={() => setIsEditing(false)}
              />
            </Suspense>
          ) : (
            <>
              <Toolbar>
                {layout.canEdit && (
                  <button type="button" className={styles.edit} onClick={() => setIsEditing(true)}>
                    <Icon name="sliders" /> Edit layout
                  </button>
                )}
              </Toolbar>
              <Headline />
              <div className={styles.container}>
                <div className={styles.grid}>
                  {layout.isReady &&
                    layout.panels
                      .filter(({ hidden }) => !hidden)
                      .map(({ id, size }) => {
                        const Content: PanelComponent = SPECIAL_PANELS[id] ?? BreakdownPanel;
                        const panel = panels.get(id);
                        const content = (
                          <PanelBoundary panel={panel}>
                            <Content panel={panel} />
                          </PanelBoundary>
                        );

                        return (
                          <div key={id} id={`panel-${id}`} data-size={size}>
                            {LATE_PANELS.has(id) ? <WhenSeen>{content}</WhenSeen> : content}
                          </div>
                        );
                      })}
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </InsightsContext>
  );
}
