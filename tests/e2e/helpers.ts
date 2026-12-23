import { type APIRequestContext, expect } from '@playwright/test';

export type Auth = {
  token: string;
  authorization: string;
};

/** Password the migration seeds; admin.setup.ts replaces it with umamiUser.password. */
export const DEFAULT_ADMIN_PASSWORD = 'umami';

export const umamiUser = {
  username: process.env.UMAMI_USER ?? 'admin',
  password: process.env.UMAMI_PASSWORD ?? 'umami-e2e-password',
  id: process.env.UMAMI_USER_ID ?? '41e2b680-648e-4b09-bcd7-3e2b10c06264',
};

export const authHeaders = (auth: Auth) => ({
  'Content-Type': 'application/json',
  Authorization: auth.authorization,
});

export async function loginViaApi(
  request: APIRequestContext,
  username = umamiUser.username,
  password = umamiUser.password,
): Promise<Auth> {
  const response = await request.post('/api/auth/login', {
    data: { username, password },
  });

  expect(response.status()).toBe(200);

  const body = await response.json();

  return {
    token: body.token,
    authorization: `bearer ${body.token}`,
  };
}

export async function deleteUser(request: APIRequestContext, auth: Auth, userId: string) {
  const response = await request.delete(`/api/users/${userId}`, {
    headers: authHeaders(auth),
  });

  expect(response.status()).toBe(200);
}
