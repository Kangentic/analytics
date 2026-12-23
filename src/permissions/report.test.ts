import { expect, test, vi } from 'vitest';
import { canViewReport } from './report';
import { canViewWebsite } from './website';

vi.mock('./website', () => ({
  canViewWebsite: vi.fn(),
  canUpdateWebsite: vi.fn(),
  canDeleteWebsite: vi.fn(),
}));

vi.mock('@/lib/load', () => ({
  getBillingAccess: vi.fn(),
  getWebsiteBillingScope: vi.fn(),
}));

vi.mock('@/queries/prisma', () => ({
  getWebsite: vi.fn(),
}));

test('canViewReport denies a request with no user', async () => {
  vi.mocked(canViewWebsite).mockResolvedValue(true);

  await expect(canViewReport({}, savedFunnel)).resolves.toBe(false);
});
test('canViewReport falls back to website access for authenticated users', async () => {
  vi.mocked(canViewWebsite).mockResolvedValue(true);

  await expect(
    canViewReport(
      {
        user: {
          id: 'user-1',
          username: 'user',
          role: 'user',
          isAdmin: false,
        },
      },
      {
        id: 'report-1',
        userId: 'owner-1',
        websiteId: 'website-1',
        type: 'heatmap',
      } as any,
    ),
  ).resolves.toBe(true);
});

// After a website is transferred away, the report's creator must lose the access that
// creating the report gave them, while the website's current users keep theirs.
const creator = {
  user: { id: 'creator-1', username: 'creator', role: 'user', isAdmin: false },
};
const savedFunnel = {
  id: 'report-1',
  userId: 'creator-1',
  websiteId: 'website-1',
  type: 'funnel',
} as any;

test('canViewReport allows the creator while they can still view the website', async () => {
  vi.mocked(canViewWebsite).mockResolvedValue(true);

  await expect(canViewReport(creator, savedFunnel)).resolves.toBe(true);
});

test('canViewReport denies the creator once they can no longer view the website', async () => {
  vi.mocked(canViewWebsite).mockResolvedValue(false);

  await expect(canViewReport(creator, savedFunnel)).resolves.toBe(false);
});
