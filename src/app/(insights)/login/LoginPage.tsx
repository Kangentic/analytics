'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getClientAuthToken } from '@/lib/client';
import { callApi, type InsightsError, isSetupRequired } from '../components/data';
import {
  Actions,
  Button,
  Form,
  FormError,
  type FormValues,
  PasswordField,
  TextField,
} from '../components/forms';
import { Hydrated } from '../components/Hydrated';
import { SignInFrame } from './SignInFrame';
import { PARTIAL_TOKEN_KEY, type Session, useEnter } from './useEnter';

type LoginResponse = Session | { requiresTwoFactor: true; partialToken: string };

function LoginForm() {
  const router = useRouter();
  const enter = useEnter();
  // Not requestApi: a wrong password is a 401 too, and would load this page again over its answer.
  const signIn = useMutation<LoginResponse, InsightsError, FormValues>({
    mutationFn: ({ username, password }) =>
      callApi('auth/login', {
        method: 'POST',
        body: { username: username.trim(), password },
        token: null,
      }),
    onSuccess: answer => {
      if ('partialToken' in answer) {
        sessionStorage.setItem(PARTIAL_TOKEN_KEY, answer.partialToken);
        router.push('/login/two-factor');
      } else {
        enter(answer);
      }
    },
  });

  return (
    <Form onSubmit={values => signIn.mutateAsync(values)}>
      <TextField
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
      />
      <PasswordField label="Password" name="password" autoComplete="current-password" />
      <FormError error={signIn.error} />
      <Actions>
        <Button type="submit" tone="primary" isBusy={signIn.isPending || signIn.isSuccess}>
          Sign in
        </Button>
      </Actions>
    </Form>
  );
}

/** Someone still signed in has no use for the form, so a token left here is tried first. */
function Entrance() {
  const router = useRouter();
  // Read once: signing in stores a new one, and the form then goes where the reader came from.
  const [hadToken] = useState(() => Boolean(getClientAuthToken()));
  const me = useQuery({ queryKey: ['me'], queryFn: () => callApi('me'), enabled: hadToken });
  const next = me.isSuccess
    ? '/'
    : isSetupRequired(me.error)
      ? '/login/two-factor/setup'
      : undefined;

  useEffect(() => {
    if (hadToken && next) {
      router.replace(next);
    }
  }, [hadToken, next, router]);

  return hadToken && (me.isPending || next) ? null : <LoginForm />;
}

export function LoginPage() {
  return (
    <SignInFrame title="Sign in to analytics">
      {/* Never in the page as it is sent: a form sent off before this runs would put the password
          in the address. */}
      <Hydrated>
        <Entrance />
      </Hydrated>
    </SignInFrame>
  );
}
