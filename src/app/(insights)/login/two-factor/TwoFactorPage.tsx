'use client';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { callApi, type InsightsError } from '../../components/data';
import {
  Actions,
  Button,
  CodeField,
  Form,
  FormError,
  type FormValues,
  TextField,
} from '../../components/forms';
import { Hydrated } from '../../components/Hydrated';
import { SignInFrame } from '../SignInFrame';
import styles from '../SignInFrame.module.css';
import { PARTIAL_TOKEN_KEY, type Session, useEnter } from '../useEnter';

function CodeForm() {
  const router = useRouter();
  const enter = useEnter();
  const [partialToken] = useState(() => sessionStorage.getItem(PARTIAL_TOKEN_KEY));
  const [isBackup, setIsBackup] = useState(false);
  // The API takes the one or the other, never both.
  const verify = useMutation<Session, InsightsError, FormValues>({
    mutationFn: values =>
      callApi('2fa/verify', { method: 'POST', body: values, token: partialToken }),
    onSuccess: enter,
  });

  useEffect(() => {
    if (partialToken) {
      sessionStorage.removeItem(PARTIAL_TOKEN_KEY);
    } else {
      router.replace('/login');
    }
  }, [partialToken, router]);

  if (!partialToken) {
    return null;
  }

  return (
    <>
      <Form
        // Another form, so that the field starts empty and takes the focus.
        key={String(isBackup)}
        onSubmit={(values, form) => verify.mutateAsync(values, { onError: () => form.reset() })}
      >
        {isBackup ? (
          <TextField
            label="Backup code"
            name="backupCode"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            note="One of the codes you saved when you turned this on. Each works once."
          />
        ) : (
          <CodeField autoFocus readOnly={verify.isPending} />
        )}
        <FormError error={verify.error} />
        <Actions>
          <Button type="submit" tone="primary" isBusy={verify.isPending || verify.isSuccess}>
            Sign in
          </Button>
          <Button
            onClick={() => {
              verify.reset();
              setIsBackup(!isBackup);
            }}
          >
            {isBackup ? 'Use the app' : 'Use a backup code'}
          </Button>
        </Actions>
      </Form>
      <Link href="/login" className={styles.quiet}>
        Start again
      </Link>
    </>
  );
}

export function TwoFactorPage() {
  return (
    <SignInFrame title="One more step">
      <Hydrated>
        <CodeForm />
      </Hydrated>
    </SignInFrame>
  );
}
