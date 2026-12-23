import { expect, test } from 'vitest';
import { InsightsError } from './data';

test('a refusal says why, field by field, before what the server calls it', () => {
  const refused = new InsightsError(400, {
    code: 'bad-request',
    message: 'Bad request',
    errors: ['Something is missing'],
    properties: { password: { errors: ['Too short'] }, username: {} },
  });

  expect(refused.message).toBe('Something is missing. password: Too short');
});

test('a code we have words for says them, and an answer with nothing in it says its status', () => {
  const known = { code: 'incorrect-username-password', message: 'Unauthorized' };

  expect(new InsightsError(401, known).message).toBe('That username and password do not match.');
  expect(new InsightsError(403, { message: 'Forbidden' }).message).toBe('Forbidden');
  expect(new InsightsError(502).message).toBe('The server answered 502.');
});
