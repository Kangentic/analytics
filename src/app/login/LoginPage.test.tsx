import { beforeEach, expect, test, vi } from 'vitest';
import { setReturnUrl } from '@/lib/return-url';
import { setUser, useApp } from '@/store/app';
import { render, screen, waitFor } from '@/test/render';
import { LoginPage } from './LoginPage';

const router = { push: vi.fn(), replace: vi.fn() };

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => router,
}));

vi.mock('@/components/hooks', () => ({
  useMessages: () => ({
    t: (value: string) => value,
    labels: new Proxy({}, { get: (_, key) => String(key) }),
    getErrorMessage: () => undefined,
  }),
  useLoginQuery: () => ({ user: useApp(state => state.user), isLoading: false }),
  useUpdateQuery: () => ({
    mutateAsync: (_: unknown, { onSuccess }: { onSuccess: (response: unknown) => unknown }) =>
      onSuccess({ token: 'token', user: { id: 'user' } }),
  }),
}));

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
  setUser(null);
});

test('signing in goes back to the page that asked for it, and nowhere else', async () => {
  setReturnUrl('/insights/website?period=7d');
  const { user } = render(<LoginPage />);

  await user.type(screen.getByLabelText('username'), 'someone');
  await user.type(screen.getByLabelText('password'), 'secret');
  await user.click(screen.getByRole('button', { name: 'login' }));

  await waitFor(() => expect(router.push).toHaveBeenCalledWith('/insights/website?period=7d'));
  expect(router.replace).not.toHaveBeenCalled();
});

test('someone already signed in does not see the form', () => {
  setUser({ id: 'user' });
  render(<LoginPage />);

  expect(router.replace).toHaveBeenCalledWith('/');
  expect(screen.queryByLabelText('username')).toBeNull();
});
