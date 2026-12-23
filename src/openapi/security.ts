import type { ApiAuth } from '@/openapi/operation';

export const securitySchemes = {
  bearerAuth: {
    type: 'http' as const,
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description:
      'Token returned by POST /api/auth/login, or an API key (`umami_…`) created under Settings → API keys (self-hosted only).',
  },
};

export function getSecurityRequirements(auth: ApiAuth): Record<string, string[]>[] {
  return auth === 'none' ? [] : [{ bearerAuth: [] }];
}
