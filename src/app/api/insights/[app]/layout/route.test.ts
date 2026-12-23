import { beforeEach, describe, expect, test, vi } from 'vitest';
import { INSIGHTS_APPS } from '@/lib/insights/apps';
import { PANELS } from '@/lib/insights/panels';
import { insightsLayoutSchema } from '../../schemas';
import { DELETE, GET, PUT } from './route';

const { checkAuth, board } = vi.hoisted(() => ({
  checkAuth: vi.fn(),
  board: { findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
}));

vi.mock('@/lib/auth', () => ({
  checkAuth,
  hasPermission: (role: string) => role !== 'view-only',
}));
vi.mock('@/permissions', () => ({ canViewWebsite: async () => true }));
vi.mock('@/lib/prisma', () => ({ default: { client: { board } } }));
vi.mock('@/lib/clickhouse', () => ({ default: {} }));
vi.mock('@/lib/load', () => ({ fetchAccount: vi.fn(), fetchWebsite: vi.fn() }));
vi.mock('@/queries/prisma', () => ({ getWebsiteSegment: vi.fn() }));

const handlers = { GET, PUT, DELETE };

async function call(method: keyof typeof handlers, app = 'desktop', body?: unknown) {
  const response = await handlers[method](
    new Request(`http://localhost/api/insights/${app}/layout`, {
      method,
      ...(body !== undefined && {
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
      }),
    }),
    { params: Promise.resolve({ app }) },
  );

  return { status: response.status, body: await response.json() };
}

const ids = (body: { panels: { id: string }[] }) => body.panels.map(({ id }) => id);
const defaults = PANELS.desktop.map(({ id }) => id);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.APP_SECRET = 'test-secret';
  checkAuth.mockResolvedValue({ user: { id: 'user-a', role: 'user', isAdmin: false } });
  board.findUnique.mockResolvedValue(null);
});

describe('/api/insights/{app}/layout', () => {
  test('is the default until one is saved', async () => {
    const { status, body } = await call('GET');

    expect(status).toBe(200);
    expect(insightsLayoutSchema.parse(body)).toEqual(body);
    expect(body).toMatchObject({ isDefault: true, canEdit: true });
    expect(ids(body)).toEqual(defaults);
  });

  test('saves under a row of its own for each account and app', async () => {
    await call('PUT', 'desktop', { panels: [] });
    await call('PUT', 'mobile', { panels: [] });
    checkAuth.mockResolvedValue({ user: { id: 'user-b', role: 'user', isAdmin: false } });
    await call('PUT', 'desktop', { panels: [] });

    const saved = board.upsert.mock.calls.map(([{ where, create }]) => ({ ...where, ...create }));

    expect(new Set(saved.map(({ id }) => id)).size).toBe(3);
    // Reading and resetting look for the row that saving wrote.
    await call('GET', 'desktop');
    await call('DELETE', 'desktop');
    expect(board.findUnique).toHaveBeenLastCalledWith({ where: { id: saved[2].id } });
    expect(board.deleteMany).toHaveBeenLastCalledWith({ where: { id: saved[2].id } });
    // The id of Umami's own dashboard row is the account's, which these must never overwrite.
    expect(saved.map(({ id }) => id)).not.toContain('user-a');
    // The type every list of boards leaves out.
    expect(saved.every(({ type }) => type === 'dashboard')).toBe(true);
    expect(saved.map(({ userId }) => userId)).toEqual(['user-a', 'user-a', 'user-b']);
  });

  test('puts the listed panels first in their order, and forgets nothing', async () => {
    const { status, body } = await call('PUT', 'desktop', {
      panels: [
        { id: 'country', size: 'full' },
        { id: 'chip', hidden: true },
      ],
    });

    expect(status).toBe(200);
    expect(body.isDefault).toBe(false);
    expect([...ids(body)].sort()).toEqual([...defaults].sort());
    expect(body.panels.find(({ id }) => id === 'country').size).toBe('full');
    expect(body.panels.find(({ id }) => id === 'chip').hidden).toBe(true);

    // What was stored reads back as what was answered.
    board.findUnique.mockResolvedValue({
      parameters: board.upsert.mock.calls[0][0].create.parameters,
    });
    expect((await call('GET')).body.panels).toEqual(body.panels);
  });

  test('says what is wrong with a layout instead of saving part of it', async () => {
    for (const [panel, message] of [
      [{ id: 'nope' }, 'has no "nope" panel'],
      [{ id: 'sessions', size: 'third' }, 'can be twoThirds, full'],
    ] as const) {
      const { status, body } = await call('PUT', 'desktop', { panels: [panel] });

      expect(status).toBe(400);
      expect(body.error.message).toContain(message);
    }

    const twice = await call('PUT', 'desktop', { panels: [{ id: 'os' }, { id: 'os' }] });

    expect(twice.status).toBe(400);
    expect(board.upsert).not.toHaveBeenCalled();
  });

  test('a view-only account reads the default and changes nothing', async () => {
    checkAuth.mockResolvedValue({ user: { id: 'user-c', role: 'view-only', isAdmin: false } });

    expect((await call('GET')).body.canEdit).toBe(false);
    expect((await call('PUT', 'desktop', { panels: [] })).status).toBe(403);
    expect((await call('DELETE')).status).toBe(403);
    expect(board.upsert).not.toHaveBeenCalled();
    expect(board.deleteMany).not.toHaveBeenCalled();
  });

  test('a share link cannot read or change one', async () => {
    checkAuth.mockResolvedValue({ shareToken: { websiteId: INSIGHTS_APPS.desktop.id } });

    expect((await call('GET')).status).toBe(403);
    expect((await call('PUT', 'desktop', { panels: [] })).status).toBe(403);
  });

  test('a row it cannot read is the default, and a reset removes it', async () => {
    board.findUnique.mockResolvedValue({ parameters: { version: 99, panels: 'x' } });
    expect((await call('GET')).body.isDefault).toBe(true);

    const { body } = await call('DELETE');

    expect(board.deleteMany).toHaveBeenCalledOnce();
    expect(body.isDefault).toBe(true);
  });
});
