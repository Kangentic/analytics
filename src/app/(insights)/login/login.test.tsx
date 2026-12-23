import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getClientAuthToken, setClientAuthToken } from '@/lib/client';
import { setReturnUrl } from '@/lib/return-url';
import { getTestRouter } from '@/test/navigation';
import { browser } from '../components/data';
import { InsightsProviders } from '../InsightsProviders';
import { LogoutPage } from '../logout/LogoutPage';
import { LoginPage } from './LoginPage';
import { TwoFactorSetupPage } from './two-factor/setup/TwoFactorSetupPage';
import { TwoFactorPage } from './two-factor/TwoFactorPage';

type Answer = [status: number, body: unknown];

let answers: Record<string, Answer | Answer[]>;
let sent: { path: string; token: string | null; body: unknown }[];
let goTo: ReturnType<typeof vi.spyOn>;

const refusal = (status: number, error: object): Answer => [status, { error }];
const session = (user = {}): Answer => [200, { token: 'new-token', user }];

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  answers = {};
  sent = [];
  goTo = vi.spyOn(browser, 'goTo').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, { headers, body }: RequestInit) => {
      const path = input.replace('/api/', '');
      const answer = answers[path];
      const [status, answered] = (
        Array.isArray(answer[0]) ? (answer as Answer[]).shift() : answer
      ) as Answer;

      sent.push({
        path,
        token: (headers as Record<string, string>).Authorization?.replace('Bearer ', '') ?? null,
        body: body ? JSON.parse(body as string) : undefined,
      });

      return Response.json(answered, { status });
    }),
  );
});

