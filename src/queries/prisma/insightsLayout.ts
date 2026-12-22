import { z } from 'zod';
import { BOARD_TYPES } from '@/lib/boards';
import { uuid } from '@/lib/crypto';
import { INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { PANEL_SIZES, type PanelPlacement } from '@/lib/insights/panels';
import prisma from '@/lib/prisma';

const VERSION = 1;

const storedLayoutSchema = z.object({
  version: z.literal(VERSION),
  panels: z.array(z.object({ id: z.string(), size: z.enum(PANEL_SIZES), hidden: z.boolean() })),
});

/**
 * One row per account and app, in the board table under the type every list of boards leaves out.
 * The id is worked out from both, so it needs no lookup, and it can never be the row of Umami's own
 * dashboard, whose id is the account's.
 */
const layoutId = (userId: string, app: InsightsApp) => uuid('insights-layout', userId, app);

export async function getInsightsLayout(
  userId: string,
  app: InsightsApp,
): Promise<PanelPlacement[] | null> {
  const board = await prisma.client.board.findUnique({ where: { id: layoutId(userId, app) } });
  const stored = storedLayoutSchema.safeParse(board?.parameters);

  return stored.success ? (stored.data.panels as PanelPlacement[]) : null;
}

export async function saveInsightsLayout(
  userId: string,
  app: InsightsApp,
  panels: PanelPlacement[],
) {
  const id = layoutId(userId, app);
  const parameters = {
    version: VERSION,
    panels: panels.map(({ id, size, hidden }) => ({ id, size, hidden })),
  };

  await prisma.client.board.upsert({
    where: { id },
    create: {
      id,
      userId,
      parameters,
      type: BOARD_TYPES.dashboard,
      name: `${INSIGHTS_APPS[app].name} dashboard layout`,
      description: '',
    },
    update: { parameters },
  });
}

export async function deleteInsightsLayout(userId: string, app: InsightsApp) {
  // deleteMany, because a layout that was never saved is not an error to reset.
  await prisma.client.board.deleteMany({ where: { id: layoutId(userId, app) } });
}
