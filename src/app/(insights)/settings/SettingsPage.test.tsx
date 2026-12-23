import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getClientAuthToken, setClientAuthToken } from '@/lib/client';
import { INSIGHTS_APPS } from '@/lib/insights/apps';
import { consumeReturnUrl } from '@/lib/return-url';
import { browser } from '../components/data';
import { InsightsProviders } from '../InsightsProviders';
import { SettingsPage } from './SettingsPage';

const ME = { id: 'me', username: 'me', role: 'admin', twoFactorRequired: false };
const OWNER = { id: 'owner', username: 'owner', role: 'admin', twoFactorRequired: false };
const OTHER = { id: 'other', username: 'other', role: 'user', twoFactorRequired: false };
const TEAM = { id: 'team-1', name: 'Kangentic', twoFactorRequired: false };

type Sent = { method: string; path: string; body?: unknown };

let requests: Sent[];
/** What the server says instead, by method and path, with the status it says it with. */
let answers: Record<string, unknown>;
let failing: Record<string, [number, string]>;

/** Everything but reading. */
const changes = () => requests.filter(({ method }) => method !== 'GET');

function openAs(role: 'admin' | 'user' | 'view-only', me = {}) {
  answers['GET me'] = { user: { ...ME, role, isAdmin: role === 'admin' }, ...me };

  return render(
    <InsightsProviders>
      <SettingsPage />
    </InsightsProviders>,
  );
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/settings');
  vi.stubGlobal('scrollTo', vi.fn());
  setClientAuthToken('old-token');
  requests = [];
  failing = {};
  answers = {
    'GET 2fa/status': {
      isEnabled: false,
      isRequired: false,
      isConfigured: true,
      globalRequired: false,
    },
    'GET me/api-keys': [],
    'GET admin/users': { data: [ME, OWNER, OTHER], count: 3 },
    'GET admin/websites': {
      data: Object.values(INSIGHTS_APPS).map(app => ({ ...app, team: TEAM })),
      count: 3,
    },
    'GET teams/team-1/users': { data: [{ userId: 'owner', role: 'team-owner' }], count: 1 },
    'GET admin/users/me/2fa': { isEnabled: false },
    'GET admin/users/owner/2fa': { isEnabled: false },
    'GET admin/users/other/2fa': { isEnabled: false },
  };
  // jsdom has no dialogs of its own.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  vi.spyOn(browser, 'goTo').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, { method = 'GET', body }: RequestInit) => {
      const path = input.replace('/api/', '').split('?')[0];
      const key = `${method} ${path}`;

      requests.push({ method, path, ...(body && { body: JSON.parse(body as string) }) });

      if (failing[key]) {
        const [status, message] = failing[key];

        return Response.json({ error: { message } }, { status });
      }

      return Response.json(answers[key] ?? { ok: true });
    }),
  );
});

/** Opens a section from the list, as its reader does. */
const section = async (name: string) => {
  fireEvent.click(await screen.findByRole('link', { name }));

  return within(await screen.findByRole('region', { name }));
};
const type = (within_: ReturnType<typeof within>, label: string | RegExp, value: string) =>
  fireEvent.change(within_.getByLabelText(label), { target: { value } });
const click = (within_: ReturnType<typeof within>, name: string | RegExp) =>
  fireEvent.click(within_.getByRole('button', { name }));