const open = (page: ReactElement) => render(<InsightsProviders>{page}</InsightsProviders>);
const { replace, push } = getTestRouter();
const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function signIn() {
  type('Username', 'someone ');
  type('Password', ' a password ');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('sign-in', () => {
  test('goes back to the page that asked for it', async () => {
    answers['auth/login'] = session();
    setReturnUrl('/desktop?period=7d');
    open(<LoginPage />);
    signIn();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/desktop?period=7d'));
    expect(getClientAuthToken()).toBe('new-token');
    // A phone adds a space after a name it knows. In a password one may be meant.
    expect(sent[0].body).toEqual({ username: 'someone', password: ' a password ' });
  });

  test('says what was wrong and stays, with what was typed', async () => {
    answers['auth/login'] = refusal(401, { code: 'incorrect-username-password' });
    open(<LoginPage />);
    signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
    expect(screen.getByLabelText('Username')).toHaveValue('someone ');
    // Loading the page again, as for any other request that is signed out, would lose all this.
    expect(goTo).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  test('passes on what the server says when it has had enough', async () => {
    answers['auth/login'] = refusal(429, { message: 'Too many attempts.' });
    open(<LoginPage />);
    signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts.');
  });

  test('asks for the code first, and is not signed in yet', async () => {
    answers['auth/login'] = [200, { requiresTwoFactor: true, partialToken: 'half' }];
    open(<LoginPage />);
    signIn();

    await waitFor(() => expect(push).toHaveBeenCalledWith('/login/two-factor'));
    expect(getClientAuthToken()).toBeFalsy();
    // Where the page of the second step looks for it.
    expect(sessionStorage.getItem('umami.partial-token')).toBe('half');
  });

  test('forgets what this browser read for somebody else', async () => {
    const layout = 'kangentic.insights.layout.desktop';
    const client = new QueryClient();
    client.setQueryData(['insights', 'desktop', 'summary'], 'what they saw');
    localStorage.setItem(layout, JSON.stringify({ panels: [] }));
    answers['auth/login'] = session();
    render(
      <QueryClientProvider client={client}>
        <LoginPage />
      </QueryClientProvider>,
    );
    signIn();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(client.getQueryData(['insights', 'desktop', 'summary'])).toBeUndefined();
    expect(localStorage.getItem(layout)).toBeNull();
  });

  test('an account with the password it came with is sent to change it', async () => {
    answers['auth/login'] = session({ passwordChangeRequired: true });
    open(<LoginPage />);
    signIn();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/settings'));
  });

  test('someone signed in goes on, and one who has to set up a second step does that', async () => {
    setClientAuthToken('old-token');
    answers.me = [200, { user: {} }];
    const page = open(<LoginPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(screen.queryByLabelText('Password')).toBeNull();
    page.unmount();

    answers.me = refusal(403, { code: 'two-factor-error-setup-required' });
    open(<LoginPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login/two-factor/setup'));
  });

  test('a token that has run out gets the form, not another round', async () => {
    setClientAuthToken('old-token');
    answers.me = refusal(401, {});
    open(<LoginPage />);

    await screen.findByLabelText('Password');
    expect(goTo).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('the second step', () => {
  beforeEach(() => sessionStorage.setItem('umami.partial-token', 'half'));

  test('sends the code as soon as it is whole, with the half of a sign-in there is', async () => {
    answers['2fa/verify'] = session();
    open(<TwoFactorPage />);
    type(/Code from/, '123 456');

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(sent).toEqual([{ path: '2fa/verify', token: 'half', body: { token: '123456' } }]);
    expect(getClientAuthToken()).toBe('new-token');
    expect(sessionStorage.getItem('umami.partial-token')).toBeNull();
  });

  test('a password manager that fills the code in and presses the button sends it once', async () => {
    answers['2fa/verify'] = session();
    open(<TwoFactorPage />);
    // In one go, as a script does it: nothing is drawn again between the two.
    act(() => {
      type(/Code from/, '123456');
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    });

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    // A code works once. The second answer would be a refusal, shown in place of what the first
    // one brought, such as the backup codes that nobody gets to see again.
    expect(sent).toHaveLength(1);
  });

  test('takes a backup code instead, and only that', async () => {
    answers['2fa/verify'] = session();
    open(<TwoFactorPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Use a backup code' }));
    type('Backup code', 'abcd-1234');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(sent[0]?.body).toEqual({ backupCode: 'abcd-1234' }));
  });

  test('a wrong code can be tried again, until there were too many', async () => {
    answers['2fa/verify'] = [
      refusal(401, { code: 'two-factor-error-invalid-code' }),
      refusal(429, {
        code: 'two-factor-error-too-many-attempts',
        message: 'Too many failed attempts',
        lockedUntil: '2026-03-01T21:05:00Z',
      }),
    ];
    open(<TwoFactorPage />);
    type(/Code from/, '111111');
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not right');
    expect(screen.getByLabelText(/Code from/)).toHaveValue('');

    type(/Code from/, '222222');
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /^No code is taken for now\. There were too many tries\. Try again after Mar/,
      ),
    );
    expect(goTo).not.toHaveBeenCalled();
  });

  test('without the first step there is no second', () => {
    sessionStorage.clear();
    open(<TwoFactorPage />);

    expect(replace).toHaveBeenCalledWith('/login');
  });
});

describe('a second step that has to be set up first', () => {
  const status = (now: object) => [200, { isConfigured: true, isRequired: true, ...now }] as Answer;

  test('shows the backup codes before it goes on, and asks for nothing but the setup', async () => {
    setClientAuthToken('waiting');
    setReturnUrl('/website?country=DE');
    answers = {
      '2fa/status': status({ isEnabled: false }),
      '2fa/setup/initiate': [200, { qrCodeDataUrl: 'data:,', manualKey: 'KEY' }],
      '2fa/setup/confirm': [200, { backupCodes: ['one', 'two'] }],
    };
    open(<TwoFactorSetupPage />);
    await screen.findByText('KEY');
    type(/Code from/, '123456');

    expect((await screen.findByLabelText('Backup codes')).textContent).toBe('one\ntwo');
    expect(replace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'I saved them' }));
    expect(replace).toHaveBeenCalledWith('/website?country=DE');
    // Every other route refuses this session until the setup is done.
    expect(sent.every(({ path }) => path.startsWith('2fa/'))).toBe(true);
  });

  test('keeps the backup codes on the page when the connection drops and comes back', async () => {
    setClientAuthToken('waiting');
    answers = {
      '2fa/status': status({ isEnabled: false }),
      '2fa/setup/initiate': [200, { qrCodeDataUrl: 'data:,', manualKey: 'KEY' }],
      '2fa/setup/confirm': [200, { backupCodes: ['one', 'two'] }],
    };
    open(<TwoFactorSetupPage />);
    await screen.findByText('KEY');
    type(/Code from/, '123456');
    await screen.findByLabelText('Backup codes');

    // It is asked again then, once the last answer is old. The setup has made the answer another.
    answers['2fa/status'] = status({ isEnabled: true });
    const later = Date.now() + 5 * 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    await act(async () => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
    await waitFor(() => expect(sent.filter(({ path }) => path === '2fa/status')).toHaveLength(2));
    await act(async () => {});

    expect(screen.getByLabelText('Backup codes')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  test('says so when the rule was lifted meanwhile, and starts nothing', async () => {
    setClientAuthToken('waiting');
    answers['2fa/status'] = status({ isEnabled: false, isRequired: false });
    open(<TwoFactorSetupPage />);

    await screen.findByText(/does not need this any more/);
    expect(screen.queryByText(/needs a second step/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Sign out' })).toBeInTheDocument();
    // Long enough for a setup to have asked for its secret.
    await act(async () => {});
    expect(sent.map(({ path }) => path)).toEqual(['2fa/status']);
    expect(replace).not.toHaveBeenCalled();
  });

  test('goes on at once when it was done before', async () => {
    answers['2fa/status'] = status({ isEnabled: true });
    open(<TwoFactorSetupPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });
});

test('signing out ends the session, also when the server does not answer', async () => {
  setClientAuthToken('old-token');
  setReturnUrl('/settings');
  answers['auth/logout'] = refusal(500, {});
  open(<LogoutPage />);

  await waitFor(() => expect(goTo).toHaveBeenCalledWith('/login'));
  expect(sent[0].token).toBe('old-token');
  expect(getClientAuthToken()).toBeFalsy();
  // Whoever is next starts at the front.
  expect(sessionStorage.length).toBe(0);
});
