'use client';
import { useEffect } from 'react';
import { removeClientAuthToken } from '@/lib/client';
import { consumeReturnUrl } from '@/lib/return-url';
import { browser, callApi } from '../components/data';
import { SignInFrame } from '../login/SignInFrame';

export function LogoutPage() {
  useEffect(() => {
    // Sent before the token is removed: the server ends the session it authenticates. The browser
    // forgets it either way.
    callApi('auth/logout', { method: 'POST' })
      .catch(() => {})
      .finally(() => {
        removeClientAuthToken();
        // Whoever signs in next should not land on the page the last one was sent away from.
        consumeReturnUrl();
        // Loads whole, so that nothing this account read is still in the page.
        browser.goTo('/login');
      });
  }, []);

  return <SignInFrame title="Signing out" />;
}
