import type { ApiHttpMethod } from '@/openapi/operation';

interface OperationDescription {
  summary: string;
  description?: string;
}

// Hand-maintained documentation. OpenAPI generators must never overwrite this file.
// Keys use the HTTP method and OpenAPI path, including {parameter} placeholders.
export const operationDescriptions: Record<string, OperationDescription> = {
  'POST /api/2fa/disable': {
    summary: 'Disable two-factor authentication',
    description:
      'Disables two-factor authentication for the current user after verifying their password and authenticator code. Rejected when an administrator or team requires it.',
  },
  'POST /api/2fa/setup/cancel': {
    summary: 'Cancel two-factor authentication setup',
    description:
      "Deletes the current user's pending setup without changing an already enabled authenticator.",
  },
  'POST /api/2fa/setup/confirm': {
    summary: 'Confirm two-factor authentication setup',
    description:
      'Verifies an authenticator code, enables two-factor authentication, and returns a new set of backup codes.',
  },
  'POST /api/2fa/setup/initiate': {
    summary: 'Set up two-factor authentication',
    description:
      "Starts or replaces the current user's pending setup and returns a QR code and manual setup key for an authenticator app.",
  },
  'GET /api/2fa/status': {
    summary: 'Get two-factor authentication status',
    description:
      'Returns whether two-factor authentication is enabled, configured, or required for the current user, including the reason it is required.',
  },
  'POST /api/2fa/verify': {
    summary: 'Complete two-factor sign-in',
    description:
      'Exchanges a partial sign-in token and a valid authenticator or backup code for a full authentication token and user details.',
  },
  'POST /api/admin/2fa/global': {
    summary: 'Set the two-factor requirement for everyone',
    description:
      'Enables or disables the installation-wide requirement for users to set up two-factor authentication.',
  },
  'POST /api/admin/teams/{teamId}/2fa': {
    summary: "Set a team's two-factor requirement",
    description:
      'Enables or disables the requirement for members of the specified team to use two-factor authentication.',
  },
  'GET /api/admin/users': {
    summary: 'List all users',
    description:
      'Returns a paginated list of users and their website counts for administration, excluding passwords.',
  },
  'DELETE /api/admin/users/{userId}/2fa': {
    summary: "Reset a user's two-factor authentication",
    description:
      "Removes the specified user's authenticator setup, backup codes, used-code history, and failed-attempt limits so they can set up authentication again.",
  },
  'GET /api/admin/users/{userId}/2fa': {
    summary: "Get a user's two-factor status",
    description: 'Returns whether two-factor authentication is enabled for the specified user.',
  },
  'POST /api/admin/users/{userId}/2fa': {
    summary: "Set a user's two-factor requirement",
    description:
      'Enables or disables the requirement for the specified user to set up two-factor authentication.',
  },
  'GET /api/admin/websites': {
    summary: 'List all websites',
    description:
      'Returns a paginated, searchable list of websites across users and teams for administration.',
  },
  'POST /api/auth/login': {
    summary: 'Log in',
    description:
      'Authenticates a user with a username and password. Users with two-factor authentication receive a short-lived partial token to complete sign-in.',
  },
  'POST /api/auth/logout': {
    summary: 'Log out',
    description:
      'Ends the current authentication session by removing its stored token when Redis-backed sessions are enabled.',
  },
  'GET /api/heartbeat': {
    summary: 'Check application availability',
    description:
      'Returns a simple success response to confirm that the application can serve requests.',
  },
  'GET /api/me': {
    summary: 'Get my authentication details',
    description:
      'Returns the current authentication context, including the authenticated user or share credentials.',
  },
  'GET /api/me/api-keys': {
    summary: 'List my API keys',
    description:
      "Returns metadata for the current user's API keys. Available on self-hosted installations.",
  },
  'POST /api/me/api-keys': {
    summary: 'Create an API key',
    description:
      'Creates a named API key for the current user and returns its secret value. Available on self-hosted installations.',
  },
  'DELETE /api/me/api-keys/{keyId}': {
    summary: 'Delete an API key',
    description:
      'Deletes an API key belonging to the current user, revoking its access. Available on self-hosted installations.',
  },
  'POST /api/me/password': {
    summary: 'Change my password',
    description: 'Verifies the current password and replaces it with the supplied new password.',
  },
  'POST /api/record': {
    summary: 'Send session recordings or heatmap data',
    description:
      'Stores session replay events or heatmap clicks and scrolls for a website, using a valid tracking cache token to identify the session and visit.',
  },
  'POST /api/send': {
    summary: 'Send tracking data',
    description:
      'Collects a pageview, custom event, visitor identification, or performance payload and returns session information and a tracking cache token when accepted.',
  },
  'GET /api/teams': {
    summary: 'List my teams',
    description:
      'Returns a paginated list of teams the current user belongs to, with sorting options.',
  },
  'POST /api/teams': {
    summary: 'Create a team',
    description:
      'Creates a team with an access code and an owner. Administrators can specify a different user as the owner.',
  },
  'GET /api/teams/{teamId}/users': {
    summary: 'List team members',
    description:
      'Returns a paginated list of members of the specified team, including usernames and membership details.',
  },
  'POST /api/teams/{teamId}/users': {
    summary: 'Add a team member',
    description: 'Adds an existing user to the specified team with the supplied team role.',
  },
  'DELETE /api/teams/{teamId}/users/{userId}': {
    summary: 'Remove a team member',
    description:
      "Removes a user's membership from the specified team, subject to team role and ownership restrictions.",
  },
  'GET /api/teams/{teamId}/users/{userId}': {
    summary: 'Get a team member',
    description: "Returns the specified user's membership details for a team.",
  },
  'POST /api/teams/{teamId}/users/{userId}': {
    summary: "Change a team member's role",
    description:
      "Updates a user's role in the specified team, subject to the caller's role and permissions.",
  },
  'GET /api/teams/{teamId}/websites': {
    summary: "List a team's websites",
    description:
      'Returns a paginated list of websites belonging to the specified team, with search and sorting options.',
  },
  'POST /api/users': {
    summary: 'Create a user',
    description: 'Creates a user account with the supplied username, password, and role.',
  },
  'DELETE /api/users/{userId}': {
    summary: 'Delete a user',
    description:
      'Deletes the specified user account. The current user cannot delete their own account through this operation.',
  },
  'GET /api/users/{userId}': {
    summary: 'Get a user',
    description:
      'Returns details for the specified user account when the caller has permission to view it.',
  },
  'POST /api/users/{userId}': {
    summary: 'Update a user',
    description: "Updates a user's password. Administrators can also change the username and role.",
  },
  'GET /api/websites': {
    summary: 'List websites',
    description:
      "Returns a paginated list of the current user's websites, optionally including websites accessible through team membership.",
  },
  'POST /api/websites': {
    summary: 'Create a website',
    description:
      'Creates a website with a name and domain, optionally assigning it to a team and creating a share.',
  },
  'DELETE /api/websites/{websiteId}': {
    summary: 'Delete a website',
    description:
      "Deletes the specified website after checking the caller's permission to remove it.",
  },
  'GET /api/websites/{websiteId}': {
    summary: 'Get a website',
    description: "Returns the specified website's details and configuration.",
  },
  'POST /api/websites/{websiteId}': {
    summary: 'Update a website',
    description: "Updates a website's name, domain, sharing settings, or recording configuration.",
  },
  'GET /api/websites/{websiteId}/active': {
    summary: 'Get active website visitors',
    description: 'Returns the number of visitors active on the website in the last few minutes.',
  },
  'GET /api/websites/{websiteId}/annotations': {
    summary: 'List website annotations',
    description:
      'Returns a paginated list of dated notes for the website, optionally filtered by date range or search text.',
  },
  'POST /api/websites/{websiteId}/annotations': {
    summary: 'Create a website annotation',
    description:
      'Adds a dated note to the website, optionally marking it as an all-day annotation.',
  },
  'GET /api/websites/{websiteId}/attribution': {
    summary: 'Get website attribution',
    description:
      'Attributes conversions for a page path or custom event to referrers, paid ads, and UTM parameters using a first-click or last-click model.',
  },
  'GET /api/websites/{websiteId}/daterange': {
    summary: "Get the website's available date range",
    description: 'Returns the earliest and latest recorded event dates for the website.',
  },
  'GET /api/websites/{websiteId}/event-data/properties': {
    summary: 'List event property usage',
    description:
      'Returns event names and their custom property names, data types, and record counts for the selected date range and filters.',
  },
  'GET /api/websites/{websiteId}/event-data/stats': {
    summary: 'Get event property totals',
    description:
      'Returns counts of events with custom data, distinct property names, and property records for the selected date range and filters.',
  },
  'GET /api/websites/{websiteId}/event-data/values': {
    summary: 'List event property values',
    description:
      'Returns values and their occurrence counts for a custom event property, optionally restricted by event name and data type.',
  },
  'GET /api/websites/{websiteId}/events': {
    summary: 'List tracked events',
    description:
      'Returns a page of pageviews and custom events in the date range, newest first. Supports filtering by event name and searching event details.',
  },
  'GET /api/websites/{websiteId}/events/series': {
    summary: 'Get custom event counts over time',
    description:
      'Returns counts grouped by event name and time interval, optionally limited to the most frequent event names.',
  },
  'GET /api/websites/{websiteId}/events/stats': {
    summary: 'Get website event statistics',
    description:
      'Returns website event totals for the selected date range and filters, including totals for the comparison period.',
  },
  'GET /api/websites/{websiteId}/funnels': {
    summary: 'Get website funnels',
    description:
      'Returns a paginated list of the saved funnels for the website, optionally filtered by search text.',
  },
  'POST /api/websites/{websiteId}/funnels': {
    summary: 'Create a website funnel',
    description:
      'Saves a named funnel for the website with an optional description, its ordered steps, and the conversion window.',
  },
  'GET /api/websites/{websiteId}/funnels/{funnelId}/stats': {
    summary: 'Get website saved funnel stats',
    description:
      'Returns visitor counts and drop-off for each step of a saved funnel over the selected date range, with optional filters.',
  },
  'GET /api/websites/{websiteId}/funnels/stats': {
    summary: 'Get website funnel stats',
    description:
      'Returns visitor counts and drop-off for each step of an ad-hoc funnel, given its steps and conversion window, over the date range.',
  },
  'GET /api/websites/{websiteId}/goals': {
    summary: 'Get website goals',
    description:
      'Returns a paginated list of the saved goals for the website, optionally filtered by search text.',
  },
  'POST /api/websites/{websiteId}/goals': {
    summary: 'Create a website goal',
    description:
      'Saves a named goal for the website with an optional description and the goal type and value to track.',
  },
  'GET /api/websites/{websiteId}/goals/{goalId}/stats': {
    summary: 'Get website saved goal stats',
    description:
      'Returns the number of conversions and the total for a saved goal over the selected date range, with optional filters.',
  },
  'GET /api/websites/{websiteId}/journeys': {
    summary: 'Get website journeys',
    description:
      'Returns the most common paths visitors take through the website, between 2 and 7 steps long, with optional start and end steps.',
  },
  'GET /api/websites/{websiteId}/metrics': {
    summary: 'Get ranked website metrics',
    description:
      'Returns the most frequent values for a dimension such as pages, referrers, countries, browsers, campaigns, or events. Counts pageviews or events for activity dimensions and unique visitors for visitor dimensions.',
  },
  'GET /api/websites/{websiteId}/pageviews': {
    summary: 'Get pageviews and sessions over time',
    description:
      'Returns pageviews and sessions grouped by the requested time interval and timezone, including a comparison period when requested.',
  },
  'GET /api/websites/{websiteId}/performance/chart': {
    summary: 'Get website performance chart',
    description:
      'Returns p50, p75, and p95 values over time for a Core Web Vitals metric such as LCP, INP, CLS, FCP, or TTFB.',
  },
  'GET /api/websites/{websiteId}/performance/metrics': {
    summary: 'Get website performance metrics',
    description:
      'Ranks pages, titles, devices, or browsers by a Core Web Vitals metric, with p50, p75, and p95 values and a measurement count.',
  },
  'GET /api/websites/{websiteId}/performance/stats': {
    summary: 'Get website performance stats',
    description:
      'Returns p50, p75, and p95 values for LCP, INP, CLS, FCP, and TTFB and the number of measurements in the date range.',
  },
  'GET /api/websites/{websiteId}/recorder': {
    summary: 'Get website recording settings',
    description:
      'Returns public replay and heatmap settings, including sampling, masking, and duration limits. Returns disabled status when recording is unavailable.',
  },
  'GET /api/websites/{websiteId}/retention': {
    summary: 'Get website retention',
    description:
      'Returns daily retention for the website: for each first-visit date, how many visitors returned on later days and the percentage.',
  },
  'GET /api/websites/{websiteId}/revenue/chart': {
    summary: 'Get website revenue over time',
    description:
      'Returns revenue chart data for the selected currency, date range, and website filters.',
  },
  'GET /api/websites/{websiteId}/revenue/metrics': {
    summary: 'Get website revenue by dimension',
    description:
      'Returns revenue grouped by the requested dimension, such as country or referrer, for the selected currency and date range.',
  },
  'GET /api/websites/{websiteId}/revenue/stats': {
    summary: 'Get website revenue totals',
    description:
      'Returns revenue summary statistics for the selected currency and date range, including totals for the comparison period.',
  },
  'GET /api/websites/{websiteId}/segments': {
    summary: 'List website segments and cohorts',
    description:
      'Returns saved segments or cohorts for the website, filtered by the requested type and search text.',
  },
  'POST /api/websites/{websiteId}/segments': {
    summary: 'Create a website segment or cohort',
    description:
      'Saves a named segment or cohort with its type and filter parameters for the website.',
  },
  'GET /api/websites/{websiteId}/sessions': {
    summary: 'List visitor sessions',
    description:
      'Returns a page of visitor sessions in the date range, newest first. Search matches distinct ID, city, browser, operating system, or device.',
  },
  'DELETE /api/websites/{websiteId}/sessions/{sessionId}': {
    summary: 'Delete a visitor session',
    description:
      'Deletes the specified session and its associated analytics data. Available on installations using only a relational database.',
  },
  'GET /api/websites/{websiteId}/sessions/{sessionId}': {
    summary: 'Get a visitor session',
    description:
      'Returns details for a website session, including linked visitor identities and whether session deletion is available to the caller.',
  },
  'GET /api/websites/{websiteId}/sessions/{sessionId}/activity': {
    summary: "Get a visitor's session activity",
    description:
      'Returns activity for the specified session and sessions linked by visitor identity, using the requested date range and optional distinct ID.',
  },
  'GET /api/websites/{websiteId}/sessions/{sessionId}/properties': {
    summary: "Get a session's custom properties",
    description:
      'Returns custom property records, data types, and values for the specified website session.',
  },
  'GET /api/websites/{websiteId}/sessions/stats': {
    summary: 'Get visitor session statistics',
    description:
      'Returns aggregate session metrics for the website over the selected date range and filters.',
  },
  'GET /api/websites/{websiteId}/stats': {
    summary: 'Get website summary statistics',
    description:
      'Returns pageviews, unique visitors, visits, bounces, and total time on site for the selected date range and comparison period.',
  },
  'POST /api/websites/{websiteId}/transfer': {
    summary: 'Transfer website ownership',
    description:
      'Transfers the specified website to another user or team after checking permission for the destination.',
  },
} satisfies Partial<Record<`${Uppercase<ApiHttpMethod>} /${string}`, OperationDescription>>;
