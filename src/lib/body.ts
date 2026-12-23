import { MAX_BODY_BYTES, MAX_PUBLIC_BODY_BYTES, PUBLIC_BODY_TIMEOUT } from '@/lib/constants';
import { badRequest, payloadTooLarge, requestTimeout } from '@/lib/response';

/** What a signed-in user may send, and what anyone may. */
export const USER_BODY = { maxBytes: MAX_BODY_BYTES };
export const PUBLIC_BODY = { maxBytes: MAX_PUBLIC_BODY_BYTES, timeout: PUBLIC_BODY_TIMEOUT };

/**
 * The body as text, or the answer to give when it is too large, too slow or cut off. It counts
 * what arrives, because a request need not say how long it is.
 *
 * With `keep` it reads a copy, and the request can be read again.
 */
export async function readBody(
  request: Request,
  { maxBytes, timeout }: { maxBytes: number; timeout?: number },
  keep = false,
): Promise<{ text: string; refusal?: undefined } | { text?: undefined; refusal: Response }> {
  if (Number(request.headers.get('content-length')) > maxBytes) {
    return { refusal: payloadTooLarge({ maxBytes }) };
  }

  const reader = (keep ? request.clone() : request).body?.getReader();

  if (!reader) {
    return { text: '' };
  }

  // A copy and its original share one source, which stops once both are cancelled. Waiting for
  // either one alone would never end.
  const stop = () => {
    reader.cancel().catch(() => {});

    if (keep) {
      request.body?.cancel().catch(() => {});
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const late =
    timeout &&
    new Promise<null>(resolve => {
      timer = setTimeout(resolve, timeout, null);
    });

  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';

  try {
    while (true) {
      const piece = await (late ? Promise.race([reader.read(), late]) : reader.read());

      if (!piece) {
        stop();
        return { refusal: requestTimeout() };
      }

      if (piece.done) {
        return { text: text + decoder.decode() };
      }

      bytes += piece.value.byteLength;

      if (bytes > maxBytes) {
        stop();
        return { refusal: payloadTooLarge({ maxBytes }) };
      }

      text += decoder.decode(piece.value, { stream: true });
    }
  } catch {
    return { refusal: badRequest({ message: 'The body did not arrive whole.' }) };
  } finally {
    clearTimeout(timer);
  }
}
