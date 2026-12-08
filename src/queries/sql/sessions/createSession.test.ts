import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createSession } from './createSession';

const { writeRawQueryMock } = vi.hoisted(() => ({
  writeRawQueryMock: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  default: {
    writeRawQuery: writeRawQueryMock,
  },
}));

// The statement as upstream writes it, which the default must keep byte for byte.
const UPSTREAM_STATEMENT = `
    insert into session (
      session_id,
      website_id,
      browser,
      os,
      device,
      screen,
      language,
      country,
      region,
      city,
      distinct_id,
      created_at
    )
    values (
      {{id}},
      {{websiteId}},
      {{browser}},
      {{os}},
      {{device}},
      {{screen}},
      {{language}},
      {{country}},
      {{region}},
      {{city}},
      {{distinctId}},
      {{createdAt}}
    )
    on conflict (session_id) do nothing
    `;

const session = {
  id: 'session-1',
  websiteId: 'website-1',
  browser: 'chrome',
  os: 'Windows 10',
  device: 'desktop',
  screen: '1920x1080',
  language: 'en-GB',
  country: 'DE',
  region: 'DE-BE',
  city: 'Berlin',
  distinctId: 'distinct-1',
  createdAt: new Date('2026-12-08T10:00:00.000Z'),
};

async function writtenStatement(data: Parameters<typeof createSession>[0] = session) {
  await createSession(data);

  expect(writeRawQueryMock).toHaveBeenCalledTimes(1);

  const [query, params, tag] = writeRawQueryMock.mock.calls[0];

  expect(params).toEqual(data);
  expect(tag).toBe('createSession');

  return query as string;
}

describe('createSession', () => {
  beforeEach(() => {
    writeRawQueryMock.mockReset();
    writeRawQueryMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    delete process.env.SESSION_FILL_REGION;
  });

  test('keeps an existing session as it was created by default', async () => {
    expect(await writtenStatement()).toBe(UPSTREAM_STATEMENT);
  });

  test('keeps the default when SESSION_FILL_REGION is empty', async () => {
    process.env.SESSION_FILL_REGION = '';

    expect(await writtenStatement()).toBe(UPSTREAM_STATEMENT);
  });

  describe('with SESSION_FILL_REGION', () => {
    test('fills only the region of an existing session', async () => {
      process.env.SESSION_FILL_REGION = '1';

      const query = await writtenStatement();
      const update = query.slice(query.indexOf('on conflict'));

      expect(query).not.toContain('do nothing');
      expect(update).toMatch(
        /^on conflict \(session_id\) do update set region = excluded\.region\s+where /,
      );
      // No other column changes: a session keeps everything else it was created with.
      expect(update.match(/ = excluded\.\w+/g)).toEqual([
        ' = excluded.region',
        ' = excluded.country',
      ]);
    });

    test('fills a missing region only, with one from the same country', async () => {
      process.env.SESSION_FILL_REGION = '1';

      const query = await writtenStatement();
      const condition = query
        .slice(query.indexOf('where'))
        .replace(/\s+/g, ' ')
        .trim();

      // Every clause must hold, so a region never overwrites another or crosses countries.
      expect(condition).toBe(
        "where (session.region is null or session.region = '') and excluded.region <> '' and session.country = excluded.country",
      );
    });

    test('leaves the insert of a new session unchanged', async () => {
      process.env.SESSION_FILL_REGION = '1';

      const query = await writtenStatement();
      const upstreamInsert = UPSTREAM_STATEMENT.slice(0, UPSTREAM_STATEMENT.indexOf('on conflict'));

      expect(query.startsWith(upstreamInsert)).toBe(true);
    });

    // A request with no region has nothing to fill, and the default takes no
    // row lock on a conflict.
    test.each([undefined, null, ''])('keeps the default for region %j', async region => {
      process.env.SESSION_FILL_REGION = '1';

      expect(await writtenStatement({ ...session, region })).toBe(UPSTREAM_STATEMENT);
    });
  });
});
