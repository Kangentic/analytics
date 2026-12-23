import debug from 'debug';
import {
  API_KEY_LAST_USED_INTERVAL,
  hashApiKey,
  isApiKey,
  isApiKeyBlockedPath,
  isApiKeyEnabled,
} from '@/lib/api-key';
import {
  AUTH_SESSION_TTL,
  PARTIAL_AUTH_TOKEN_TYPE,
  ROLE_PERMISSIONS,
  ROLES,
} from '@/lib/constants';
import { createAuthKey, hash, secret } from '@/lib/crypto';
import { createSecureToken, parseSecureToken } from '@/lib/jwt';
import { hasDefaultPassword } from '@/lib/password';
import prisma from '@/lib/prisma';
import redis from '@/lib/redis';
import { ensureArray } from '@/lib/utils';
import { getApiKeyByHash, updateApiKeyLastUsed } from '@/queries/prisma/apiKey';
import { getUser } from '@/queries/prisma/user';

const log = debug('umami:auth');

export function getBearerToken(request: Request) {
  const auth = request.headers.get('authorization');

  return auth?.split(' ')[1];
}

export async function checkApiKeyAuth(request: Request, token: string) {
  const { pathname } = new URL(request.url);

  if (isApiKeyBlockedPath(pathname)) {
    log('API key not allowed for path', pathname);
    return null;
  }

  const apiKey = await getApiKeyByHash(hashApiKey(token));

  if (!apiKey) {
    log('API key not found');
    return null;
  }

  const user: any = await getUser(apiKey.userId);

  if (!user?.id) {
    log('API key user not found');
    return null;
  }

  const lastUsedAt = apiKey.lastUsedAt?.getTime() ?? 0;

  if (Date.now() - lastUsedAt > API_KEY_LAST_USED_INTERVAL) {
    updateApiKeyLastUsed(apiKey.id).catch(e => log(e));
  }

  delete user.password;
  user.isAdmin = user.role === ROLES.admin;

  return {
    token,
    user,
    authType: 'api-key' as const,
    apiKey: { id: apiKey.id, name: apiKey.name },
  };
}

export async function checkAuth(request: Request) {
  const token = getBearerToken(request);

  if (isApiKeyEnabled() && isApiKey(token)) {
    return checkApiKeyAuth(request, token);
  }

  const payload = parseSecureToken(token, secret());

  // The partial token issued after the password step of a 2FA login only proves
  // knowledge of the password. It must never be accepted as a session; it is
  // only valid for completing the challenge at /api/2fa/verify.
  if (payload?.type === PARTIAL_AUTH_TOKEN_TYPE) {
    log('Partial auth token rejected');
    return null;
  }

  let user = null;
  let twoFactorSetup = false;
  const { userId, authKey } = payload || {};

  if (userId) {
    user = await getUser(userId, { includePassword: true });
    twoFactorSetup = !!payload.twoFactorSetup;

    // Reject tokens issued before the current password.
    // Allow legacy stateless tokens that were minted without a password fingerprint.
    if (user && payload.pwd && hash(user.password) !== payload.pwd) {
      user = null;
    }
  } else if (redis.enabled && authKey) {
    const key = await redis.client.get(authKey);

    if (key?.userId) {
      user = await getUser(key.userId, { includePassword: true });
      twoFactorSetup = !!key.twoFactorSetup;

      // Only enforce password-change invalidation for sessions that include a password fingerprint.
      if (user && key.pwd && hash(user.password) !== key.pwd) {
        user = null;
      }

      // Keep an in-use session alive rather than expiring it a fixed time after
      // login, reusing the window it was created with. Sessions stored before
      // this was recorded are left alone: their intended lifetime is unknown,
      // and defaulting would extend the shorter ones past it.
      if (user && key.ttl) {
        await redis.client.expire(authKey, key.ttl).catch(e => log(e));
      }
    }
  }

  // A session issued while 2FA was required but not set up stays restricted until enrollment
  // completes; after that the same token becomes a full session.
  let twoFactorSetupPending = false;

  if (user && twoFactorSetup) {
    const twoFactor = await prisma.client.twoFactorAuth.findUnique({ where: { userId: user.id } });
    twoFactorSetupPending = !twoFactor?.isEnabled;
  }

  log({
    hasToken: !!token,
    hasPayload: !!payload,
    hasAuthKey: !!authKey,
    userId: user?.id,
  });

  if (!user?.id) {
    log('User not authorized');
    return null;
  }

  const passwordChangeRequired = hasDefaultPassword(user);

  delete user.password;
  user.isAdmin = user.role === ROLES.admin;

  return {
    token,
    authKey,
    user,
    authType: 'session' as const,
    twoFactorSetupPending,
    passwordChangeRequired,
  };
}

export async function saveAuth(data: any, expire = AUTH_SESSION_TTL) {
  const authKey = `auth:${createAuthKey()}`;

  if (redis.enabled) {
    // The TTL must be passed to set(): the client falls back to its own short
    // DEFAULT_TTL when called without one, which would expire the session.
    // It is stored alongside the session so refreshes can reuse the same window.
    await redis.client.set(authKey, { ...data, ttl: expire }, expire);
  }

  return createSecureToken({ authKey }, secret());
}

export async function createSessionToken(user: { id: string; role: string; password: string }) {
  // Bind token to password hash so a password change invalidates old tokens.
  const session = { userId: user.id, role: user.role, pwd: hash(user.password) };

  return redis.enabled ? saveAuth(session) : createSecureToken(session, secret());
}

export function hasPermission(role: string, permission: string | string[]) {
  return ensureArray(permission).some(e => ROLE_PERMISSIONS[role]?.includes(e));
}
