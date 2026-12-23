import { z } from 'zod';
import { INSIGHTS_APP_KEYS } from '@/lib/insights/apps';
import { DIMENSION_IDS, DIMENSIONS, MAX_BREAKDOWN_ROWS } from '@/lib/insights/dimensions';
import { PANEL_SIZES } from '@/lib/insights/panels';
import { INSIGHTS_COMPARE, INSIGHTS_PERIODS, INSIGHTS_UNITS } from '@/lib/insights/periods';
import { timezoneParam } from '@/lib/schema';

/**
 * Requests and answers of the dashboard's API. The routes check requests against these, the
 * contracts publish them, and the page takes its types from them.
 */
export const insightsAppPathSchema = z.object({
  app: z.enum(INSIGHTS_APP_KEYS).meta({
    description: 'Which app: website, desktop or mobile.',
    param: { description: 'Which app: website, desktop or mobile.' },
  }),
});

export const insightsSessionPathSchema = insightsAppPathSchema.extend({
  sessionId: z.uuid().meta({
    description: 'Session id from the sessions list.',
    param: { description: 'Session id from the sessions list.' },
  }),
});

/** For a route that takes nothing in its address, so that a filter sent there is not quietly ignored. */
export const insightsEmptyQuerySchema = z.strictObject({});

/** Postgres cannot store this character, and fails on any value that has it. */
const hasNoNull = (value: string) => !value.includes('\0');
const NO_NULL = { message: 'It cannot hold a null character' };

const toList = (words: string[]) => new Intl.ListFormat('en-GB').format(words);

/** In the words of each app: what the website calls Clicks is Actions on mobile. */
const describeFilter = (id: string) => {
  const apps = INSIGHTS_APP_KEYS.filter(app => DIMENSIONS[app][id]);
  const labels = [...new Set(apps.map(app => DIMENSIONS[app][id].label))];
  const what =
    labels.length > 1
      ? toList(apps.map(app => `${DIMENSIONS[app][id].label} (${app})`))
      : labels[0];

  return `Keep only this value of ${what}. Exact match. For ${toList(apps)}.`;
};

const filterShape = Object.fromEntries(
  DIMENSION_IDS.map(id => [
    id,
    z
      .string()
      .min(1)
      .max(500)
      .refine(hasNoNull, NO_NULL)
      .optional()
      .meta({ description: describeFilter(id) }),
  ]),
);

/** From 1970 to 2100. Further out, a range has more months than anyone could read, or is no date. */
const instantParam = z.coerce
  .number()
  .int()
  .min(0)
  .max(Date.UTC(2100, 0, 1))
  .optional();

const rangeShape = {
  period: z.enum(INSIGHTS_PERIODS).optional().meta({
    description:
      'Whole hours, days or weeks up to now. Default 24h. Leave out when sending startAt and endAt.',
  }),
  startAt: instantParam.meta({ description: 'Start, in milliseconds.' }),
  endAt: instantParam.meta({ description: 'End, in milliseconds.' }),
  // Node reads +05:30 as east of Greenwich and Postgres as west, so an offset would put the hours of
  // one answer half a day apart.
  timezone: timezoneParam
    .refine(value => !/^[+-]/.test(value), { message: 'Use a name such as Europe/Berlin' })
    .optional()
    .meta({
      description: 'IANA timezone the hours, days and weeks are counted in. Default UTC.',
    }),
};

// Strict, so a filter spelled wrong is an error. Dropping it would answer for everyone instead.
const withRange = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject({ ...rangeShape, ...filterShape, ...shape }).superRefine((data, context) => {
    const { period, startAt, endAt } = data as Record<string, unknown>;

    if ((startAt == null) !== (endAt == null) || (startAt != null && startAt >= endAt)) {
      context.addIssue({
        code: 'custom',
        path: ['startAt'],
        message: 'startAt and endAt go together, and startAt comes first',
      });
    }

    if (period != null && startAt != null) {
      context.addIssue({
        code: 'custom',
        path: ['period'],
        message: 'Send period, or startAt and endAt, not both',
      });
    }
  });

// Not page and pageSize, as elsewhere in Umami: "page" is one of the website's own filters.
const offsetParam = z.coerce
  .number()
  .int()
  .min(0)
  .max(20_000)
  .optional()
  .meta({ description: 'Rows to skip, for the next page. Default 0.' });

