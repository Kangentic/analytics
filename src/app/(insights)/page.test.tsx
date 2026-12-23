import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getTestRouter } from '@/test/navigation';
import { InsightsProviders } from './InsightsProviders';
import HomePage from './page';

vi.mock('./InsightsPage', () => ({ InsightsPage: ({ app }: { app: string }) => <p>{app}</p> }));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

test('sends visitors without a token straight to login', () => {
  const { container } = render(<HomePage />);

  expect(getTestRouter().replace).toHaveBeenCalledWith('/login');
  expect(container).toBeEmptyDOMElement();
});

test.each([
  ['the website the first time', undefined, 'website'],
  ['the app that was open last', 'desktop', 'desktop'],
  ['the website when the stored app does not exist', 'toString', 'website'],
])('shows %s, at its own address', (_name, last, app) => {
  localStorage.setItem('umami.auth', JSON.stringify('token'));

  if (last) {
    localStorage.setItem('insights.last-app', JSON.stringify(last));
  }

  render(<HomePage />);

  screen.getByText(app);
  expect(getTestRouter().replace).not.toHaveBeenCalled();
});

describe('Back, after another app was open', () => {
  beforeEach(() => {
    localStorage.setItem('umami.auth', JSON.stringify('token'));
    localStorage.setItem('insights.last-app', JSON.stringify('desktop'));
  });

  const openAnotherAndComeBack = () => {
    localStorage.setItem('insights.last-app', JSON.stringify('website'));
    render(<HomePage />);
  };

  test('draws the app that was here, and leaves the router its part of the entry', () => {
    window.history.replaceState({ __NA: true }, '', '/');
    render(<HomePage />).unmount();

    expect(window.history.state).toMatchObject({ __NA: true });
    expect(window.location.pathname).toBe('/');
    openAnotherAndComeBack();
    screen.getByText('desktop');
  });

  test('draws the app that was here at a place within the page too', async () => {
    const { unmount } = render(
      <InsightsProviders>
        <HomePage />
      </InsightsProviders>,
    );
    const replaceState = vi.spyOn(window.history, 'replaceState');
    window.location.hash = 'panel-live';

    // Handed to the router with the app in it, whichever of the two writes first.
    await waitFor(() =>
      expect(replaceState).toHaveBeenCalledWith(
        { insightsApp: 'desktop' },
        '',
        window.location.href,
      ),
    );
    unmount();
    openAnotherAndComeBack();
    screen.getByText('desktop');
  });

  test('draws the app the address names, once a filter has put it there', () => {
    render(<HomePage />).unmount();
    window.history.pushState(null, '', '/desktop?country=DE');
    openAnotherAndComeBack();

    screen.getByText('desktop');
  });
});
