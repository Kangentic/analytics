import { expect, test } from './fixtures';
import { uniqueName } from './helpers/entities';

test.describe('Teams', () => {
  test.describe.configure({ mode: 'serial' });

  let teamId = '';

  test('POST /api/teams creates a team owned by the caller', async ({ admin, seed }) => {
    const name = uniqueName('team');
    const response = await admin.post('/api/teams', { name });

    expect(response.status).toBe(200);
    expect(response.body[0]).toMatchObject({ name });
    expect(response.body[1]).toMatchObject({ userId: seed.admin.id, role: 'team-owner' });

    teamId = response.body[0].id;
  });

  test('POST /api/teams validates the body and requires authentication', async ({ admin, api }) => {
    const tooLong = await admin.post('/api/teams', { name: 'x'.repeat(51) });
    const anonymous = await api.post('/api/teams', { name: 'x' });

    expect(tooLong.status).toBe(400);
    expect(anonymous.status).toBe(401);
  });

  test('GET /api/teams lists the caller teams', async ({ admin, viewer }) => {
    const response = await admin.get('/api/teams');
    const none = await viewer.get('/api/teams');

    expect(response.status).toBe(200);
    expect(response.body.data.map((t: any) => t.id)).toContain(teamId);
    expect(none.status).toBe(200);
    expect(none.body.data.map((t: any) => t.id)).not.toContain(teamId);
  });

  test('POST /api/teams/{teamId}/users lets a member in', async ({ admin, seed }) => {
    const response = await admin.post(`/api/teams/${teamId}/users`, {
      userId: seed.viewer.id,
      role: 'team-member',
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ teamId, userId: seed.viewer.id, role: 'team-member' });
  });

  test('the owner stays the owner', async ({ admin, seed }) => {
    const demoted = await admin.post(`/api/teams/${teamId}/users/${seed.admin.id}`, {
      role: 'team-member',
    });
    const removed = await admin.del(`/api/teams/${teamId}/users/${seed.admin.id}`);

    expect(demoted.status).toBe(403);
    expect(removed.status).toBe(403);
  });

  test('GET /api/teams/{teamId}/users lists the members', async ({ admin, viewer, user }) => {
    const response = await admin.get(`/api/teams/${teamId}/users`);
    const member = await viewer.get(`/api/teams/${teamId}/users`);
    const denied = await user.get(`/api/teams/${teamId}/users`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    expect(response.body.data[0]).toMatchObject({
      teamId,
      user: { id: expect.any(String), username: expect.any(String) },
    });
    expect(member.status).toBe(200);
    expect(denied.status).toBe(403);
  });

  test('GET /api/teams/{teamId}/websites lists what the members see', async ({
    admin,
    viewer,
    user,
  }) => {
    const created = await admin.post('/api/websites', {
      name: uniqueName('team website'),
      domain: 'team.example.com',
      teamId,
    });
    const response = await viewer.get(`/api/teams/${teamId}/websites`);
    const denied = await user.get(`/api/teams/${teamId}/websites`);

    expect(created.status).toBe(200);
    expect(response.status).toBe(200);
    expect(response.body.data.map((w: any) => w.id)).toEqual([created.body.id]);
    expect(denied.status).toBe(401);
  });

  test('GET /api/teams/{teamId}/users/{userId} returns a member', async ({
    admin,
    viewer,
    seed,
  }) => {
    const response = await admin.get(`/api/teams/${teamId}/users/${seed.viewer.id}`);
    const denied = await viewer.get(`/api/teams/${teamId}/users/${seed.viewer.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ teamId, userId: seed.viewer.id, role: 'team-member' });
    // Members that are not owners/managers cannot inspect memberships.
    expect(denied.status).toBe(403);
  });

  test('POST /api/teams/{teamId}/users/{userId} updates a member role', async ({
    admin,
    viewer,
    seed,
  }) => {
    const response = await admin.post(`/api/teams/${teamId}/users/${seed.viewer.id}`, {
      role: 'team-view-only',
    });
    const notMember = await admin.post(`/api/teams/${teamId}/users/${seed.user.id}`, {
      role: 'team-member',
    });
    const denied = await viewer.post(`/api/teams/${teamId}/users/${seed.viewer.id}`, {
      role: 'team-manager',
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ userId: seed.viewer.id, role: 'team-view-only' });
    expect(notMember.status).toBe(400);
    expect(denied.status).toBe(403);
  });

  test('DELETE /api/teams/{teamId}/users/{userId} removes a member', async ({ admin, seed }) => {
    const response = await admin.del(`/api/teams/${teamId}/users/${seed.viewer.id}`);
    const again = await admin.del(`/api/teams/${teamId}/users/${seed.viewer.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    expect(again.status).toBe(400);
  });

  test('POST /api/teams/{teamId}/users adds a member', async ({ admin, user, seed }) => {
    const response = await admin.post(`/api/teams/${teamId}/users`, {
      userId: seed.user.id,
      role: 'team-member',
    });
    const again = await admin.post(`/api/teams/${teamId}/users`, {
      userId: seed.user.id,
      role: 'team-member',
    });
    const badRole = await admin.post(`/api/teams/${teamId}/users`, {
      userId: seed.viewer.id,
      role: 'team-owner',
    });
    const denied = await user.post(`/api/teams/${teamId}/users`, {
      userId: seed.viewer.id,
      role: 'team-member',
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ userId: seed.user.id, role: 'team-member' });
    expect(again.status).toBe(400);
    expect(badRole.status).toBe(400);
    expect(denied.status).toBe(403);
  });
});