export const insightsQuerySchema = withRange({}).meta({ id: 'InsightsQuery' });

export const insightsSummaryQuerySchema = withRange({
  compare: z.enum(INSIGHTS_COMPARE).optional().meta({
    description:
      'Compare with the period before (prev, the default), a year earlier (yoy) or none. A year before a range longer than a year would be partly that range, so there yoy means prev.',
  }),
  limit: z.coerce.number().int().min(1).max(100).optional().meta({
    description: 'Rows per breakdown. Default 10.',
  }),
}).meta({ id: 'InsightsSummaryQuery' });

export const insightsPropertiesQuerySchema = withRange({
  limit: z.coerce.number().int().min(1).max(100).optional().meta({
    description: 'Rows per breakdown. Default 10.',
  }),
}).meta({ id: 'InsightsPropertiesQuery' });

export const insightsBreakdownQuerySchema = withRange({
  dimension: z.string().meta({
    description: `What to break down by. ${INSIGHTS_APP_KEYS.map(
      app => `${app}: ${Object.keys(DIMENSIONS[app]).join(', ')}`,
    ).join('. ')}.`,
  }),
  search: z.string().max(200).optional().meta({ description: 'Keep rows that contain this text.' }),
  limit: z.coerce.number().int().min(1).max(500).optional().meta({ description: 'Default 50.' }),
  offset: offsetParam,
}).meta({ id: 'InsightsBreakdownQuery' });

export const insightsSessionsQuerySchema = withRange({
  limit: z.coerce.number().int().min(1).max(100).optional().meta({ description: 'Default 25.' }),
  offset: offsetParam,
}).meta({ id: 'InsightsSessionsQuery' });

// Growth always covers the last year, so it takes filters and a timezone but no range.
export const insightsGrowthQuerySchema = z
  .strictObject({ timezone: rangeShape.timezone, ...filterShape })
  .meta({ id: 'InsightsGrowthQuery' });

const nullableNumber = z.number().nullable();

export const insightsRangeSchema = z
  .object({
    startAt: z.iso.datetime(),
    endAt: z.iso.datetime(),
    timezone: z.string(),
    unit: z.enum(INSIGHTS_UNITS).meta({ description: 'How long each bucket is.' }),
    buckets: z.array(z.string()).meta({
      description: 'Local start of every bucket, YYYY-MM-DDTHH:mm. The last one is still filling.',
    }),
    previous: z
      .object({
        startAt: z.iso.datetime(),
        endAt: z.iso.datetime(),
        buckets: z.array(z.string()),
        isComplete: z.boolean().meta({
          description: 'False when we have no data for all of it, so a change means little.',
        }),
      })
      .nullable(),
  })
  .meta({ id: 'InsightsRange' });

export const insightsMetricSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    help: z.string().meta({ description: 'What the number counts.' }),
    unit: z.enum(['count', 'percent', 'seconds']),
    better: z.enum(['higher', 'lower']),
    value: nullableNumber,
    previous: nullableNumber,
    series: z.array(nullableNumber).meta({ description: 'One value per bucket.' }),
    previousSeries: z.array(nullableNumber),
  })
  .meta({ id: 'InsightsMetric' });

export const insightsBreakdownRowSchema = z
  .object({
    value: z.string().nullable().meta({
      description: 'Pass it as the filter of the same name. Null when it is not known.',
    }),
    label: z.string(),
    users: z.number().meta({ description: 'People.' }),
    count: z.number().meta({ description: 'What `counts` names.' }),
  })
  .meta({ id: 'InsightsBreakdownRow' });

export const insightsBreakdownSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    heading: z.string(),
    counts: z
      .string()
      .nullable()
      .meta({ description: 'What `count` counts, when it adds to users.' }),
    help: z.string(),
    total: z
      .number()
      .int()
      .meta({ description: `Rows there are in all. The largest ${MAX_BREAKDOWN_ROWS} are kept.` }),
    rows: z.array(insightsBreakdownRowSchema),
  })
  .meta({ id: 'InsightsBreakdown' });

