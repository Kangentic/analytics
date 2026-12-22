import { UmamiApiError } from '@umami/api-client';
import { describe, expect, test } from 'vitest';
import { describeError } from './errors';

/** The error the API client throws for a 400 with this in its body. */
function badRequest(error: { message: string } & Record<string, unknown>) {
  return new UmamiApiError({
    status: 400,
    message: error.message,
    method: 'GET',
    url: 'https://example.com/api',
    body: { error },
  });
}

describe('describeError, for a request the API refused', () => {
  test('gives the reason the API gave, ending in one full stop', () => {
    const error = badRequest({ message: 'It has version and os.', status: 400 });

    expect(describeError(error).message).toBe(
      'Umami rejected the request as invalid: It has version and os. Check the parameters and try again.',
    );
  });

  test('names each field a failed validation points at', () => {
    const error = badRequest({
      message: 'Bad request',
      code: 'bad-request',
      status: 400,
      errors: ['Unrecognized key: "versoin"'],
      properties: {
        period: { errors: ['Invalid option'] },
        panels: { items: [null, { errors: ['Too big'] }] },
      },
    });

    expect(describeError(error).message).toBe(
      'Umami rejected the request as invalid: Unrecognized key: "versoin"; period: Invalid option; panels.1: Too big. Check the parameters and try again.',
    );
  });

  test('says only that much when there is no reason', () => {
    const error = badRequest({ message: 'Bad request', status: 400 });

    expect(describeError(error).message).toBe(
      'Umami rejected the request as invalid. Check the parameters and try again.',
    );
  });
});
