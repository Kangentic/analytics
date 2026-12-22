import { hasPermission } from '@/lib/auth';
import { PERMISSIONS } from '@/lib/constants';
import { PANELS, type PanelPlacement, resolveLayout } from '@/lib/insights/panels';
import { type InsightsRequest, parseInsightsRequest } from '@/lib/insights/request';
import { badRequest, forbidden, json } from '@/lib/response';
import {
  deleteInsightsLayout,
  getInsightsLayout,
  saveInsightsLayout,
} from '@/queries/prisma/insightsLayout';
import {
  type InsightsLayoutResponse,
  insightsLayoutBodySchema,
  insightsLayoutQuerySchema,
} from '../../schemas';

type Context = { params: Promise<{ app: string }> };

const canEdit = ({ user }: InsightsRequest['auth']) =>
  user.isAdmin || hasPermission(user.role, PERMISSIONS.websiteUpdate);

const cannotEdit = () =>
  forbidden({ message: 'This account can only view, so it has no layout of its own to change.' });

function describeLayout({ app, auth }: InsightsRequest, saved: PanelPlacement[] | null) {
  const panels = new Map(PANELS[app].map(panel => [panel.id, panel]));

  return json({
    app,
    isDefault: saved === null,
    canEdit: canEdit(auth),
    panels: resolveLayout(app, saved).map(({ id, size, hidden }) => {
      const { title, sizes } = panels.get(id);

      return { id, title, size, sizes: [...sizes], hidden };
    }),
  } satisfies InsightsLayoutResponse);
}

export async function GET(request: Request, { params }: Context) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsLayoutQuerySchema,
  );

  if (error) {
    return error;
  }

  return describeLayout(insights, await getInsightsLayout(insights.auth.user.id, insights.app));
}

export async function PUT(request: Request, { params }: Context) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsLayoutBodySchema,
  );

  if (error) {
    return error;
  }

  const { app, auth, body } = insights;

  if (!canEdit(auth)) {
    return cannotEdit();
  }

  const panels = new Map(PANELS[app].map(panel => [panel.id, panel]));
  const seen = new Set<string>();

  // Reading a saved layout forgives a panel a release took away. Writing one does not, so a
  // misspelled id is an answer to act on rather than a change that quietly did nothing.
  for (const { id, size } of body.panels) {
    if (!panels.has(id)) {
      return badRequest({
        message: `${app} has no "${id}" panel. It has ${[...panels.keys()].join(', ')}.`,
      });
    }

    if (seen.has(id)) {
      return badRequest({ message: `The "${id}" panel is listed twice.` });
    }

    if (size && !panels.get(id).sizes.includes(size)) {
      return badRequest({
        message: `The "${id}" panel can be ${panels.get(id).sizes.join(', ')}, not ${size}.`,
      });
    }

    seen.add(id);
  }

  const layout = resolveLayout(
    app,
    body.panels.map(({ id, size, hidden = false }) => ({
      id,
      size: size ?? panels.get(id).size,
      hidden,
    })),
  );

  await saveInsightsLayout(auth.user.id, app, layout);

  return describeLayout(insights, layout);
}

export async function DELETE(request: Request, { params }: Context) {
  const { error, request: insights } = await parseInsightsRequest(request, params);

  if (error) {
    return error;
  }

  if (!canEdit(insights.auth)) {
    return cannotEdit();
  }

  await deleteInsightsLayout(insights.auth.user.id, insights.app);

  return describeLayout(insights, null);
}