export const insightsSummarySchema = z
  .object({
    app: z.enum(INSIGHTS_APP_KEYS),
    since: z.iso.datetime().nullable().meta({ description: 'When the first event was recorded.' }),
    range: insightsRangeSchema,
    filters: z
      .array(z.object({ id: z.string(), value: z.string(), label: z.string() }))
      .meta({ description: 'The filters these numbers are under, with each value in words.' }),
    metrics: z.array(insightsMetricSchema),
    breakdowns: z.array(insightsBreakdownSchema),
    hours: z.array(z.array(z.number())).meta({
      description: 'People active by weekday (Monday first) and hour, added up over the range.',
    }),
    versions: z
      .array(z.object({ label: z.string(), series: z.array(z.number()) }))
      .nullable()
      .meta({
        description:
          'Users on each version in each bucket, newest version first. Null for the website.',
      }),
  })
  .meta({ id: 'InsightsSummary' });

export const insightsPropertiesSchema = z
  .object({ app: z.enum(INSIGHTS_APP_KEYS), breakdowns: z.array(insightsBreakdownSchema) })
  .meta({ id: 'InsightsProperties' });

export const insightsBreakdownPageSchema = insightsBreakdownSchema
  .extend({ limit: z.number().int(), offset: z.number().int() })
  .meta({ id: 'InsightsBreakdownPage' });

const growthPeriodSchema = z
  .object({
    start: z.string().meta({ description: 'Local date the week (a Monday) or month starts on.' }),
    active: z.number(),
    new: nullableNumber.meta({
      description:
        'Seen for the first time, whatever the filters. Null in the first period on record, when everyone is.',
    }),
  })
  .meta({ id: 'InsightsGrowthPeriod' });

export const insightsGrowthSchema = z
  .object({
    app: z.enum(INSIGHTS_APP_KEYS),
    since: z.string().nullable().meta({
      description: 'Local date of the first week with install ids, within the last year.',
    }),
    weekly: z.array(growthPeriodSchema),
    monthly: z.array(growthPeriodSchema),
    cohorts: z.array(
      z
        .object({
          start: z.string(),
          size: z.number().meta({
            description: 'Installs first seen that week, of those the filters keep in any week.',
          }),
          retained: z.array(z.number()).meta({
            description:
              'How many of them were active in each week, starting with their first. Under a filter some may match only later.',
          }),
          isBaseline: z.boolean().meta({
            description: 'True for the first week on record, which holds everyone already here.',
          }),
        })
        .meta({ id: 'InsightsCohort' }),
    ),
  })
  .meta({ id: 'InsightsGrowth' });

const liveRowSchema = z
  .object({ value: z.string().nullable(), label: z.string(), users: z.number() })
  .meta({ id: 'InsightsLiveRow' });

export const insightsLiveSchema = z
  .object({
    app: z.enum(INSIGHTS_APP_KEYS),
    minutes: z.number().meta({ description: 'How recently someone was seen to count as here.' }),
    users: z.number(),
    countries: z.array(liveRowSchema),
    places: z.array(liveRowSchema).meta({
      description: 'Pages on the website, versions on the desktop, screens on mobile.',
    }),
    events: z.array(
      z
        .object({
          at: z.iso.datetime(),
          name: z.string().nullable(),
          label: z.string(),
          where: z.string().nullable(),
          country: z.string().nullable().meta({ description: 'Two-letter code.' }),
          countryName: z.string().nullable(),
        })
        .meta({ id: 'InsightsLiveEvent' }),
    ),
  })
  .meta({ id: 'InsightsLive' });

export const insightsSessionSchema = z
  .object({
    id: z.uuid(),
    startedAt: z.iso.datetime(),
    seconds: z.number(),
    isExact: z.boolean().meta({ description: 'False when it lasted at least this long.' }),
    ending: z.enum(['clean', 'crashed']).nullable(),
    version: z.string().nullable(),
    system: z.string(),
    country: z.string().nullable(),
    region: z.string().nullable(),
    place: z.string().meta({ description: 'The region, or the country alone, in words.' }),
    events: z.number(),
    agentSessions: z.number().meta({
      description: 'Agent sessions started on the desktop. Messages sent on mobile.',
    }),
    tasks: z.number().meta({
      description: 'Tasks finished on the desktop. Prompts answered on mobile.',
    }),
    errors: z.number(),
  })
  .meta({ id: 'InsightsSession' });

