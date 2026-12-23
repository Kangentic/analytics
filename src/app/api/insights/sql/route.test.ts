import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { INSIGHTS_APPS } from '@/lib/insights/apps';
import { insightsSqlSchema, insightsSqlViewsSchema } from '../schemas';
import { GET, POST } from './route';

const { checkAuth, canViewWebsite, client, connect, pool, DatabaseError } = vi.hoisted(() => {
  const client = { query: vi.fn(), release: vi.fn() };
  const connect = vi.fn();

  return {
    checkAuth: vi.fn(),
    canViewWebsite: vi.fn(),
    client,
    connect,
    pool: vi.fn(function pool() {
      return { connect, on: vi.fn() };
    }),
    DatabaseError: class DatabaseError extends Error {
      code: string;
      hint?: string;

      constructor(code: string, message: string, hint?: string) {
        super(message);
        this.code = code;
        this.hint = hint;
      }
    },
  };
});

vi.mock('pg', () => ({ Pool: pool, DatabaseError }));
vi.mock('@/lib/auth', () => ({ checkAuth }));
vi.mock('@/permissions', () => ({ canViewWebsite }));
vi.mock('@/lib/load', () => ({ fetchAccount: vi.fn(), fetchWebsite: vi.fn() }));
vi.mock('@/queries/prisma', () => ({ getWebsiteSegment: vi.fn() }));

async function run(query: unknown) {
  const response = await POST(
    new Request('http://localhost/api/insights/sql', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query }),
    }),
  );

  return { status: response.status, body: await response.json() };
}

/** The agent's query as it was first checked, and as it was wrapped to run. */
const sent = () =>
  client.query.mock.calls.map(([query]) => query).filter(query => typeof query === 'object');

let answer: () => { row: string }[];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AGENT_DATABASE_URL', 'postgresql://umami_agent:x@localhost:1/none');
  checkAuth.mockResolvedValue({ user: { id: 'user-a', role: 'view-only', isAdmin: false } });
  canViewWebsite.mockResolvedValue(true);
  connect.mockResolvedValue(client);
  answer = () => [{ row: '{"one":1}' }];
  client.query.mockImplementation(async query => ({
    rows: typeof query === 'object' ? answer() : [],
  }));
});

afterEach(() => vi.unstubAllEnvs());

