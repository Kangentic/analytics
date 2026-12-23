import { beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * Settings hides what an account may not do, and the server is what refuses it. So every route its
 * admin sections call is called here by accounts that must not get through, on the real permissions
 * and the real queries: only the database underneath is made up, and it must not be written to.
 */
const { calls, checkAuth, results } = vi.hoisted(() => ({
  checkAuth: vi.fn(),
  /** What the database was asked, as "user.update". */
  calls: [] as string[],
  /** What it answers, by the same name. */
  results: {} as Record<string, unknown>,
}));

vi.mock('@/lib/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  checkAuth,
}));

vi.mock('@/lib/prisma', () => {
  const ask = (name: string) => async () => {
    calls.push(name);

    return results[name] ?? null;
  };
  const client = new Proxy({} as Record<string, unknown>, {
    get: (_client, model: string) =>
      new Proxy({}, { get: (_model, method: string) => ask(`${model}.${method}`) }),
  });

  return {
    default: {
      client,
      getSearchParameters: () => ({}),
      pagedQuery: async (model: string) => ({
        data: (await ask(`${model}.findMany`)()) ?? [],
        count: 0,
      }),
      transaction: (operations: Promise<unknown>[]) => Promise.all(operations),
    },
  };
});

import * as membership from '../teams/[teamId]/users/[userId]/route';
import * as members from '../teams/[teamId]/users/route';
import * as person from '../users/[userId]/route';
import * as users from '../users/route';
import * as globalTwoFactor from './2fa/global/route';
import * as teamTwoFactor from './teams/[teamId]/2fa/route';
import * as userTwoFactor from './users/[userId]/2fa/route';
import * as adminUsers from './users/route';
import * as adminWebsites from './websites/route';

const USER = 'a9e00000-0000-4000-8000-000000000001';
const OTHER = 'a9e00000-0000-4000-8000-000000000002';
const TEAM = 'a9e00000-0000-4000-8000-000000000003';

const required = { required: true };
const newMember = { userId: OTHER, role: 'team-member' };
const newPerson = { username: 'someone', password: 'long enough', role: 'admin' };

/** Every request the admin sections make. */
const REQUESTS = [
  ['GET', 'admin/users', adminUsers],
  ['GET', 'admin/websites', adminWebsites],
  ['POST', 'admin/2fa/global', globalTwoFactor, required],
  ['POST', 'admin/teams/[teamId]/2fa', teamTwoFactor, required],
  ['GET', 'admin/users/[userId]/2fa', userTwoFactor],
  ['POST', 'admin/users/[userId]/2fa', userTwoFactor, required],
  ['DELETE', 'admin/users/[userId]/2fa', userTwoFactor],
  ['POST', 'users', users, newPerson],
  ['GET', 'users/[userId]', person],
  ['POST', 'users/[userId]', person, { role: 'admin' }],
  ['DELETE', 'users/[userId]', person],
  ['POST', 'teams/[teamId]/users', members, newMember],
  ['POST', 'teams/[teamId]/users/[userId]', membership, { role: 'team-manager' }],
  ['DELETE', 'teams/[teamId]/users/[userId]', membership],
] as const satisfies readonly (readonly [string, string, object, object?])[];

async function send(
  [method, path, routes, body]: readonly [string, string, object, object?],
  userId = OTHER,
) {
  const route = routes as Record<string, (...args: unknown[]) => Promise<Response>>;
  const request = new Request(`http://localhost/api/${path}`, {
    method,
    ...(body && { body: JSON.stringify(body) }),
  });

  return route[method](request, { params: Promise.resolve({ userId, teamId: TEAM }) });
}

const signInAs = (role: string) =>
  checkAuth.mockResolvedValue({ user: { id: USER, role, isAdmin: role === 'admin' } });

/** Everything that is not reading. */
const writes = () => calls.filter(name => !/\.(find|count)/.test(name));

beforeEach(() => {
  calls.length = 0;

  for (const name of Object.keys(results)) {
    delete results[name];
  }

  results['user.findUnique'] = { id: OTHER, username: 'other', role: 'user' };
});

describe.each(REQUESTS.map(request => [`${request[0]} ${request[1]}`, request] as const))(
  '%s',
  (_name, request) => {
    test('nobody signed in', async () => {
      checkAuth.mockResolvedValue(null);

      expect((await send(request)).status).toBe(401);
      expect(calls).toEqual([]);
    });

    // Also with the highest role in the team that can be given, which a view-only account may have.
    test.each(['view-only', 'user'])('an account that is %s', async role => {
      signInAs(role);
      results['teamUser.findFirst'] = { id: 'membership', role: 'team-view-only' };

      const response = await send(request);

      // A 401 would send the page to the sign-in form.
      expect(response.status).toBe(403);
      expect(writes()).toEqual([]);
    });

    test('a view-only account that manages the team', async () => {
      signInAs('view-only');
      results['teamUser.findFirst'] = { id: 'membership', role: 'team-manager' };

      expect((await send(request)).status).toBe(403);
      expect(writes()).toEqual([]);
    });
  },
);

test('someone outside the team cannot read who is in it', async () => {
  signInAs('view-only');

  expect((await send(['GET', 'teams/[teamId]/users', members])).status).toBe(403);
  expect((await send(['GET', 'teams/[teamId]/users/[userId]', membership])).status).toBe(403);
  expect(calls).not.toContain('teamUser.findMany');
});

describe('what not even an admin can do', () => {
  beforeEach(() => signInAs('admin'));

  test('change their own role', async () => {
    results['user.findUnique'] = { id: USER, username: 'me', role: 'admin' };

    const refused = await send(['POST', 'users/[userId]', person, { role: 'user' }], USER);

    expect(refused.status).toBe(403);
    expect(writes()).toEqual([]);

    // The role they have already is no change, so a form may send all of its fields.
    const saved = await send(
      ['POST', 'users/[userId]', person, { role: 'admin', username: 'renamed' }],
      USER,
    );

    expect(saved.status).toBe(200);
    expect(writes()).toEqual(['user.update']);
  });

  test('delete themselves', async () => {
    expect((await send(['DELETE', 'users/[userId]', person], USER)).status).toBe(400);
    expect(writes()).toEqual([]);
  });

  test('delete the owner of a team that has apps, which would delete the team', async () => {
    results['team.count'] = 1;
    results['website.findMany'] = [];
    results['team.findMany'] = [];
    results['link.findMany'] = [];
    results['pixel.findMany'] = [];
    results['board.findMany'] = [];
    expect((await send(['DELETE', 'users/[userId]', person])).status).toBe(400);
    expect(writes()).toEqual([]);

    results['team.count'] = 0;
    expect((await send(['DELETE', 'users/[userId]', person])).status).toBe(200);
    expect(writes()).toContain('user.delete');
  });

  test('change or remove the owner of the team, since nobody could be made owner again', async () => {
    const path = 'teams/[teamId]/users/[userId]';

    results['teamUser.findFirst'] = { id: 'membership', role: 'team-owner' };
    expect((await send(['POST', path, membership, { role: 'team-member' }])).status).toBe(403);
    expect((await send(['DELETE', path, membership])).status).toBe(403);
    expect(writes()).toEqual([]);

    results['teamUser.findFirst'] = { id: 'membership', role: 'team-manager' };
    expect((await send(['POST', path, membership, { role: 'team-member' }])).status).toBe(200);
    expect((await send(['DELETE', path, membership])).status).toBe(200);
    expect(writes()).toEqual(['teamUser.update', 'teamUser.deleteMany']);
  });
});
