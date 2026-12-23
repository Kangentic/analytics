import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { setClientAuthToken } from '@/lib/client';
import { consumeReturnUrl } from '@/lib/return-url';

/** What the API answers once someone is signed in. */
export interface Session {
  token: string;
  user: { passwordChangeRequired: boolean };
}

/** Where the half-finished sign-in waits between the password and the code. */
export const PARTIAL_TOKEN_KEY = 'umami.partial-token';

/** Goes on to the page that asked for the sign-in, or to the dashboard. */
export function useGoOn() {
  const router = useRouter();
  const client = useQueryClient();

  return (path?: string) => {
    const returnUrl = consumeReturnUrl() ?? '/';

    // Whatever was read before this was read as somebody else, or as nobody.
    client.removeQueries();
    router.replace(path ?? returnUrl);
  };
}

export function useEnter() {
  const goOn = useGoOn();

  return ({ token, user }: Session) => {
    setClientAuthToken(token);
    // Settings asks for a new password. Nothing else on the server would.
    goOn(user.passwordChangeRequired ? '/settings' : undefined);
  };
}
