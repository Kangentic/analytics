import { expect, test, vi } from 'vitest';
import { createUmamiMcpHttpHandler } from './http';

test('a body over the limit is refused before anything is made of it', async () => {
  const createClient = vi.fn();
  const handler = createUmamiMcpHttpHandler({ createClient, maxRequestBodySize: 1_000 });
  const post = (padding: number) =>
    handler.fetch(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'ping',
          params: { padding: 'x'.repeat(padding) },
        }),
      }),
      { authInfo: { token: 'token', clientId: 'client', scopes: [] } },
    );

  expect((await post(2_000)).status).toBe(413);
  expect(createClient).not.toHaveBeenCalled();
  expect((await post(10)).status).not.toBe(413);
});
