import { expect, test } from './fixtures';

test.describe('System', () => {
  test('GET /api/heartbeat responds without authentication', async ({ api }) => {
    const response = await api.get('/api/heartbeat');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });
});
