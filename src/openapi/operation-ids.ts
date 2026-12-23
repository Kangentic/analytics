/**
 * Canonical operation IDs for routes that rely on source-inferred contracts.
 *
 * Operation IDs become method names in the generated `@umami/api-client`, so they are part of
 * the public contract. Entries here override the mechanical path-segment naming used by
 * `src/openapi/infer.ts`. Curated `contract.ts` modules set their own `operationId` directly.
 *
 * Keys are `${METHOD} ${path}` as produced by `getOperationKey`.
 */
export const OPERATION_ID_OVERRIDES: Record<string, string> = {
  // Account
  'GET /api/me/api-keys': 'getMyApiKeys',
  'POST /api/me/api-keys': 'createMyApiKey',
  'DELETE /api/me/api-keys/{keyId}': 'deleteMyApiKey',
  'POST /api/me/password': 'updateMyPassword',

  // Auth
  'POST /api/auth/logout': 'logout',

  // Two-factor authentication
  'GET /api/2fa/status': 'getTwoFactorStatus',
  'POST /api/2fa/setup/initiate': 'initiateTwoFactorSetup',
  'POST /api/2fa/setup/confirm': 'confirmTwoFactorSetup',
  'POST /api/2fa/setup/cancel': 'cancelTwoFactorSetup',
  'POST /api/2fa/disable': 'disableTwoFactor',
  'POST /api/2fa/verify': 'verifyTwoFactor',

  // Teams
  'POST /api/teams': 'createTeam',
  'GET /api/teams/{teamId}/users': 'getTeamUsers',
  'POST /api/teams/{teamId}/users': 'createTeamUser',
  'GET /api/teams/{teamId}/users/{userId}': 'getTeamUser',
  'POST /api/teams/{teamId}/users/{userId}': 'updateTeamUser',
  'DELETE /api/teams/{teamId}/users/{userId}': 'deleteTeamUser',
  'GET /api/teams/{teamId}/websites': 'getTeamWebsites',

  // Users
  'POST /api/users': 'createUser',
  'GET /api/users/{userId}': 'getUser',
  'POST /api/users/{userId}': 'updateUser',
  'DELETE /api/users/{userId}': 'deleteUser',

  // Websites
  'GET /api/websites/{websiteId}/active': 'getWebsiteActive',
  'GET /api/websites/{websiteId}/daterange': 'getWebsiteDateRange',
  'GET /api/websites/{websiteId}/stats': 'getWebsiteStats',
  'GET /api/websites/{websiteId}/pageviews': 'getWebsitePageviews',
  'GET /api/websites/{websiteId}/metrics': 'getWebsiteMetrics',
  'POST /api/websites/{websiteId}/transfer': 'transferWebsite',
  'GET /api/websites/{websiteId}/recorder': 'getWebsiteRecorderConfig',

  // Annotations
  'GET /api/websites/{websiteId}/annotations': 'getWebsiteAnnotations',
  'POST /api/websites/{websiteId}/annotations': 'createWebsiteAnnotation',

  // Segments
  'GET /api/websites/{websiteId}/segments': 'getWebsiteSegments',
  'POST /api/websites/{websiteId}/segments': 'createWebsiteSegment',

  // Events
  'GET /api/websites/{websiteId}/events': 'getWebsiteEvents',
  'GET /api/websites/{websiteId}/events/stats': 'getWebsiteEventStats',
  'GET /api/websites/{websiteId}/events/series': 'getWebsiteEventSeries',
  'GET /api/websites/{websiteId}/event-data/properties': 'getEventDataProperties',
  'GET /api/websites/{websiteId}/event-data/stats': 'getEventDataStats',
  'GET /api/websites/{websiteId}/event-data/values': 'getEventDataValues',

  // Sessions
  'GET /api/websites/{websiteId}/sessions': 'getWebsiteSessions',
  'GET /api/websites/{websiteId}/sessions/stats': 'getWebsiteSessionStats',
  'GET /api/websites/{websiteId}/sessions/{sessionId}': 'getWebsiteSession',
  'DELETE /api/websites/{websiteId}/sessions/{sessionId}': 'deleteWebsiteSession',
  'GET /api/websites/{websiteId}/sessions/{sessionId}/activity': 'getWebsiteSessionActivity',
  'GET /api/websites/{websiteId}/sessions/{sessionId}/properties': 'getWebsiteSessionProperties',

  // Revenue
  'GET /api/websites/{websiteId}/revenue/chart': 'getWebsiteRevenueChart',
  'GET /api/websites/{websiteId}/revenue/metrics': 'getWebsiteRevenueMetrics',
  'GET /api/websites/{websiteId}/revenue/stats': 'getWebsiteRevenueStats',

  // Collection
  'POST /api/send': 'send',
  'POST /api/record': 'record',
};

export function getOperationIdOverride(method: string, path: string) {
  return OPERATION_ID_OVERRIDES[`${method.toUpperCase()} ${path}`];
}
