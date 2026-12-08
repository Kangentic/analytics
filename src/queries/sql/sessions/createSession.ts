import type { Prisma } from '@/generated/prisma/client';
import { FIELD_LENGTH } from '@/lib/constants';
import { truncateString } from '@/lib/format';
import prisma from '@/lib/prisma';

const FUNCTION_NAME = 'createSession';

// By default a session keeps the location it was created with.
const KEEP_SESSION = 'on conflict (session_id) do nothing';

// With SESSION_FILL_REGION set, a session created without a region takes the
// first one a later request brings from the same country. A session keyed on a
// distinct ID lasts as long as its client, so without this a session recorded
// before region data was available would never get one.
const FILL_MISSING_REGION = `on conflict (session_id) do update set region = excluded.region
    where (session.region is null or session.region = '')
      and excluded.region <> ''
      and session.country = excluded.country`;

export async function createSession(data: Prisma.SessionCreateInput) {
  const { writeRawQuery } = prisma;
  const normalizedData: Prisma.SessionCreateInput = {
    ...data,
    browser: truncateString(data.browser, FIELD_LENGTH.browser),
    os: truncateString(data.os, FIELD_LENGTH.os),
    device: truncateString(data.device, FIELD_LENGTH.device),
    screen: truncateString(data.screen, FIELD_LENGTH.screen),
    language: truncateString(data.language, FIELD_LENGTH.language),
    country: truncateString(data.country, FIELD_LENGTH.country),
    region: truncateString(data.region, FIELD_LENGTH.region),
    city: truncateString(data.city, FIELD_LENGTH.city),
    distinctId: truncateString(data.distinctId, FIELD_LENGTH.distinctId),
  };

  // A request with no region has nothing to fill, so it keeps the default,
  // which takes no row lock on a conflict.
  const onConflict =
    process.env.SESSION_FILL_REGION && normalizedData.region ? FILL_MISSING_REGION : KEEP_SESSION;

  await writeRawQuery(
    `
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
    ${onConflict}
    `,
    normalizedData,
    FUNCTION_NAME,
  );
}
