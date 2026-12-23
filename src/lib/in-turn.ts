import { PUBLIC_BODY, readBody } from '@/lib/body';
import { serviceUnavailable } from '@/lib/response';

/**
 * Stores what strangers send a few at a time. The database takes ten things at once, so more would
 * only wait for it, each holding all it had unpacked, until the server ran out of memory. Here they
 * wait holding only their text. Two connections are left for whoever is reading the dashboard.
 */
const MAX_AT_ONCE = 8;

/**
 * Past these, a request is refused. A client does not send an event again, so they are far above
 * what real use reaches.
 */
const MAX_WAITING = 1_000;
const MAX_WAITING_CHARACTERS = 8_000_000;

const waiting: (() => void)[] = [];
let waitingCharacters = 0;
let running = 0;

export async function inTurn(
  request: Request,
  handle: (request: Request) => Promise<Response>,
): Promise<Response> {
  // Read before the wait: someone who sends slowly, or never finishes, holds up nobody else.
  const { text, refusal } = await readBody(request, PUBLIC_BODY);

  if (refusal) {
    return refusal;
  }

  if (running < MAX_AT_ONCE) {
    running += 1;
  } else if (
    waiting.length >= MAX_WAITING ||
    waitingCharacters + text.length > MAX_WAITING_CHARACTERS
  ) {
    const response = serviceUnavailable({ message: 'Too many requests are waiting.' });
    response.headers.set('Retry-After', '10');
    return response;
  } else {
    waitingCharacters += text.length;
    await new Promise<void>(resolve => waiting.push(resolve));
    waitingCharacters -= text.length;
  }

  try {
    const { url, method, headers } = request;
    return await handle(new Request(url, { method, headers, body: text }));
  } finally {
    const next = waiting.shift();

    // The next one takes this place over, so the count stays as it is.
    if (next) {
      next();
    } else {
      running -= 1;
    }
  }
}
