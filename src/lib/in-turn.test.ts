import { afterEach, expect, test, vi } from 'vitest';
import { PUBLIC_BODY_TIMEOUT } from './constants';
import { inTurn } from './in-turn';

afterEach(() => {
  vi.useRealTimers();
});

const send = (body: BodyInit = '{}') =>
  new Request('http://localhost/api/send', {
    method: 'POST',
    headers: { 'user-agent': 'test' },
    body,
    duplex: 'half',
  } as RequestInit);

/** A handler that ends when told to, and counts how many are at it. */
function slowHandler() {
  const ends: (() => void)[] = [];
  const state = { now: 0, most: 0, done: 0 };

  const handle = async () => {
    state.now += 1;
    state.most = Math.max(state.most, state.now);
    await new Promise<void>(resolve => ends.push(resolve));
    state.now -= 1;
    state.done += 1;
    return new Response('stored');
  };

  const finishAll = async (answers: Promise<Response>[]) => {
    const all = Promise.all(answers);
    let settled = false;
    all.finally(() => {
      settled = true;
    });

    while (!settled) {
      for (const end of ends.splice(0)) {
        end();
      }

      await new Promise(resolve => setImmediate(resolve));
    }

    return (await all).map(({ status }) => status);
  };

  return { state, handle, finishAll };
}

test('a burst is stored a few at a time, and every one of it', async () => {
  const { state, handle, finishAll } = slowHandler();
  const statuses = await finishAll(Array.from({ length: 600 }, () => inTurn(send(), handle)));

  expect(new Set(statuses)).toEqual(new Set([200]));
  expect(state).toEqual({ now: 0, most: 8, done: 600 });
});

test('more than can wait are told to come back', async () => {
  const { state, handle, finishAll } = slowHandler();
  const statuses = await finishAll(Array.from({ length: 1_100 }, () => inTurn(send(), handle)));

  expect(statuses.filter(status => status === 503)).toHaveLength(1_100 - 1_008);
  expect(state.done).toBe(1_008);

  // Large ones reach the limit sooner.
  const large = 'x'.repeat(60_000);
  const burst = () =>
    finishAll(Array.from({ length: 200 }, () => inTurn(send(large), handle))).then(
      answers => answers.filter(status => status === 503).length,
    );
  expect(await burst()).toBe(200 - 8 - 133);
  // What the first burst held is free again, or each would leave less room than the last.
  expect(await burst()).toBe(200 - 8 - 133);
});

test('one told to come back is told when', async () => {
  const { handle, finishAll } = slowHandler();
  const answers = Array.from({ length: 1_009 }, () => inTurn(send(), handle));
  const refused = await answers.at(-1);
  await finishAll(answers);

  expect(refused.status).toBe(503);
  expect(refused.headers.get('Retry-After')).toBe('10');
});

test('whoever waited longest goes next', async () => {
  const { handle, finishAll } = slowHandler();
  const order: string[] = [];
  const answers = Array.from({ length: 40 }, (_, index) =>
    inTurn(send(String(index)), async request => {
      order.push(await request.text());
      return handle();
    }),
  );
  await finishAll(answers);

  expect(order).toEqual(Array.from({ length: 40 }, (_, index) => String(index)));
});

test('one that fails gives its place back', async () => {
  const fail = async () => {
    throw new Error('no database');
  };

  for (let index = 0; index < 20; index += 1) {
    await expect(inTurn(send(), fail)).rejects.toThrow('no database');
  }

  expect((await inTurn(send(), async () => new Response('stored'))).status).toBe(200);
});

test('a body that never ends holds no place, and is given up on', async () => {
  vi.useFakeTimers();
  const handle = vi.fn(async () => new Response('stored'));
  const stalled = Array.from({ length: 50 }, () =>
    inTurn(
      send(new ReadableStream({ start: controller => controller.enqueue(new Uint8Array([123])) })),
      handle,
    ),
  );

  expect((await inTurn(send(), handle)).status).toBe(200);
  expect(handle).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(PUBLIC_BODY_TIMEOUT);
  expect((await Promise.all(stalled)).every(({ status }) => status === 408)).toBe(true);
  expect(handle).toHaveBeenCalledTimes(1);
});

test('the handler gets the request as it was sent, and can read it twice', async () => {
  const text = JSON.stringify({ title: 'caf\u00e9 \u{1f600}' });

  await inTurn(send(text), async request => {
    expect(request.headers.get('user-agent')).toBe('test');
    expect(request.url).toBe('http://localhost/api/send');
    expect(await request.clone().text()).toBe(text);
    expect(await request.text()).toBe(text);
    return new Response();
  });
});
