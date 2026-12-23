import { render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { getTestRouter } from '@/test/navigation';
import HomePage from './page';

vi.mock('./InsightsPage', () => ({ InsightsPage: ({ app }: { app: string }) => <p>{app}</p> }));

beforeEach(() => {
  localStorage.clear();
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