describe('/api/insights/sql', () => {
  test('runs a query read-only and closes the connection behind it', async () => {
    const { status, body } = await run('select 1 as one');

    expect(status).toBe(200);
    expect(insightsSqlSchema.parse(body)).toMatchObject({ rows: [{ one: 1 }], isCut: false });
    expect(client.query.mock.calls[0][0]).toMatch(/^begin read only;.*statement_timeout = '10s'/);
    expect(client.query.mock.lastCall[0]).toBe('rollback');
    expect(client.release).toHaveBeenCalledWith(true);
    // Postgres refuses a second statement in this mode.
    expect(sent().map(({ queryMode }) => queryMode)).toEqual(['extended', 'extended']);
  });

  test('a comment or a semicolon at the end does not break the wrapping', async () => {
    await run('select 1 as one; ');
    expect(sent()[1].text).toContain('\nselect 1 as one\n) answer');

    client.query.mockClear();
    await run('select 1 as one -- just one');
    expect(sent()[1].text).toContain('-- just one\n) answer');
  });

  test('reads the whole row, even when a column has the name of the wrapping', async () => {
    await run('select count(*) as answer from users');
    expect(sent()[1].text).toContain('row_to_json(answer.*)');
  });

  test('runs nothing that is not a whole statement by itself', async () => {
    client.query.mockImplementation(async query => {
      if (typeof query === 'object' && query.text.startsWith('prepare ')) {
        throw new DatabaseError('42601', 'syntax error at or near ")"');
      }
      return { rows: [] };
    });

    const { status } = await run('select 1 as a) answer union all select b from (select 2 as b');
    expect(status).toBe(400);
    expect(sent()).toHaveLength(1);
    expect(sent()[0].text).toBe(
      'prepare agent_query as\nselect 1 as a) answer union all select b from (select 2 as b',
    );
  });

  test('refuses a character the database cannot hold', async () => {
    expect((await run('select 1 -- \0')).status).toBe(400);
    expect(connect).not.toHaveBeenCalled();
  });

  test('says when rows were left out, and refuses one too long to send', async () => {
    answer = () => Array.from({ length: 501 }, (_, index) => ({ row: `{"n":${index}}` }));

    const { body } = await run('select n from many');
    expect(body.rows).toHaveLength(500);
    expect(body.isCut).toBe(true);

    answer = () => [{ row: 'x'.repeat(8_001) }];
    const long = await run('select long from many');
    expect(long.status).toBe(400);
    expect(long.body.error.message).toContain('8000 characters');
  });

  test('passes on what Postgres said, with what to do about it', async () => {
    for (const [code, message, expected] of [
      ['42601', 'syntax error at or near "selct"', 'syntax error'],
      ['57014', 'canceling statement due to statement timeout', 'longer than 10 seconds'],
      ['42501', 'permission denied for table session', 'describe_sql_views'],
    ]) {
      answer = () => {
        throw new DatabaseError(code, message);
      };

      const { status, body } = await run('select 1');
      expect(status).toBe(400);
      expect(body.error.message).toContain(expected);
      expect(client.release).toHaveBeenLastCalledWith(true);
    }
  });

  test('cuts a message that quotes a very long value', async () => {
    answer = () => {
      throw new DatabaseError('22P02', `invalid input syntax: "${'x'.repeat(100_000)}"`);
    };

    const { status, body } = await run("select repeat('x', 100000)::int");
    expect(status).toBe(400);
    expect(body.error.message).toMatch(/^invalid input syntax/);
    expect(body.error.message.length).toBeLessThanOrEqual(2_000);
  });

  test('keeps a failed connection to itself', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});

    for (const failure of [
      new DatabaseError('28P01', 'password authentication failed for user "umami_agent"'),
      new DatabaseError('3D000', 'database "umami_agent" does not exist'),
      new Error('connect ECONNREFUSED 10.0.0.1:5432'),
    ]) {
      connect.mockRejectedValue(failure);

      const { status, body } = await run('select 1');
      expect(status).toBe(500);
      expect(JSON.stringify(body)).not.toMatch(/umami_agent|10\.0\.0\.1/);
    }
  });

  test('asks to try again while another query runs', async () => {
    for (const failure of [
      new DatabaseError('53300', 'too many connections for role "umami_agent"'),
      new DatabaseError('57P03', 'the database system is starting up'),
      new Error('timeout exceeded when trying to connect'),
    ]) {
      connect.mockRejectedValue(failure);

      const { status, body } = await run('select 1');
      expect(status).toBe(503);
      expect(body.error).toMatchObject({ code: 'sql-busy' });
    }
  });

  test('without a login of its own it says so, and never uses Umami’s', async () => {
    for (const value of ['', undefined]) {
      vi.stubEnv('AGENT_DATABASE_URL', value);
      vi.stubEnv('DATABASE_URL', 'postgresql://umami:x@localhost:1/none');

      const { status, body } = await run('select 1');
      expect(status).toBe(503);
      expect(body.error).toMatchObject({ code: 'sql-not-configured' });
    }

    expect(connect).not.toHaveBeenCalled();
  });

  test('takes someone signed in who can see all three apps', async () => {
    canViewWebsite.mockImplementation(async (_auth, id) => id !== INSIGHTS_APPS.mobile.id);
    expect((await run('select 1')).status).toBe(403);

    canViewWebsite.mockResolvedValue(true);
    checkAuth.mockResolvedValue({ shareToken: { websiteId: INSIGHTS_APPS.desktop.id } });
    expect((await run('select 1')).status).toBe(403);

    checkAuth.mockResolvedValue(null);
    expect((await run('select 1')).status).toBe(401);
    expect(connect).not.toHaveBeenCalled();
  });

  test('describes the views in the words the database holds', async () => {
    const views = [
      {
        name: 'users',
        description: 'Everyone ever seen.',
        columns: [{ name: 'app', type: 'text', description: null }],
      },
    ];
    client.query.mockResolvedValue({ rows: views });

    const response = await GET(new Request('http://localhost/api/insights/sql'));
    const body = await response.json();

    expect(insightsSqlViewsSchema.parse(body)).toEqual({ views });
  });
});