export const insightsSessionsSchema = z
  .object({
    app: z.enum(INSIGHTS_APP_KEYS),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
    sessions: z.array(insightsSessionSchema),
  })
  .meta({ id: 'InsightsSessions' });

export const insightsSessionTimelineSchema = z
  .object({
    app: z.enum(INSIGHTS_APP_KEYS),
    session: insightsSessionSchema,
    isCut: z.boolean().meta({ description: 'True when the session holds more events than these.' }),
    events: z.array(
      z
        .object({
          at: z.iso.datetime(),
          name: z.string().nullable(),
          label: z.string(),
          details: z.array(z.object({ label: z.string(), value: z.string() })),
        })
        .meta({ id: 'InsightsSessionEvent' }),
    ),
  })
  .meta({ id: 'InsightsSessionTimeline' });

const panelSizeSchema = z.enum(PANEL_SIZES).meta({
  description:
    'How much of the row it takes on a wide screen. On a phone every panel is full width.',
});

export const insightsLayoutBodySchema = z
  .strictObject({
    panels: z
      .array(
        z.strictObject({
          id: z.string().max(50),
          size: panelSizeSchema.optional(),
          hidden: z.boolean().optional(),
        }),
      )
      .max(100),
  })
  .meta({ id: 'InsightsLayoutInput' });

export const insightsLayoutSchema = z
  .object({
    app: z.enum(INSIGHTS_APP_KEYS),
    isDefault: z.boolean(),
    canEdit: z.boolean().meta({ description: 'False for an account that can only view.' }),
    panels: z.array(
      z
        .object({
          id: z.string(),
          title: z.string(),
          size: panelSizeSchema,
          sizes: z.array(z.enum(PANEL_SIZES)).meta({ description: 'The sizes it can have.' }),
          hidden: z.boolean(),
        })
        .meta({ id: 'InsightsLayoutPanel' }),
    ),
  })
  .meta({ id: 'InsightsLayout' });

export const insightsSqlBodySchema = z
  .strictObject({
    query: z.string().trim().min(1).max(10_000).refine(hasNoNull, NO_NULL).meta({
      description:
        'One PostgreSQL select. Give every column a name of its own: two with the same name come back as one.',
    }),
  })
  .meta({ id: 'InsightsSqlInput' });

export const insightsSqlSchema = z
  .object({
    rows: z.array(z.record(z.string(), z.unknown())),
    isCut: z.boolean().meta({ description: 'True when there were more rows than these.' }),
    milliseconds: z.number(),
  })
  .meta({ id: 'InsightsSqlRows' });

export const insightsSqlViewsSchema = z
  .object({
    views: z.array(
      z
        .object({
          name: z.string(),
          description: z.string().nullable(),
          columns: z.array(
            z.object({
              name: z.string(),
              type: z.string(),
              description: z.string().nullable(),
            }),
          ),
        })
        .meta({ id: 'InsightsSqlView' }),
    ),
  })
  .meta({ id: 'InsightsSqlViews' });

export type InsightsRangeResponse = z.infer<typeof insightsRangeSchema>;
export type InsightsMetricResponse = z.infer<typeof insightsMetricSchema>;
export type InsightsBreakdownResponse = z.infer<typeof insightsBreakdownSchema>;
export type InsightsBreakdownPageResponse = z.infer<typeof insightsBreakdownPageSchema>;
export type InsightsSummaryResponse = z.infer<typeof insightsSummarySchema>;
export type InsightsPropertiesResponse = z.infer<typeof insightsPropertiesSchema>;
export type InsightsGrowthResponse = z.infer<typeof insightsGrowthSchema>;
export type InsightsLiveResponse = z.infer<typeof insightsLiveSchema>;
export type InsightsSessionResponse = z.infer<typeof insightsSessionSchema>;
export type InsightsSessionsResponse = z.infer<typeof insightsSessionsSchema>;
export type InsightsSessionTimelineResponse = z.infer<typeof insightsSessionTimelineSchema>;
export type InsightsLayoutResponse = z.infer<typeof insightsLayoutSchema>;
export type InsightsSqlResponse = z.infer<typeof insightsSqlSchema>;
export type InsightsSqlViewsResponse = z.infer<typeof insightsSqlViewsSchema>;
