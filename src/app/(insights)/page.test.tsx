import { render } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { getTestRouter } from '@/test/navigation';
import HomePage from './page';

beforeEach(() => {
  localStorage.clear();
});

test('sends visitors without a token straight to login', () => {
  render(<HomePage />);

  expect(getTestRouter().replace).toHaveBeenCalledWith('/login');
});

test('opens the website view the first time', () => {
  localStorage.setItem('umami.auth', JSON.stringify('token'));

  render(<HomePage />);

  expect(getTestRouter().replace).toHaveBeenCalledWith('/insights/website');
});

test('opens the view that was open last', () => {
  localStorage.setItem('umami.auth', JSON.stringify('token'));
  localStorage.setItem('insights.last-app', JSON.stringify('desktop'));

  render(<HomePage />);

  expect(getTestRouter().replace).toHaveBeenCalledWith('/insights/desktop');
});

test('ignores a stored view that does not exist', () => {
  localStorage.setItem('umami.auth', JSON.stringify('token'));
  localStorage.setItem('insights.last-app', JSON.stringify('toString'));

  render(<HomePage />);

  expect(getTestRouter().replace).toHaveBeenCalledWith('/insights/website');
});
