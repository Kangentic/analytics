import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';
import AppPage from './[app]/page';
import { InsightsProviders } from './InsightsProviders';
import { LoginPage } from './login/LoginPage';
import { TwoFactorPage } from './login/two-factor/TwoFactorPage';
import HomePage from './page';
import SettingsPage from './settings/page';

const send = (page: ReactElement) => renderToString(<InsightsProviders>{page}</InsightsProviders>);

// These pages are built ahead of time, where nobody's preferences, token or last app are known.
// Drawn there, they would ask for the wrong range first, or put one app in place of another.
test('a page that depends on this browser is empty until it runs there', async () => {
  const app = await AppPage({ params: Promise.resolve({ app: 'desktop' }) });

  expect(send(app)).toBe('');
  expect(send(<HomePage />)).toBe('');
  expect(send(<SettingsPage />)).toBe('');
});

// A form sent off before the page runs would put the password in the address.
test('sign-in is sent without its form', () => {
  for (const page of [<LoginPage key="password" />, <TwoFactorPage key="code" />]) {
    const sent = send(page);

    expect(sent).toContain('<h1');
    expect(sent).not.toMatch(/<(form|input)/);
  }
});
