// GENERATED FILE. DO NOT EDIT.
// Source: public/openapi.json — regenerate with `pnpm generate:api`.

import type { RequestOptions } from '../types';
import type { components, operations as OperationTypes } from './types';

export const API_VERSION = '3.5.1';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface OperationDefinition {
  readonly operationId: string;
  readonly method: HttpMethod;
  readonly path: string;
  readonly pathParams: readonly string[];
  readonly queryParams: readonly string[];
  readonly hasBody: boolean;
}

export const operations = {
  cancelTwoFactorSetup: {
    operationId: 'cancelTwoFactorSetup',
    method: 'post',
    path: '/api/2fa/setup/cancel',
    pathParams: [],
    queryParams: [],
    hasBody: false,
  },
  confirmTwoFactorSetup: {
    operationId: 'confirmTwoFactorSetup',
    method: 'post',
    path: '/api/2fa/setup/confirm',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  createMyApiKey: {
    operationId: 'createMyApiKey',
    method: 'post',
    path: '/api/me/api-keys',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  createTeam: {
    operationId: 'createTeam',
    method: 'post',
    path: '/api/teams',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  createTeamUser: {
    operationId: 'createTeamUser',
    method: 'post',
    path: '/api/teams/{teamId}/users',
    pathParams: ['teamId'],
    queryParams: [],
    hasBody: true,
  },
  createUser: {
    operationId: 'createUser',
    method: 'post',
    path: '/api/users',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  createWebsite: {
    operationId: 'createWebsite',
    method: 'post',
    path: '/api/websites',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  createWebsiteAnnotation: {
    operationId: 'createWebsiteAnnotation',
    method: 'post',
    path: '/api/websites/{websiteId}/annotations',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: true,
  },
  createWebsiteFunnel: {
    operationId: 'createWebsiteFunnel',
    method: 'post',
    path: '/api/websites/{websiteId}/funnels',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: true,
  },
  createWebsiteGoal: {
    operationId: 'createWebsiteGoal',
    method: 'post',
    path: '/api/websites/{websiteId}/goals',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: true,
  },
  createWebsiteSegment: {
    operationId: 'createWebsiteSegment',
    method: 'post',
    path: '/api/websites/{websiteId}/segments',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: true,
  },
  deleteMyApiKey: {
    operationId: 'deleteMyApiKey',
    method: 'delete',
    path: '/api/me/api-keys/{keyId}',
    pathParams: ['keyId'],
    queryParams: [],
    hasBody: false,
  },
  deleteTeamUser: {
    operationId: 'deleteTeamUser',
    method: 'delete',
    path: '/api/teams/{teamId}/users/{userId}',
    pathParams: ['teamId', 'userId'],
    queryParams: [],
    hasBody: false,
  },
  deleteUser: {
    operationId: 'deleteUser',
    method: 'delete',
    path: '/api/users/{userId}',
    pathParams: ['userId'],
    queryParams: [],
    hasBody: false,
  },
  deleteWebsite: {
    operationId: 'deleteWebsite',
    method: 'delete',
    path: '/api/websites/{websiteId}',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: false,
  },
  deleteWebsiteSession: {
    operationId: 'deleteWebsiteSession',
    method: 'delete',
    path: '/api/websites/{websiteId}/sessions/{sessionId}',
    pathParams: ['websiteId', 'sessionId'],
    queryParams: [],
    hasBody: false,
  },
  describeInsightsSqlViews: {
    operationId: 'describeInsightsSqlViews',
    method: 'get',
    path: '/api/insights/sql',
    pathParams: [],
    queryParams: [],
    hasBody: false,
  },
  disableTwoFactor: {
    operationId: 'disableTwoFactor',
    method: 'post',
    path: '/api/2fa/disable',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  getEventDataProperties: {
    operationId: 'getEventDataProperties',
    method: 'get',
    path: '/api/websites/{websiteId}/event-data/properties',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
      'period',
    ],
    hasBody: false,
  },
  getEventDataStats: {
    operationId: 'getEventDataStats',
    method: 'get',
    path: '/api/websites/{websiteId}/event-data/stats',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
      'period',
    ],
    hasBody: false,
  },
  getEventDataValues: {
    operationId: 'getEventDataValues',
    method: 'get',
    path: '/api/websites/{websiteId}/event-data/values',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'eventName',
      'propertyName',
      'dataType',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
      'period',
    ],
    hasBody: false,
  },
  getInsightsBreakdown: {
    operationId: 'getInsightsBreakdown',
    method: 'get',
    path: '/api/insights/{app}/breakdown',
    pathParams: ['app'],
    queryParams: [
      'period',
      'startAt',
      'endAt',
      'timezone',
      'page',
      'entry',
      'referrer',
      'channel',
      'country',
      'region',
      'device',
      'browser',
      'os',
      'event',
      'downloadPlacement',
      'downloadOs',
      'starPlacement',
      'version',
      'osVersion',
      'chip',
      'agent',
      'model',
      'feature',
      'onboarding',
      'update',
      'error',
      'screen',
      'paired',
      'notifications',
      'relay',
      'prompt',
      'attachment',
      'notification',
      'dimension',
      'search',
      'limit',
      'offset',
    ],
    hasBody: false,
  },
  getInsightsGrowth: {
    operationId: 'getInsightsGrowth',
    method: 'get',
    path: '/api/insights/{app}/growth',
    pathParams: ['app'],
    queryParams: [
      'timezone',
      'page',
      'entry',
      'referrer',
      'channel',
      'country',
      'region',
      'device',
      'browser',
      'os',
      'event',
      'downloadPlacement',
      'downloadOs',
      'starPlacement',
      'version',
      'osVersion',
      'chip',
      'agent',
      'model',
      'feature',
      'onboarding',
      'update',
      'error',
      'screen',
      'paired',
      'notifications',
      'relay',
      'prompt',
      'attachment',
      'notification',
    ],
    hasBody: false,
  },
  getInsightsLayout: {
    operationId: 'getInsightsLayout',
    method: 'get',
    path: '/api/insights/{app}/layout',
    pathParams: ['app'],
    queryParams: [],
    hasBody: false,
  },
  getInsightsLive: {
    operationId: 'getInsightsLive',
    method: 'get',
    path: '/api/insights/{app}/live',
    pathParams: ['app'],
    queryParams: [],
    hasBody: false,
  },
  getInsightsProperties: {
    operationId: 'getInsightsProperties',
    method: 'get',
    path: '/api/insights/{app}/properties',
    pathParams: ['app'],
    queryParams: [
      'period',
      'startAt',
      'endAt',
      'timezone',
      'page',
      'entry',
      'referrer',
      'channel',
      'country',
      'region',
      'device',
      'browser',
      'os',
      'event',
      'downloadPlacement',
      'downloadOs',
      'starPlacement',
      'version',
      'osVersion',
      'chip',
      'agent',
      'model',
      'feature',
      'onboarding',
      'update',
      'error',
      'screen',
      'paired',
      'notifications',
      'relay',
      'prompt',
      'attachment',
      'notification',
      'limit',
    ],
    hasBody: false,
  },
  getInsightsSession: {
    operationId: 'getInsightsSession',
    method: 'get',
    path: '/api/insights/{app}/sessions/{sessionId}',
    pathParams: ['app', 'sessionId'],
    queryParams: [],
    hasBody: false,
  },
  getInsightsSessions: {
    operationId: 'getInsightsSessions',
    method: 'get',
    path: '/api/insights/{app}/sessions',
    pathParams: ['app'],
    queryParams: [
      'period',
      'startAt',
      'endAt',
      'timezone',
      'page',
      'entry',
      'referrer',
      'channel',
      'country',
      'region',
      'device',
      'browser',
      'os',
      'event',
      'downloadPlacement',
      'downloadOs',
      'starPlacement',
      'version',
      'osVersion',
      'chip',
      'agent',
      'model',
      'feature',
      'onboarding',
      'update',
      'error',
      'screen',
      'paired',
      'notifications',
      'relay',
      'prompt',
      'attachment',
      'notification',
      'limit',
      'offset',
    ],
    hasBody: false,
  },
  getInsightsSummary: {
    operationId: 'getInsightsSummary',
    method: 'get',
    path: '/api/insights/{app}/summary',
    pathParams: ['app'],
    queryParams: [
      'period',
      'startAt',
      'endAt',
      'timezone',
      'page',
      'entry',
      'referrer',
      'channel',
      'country',
      'region',
      'device',
      'browser',
      'os',
      'event',
      'downloadPlacement',
      'downloadOs',
      'starPlacement',
      'version',
      'osVersion',
      'chip',
      'agent',
      'model',
      'feature',
      'onboarding',
      'update',
      'error',
      'screen',
      'paired',
      'notifications',
      'relay',
      'prompt',
      'attachment',
      'notification',
      'compare',
      'limit',
    ],
    hasBody: false,
  },
  getMe: {
    operationId: 'getMe',
    method: 'get',
    path: '/api/me',
    pathParams: [],
    queryParams: [],
    hasBody: false,
  },
  getMyApiKeys: {
    operationId: 'getMyApiKeys',
    method: 'get',
    path: '/api/me/api-keys',
    pathParams: [],
    queryParams: [],
    hasBody: false,
  },
  getTeams: {
    operationId: 'getTeams',
    method: 'get',
    path: '/api/teams',
    pathParams: [],
    queryParams: ['page', 'pageSize', 'maxResults', 'orderBy', 'sortDescending'],
    hasBody: false,
  },
  getTeamUser: {
    operationId: 'getTeamUser',
    method: 'get',
    path: '/api/teams/{teamId}/users/{userId}',
    pathParams: ['teamId', 'userId'],
    queryParams: [],
    hasBody: false,
  },
  getTeamUsers: {
    operationId: 'getTeamUsers',
    method: 'get',
    path: '/api/teams/{teamId}/users',
    pathParams: ['teamId'],
    queryParams: ['page', 'pageSize', 'maxResults', 'search'],
    hasBody: false,
  },
  getTeamWebsites: {
    operationId: 'getTeamWebsites',
    method: 'get',
    path: '/api/teams/{teamId}/websites',
    pathParams: ['teamId'],
    queryParams: ['page', 'pageSize', 'maxResults', 'search', 'orderBy', 'sortDescending'],
    hasBody: false,
  },
  getTwoFactorStatus: {
    operationId: 'getTwoFactorStatus',
    method: 'get',
    path: '/api/2fa/status',
    pathParams: [],
    queryParams: [],
    hasBody: false,
  },
  getUser: {
    operationId: 'getUser',
    method: 'get',
    path: '/api/users/{userId}',
    pathParams: ['userId'],
    queryParams: [],
    hasBody: false,
  },
  getWebsite: {
    operationId: 'getWebsite',
    method: 'get',
    path: '/api/websites/{websiteId}',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: false,
  },
  getWebsiteActive: {
    operationId: 'getWebsiteActive',
    method: 'get',
    path: '/api/websites/{websiteId}/active',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: false,
  },
  getWebsiteAnnotations: {
    operationId: 'getWebsiteAnnotations',
    method: 'get',
    path: '/api/websites/{websiteId}/annotations',
    pathParams: ['websiteId'],
    queryParams: ['startAt', 'endAt', 'search', 'page', 'pageSize', 'maxResults', 'period'],
    hasBody: false,
  },
  getWebsiteAttribution: {
    operationId: 'getWebsiteAttribution',
    method: 'get',
    path: '/api/websites/{websiteId}/attribution',
    pathParams: ['websiteId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
      'model',
      'type',
      'step',
      'currency',
    ],
    hasBody: false,
  },
  getWebsiteDateRange: {
    operationId: 'getWebsiteDateRange',
    method: 'get',
    path: '/api/websites/{websiteId}/daterange',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: false,
  },
  getWebsiteEvents: {
    operationId: 'getWebsiteEvents',
    method: 'get',
    path: '/api/websites/{websiteId}/events',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'period',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'page',
      'pageSize',
      'maxResults',
      'search',
    ],
    hasBody: false,
  },
  getWebsiteEventSeries: {
    operationId: 'getWebsiteEventSeries',
    method: 'get',
    path: '/api/websites/{websiteId}/events/series',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'unit',
      'timezone',
      'limit',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
      'period',
    ],
    hasBody: false,
  },
  getWebsiteEventStats: {
    operationId: 'getWebsiteEventStats',
    method: 'get',
    path: '/api/websites/{websiteId}/events/stats',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
    ],
    hasBody: false,
  },
  getWebsiteFunnels: {
    operationId: 'getWebsiteFunnels',
    method: 'get',
    path: '/api/websites/{websiteId}/funnels',
    pathParams: ['websiteId'],
    queryParams: ['page', 'pageSize', 'maxResults', 'search'],
    hasBody: false,
  },
  getWebsiteFunnelStats: {
    operationId: 'getWebsiteFunnelStats',
    method: 'get',
    path: '/api/websites/{websiteId}/funnels/stats',
    pathParams: ['websiteId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
      'window',
      'strict',
      'steps',
    ],
    hasBody: false,
  },
  getWebsiteGoals: {
    operationId: 'getWebsiteGoals',
    method: 'get',
    path: '/api/websites/{websiteId}/goals',
    pathParams: ['websiteId'],
    queryParams: ['page', 'pageSize', 'maxResults', 'search'],
    hasBody: false,
  },
  getWebsiteJourneys: {
    operationId: 'getWebsiteJourneys',
    method: 'get',
    path: '/api/websites/{websiteId}/journeys',
    pathParams: ['websiteId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
      'steps',
      'startStep',
      'endStep',
    ],
    hasBody: false,
  },
  getWebsiteMetrics: {
    operationId: 'getWebsiteMetrics',
    method: 'get',
    path: '/api/websites/{websiteId}/metrics',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'period',
      'type',
      'limit',
      'offset',
      'search',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
    ],
    hasBody: false,
  },
  getWebsitePageviews: {
    operationId: 'getWebsitePageviews',
    method: 'get',
    path: '/api/websites/{websiteId}/pageviews',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'period',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
    ],
    hasBody: false,
  },
  getWebsitePerformanceChart: {
    operationId: 'getWebsitePerformanceChart',
    method: 'get',
    path: '/api/websites/{websiteId}/performance/chart',
    pathParams: ['websiteId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
      'metric',
    ],
    hasBody: false,
  },
  getWebsitePerformanceMetrics: {
    operationId: 'getWebsitePerformanceMetrics',
    method: 'get',
    path: '/api/websites/{websiteId}/performance/metrics',
    pathParams: ['websiteId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
      'metric',
      'type',
      'limit',
    ],
    hasBody: false,
  },
  getWebsitePerformanceStats: {
    operationId: 'getWebsitePerformanceStats',
    method: 'get',
    path: '/api/websites/{websiteId}/performance/stats',
    pathParams: ['websiteId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
    ],
    hasBody: false,
  },
  getWebsiteRecorderConfig: {
    operationId: 'getWebsiteRecorderConfig',
    method: 'get',
    path: '/api/websites/{websiteId}/recorder',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: false,
  },
  getWebsiteRetention: {
    operationId: 'getWebsiteRetention',
    method: 'get',
    path: '/api/websites/{websiteId}/retention',
    pathParams: ['websiteId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
    ],
    hasBody: false,
  },
  getWebsiteRevenueChart: {
    operationId: 'getWebsiteRevenueChart',
    method: 'get',
    path: '/api/websites/{websiteId}/revenue/chart',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'currency',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
    ],
    hasBody: false,
  },
  getWebsiteRevenueMetrics: {
    operationId: 'getWebsiteRevenueMetrics',
    method: 'get',
    path: '/api/websites/{websiteId}/revenue/metrics',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'type',
      'currency',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
    ],
    hasBody: false,
  },
  getWebsiteRevenueStats: {
    operationId: 'getWebsiteRevenueStats',
    method: 'get',
    path: '/api/websites/{websiteId}/revenue/stats',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'currency',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
    ],
    hasBody: false,
  },
  getWebsiteSavedFunnelStats: {
    operationId: 'getWebsiteSavedFunnelStats',
    method: 'get',
    path: '/api/websites/{websiteId}/funnels/{funnelId}/stats',
    pathParams: ['websiteId', 'funnelId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
    ],
    hasBody: false,
  },
  getWebsiteSavedGoalStats: {
    operationId: 'getWebsiteSavedGoalStats',
    method: 'get',
    path: '/api/websites/{websiteId}/goals/{goalId}/stats',
    pathParams: ['websiteId', 'goalId'],
    queryParams: [
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'startAt',
      'endAt',
      'timezone',
      'unit',
    ],
    hasBody: false,
  },
  getWebsiteSegments: {
    operationId: 'getWebsiteSegments',
    method: 'get',
    path: '/api/websites/{websiteId}/segments',
    pathParams: ['websiteId'],
    queryParams: ['type', 'search'],
    hasBody: false,
  },
  getWebsiteSession: {
    operationId: 'getWebsiteSession',
    method: 'get',
    path: '/api/websites/{websiteId}/sessions/{sessionId}',
    pathParams: ['websiteId', 'sessionId'],
    queryParams: [],
    hasBody: false,
  },
  getWebsiteSessionActivity: {
    operationId: 'getWebsiteSessionActivity',
    method: 'get',
    path: '/api/websites/{websiteId}/sessions/{sessionId}/activity',
    pathParams: ['websiteId', 'sessionId'],
    queryParams: ['startAt', 'endAt', 'distinctId', 'period'],
    hasBody: false,
  },
  getWebsiteSessionProperties: {
    operationId: 'getWebsiteSessionProperties',
    method: 'get',
    path: '/api/websites/{websiteId}/sessions/{sessionId}/properties',
    pathParams: ['websiteId', 'sessionId'],
    queryParams: [],
    hasBody: false,
  },
  getWebsiteSessions: {
    operationId: 'getWebsiteSessions',
    method: 'get',
    path: '/api/websites/{websiteId}/sessions',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'period',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
      'page',
      'pageSize',
      'maxResults',
      'search',
    ],
    hasBody: false,
  },
  getWebsiteSessionStats: {
    operationId: 'getWebsiteSessionStats',
    method: 'get',
    path: '/api/websites/{websiteId}/sessions/stats',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'excludeBounce',
      'segment',
      'cohort',
      'eventType',
      'match',
      'period',
    ],
    hasBody: false,
  },
  getWebsiteStats: {
    operationId: 'getWebsiteStats',
    method: 'get',
    path: '/api/websites/{websiteId}/stats',
    pathParams: ['websiteId'],
    queryParams: [
      'startAt',
      'endAt',
      'startDate',
      'endDate',
      'timezone',
      'unit',
      'compare',
      'period',
      'path',
      'referrer',
      'title',
      'query',
      'os',
      'browser',
      'device',
      'country',
      'region',
      'city',
      'tag',
      'hostname',
      'distinctId',
      'language',
      'event',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'utmContent',
      'utmTerm',
      'segment',
      'cohort',
      'eventType',
      'excludeBounce',
      'match',
    ],
    hasBody: false,
  },
  initiateTwoFactorSetup: {
    operationId: 'initiateTwoFactorSetup',
    method: 'post',
    path: '/api/2fa/setup/initiate',
    pathParams: [],
    queryParams: [],
    hasBody: false,
  },
  listWebsites: {
    operationId: 'listWebsites',
    method: 'get',
    path: '/api/websites',
    pathParams: [],
    queryParams: [
      'page',
      'pageSize',
      'maxResults',
      'search',
      'orderBy',
      'sortDescending',
      'includeTeams',
    ],
    hasBody: false,
  },
  login: {
    operationId: 'login',
    method: 'post',
    path: '/api/auth/login',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  logout: {
    operationId: 'logout',
    method: 'post',
    path: '/api/auth/logout',
    pathParams: [],
    queryParams: [],
    hasBody: false,
  },
  record: {
    operationId: 'record',
    method: 'post',
    path: '/api/record',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  resetInsightsLayout: {
    operationId: 'resetInsightsLayout',
    method: 'delete',
    path: '/api/insights/{app}/layout',
    pathParams: ['app'],
    queryParams: [],
    hasBody: false,
  },
  runInsightsSql: {
    operationId: 'runInsightsSql',
    method: 'post',
    path: '/api/insights/sql',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  saveInsightsLayout: {
    operationId: 'saveInsightsLayout',
    method: 'put',
    path: '/api/insights/{app}/layout',
    pathParams: ['app'],
    queryParams: [],
    hasBody: true,
  },
  send: {
    operationId: 'send',
    method: 'post',
    path: '/api/send',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  transferWebsite: {
    operationId: 'transferWebsite',
    method: 'post',
    path: '/api/websites/{websiteId}/transfer',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: true,
  },
  updateMyPassword: {
    operationId: 'updateMyPassword',
    method: 'post',
    path: '/api/me/password',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
  updateTeamUser: {
    operationId: 'updateTeamUser',
    method: 'post',
    path: '/api/teams/{teamId}/users/{userId}',
    pathParams: ['teamId', 'userId'],
    queryParams: [],
    hasBody: true,
  },
  updateUser: {
    operationId: 'updateUser',
    method: 'post',
    path: '/api/users/{userId}',
    pathParams: ['userId'],
    queryParams: [],
    hasBody: true,
  },
  updateWebsite: {
    operationId: 'updateWebsite',
    method: 'post',
    path: '/api/websites/{websiteId}',
    pathParams: ['websiteId'],
    queryParams: [],
    hasBody: true,
  },
  verifyTwoFactor: {
    operationId: 'verifyTwoFactor',
    method: 'post',
    path: '/api/2fa/verify',
    pathParams: [],
    queryParams: [],
    hasBody: true,
  },
} as const satisfies Record<string, OperationDefinition>;

export type OperationId = keyof typeof operations;

export type Schemas = components['schemas'];

type Clean<T> = [T] extends [never] ? Record<never, never> : T;

type OperationPathParams<K extends OperationId> = OperationTypes[K]['parameters'] extends {
  path: infer P;
}
  ? Clean<P>
  : Record<never, never>;

type OperationQuery<K extends OperationId> = Clean<
  NonNullable<OperationTypes[K]['parameters']['query']>
>;

type OperationBody<K extends OperationId> = OperationTypes[K] extends { requestBody?: infer R }
  ? NonNullable<R> extends { content: { 'application/json': infer B } }
    ? Clean<B>
    : Record<never, never>
  : Record<never, never>;

export type OperationInput<K extends OperationId> = OperationPathParams<K> &
  OperationQuery<K> &
  OperationBody<K> &
  Record<string, unknown>;

export type OperationOutput<K extends OperationId> = OperationTypes[K]['responses'] extends {
  200: { content: { 'application/json': infer R } };
}
  ? R
  : unknown;

export abstract class GeneratedUmamiClient {
  protected abstract execute<K extends OperationId>(
    operationId: K,
    input: Record<string, unknown> | undefined,
    options?: RequestOptions,
  ): Promise<OperationOutput<K>>;

  /**
   * Cancel two-factor authentication setup
   * Deletes the current user's pending setup without changing an already enabled authenticator.
   * `POST /api/2fa/setup/cancel`
   */
  cancelTwoFactorSetup(
    input?: OperationInput<'cancelTwoFactorSetup'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'cancelTwoFactorSetup'>> {
    return this.execute('cancelTwoFactorSetup', input, options);
  }

  /**
   * Confirm two-factor authentication setup
   * Verifies an authenticator code, enables two-factor authentication, and returns a new set of backup codes.
   * `POST /api/2fa/setup/confirm`
   */
  confirmTwoFactorSetup(
    input: OperationInput<'confirmTwoFactorSetup'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'confirmTwoFactorSetup'>> {
    return this.execute('confirmTwoFactorSetup', input, options);
  }

  /**
   * Create an API key
   * Creates a named API key for the current user and returns its secret value. Available on self-hosted installations.
   * `POST /api/me/api-keys`
   */
  createMyApiKey(
    input: OperationInput<'createMyApiKey'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createMyApiKey'>> {
    return this.execute('createMyApiKey', input, options);
  }

  /**
   * Create a team
   * Creates a team with an access code and an owner. Administrators can specify a different user as the owner.
   * `POST /api/teams`
   */
  createTeam(
    input: OperationInput<'createTeam'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createTeam'>> {
    return this.execute('createTeam', input, options);
  }

  /**
   * Add a team member
   * Adds an existing user to the specified team with the supplied team role.
   * `POST /api/teams/{teamId}/users`
   */
  createTeamUser(
    input: OperationInput<'createTeamUser'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createTeamUser'>> {
    return this.execute('createTeamUser', input, options);
  }

  /**
   * Create a user
   * Creates a user account with the supplied username, password, and role.
   * `POST /api/users`
   */
  createUser(
    input: OperationInput<'createUser'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createUser'>> {
    return this.execute('createUser', input, options);
  }

  /**
   * Create a website
   * Creates a website with a name and domain, optionally assigning it to a team and creating a share.
   * `POST /api/websites`
   */
  createWebsite(
    input: OperationInput<'createWebsite'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createWebsite'>> {
    return this.execute('createWebsite', input, options);
  }

  /**
   * Create a website annotation
   * Adds a dated note to the website, optionally marking it as an all-day annotation.
   * `POST /api/websites/{websiteId}/annotations`
   */
  createWebsiteAnnotation(
    input: OperationInput<'createWebsiteAnnotation'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createWebsiteAnnotation'>> {
    return this.execute('createWebsiteAnnotation', input, options);
  }

  /**
   * Create a website funnel
   * Saves a named funnel for the website with an optional description, its ordered steps, and the conversion window.
   * `POST /api/websites/{websiteId}/funnels`
   */
  createWebsiteFunnel(
    input: OperationInput<'createWebsiteFunnel'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createWebsiteFunnel'>> {
    return this.execute('createWebsiteFunnel', input, options);
  }

  /**
   * Create a website goal
   * Saves a named goal for the website with an optional description and the goal type and value to track.
   * `POST /api/websites/{websiteId}/goals`
   */
  createWebsiteGoal(
    input: OperationInput<'createWebsiteGoal'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createWebsiteGoal'>> {
    return this.execute('createWebsiteGoal', input, options);
  }

  /**
   * Create a website segment or cohort
   * Saves a named segment or cohort with its type and filter parameters for the website.
   * `POST /api/websites/{websiteId}/segments`
   */
  createWebsiteSegment(
    input: OperationInput<'createWebsiteSegment'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'createWebsiteSegment'>> {
    return this.execute('createWebsiteSegment', input, options);
  }

  /**
   * Delete an API key
   * Deletes an API key belonging to the current user, revoking its access. Available on self-hosted installations.
   * `DELETE /api/me/api-keys/{keyId}`
   */
  deleteMyApiKey(
    input: OperationInput<'deleteMyApiKey'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'deleteMyApiKey'>> {
    return this.execute('deleteMyApiKey', input, options);
  }

  /**
   * Remove a team member
   * Removes a user's membership from the specified team, subject to team role and ownership restrictions.
   * `DELETE /api/teams/{teamId}/users/{userId}`
   */
  deleteTeamUser(
    input: OperationInput<'deleteTeamUser'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'deleteTeamUser'>> {
    return this.execute('deleteTeamUser', input, options);
  }

  /**
   * Delete a user
   * Deletes the specified user account. The current user cannot delete their own account through this operation.
   * `DELETE /api/users/{userId}`
   */
  deleteUser(
    input: OperationInput<'deleteUser'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'deleteUser'>> {
    return this.execute('deleteUser', input, options);
  }

  /**
   * Delete a website
   * Deletes the specified website after checking the caller's permission to remove it.
   * `DELETE /api/websites/{websiteId}`
   */
  deleteWebsite(
    input: OperationInput<'deleteWebsite'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'deleteWebsite'>> {
    return this.execute('deleteWebsite', input, options);
  }

  /**
   * Delete a visitor session
   * Deletes the specified session and its associated analytics data. Available on installations using only a relational database.
   * `DELETE /api/websites/{websiteId}/sessions/{sessionId}`
   */
  deleteWebsiteSession(
    input: OperationInput<'deleteWebsiteSession'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'deleteWebsiteSession'>> {
    return this.execute('deleteWebsiteSession', input, options);
  }

  /**
   * List the views SQL can read
   * Every view and column a query can use, with what each one means. Install and session ids are not among them: keys stand in for people, and change with every query.
   * `GET /api/insights/sql`
   */
  describeInsightsSqlViews(
    input?: OperationInput<'describeInsightsSqlViews'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'describeInsightsSqlViews'>> {
    return this.execute('describeInsightsSqlViews', input, options);
  }

  /**
   * Disable two-factor authentication
   * Disables two-factor authentication for the current user after verifying their password and authenticator code. Rejected when an administrator or team requires it.
   * `POST /api/2fa/disable`
   */
  disableTwoFactor(
    input: OperationInput<'disableTwoFactor'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'disableTwoFactor'>> {
    return this.execute('disableTwoFactor', input, options);
  }

  /**
   * List event property usage
   * Returns event names and their custom property names, data types, and record counts for the selected date range and filters.
   * `GET /api/websites/{websiteId}/event-data/properties`
   */
  getEventDataProperties(
    input: OperationInput<'getEventDataProperties'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getEventDataProperties'>> {
    return this.execute('getEventDataProperties', input, options);
  }

  /**
   * Get event property totals
   * Returns counts of events with custom data, distinct property names, and property records for the selected date range and filters.
   * `GET /api/websites/{websiteId}/event-data/stats`
   */
  getEventDataStats(
    input: OperationInput<'getEventDataStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getEventDataStats'>> {
    return this.execute('getEventDataStats', input, options);
  }

  /**
   * List event property values
   * Returns values and their occurrence counts for a custom event property, optionally restricted by event name and data type.
   * `GET /api/websites/{websiteId}/event-data/values`
   */
  getEventDataValues(
    input: OperationInput<'getEventDataValues'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getEventDataValues'>> {
    return this.execute('getEventDataValues', input, options);
  }

  /**
   * Get one breakdown in full
   * One dimension with search and paging, up to its largest 500 rows. The summary and the properties return only the first rows of each.
   * `GET /api/insights/{app}/breakdown`
   */
  getInsightsBreakdown(
    input: OperationInput<'getInsightsBreakdown'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getInsightsBreakdown'>> {
    return this.execute('getInsightsBreakdown', input, options);
  }

  /**
   * Get active and new installs, and retention
   * Installs active and new in each week and month of the last year, and how many of each week's new installs came back. Counted by install id, so rows from before the apps sent one are left out. Desktop and mobile only.
   * `GET /api/insights/{app}/growth`
   */
  getInsightsGrowth(
    input: OperationInput<'getInsightsGrowth'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getInsightsGrowth'>> {
    return this.execute('getInsightsGrowth', input, options);
  }

  /**
   * Get this account's dashboard layout
   * The panels of one view in their order, with the size of each, the sizes it can have and whether it is hidden. The layout belongs to the account that asks. Until one is saved, it is the default.
   * `GET /api/insights/{app}/layout`
   */
  getInsightsLayout(
    input: OperationInput<'getInsightsLayout'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getInsightsLayout'>> {
    return this.execute('getInsightsLayout', input, options);
  }

  /**
   * Get who is active now
   * People seen in the last 5 minutes, where they are, and the latest events. The desktop app reports about once an hour, so there it covers the last 60 minutes.
   * `GET /api/insights/{app}/live`
   */
  getInsightsLive(
    input: OperationInput<'getInsightsLive'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getInsightsLive'>> {
    return this.execute('getInsightsLive', input, options);
  }

  /**
   * Get the breakdowns that come from event properties
   * For the desktop app: agents, models, features, onboarding, updates, errors, OS versions and chips. For mobile: pairing, notifications, relay, prompts and attachments. For the website: downloads and stars by placement.
   * `GET /api/insights/{app}/properties`
   */
  getInsightsProperties(
    input: OperationInput<'getInsightsProperties'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getInsightsProperties'>> {
    return this.execute('getInsightsProperties', input, options);
  }

  /**
   * Get one app session, event by event
   * What happened in the session, in order. Error messages and paths are left out. Desktop and mobile only.
   * `GET /api/insights/{app}/sessions/{sessionId}`
   */
  getInsightsSession(
    input: OperationInput<'getInsightsSession'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getInsightsSession'>> {
    return this.execute('getInsightsSession', input, options);
  }

  /**
   * List app sessions
   * Newest first. On the desktop a session is one run of the app, from its launch to the next. On mobile it is a stretch of use without a 30 minute break. No row names the install it came from. Desktop and mobile only.
   * `GET /api/insights/{app}/sessions`
   */
  getInsightsSessions(
    input: OperationInput<'getInsightsSessions'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getInsightsSessions'>> {
    return this.execute('getInsightsSessions', input, options);
  }

  /**
   * Get an app's headline numbers and breakdowns
   * Everything the dashboard opens with: each headline number with its series and the period before, the top rows of every breakdown that does not come from event properties, activity by weekday and hour, and version adoption. Any row's value can be sent back as a filter.
   * `GET /api/insights/{app}/summary`
   */
  getInsightsSummary(
    input: OperationInput<'getInsightsSummary'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getInsightsSummary'>> {
    return this.execute('getInsightsSummary', input, options);
  }

  /**
   * Get my authentication details
   * Returns the current authentication context, including the authenticated user or share credentials.
   * `GET /api/me`
   */
  getMe(
    input?: OperationInput<'getMe'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getMe'>> {
    return this.execute('getMe', input, options);
  }

  /**
   * List my API keys
   * Returns metadata for the current user's API keys. Available on self-hosted installations.
   * `GET /api/me/api-keys`
   */
  getMyApiKeys(
    input?: OperationInput<'getMyApiKeys'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getMyApiKeys'>> {
    return this.execute('getMyApiKeys', input, options);
  }

  /**
   * List my teams
   * Returns a paginated list of teams the current user belongs to, with sorting options.
   * `GET /api/teams`
   */
  getTeams(
    input?: OperationInput<'getTeams'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getTeams'>> {
    return this.execute('getTeams', input, options);
  }

  /**
   * Get a team member
   * Returns the specified user's membership details for a team.
   * `GET /api/teams/{teamId}/users/{userId}`
   */
  getTeamUser(
    input: OperationInput<'getTeamUser'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getTeamUser'>> {
    return this.execute('getTeamUser', input, options);
  }

  /**
   * List team members
   * Returns a paginated list of members of the specified team, including usernames and membership details.
   * `GET /api/teams/{teamId}/users`
   */
  getTeamUsers(
    input: OperationInput<'getTeamUsers'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getTeamUsers'>> {
    return this.execute('getTeamUsers', input, options);
  }

  /**
   * List a team's websites
   * Returns a paginated list of websites belonging to the specified team, with search and sorting options.
   * `GET /api/teams/{teamId}/websites`
   */
  getTeamWebsites(
    input: OperationInput<'getTeamWebsites'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getTeamWebsites'>> {
    return this.execute('getTeamWebsites', input, options);
  }

  /**
   * Get two-factor authentication status
   * Returns whether two-factor authentication is enabled, configured, or required for the current user, including the reason it is required.
   * `GET /api/2fa/status`
   */
  getTwoFactorStatus(
    input?: OperationInput<'getTwoFactorStatus'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getTwoFactorStatus'>> {
    return this.execute('getTwoFactorStatus', input, options);
  }

  /**
   * Get a user
   * Returns details for the specified user account when the caller has permission to view it.
   * `GET /api/users/{userId}`
   */
  getUser(
    input: OperationInput<'getUser'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getUser'>> {
    return this.execute('getUser', input, options);
  }

  /**
   * Get a website
   * Returns the specified website's details and configuration.
   * `GET /api/websites/{websiteId}`
   */
  getWebsite(
    input: OperationInput<'getWebsite'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsite'>> {
    return this.execute('getWebsite', input, options);
  }

  /**
   * Get active website visitors
   * Returns the number of visitors active on the website in the last few minutes.
   * `GET /api/websites/{websiteId}/active`
   */
  getWebsiteActive(
    input: OperationInput<'getWebsiteActive'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteActive'>> {
    return this.execute('getWebsiteActive', input, options);
  }

  /**
   * List website annotations
   * Returns a paginated list of dated notes for the website, optionally filtered by date range or search text.
   * `GET /api/websites/{websiteId}/annotations`
   */
  getWebsiteAnnotations(
    input: OperationInput<'getWebsiteAnnotations'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteAnnotations'>> {
    return this.execute('getWebsiteAnnotations', input, options);
  }

  /**
   * Get website attribution
   * Attributes conversions for a page path or custom event to referrers, paid ads, and UTM parameters using a first-click or last-click model.
   * `GET /api/websites/{websiteId}/attribution`
   */
  getWebsiteAttribution(
    input: OperationInput<'getWebsiteAttribution'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteAttribution'>> {
    return this.execute('getWebsiteAttribution', input, options);
  }

  /**
   * Get the website's available date range
   * Returns the earliest and latest recorded event dates for the website.
   * `GET /api/websites/{websiteId}/daterange`
   */
  getWebsiteDateRange(
    input: OperationInput<'getWebsiteDateRange'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteDateRange'>> {
    return this.execute('getWebsiteDateRange', input, options);
  }

  /**
   * List tracked events
   * Returns a page of pageviews and custom events in the date range, newest first. Supports filtering by event name and searching event details.
   * `GET /api/websites/{websiteId}/events`
   */
  getWebsiteEvents(
    input: OperationInput<'getWebsiteEvents'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteEvents'>> {
    return this.execute('getWebsiteEvents', input, options);
  }

  /**
   * Get custom event counts over time
   * Returns counts grouped by event name and time interval, optionally limited to the most frequent event names.
   * `GET /api/websites/{websiteId}/events/series`
   */
  getWebsiteEventSeries(
    input: OperationInput<'getWebsiteEventSeries'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteEventSeries'>> {
    return this.execute('getWebsiteEventSeries', input, options);
  }

  /**
   * Get website event statistics
   * Returns website event totals for the selected date range and filters, including totals for the comparison period.
   * `GET /api/websites/{websiteId}/events/stats`
   */
  getWebsiteEventStats(
    input: OperationInput<'getWebsiteEventStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteEventStats'>> {
    return this.execute('getWebsiteEventStats', input, options);
  }

  /**
   * Get website funnels
   * Returns a paginated list of the saved funnels for the website, optionally filtered by search text.
   * `GET /api/websites/{websiteId}/funnels`
   */
  getWebsiteFunnels(
    input: OperationInput<'getWebsiteFunnels'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteFunnels'>> {
    return this.execute('getWebsiteFunnels', input, options);
  }

  /**
   * Get website funnel stats
   * Returns visitor counts and drop-off for each step of an ad-hoc funnel, given its steps and conversion window, over the date range.
   * `GET /api/websites/{websiteId}/funnels/stats`
   */
  getWebsiteFunnelStats(
    input: OperationInput<'getWebsiteFunnelStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteFunnelStats'>> {
    return this.execute('getWebsiteFunnelStats', input, options);
  }

  /**
   * Get website goals
   * Returns a paginated list of the saved goals for the website, optionally filtered by search text.
   * `GET /api/websites/{websiteId}/goals`
   */
  getWebsiteGoals(
    input: OperationInput<'getWebsiteGoals'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteGoals'>> {
    return this.execute('getWebsiteGoals', input, options);
  }

  /**
   * Get website journeys
   * Returns the most common paths visitors take through the website, between 2 and 7 steps long, with optional start and end steps.
   * `GET /api/websites/{websiteId}/journeys`
   */
  getWebsiteJourneys(
    input: OperationInput<'getWebsiteJourneys'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteJourneys'>> {
    return this.execute('getWebsiteJourneys', input, options);
  }

  /**
   * Get ranked website metrics
   * Returns the most frequent values for a dimension such as pages, referrers, countries, browsers, campaigns, or events. Counts pageviews or events for activity dimensions and unique visitors for visitor dimensions.
   * `GET /api/websites/{websiteId}/metrics`
   */
  getWebsiteMetrics(
    input: OperationInput<'getWebsiteMetrics'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteMetrics'>> {
    return this.execute('getWebsiteMetrics', input, options);
  }

  /**
   * Get pageviews and sessions over time
   * Returns pageviews and sessions grouped by the requested time interval and timezone, including a comparison period when requested.
   * `GET /api/websites/{websiteId}/pageviews`
   */
  getWebsitePageviews(
    input: OperationInput<'getWebsitePageviews'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsitePageviews'>> {
    return this.execute('getWebsitePageviews', input, options);
  }

  /**
   * Get website performance chart
   * Returns p50, p75, and p95 values over time for a Core Web Vitals metric such as LCP, INP, CLS, FCP, or TTFB.
   * `GET /api/websites/{websiteId}/performance/chart`
   */
  getWebsitePerformanceChart(
    input: OperationInput<'getWebsitePerformanceChart'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsitePerformanceChart'>> {
    return this.execute('getWebsitePerformanceChart', input, options);
  }

  /**
   * Get website performance metrics
   * Ranks pages, titles, devices, or browsers by a Core Web Vitals metric, with p50, p75, and p95 values and a measurement count.
   * `GET /api/websites/{websiteId}/performance/metrics`
   */
  getWebsitePerformanceMetrics(
    input: OperationInput<'getWebsitePerformanceMetrics'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsitePerformanceMetrics'>> {
    return this.execute('getWebsitePerformanceMetrics', input, options);
  }

  /**
   * Get website performance stats
   * Returns p50, p75, and p95 values for LCP, INP, CLS, FCP, and TTFB and the number of measurements in the date range.
   * `GET /api/websites/{websiteId}/performance/stats`
   */
  getWebsitePerformanceStats(
    input: OperationInput<'getWebsitePerformanceStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsitePerformanceStats'>> {
    return this.execute('getWebsitePerformanceStats', input, options);
  }

  /**
   * Get website recording settings
   * Returns public replay and heatmap settings, including sampling, masking, and duration limits. Returns disabled status when recording is unavailable.
   * `GET /api/websites/{websiteId}/recorder`
   */
  getWebsiteRecorderConfig(
    input: OperationInput<'getWebsiteRecorderConfig'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteRecorderConfig'>> {
    return this.execute('getWebsiteRecorderConfig', input, options);
  }

  /**
   * Get website retention
   * Returns daily retention for the website: for each first-visit date, how many visitors returned on later days and the percentage.
   * `GET /api/websites/{websiteId}/retention`
   */
  getWebsiteRetention(
    input: OperationInput<'getWebsiteRetention'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteRetention'>> {
    return this.execute('getWebsiteRetention', input, options);
  }

  /**
   * Get website revenue over time
   * Returns revenue chart data for the selected currency, date range, and website filters.
   * `GET /api/websites/{websiteId}/revenue/chart`
   */
  getWebsiteRevenueChart(
    input: OperationInput<'getWebsiteRevenueChart'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteRevenueChart'>> {
    return this.execute('getWebsiteRevenueChart', input, options);
  }

  /**
   * Get website revenue by dimension
   * Returns revenue grouped by the requested dimension, such as country or referrer, for the selected currency and date range.
   * `GET /api/websites/{websiteId}/revenue/metrics`
   */
  getWebsiteRevenueMetrics(
    input: OperationInput<'getWebsiteRevenueMetrics'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteRevenueMetrics'>> {
    return this.execute('getWebsiteRevenueMetrics', input, options);
  }

  /**
   * Get website revenue totals
   * Returns revenue summary statistics for the selected currency and date range, including totals for the comparison period.
   * `GET /api/websites/{websiteId}/revenue/stats`
   */
  getWebsiteRevenueStats(
    input: OperationInput<'getWebsiteRevenueStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteRevenueStats'>> {
    return this.execute('getWebsiteRevenueStats', input, options);
  }

  /**
   * Get website saved funnel stats
   * Returns visitor counts and drop-off for each step of a saved funnel over the selected date range, with optional filters.
   * `GET /api/websites/{websiteId}/funnels/{funnelId}/stats`
   */
  getWebsiteSavedFunnelStats(
    input: OperationInput<'getWebsiteSavedFunnelStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteSavedFunnelStats'>> {
    return this.execute('getWebsiteSavedFunnelStats', input, options);
  }

  /**
   * Get website saved goal stats
   * Returns the number of conversions and the total for a saved goal over the selected date range, with optional filters.
   * `GET /api/websites/{websiteId}/goals/{goalId}/stats`
   */
  getWebsiteSavedGoalStats(
    input: OperationInput<'getWebsiteSavedGoalStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteSavedGoalStats'>> {
    return this.execute('getWebsiteSavedGoalStats', input, options);
  }

  /**
   * List website segments and cohorts
   * Returns saved segments or cohorts for the website, filtered by the requested type and search text.
   * `GET /api/websites/{websiteId}/segments`
   */
  getWebsiteSegments(
    input: OperationInput<'getWebsiteSegments'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteSegments'>> {
    return this.execute('getWebsiteSegments', input, options);
  }

  /**
   * Get a visitor session
   * Returns details for a website session, including linked visitor identities and whether session deletion is available to the caller.
   * `GET /api/websites/{websiteId}/sessions/{sessionId}`
   */
  getWebsiteSession(
    input: OperationInput<'getWebsiteSession'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteSession'>> {
    return this.execute('getWebsiteSession', input, options);
  }

  /**
   * Get a visitor's session activity
   * Returns activity for the specified session and sessions linked by visitor identity, using the requested date range and optional distinct ID.
   * `GET /api/websites/{websiteId}/sessions/{sessionId}/activity`
   */
  getWebsiteSessionActivity(
    input: OperationInput<'getWebsiteSessionActivity'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteSessionActivity'>> {
    return this.execute('getWebsiteSessionActivity', input, options);
  }

  /**
   * Get a session's custom properties
   * Returns custom property records, data types, and values for the specified website session.
   * `GET /api/websites/{websiteId}/sessions/{sessionId}/properties`
   */
  getWebsiteSessionProperties(
    input: OperationInput<'getWebsiteSessionProperties'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteSessionProperties'>> {
    return this.execute('getWebsiteSessionProperties', input, options);
  }

  /**
   * List visitor sessions
   * Returns a page of visitor sessions in the date range, newest first. Search matches distinct ID, city, browser, operating system, or device.
   * `GET /api/websites/{websiteId}/sessions`
   */
  getWebsiteSessions(
    input: OperationInput<'getWebsiteSessions'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteSessions'>> {
    return this.execute('getWebsiteSessions', input, options);
  }

  /**
   * Get visitor session statistics
   * Returns aggregate session metrics for the website over the selected date range and filters.
   * `GET /api/websites/{websiteId}/sessions/stats`
   */
  getWebsiteSessionStats(
    input: OperationInput<'getWebsiteSessionStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteSessionStats'>> {
    return this.execute('getWebsiteSessionStats', input, options);
  }

  /**
   * Get website summary statistics
   * Returns pageviews, unique visitors, visits, bounces, and total time on site for the selected date range and comparison period.
   * `GET /api/websites/{websiteId}/stats`
   */
  getWebsiteStats(
    input: OperationInput<'getWebsiteStats'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'getWebsiteStats'>> {
    return this.execute('getWebsiteStats', input, options);
  }

  /**
   * Set up two-factor authentication
   * Starts or replaces the current user's pending setup and returns a QR code and manual setup key for an authenticator app.
   * `POST /api/2fa/setup/initiate`
   */
  initiateTwoFactorSetup(
    input?: OperationInput<'initiateTwoFactorSetup'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'initiateTwoFactorSetup'>> {
    return this.execute('initiateTwoFactorSetup', input, options);
  }

  /**
   * List websites
   * Returns a paginated list of the current user's websites, optionally including websites accessible through team membership.
   * `GET /api/websites`
   */
  listWebsites(
    input?: OperationInput<'listWebsites'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'listWebsites'>> {
    return this.execute('listWebsites', input, options);
  }

  /**
   * Log in
   * Authenticates a user with a username and password. Users with two-factor authentication receive a short-lived partial token to complete sign-in.
   * `POST /api/auth/login`
   */
  login(
    input: OperationInput<'login'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'login'>> {
    return this.execute('login', input, options);
  }

  /**
   * Log out
   * Ends the current authentication session by removing its stored token when Redis-backed sessions are enabled.
   * `POST /api/auth/logout`
   */
  logout(
    input?: OperationInput<'logout'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'logout'>> {
    return this.execute('logout', input, options);
  }

  /**
   * Send session recordings or heatmap data
   * Stores session replay events or heatmap clicks and scrolls for a website, using a valid tracking cache token to identify the session and visit.
   * `POST /api/record`
   */
  record(
    input: OperationInput<'record'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'record'>> {
    return this.execute('record', input, options);
  }

  /**
   * Reset this account's dashboard layout
   * Goes back to the default layout of one view for the account that asks.
   * `DELETE /api/insights/{app}/layout`
   */
  resetInsightsLayout(
    input: OperationInput<'resetInsightsLayout'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'resetInsightsLayout'>> {
    return this.execute('resetInsightsLayout', input, options);
  }

  /**
   * Run a read-only SQL query
   * Runs one PostgreSQL select over the described views, for a question the other routes do not answer. It has ten seconds and returns up to 500 rows. Needs an account that can see all three apps.
   * `POST /api/insights/sql`
   */
  runInsightsSql(
    input: OperationInput<'runInsightsSql'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'runInsightsSql'>> {
    return this.execute('runInsightsSql', input, options);
  }

  /**
   * Save this account's dashboard layout
   * Replaces the layout of one view for the account that asks. List the panels in order. A panel left out keeps its default place, so hide one with hidden rather than by leaving it out. View-only accounts cannot save.
   * `PUT /api/insights/{app}/layout`
   */
  saveInsightsLayout(
    input: OperationInput<'saveInsightsLayout'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'saveInsightsLayout'>> {
    return this.execute('saveInsightsLayout', input, options);
  }

  /**
   * Send tracking data
   * Collects a pageview, custom event, visitor identification, or performance payload and returns session information and a tracking cache token when accepted.
   * `POST /api/send`
   */
  send(input: OperationInput<'send'>, options?: RequestOptions): Promise<OperationOutput<'send'>> {
    return this.execute('send', input, options);
  }

  /**
   * Transfer website ownership
   * Transfers the specified website to another user or team after checking permission for the destination.
   * `POST /api/websites/{websiteId}/transfer`
   */
  transferWebsite(
    input: OperationInput<'transferWebsite'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'transferWebsite'>> {
    return this.execute('transferWebsite', input, options);
  }

  /**
   * Change my password
   * Verifies the current password and replaces it with the supplied new password.
   * `POST /api/me/password`
   */
  updateMyPassword(
    input: OperationInput<'updateMyPassword'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'updateMyPassword'>> {
    return this.execute('updateMyPassword', input, options);
  }

  /**
   * Change a team member's role
   * Updates a user's role in the specified team, subject to the caller's role and permissions.
   * `POST /api/teams/{teamId}/users/{userId}`
   */
  updateTeamUser(
    input: OperationInput<'updateTeamUser'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'updateTeamUser'>> {
    return this.execute('updateTeamUser', input, options);
  }

  /**
   * Update a user
   * Updates a user's password. Administrators can also change the username and role.
   * `POST /api/users/{userId}`
   */
  updateUser(
    input: OperationInput<'updateUser'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'updateUser'>> {
    return this.execute('updateUser', input, options);
  }

  /**
   * Update a website
   * Updates a website's name, domain, sharing settings, or recording configuration.
   * `POST /api/websites/{websiteId}`
   */
  updateWebsite(
    input: OperationInput<'updateWebsite'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'updateWebsite'>> {
    return this.execute('updateWebsite', input, options);
  }

  /**
   * Complete two-factor sign-in
   * Exchanges a partial sign-in token and a valid authenticator or backup code for a full authentication token and user details.
   * `POST /api/2fa/verify`
   */
  verifyTwoFactor(
    input: OperationInput<'verifyTwoFactor'>,
    options?: RequestOptions,
  ): Promise<OperationOutput<'verifyTwoFactor'>> {
    return this.execute('verifyTwoFactor', input, options);
  }
}
