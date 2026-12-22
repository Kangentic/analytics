import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import type { InsightsLayoutResponse } from '@/app/api/insights/schemas';
import type { InsightsApp } from '@/lib/insights/apps';
import { type PanelPlacement, resolveLayout } from '@/lib/insights/panels';
import { getItem, setItem } from '@/lib/storage';
import { requestInsights, useInsights } from './data';

const storageKey = (app: InsightsApp) => `kangentic.insights.layout.${app}`;

/** The panel put before or after another one. Everything else keeps its order. */
export function movePanel(
  panels: PanelPlacement[],
  id: string,
  targetId: string,
  isAfter: boolean,
): PanelPlacement[] {
  const panel = panels.find(each => each.id === id);
  const others = panels.filter(each => each.id !== id);
  const target = others.findIndex(each => each.id === targetId);

  return panel && target >= 0 ? others.toSpliced(target + Number(isAfter), 0, panel) : panels;
}

/**
 * The account's layout of one view. The browser keeps a copy to draw from at once, since panels
 * that change places a moment after the page opens are worse than a layout a moment out of date.
 */
export function useLayout(app: InsightsApp) {
  const client = useQueryClient();
  const [stored] = useState<InsightsLayoutResponse | undefined>(() => getItem(storageKey(app)));
  const layout = useInsights<InsightsLayoutResponse>(
    app,
    'layout',
    {},
    { initialData: stored, initialDataUpdatedAt: 0 },
  );
  const { data } = layout;

  useEffect(() => {
    if (data) {
      setItem(storageKey(app), data);
    }
  }, [app, data]);

  /** Saves a layout, or with none goes back to the default, and to whatever later becomes it. */
  const save = useCallback(
    async (panels: PanelPlacement[] | null) => {
      const saved = await requestInsights<InsightsLayoutResponse>(
        `${app}/layout`,
        panels
          ? {
              method: 'PUT',
              body: JSON.stringify({
                panels: panels.map(({ id, size, hidden }) => ({ id, size, hidden })),
              }),
            }
          : { method: 'DELETE' },
      );

      client.setQueryData(['insights', app, 'layout', {}], saved);
    },
    [app, client],
  );

  return {
    // Checked again here: the copy may be from before a release that changed the panels.
    panels: resolveLayout(app, Array.isArray(data?.panels) ? data.panels : null),
    isReady: Boolean(data) || layout.isError,
    canEdit: data?.canEdit ?? false,
    save,
  };
}
