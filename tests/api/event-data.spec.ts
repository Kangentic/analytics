import { expect, test } from './fixtures';
import { dateRange } from './helpers/dates';

/**
 * Seeded event data on `seed.website` (see seed/dataset.ts):
 * - `purchase` x9 (3 identified personas x 3 days) with revenue 49.5 / 59.5 / 69.5,
 *   currency 'USD', quantity 2, items ['sku-1','sku-2'], orderedAt (date), premium (boolean).
 * - `signup` x6 with plan 'free' | 'pro' and seats 1..6.
 * - `download` x6 with file 'guide.pdf'.
 * Other specs may ingest extra events concurrently, so list assertions use `toContain`
 * while `purchase`-scoped aggregates are asserted exactly.
 */

const PURCHASE_REVENUES = [49.5, 59.5, 69.5];

test.describe('Event data', () => {
  let base = '';

  test.beforeAll(({ seed }) => {
    base = `/api/websites/${seed.website.id}`;
  });

  test('GET /api/websites/{websiteId}/event-data/properties lists properties per event', async ({
    admin,
    viewer,
    seed,
  }) => {
    const response = await admin.get(`${base}/event-data/properties`, {
      params: dateRange(seed),
    });
    const denied = await viewer.get(`${base}/event-data/properties`, { params: dateRange(seed) });
    const missingRange = await admin.get(`${base}/event-data/properties`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(
      expect.arrayContaining([
        { eventName: 'purchase', propertyName: 'revenue', dataType: 2, total: 9 },
        { eventName: 'signup', propertyName: 'plan', dataType: 1, total: 6 },
        { eventName: 'signup', propertyName: 'seats', dataType: 2, total: 6 },
        { eventName: 'download', propertyName: 'file', dataType: 1, total: 6 },
      ]),
    );

    expect(denied.status).toBe(401);
    expect(missingRange.status).toBe(400);
  });

  test('GET /api/websites/{websiteId}/event-data/stats returns totals', async ({
    admin,
    viewer,
    seed,
  }) => {
    const response = await admin.get(`${base}/event-data/stats`, { params: dateRange(seed) });
    const denied = await viewer.get(`${base}/event-data/stats`, { params: dateRange(seed) });
    const missingRange = await admin.get(`${base}/event-data/stats`);

    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual(['events', 'properties', 'records']);
    // 9 purchases + 6 signups + 6 downloads (other specs may add more).
    expect(Number(response.body.events)).toBeGreaterThanOrEqual(21);
    // purchase: 6 props, signup: 2, download: 1.
    expect(Number(response.body.properties)).toBeGreaterThanOrEqual(9);
    // 9*6 + 6*2 + 6*1 = 72 property records.
    expect(Number(response.body.records)).toBeGreaterThanOrEqual(72);

    expect(denied.status).toBe(401);
    expect(missingRange.status).toBe(400);
  });

  test('GET /api/websites/{websiteId}/event-data/values returns value counts for a property', async ({
    admin,
    viewer,
    seed,
  }) => {
    const response = await admin.get(`${base}/event-data/values`, {
      params: dateRange(seed, { propertyName: 'plan', eventName: 'signup' }),
    });
    const typed = await admin.get(`${base}/event-data/values`, {
      params: dateRange(seed, { propertyName: 'revenue', eventName: 'purchase', dataType: 2 }),
    });
    const denied = await viewer.get(`${base}/event-data/values`, {
      params: dateRange(seed, { propertyName: 'plan' }),
    });
    const missingProperty = await admin.get(`${base}/event-data/values`, {
      params: dateRange(seed),
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(
      expect.arrayContaining([
        { value: 'free', total: 3, grandTotal: 6 },
        { value: 'pro', total: 3, grandTotal: 6 },
      ]),
    );

    expect(typed.status).toBe(200);
    expect(typed.body.map((row: any) => Number(row.value)).sort()).toEqual(PURCHASE_REVENUES);
    expect(typed.body.every((row: any) => row.total === 3)).toBe(true);

    expect(denied.status).toBe(401);
    expect(missingProperty.status).toBe(400);
  });
});