describe('the list of sections', () => {
  const shown = () =>
    screen.getAllByRole('region').map(region => region.getAttribute('aria-labelledby'));

  test('opens on the account, and shows one section at a time', async () => {
    openAs('user');
    await screen.findByRole('region', { name: 'Account' });
    expect(shown()).toEqual(['account-title']);

    await section('API keys');
    expect(shown()).toEqual(['api-keys-title']);
    expect(window.location.hash).toBe('#api-keys');
    expect(screen.getByRole('link', { name: 'API keys' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('heading', { name: 'API keys' })).toHaveFocus();
  });

  test('an address opens its section, unless it is not for this reader', async () => {
    window.history.replaceState(null, '', '/settings#people');
    openAs('admin');
    await screen.findByRole('region', { name: 'People' });
    expect(shown()).toEqual(['people-title']);
  });

  test('the logo leads to the app opened last, which the root address knows', async () => {
    openAs('user');

    expect(await screen.findByRole('link', { name: 'Kangentic analytics' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  test('an address of an admin section leaves anyone else on their account', async () => {
    window.history.replaceState(null, '', '/settings#people');
    openAs('user');
    await screen.findByRole('region', { name: 'Account' });
    expect(shown()).toEqual(['account-title']);
  });

  test('hands the entry a section makes to the router, or Back to it would draw nothing', async () => {
    openAs('user');
    await screen.findByRole('link', { name: 'API keys' });
    const replaceState = vi.spyOn(window.history, 'replaceState');
    await section('API keys');

    // With its address, which is what has the router take it. The entry itself is empty.
    await waitFor(() => expect(replaceState.mock.lastCall?.[2]).toBe(window.location.href));
    expect(replaceState.mock.lastCall?.[0]).toBeFalsy();
    expect(window.location.hash).toBe('#api-keys');
  });

  test('signing in again leads back to the section that was open', async () => {
    window.history.replaceState(null, '', '/settings#api-keys');
    failing['GET me/api-keys'] = [401, 'Unauthorized'];
    openAs('user');

    await waitFor(() => expect(browser.goTo).toHaveBeenCalledWith('/login'));
    expect(consumeReturnUrl()).toBe('/settings#api-keys');
  });

  test('what was typed is still there after a look at another section', async () => {
    openAs('user');
    type(await section('Password'), 'Current password', 'half typed');
    await section('Preferences');

    expect((await section('Password')).getByLabelText('Current password')).toHaveValue(
      'half typed',
    );
  });

  test('going back closes a dialog, which would hold the page from out of sight', async () => {
    openAs('admin');
    click(await section('People'), 'Add someone');
    await screen.findByRole('dialog');
    window.location.hash = 'account';

    await screen.findByRole('region', { name: 'Account' });
    await waitFor(() => expect(document.querySelector('dialog')).toBeNull());
  });
});

describe('an account of its own', () => {
  test.each(['view-only', 'user'] as const)(
    '%s sees and asks for nothing of an admin',
    async role => {
      openAs(role);
      await section('Account');
      await (await section('API keys')).findByText('You have none.');

      for (const name of ['People', 'Two-factor rules', 'Apps']) {
        expect(screen.queryByRole('region', { name, hidden: true })).toBeNull();
        expect(screen.queryByRole('link', { name })).toBeNull();
      }

      expect(requests.map(({ path }) => path).sort()).toEqual(['2fa/status', 'me', 'me/api-keys']);
    },
  );

  test('a new password needs the old one, and does not sign its owner out', async () => {
    answers['POST me/password'] = { token: 'new-token' };
    openAs('view-only');
    const password = await section('Password');
    type(password, 'Current password', 'the old one');
    type(password, 'New password', 'the new one');
    type(password, 'New password again', 'another one');
    click(password, 'Change password');

    expect(password.getByRole('alert')).toHaveTextContent('are different');
    expect(changes()).toEqual([]);

    type(password, 'New password again', 'the new one');
    click(password, 'Change password');
    await password.findByText('Password changed');
    expect(changes()).toEqual([
      {
        method: 'POST',
        path: 'me/password',
        body: { currentPassword: 'the old one', newPassword: 'the new one' },
      },
    ]);
    // The server ended every session of the account, this one too, and sent the next.
    expect(getClientAuthToken()).toBe('new-token');
  });

  test('an API key is shown once, and deleting one asks first', async () => {
    const saved = {
      id: 'key-1',
      name: 'Agent',
      keyPrefix: 'umami_ab',
      createdAt: '2026-03-01T00:00:00Z',
      lastUsedAt: null,
    };
    answers['POST me/api-keys'] = { ...saved, key: 'umami_abcdef' };
    openAs('user');
    const keys = await section('API keys');
    type(keys, 'What the new key is for', 'Agent');
    answers['GET me/api-keys'] = [saved];
    click(keys, 'Create key');

    await keys.findByText('umami_abcdef');
    click(keys, 'Done');
    await waitFor(() => expect(keys.queryByText('umami_abcdef')).toBeNull());

    await keys.findByText(/never used/);
    click(keys, 'Delete');
    expect(changes()).toHaveLength(1);
    click(keys, 'Delete key');
    await waitFor(() =>
      expect(changes().at(-1)).toEqual({ method: 'DELETE', path: 'me/api-keys/key-1' }),
    );
  });

  test('says that two-factor sign-in is not available, and offers nothing', async () => {
    answers['GET 2fa/status'] = { isEnabled: false, isRequired: false, isConfigured: false };
    openAs('user');
    const twoFactor = await section('Two-factor sign-in');

    await twoFactor.findByText(/Not available/);
    expect(twoFactor.queryByRole('button')).toBeNull();
  });

  test('one that is required cannot be turned off here', async () => {
    answers['GET 2fa/status'] = { isEnabled: true, isRequired: true, isConfigured: true };
    openAs('user');
    const twoFactor = await section('Two-factor sign-in');

    await twoFactor.findByText(/An admin requires it/);
    expect(twoFactor.queryByRole('button')).toBeNull();
  });

  test('a wrong code leaves the password there, and the next one turns it off', async () => {
    const isOn = { isEnabled: true, isRequired: false, isConfigured: true };
    answers['GET 2fa/status'] = isOn;
    failing['POST 2fa/disable'] = [400, 'That code is not right.'];
    openAs('user');
    const twoFactor = await section('Two-factor sign-in');
    fireEvent.click(await twoFactor.findByRole('button', { name: 'Turn off' }));
    type(twoFactor, 'Password', 'the right one');
    type(twoFactor, /Code from/, '111111');

    await twoFactor.findByRole('alert');
    expect(twoFactor.getByLabelText('Password')).toHaveValue('the right one');
    expect(twoFactor.getByLabelText(/Code from/)).toHaveValue('');

    failing = {};
    answers['GET 2fa/status'] = { ...isOn, isEnabled: false };
    type(twoFactor, /Code from/, '222222');
    await twoFactor.findByText('Off.');
    expect(changes().at(-1)).toEqual({
      method: 'POST',
      path: '2fa/disable',
      body: { password: 'the right one', token: '222222' },
    });
  });

  test('giving up on two-factor sign-in halfway drops the secret made for it', async () => {
    answers['POST 2fa/setup/initiate'] = { qrCodeDataUrl: 'data:,', manualKey: 'KEY' };
    openAs('user');
    const twoFactor = await section('Two-factor sign-in');
    fireEvent.click(await twoFactor.findByRole('button', { name: 'Turn on' }));
    await twoFactor.findByText('KEY');
    click(twoFactor, 'Cancel');

    await twoFactor.findByText('Off.');
    expect(changes().at(-1)).toEqual({ method: 'POST', path: '2fa/setup/cancel' });
  });

  test('a setup that does not start can be left again', async () => {
    failing['POST 2fa/setup/initiate'] = [500, 'The database is away.'];
    openAs('user');
    const twoFactor = await section('Two-factor sign-in');
    fireEvent.click(await twoFactor.findByRole('button', { name: 'Turn on' }));
    await twoFactor.findByText(/The database is away/);
    click(twoFactor, 'Cancel');

    await twoFactor.findByText('Off.');
  });

  test('a preference is kept as it is picked, and the device is no timezone of its own', async () => {
    openAs('user');
    const preferences = await section('Preferences');
    const kept = () => JSON.parse(localStorage.getItem('kangentic.preferences'));
    click(preferences, '30d');
    click(preferences, '13:00');
    type(preferences, 'Timezone', 'Asia/Tokyo');
    expect(kept()).toEqual({ period: '30d', timeFormat: '24h', timezone: 'Asia/Tokyo' });

    type(preferences, 'Timezone', '');
    expect(kept()).toEqual({ period: '30d', timeFormat: '24h', timezone: null });
  });

  test('the theme picked in the top bar is the one Preferences shows', async () => {
    document.documentElement.dataset.theme = 'light';
    openAs('user');
    const preferences = await section('Preferences');
    const isOn = (name: string) =>
      preferences.getByRole('button', { name }).getAttribute('aria-pressed') === 'true';
    expect(isOn('Same as this device')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Dark mode' }));
    expect(isOn('Dark')).toBe(true);

    click(preferences, 'Light');
    expect(screen.getByRole('button', { name: 'Dark mode' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    // Back to the device: forgotten rather than kept, or the page would stop following it.
    click(preferences, 'Same as this device');
    expect(isOn('Same as this device')).toBe(true);
    expect(localStorage.getItem('theme')).toBeNull();
  });

  test('the password an account came with is pointed out', async () => {
    openAs('admin', { passwordChangeRequired: true });

    expect(await screen.findByRole('alert')).toHaveTextContent('the password it came with');
  });
});

describe('an admin', () => {
  const people = () => section('People');
  const pick = async (name: string) => {
    fireEvent.click(await (await people()).findByRole('button', { name }));

    return within(await screen.findByRole('dialog'));
  };

  test('adds someone who sees the apps right away', async () => {
    answers['POST users'] = { id: 'new', username: 'someone' };
    openAs('admin');
    const dialog = await pick('Add someone');
    type(dialog, 'Username', 'Someone');
    type(dialog, 'Password', 'long enough');
    click(dialog, 'Add');

    await (await people()).findByText('someone added');
    expect(changes()).toEqual([
      {
        method: 'POST',
        path: 'users',
        body: { username: 'Someone', password: 'long enough', role: 'view-only' },
      },
      {
        method: 'POST',
        path: 'teams/team-1/users',
        body: { userId: 'new', role: 'team-view-only' },
      },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test.each([
    ['a user can change things in the team', 'user', true, 'team-member'],
    ['unticked, they are in no team', 'user', false, null],
    ['an admin needs no team, and is not asked about it', 'admin', null, null],
  ])('adds someone: %s', async (_what, role, isLetIn, teamRole) => {
    answers['POST users'] = { id: 'new', username: 'someone' };
    openAs('admin');
    const dialog = await pick('Add someone');
    type(dialog, 'Username', 'someone');
    type(dialog, 'Password', 'long enough');
    type(dialog, 'Role', role);
    const box = dialog.queryByLabelText('Let them see the apps');

    if (isLetIn === null) {
      expect(box).toBeNull();
    } else if (!isLetIn) {
      fireEvent.click(box);
    }

    click(dialog, 'Add');
    await (await people()).findByText('someone added');
    expect(changes()).toEqual([
      {
        method: 'POST',
        path: 'users',
        body: { username: 'someone', password: 'long enough', role },
      },
      ...(teamRole
        ? [{ method: 'POST', path: 'teams/team-1/users', body: { userId: 'new', role: teamRole } }]
        : []),
    ]);
  });

  test('hears that someone was added when only the second step failed', async () => {
    answers['POST users'] = { id: 'new', username: 'someone' };
    failing['POST teams/team-1/users'] = [500, 'The database is away.'];
    openAs('admin');
    const dialog = await pick('Add someone');
    type(dialog, 'Username', 'someone');
    type(dialog, 'Password', 'long enough');
    click(dialog, 'Add');

    expect(await dialog.findByRole('alert')).toHaveTextContent(
      /someone was added, but sees no app yet.*The database is away/,
    );
    // Trying again would only say that the name is taken.
    expect(dialog.queryByRole('button', { name: 'Add' })).toBeNull();
  });

  test('sends only what is different', async () => {
    openAs('admin');
    const dialog = await pick('other');
    fireEvent.change(dialog.getByLabelText('Role'), { target: { value: 'view-only' } });
    fireEvent.change(dialog.getByLabelText('Role in Kangentic'), {
      target: { value: 'team-member' },
    });
    fireEvent.click(dialog.getByLabelText('Require two-factor sign-in'));
    click(dialog, 'Save');

    await (await people()).findByText('other saved');
    expect(changes()).toEqual([
      { method: 'POST', path: 'users/other', body: { role: 'view-only' } },
      {
        method: 'POST',
        path: 'teams/team-1/users',
        body: { userId: 'other', role: 'team-member' },
      },
      { method: 'POST', path: 'admin/users/other/2fa', body: { required: true } },
    ]);
  });

  test('cannot give up their own role, delete themselves or take the owner out', async () => {
    openAs('admin');
    const me = await pick('me');
    expect(me.queryByLabelText('Role')).toBeNull();
    expect(me.queryByLabelText('New password')).toBeNull();
    expect(me.queryByRole('button', { name: 'Delete' })).toBeNull();
    click(me, 'Close');

    const owner = await pick('owner');
    expect(owner.queryByLabelText('Role in Kangentic')).toBeNull();
    expect(owner.queryByRole('button', { name: 'Delete' })).toBeNull();
    click(owner, 'Save');
    await (await people()).findByText('owner saved');
    expect(changes()).toEqual([]);
  });

  test('still sees their backup codes after requiring a second step of everyone', async () => {
    answers['POST 2fa/setup/initiate'] = { qrCodeDataUrl: 'data:,', manualKey: 'KEY' };
    answers['POST 2fa/setup/confirm'] = { backupCodes: ['one', 'two'] };
    openAs('admin');
    const twoFactor = await section('Two-factor sign-in');
    fireEvent.click(await twoFactor.findByRole('button', { name: 'Turn on' }));
    await twoFactor.findByText('KEY');
    type(twoFactor, /Code from/, '123456');
    await twoFactor.findByLabelText('Backup codes');

    // Picking the rule asks for the status again, which the setup has changed.
    answers['GET 2fa/status'] = {
      isEnabled: true,
      isRequired: true,
      isConfigured: true,
      globalRequired: true,
    };
    const rules = await section('Two-factor rules');
    fireEvent.click(rules.getByLabelText('Require it for everyone'));
    await waitFor(() => expect(rules.getByLabelText('Require it for everyone')).toBeChecked());
    await waitFor(() => expect(rules.getByLabelText('Require it for everyone')).toBeEnabled());

    await section('Two-factor sign-in');
    expect(twoFactor.getByLabelText('Backup codes').textContent).toBe('one\ntwo');
    click(twoFactor, 'I saved them');
    await twoFactor.findByText(/An admin requires it/);
  });

  test('requires a second step of the team alone', async () => {
    openAs('admin');
    const rules = await section('Two-factor rules');
    fireEvent.click(await rules.findByLabelText('Require it for everyone in Kangentic'));

    await waitFor(() =>
      expect(changes()).toEqual([
        { method: 'POST', path: 'admin/teams/team-1/2fa', body: { required: true } },
      ]),
    );
  });

  test('without the key for it, two-factor can be lifted but not required', async () => {
    answers['GET 2fa/status'] = { isConfigured: false, globalRequired: true };
    openAs('admin');
    const rules = await section('Two-factor rules');

    expect(await rules.findByLabelText('Require it for everyone')).toBeEnabled();
    expect(rules.getByLabelText('Require it for everyone in Kangentic')).toBeDisabled();
    fireEvent.click(rules.getByLabelText('Require it for everyone'));
    await waitFor(() =>
      expect(changes()).toEqual([
        { method: 'POST', path: 'admin/2fa/global', body: { required: false } },
      ]),
    );

    // A box that cannot be ticked is left out of a form, which must not read as unticked.
    const dialog = await pick('other');
    expect(dialog.getByLabelText('Require two-factor sign-in')).toBeDisabled();
  });

  test('a save and a re-read that both fail keep the dialog and what was typed', async () => {
    openAs('admin');
    const dialog = await pick('other');
    type(dialog, 'New password', 'long enough');

    for (const path of ['admin/users', 'admin/websites', 'teams/team-1/users', 'me']) {
      failing[`GET ${path}`] = [502, 'Bad gateway'];
    }

    failing['POST users/other'] = [502, 'The save failed.'];
    click(dialog, 'Save');
    // Every list says that it is out of date, which is how the reader hears of the second one.
    await waitFor(() =>
      expect(screen.getAllByText(/could not be read again.*Bad gateway/)).not.toHaveLength(0),
    );
    await waitFor(() => expect(requests.filter(({ path }) => path === 'me')).toHaveLength(2));

    expect(await dialog.findByText('The save failed.')).toBeInTheDocument();
    expect(dialog.getByLabelText('New password')).toHaveValue('long enough');
  });

  test('sends only what is left when half of a save went through', async () => {
    failing['POST teams/team-1/users'] = [502, 'Bad gateway'];
    openAs('admin');
    const list = await people();
    const dialog = await pick('other');
    type(dialog, 'Role', 'view-only');
    type(dialog, 'Role in Kangentic', 'team-member');
    answers['GET admin/users'] = { data: [ME, OWNER, { ...OTHER, role: 'view-only' }], count: 3 };
    click(dialog, 'Save');
    await dialog.findByText('Bad gateway');
    await list.findByRole('cell', { name: 'View only' });
    expect(changes().map(({ path }) => path)).toEqual(['users/other', 'teams/team-1/users']);

    failing = {};
    click(dialog, 'Save');
    await list.findByText('other saved');
    expect(changes().slice(2)).toEqual([
      {
        method: 'POST',
        path: 'teams/team-1/users',
        body: { userId: 'other', role: 'team-member' },
      },
    ]);
  });

  test('knows what was saved of someone whose new name takes them off the list', async () => {
    failing['POST teams/team-1/users'] = [502, 'Bad gateway'];
    openAs('admin');
    const list = await people();
    const dialog = await pick('other');
    type(dialog, 'Username', 'Renamed');
    type(dialog, 'Role', 'view-only');
    type(dialog, 'Role in Kangentic', 'team-member');
    // As when the list is searched by the old name.
    answers['GET admin/users'] = { data: [ME, OWNER], count: 2 };
    click(dialog, 'Save');
    await dialog.findByText('Bad gateway');
    await waitFor(() => expect(list.queryByRole('button', { name: 'other' })).toBeNull());

    failing = {};
    type(dialog, 'Role', 'user');
    click(dialog, 'Save');
    await list.findByText('Renamed saved');
    expect(changes().slice(2)).toEqual([
      { method: 'POST', path: 'users/other', body: { role: 'user' } },
      {
        method: 'POST',
        path: 'teams/team-1/users',
        body: { userId: 'other', role: 'team-member' },
      },
    ]);
  });

  test('changes what someone in the team may do, and takes them out of it', async () => {
    answers['GET teams/team-1/users'] = { data: [{ userId: 'other', role: 'team-member' }] };
    openAs('admin');
    const list = await people();
    type(await pick('other'), 'Role in Kangentic', 'team-manager');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await list.findByText('other saved');

    type(await pick('other'), 'Role in Kangentic', '');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await list.findByText('other saved');
    expect(changes()).toEqual([
      { method: 'POST', path: 'teams/team-1/users/other', body: { role: 'team-manager' } },
      { method: 'DELETE', path: 'teams/team-1/users/other' },
    ]);
  });

  test('deletes someone only after a second look, which starts on the way out', async () => {
    openAs('admin');
    const dialog = await pick('other');
    click(dialog, 'Delete');
    const question = within(dialog.getByRole('group', { name: 'Delete' }));

    // Enter pressed twice is not enough.
    expect(question.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(changes()).toEqual([]);

    click(question, 'Delete other');
    await (await people()).findByText('other deleted');
    expect(changes()).toEqual([{ method: 'DELETE', path: 'users/other' }]);
  });

  test('resets their own two-factor sign-in, and their own section hears of it', async () => {
    answers['GET 2fa/status'] = { isEnabled: true, isRequired: false, isConfigured: true };
    answers['GET admin/users/me/2fa'] = { isEnabled: true };
    openAs('admin');
    await (await section('Two-factor sign-in')).findByText('On.');
    const dialog = await pick('me');
    fireEvent.click(await dialog.findByRole('button', { name: 'Reset two-factor' }));
    answers['GET 2fa/status'] = { isEnabled: false, isRequired: false, isConfigured: true };
    answers['GET admin/users/me/2fa'] = { isEnabled: false };
    click(dialog, 'Reset');

    await dialog.findByText(/is off for me/);
    expect(changes()).toEqual([{ method: 'DELETE', path: 'admin/users/me/2fa' }]);
    click(dialog, 'Close');
    await (await section('Two-factor sign-in')).findByText('Off.');
  });

  test.each([
    ['nobody', {}, ['Optional', 'Optional', 'Optional']],
    ['one person', { person: true }, ['Optional', 'Optional', 'Required']],
    ['the team', { team: true }, ['Optional', 'Required', 'Optional']],
    ['everyone', { everyone: true }, ['Required', 'Required', 'Required']],
  ])(
    'the list says who needs two-factor when it is required of %s',
    async (_who, rule, expected) => {
      const { person = false, team = false, everyone = false } = rule as Record<string, boolean>;
      answers['GET admin/users'] = {
        data: [ME, OWNER, { ...OTHER, twoFactorRequired: person }],
        count: 3,
      };
      answers['GET admin/websites'] = {
        data: [{ ...INSIGHTS_APPS.website, team: { ...TEAM, twoFactorRequired: team } }],
        count: 1,
      };
      answers['GET 2fa/status'] = { isConfigured: true, globalRequired: everyone };
      openAs('admin');
      const list = await people();
      await list.findByRole('button', { name: 'other' });

      await waitFor(() =>
        expect(
          list
            .getAllByRole('row')
            .slice(1)
            .map(row => row.lastElementChild.textContent),
        ).toEqual(expected),
      );
    },
  );

  test('a page picked as soon as the list is there is not taken back', async () => {
    answers['GET admin/users'] = { data: [ME, OWNER, OTHER], count: 21 };
    openAs('admin');
    const list = await people();
    await list.findByText('1 to 20 of 21');
    click(list, 'Next page');
    // Longer than the wait before what is typed counts as a search.
    await new Promise(resolve => setTimeout(resolve, 300));

    expect(list.getByText('21 to 21 of 21')).toBeInTheDocument();
  });

  test('finds someone by name, and steps back from a page that emptied', async () => {
    answers['GET admin/users'] = { data: [ME, OWNER, OTHER], count: 21 };
    openAs('admin');
    const list = await people();
    const asked = () =>
      vi
        .mocked(fetch)
        .mock.calls.map(([input]) => new URL(input as string, 'http://localhost'))
        .filter(({ pathname }) => pathname === '/api/admin/users')
        .map(({ searchParams }) => [searchParams.get('page'), searchParams.get('search')]);
    await list.findByText('1 to 20 of 21');

    // The only one on the second page was deleted meanwhile.
    answers['GET admin/users'] = { data: [], count: 20 };
    click(list, 'Next page');
    await list.findByText('1 to 20 of 21');
    expect(asked()).toEqual([
      ['1', null],
      ['2', null],
    ]);

    type(list, 'Search people', 'oth');
    await list.findByText('Nobody has that name.');
    expect(asked().at(-1)).toEqual(['1', 'oth']);
  });

  test('reads the ids and the tracking code', async () => {
    openAs('admin');
    const apps = await section('Apps');

    for (const { id } of Object.values(INSIGHTS_APPS)) {
      await apps.findByText(id);
    }

    expect(apps.getByLabelText('Tracking code').textContent).toBe(
      `<script defer src="http://localhost:3000/script.js" data-website-id="${INSIGHTS_APPS.website.id}"></script>`,
    );
  });
});
