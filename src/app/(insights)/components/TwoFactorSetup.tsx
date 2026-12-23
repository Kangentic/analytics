'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type InsightsError, requestApi } from './data';
import { Actions, Button, CodeField, CopyText, Form, FormError, type FormValues } from './forms';
import { Loaded } from './Panel';
import styles from './TwoFactorSetup.module.css';

export interface TwoFactorStatus {
  isEnabled: boolean;
  isRequired: boolean;
  /** Whether the server has the key that two-factor sign-in needs. */
  isConfigured: boolean;
  /** Whether everyone must use it, by the rule for the whole server. */
  globalRequired: boolean;
}

/** Where the status is kept, for whatever changes it to have it read again. */
export const TWO_FACTOR = ['two-factor'];

export function useTwoFactorStatus() {
  return useQuery<TwoFactorStatus, InsightsError>({
    queryKey: TWO_FACTOR,
    queryFn: () => requestApi('2fa/status'),
  });
}

export const TwoFactorUnavailable = () => (
  <p>
    Not available. This server has no key to protect the codes with (TWO_FACTOR_ENCRYPTION_KEY).
  </p>
);

/** Turning two-factor sign-in on: scan, prove it worked, and save the way back in. */
export function TwoFactorSetup({
  onDone,
  onCancel,
}: {
  onDone: () => void;
  onCancel?: () => void;
}) {
  // Asking makes a new secret, so it is asked once for as long as this is open, and never kept.
  const secret = useQuery<{ qrCodeDataUrl: string; manualKey: string }, InsightsError>({
    queryKey: ['two-factor-secret'],
    queryFn: () => requestApi('2fa/setup/initiate', { method: 'POST' }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  const confirm = useMutation<{ backupCodes: string[] }, InsightsError, FormValues>({
    mutationFn: ({ token }) => requestApi('2fa/setup/confirm', { method: 'POST', body: { token } }),
  });

  if (confirm.data) {
    return (
      <div className={styles.setup}>
        <p>
          <b>Two-factor sign-in is on.</b> Save these backup codes somewhere safe. Each one signs
          you in once if you lose your phone, and they are not shown again.
        </p>
        <CopyText label="Backup codes" text={confirm.data.backupCodes.join('\n')} />
        <Actions>
          <Button tone="primary" onClick={() => onDone()}>
            I saved them
          </Button>
        </Actions>
      </div>
    );
  }

  return (
    <>
      <Loaded query={{ ...secret, isPlaceholderData: false }} rows={5}>
        {({ qrCodeDataUrl, manualKey }) => (
          <div className={styles.setup}>
            <p>Scan this with an authenticator app, such as the one in your password manager.</p>
            <img src={qrCodeDataUrl} alt="QR code for your authenticator app" />
            <p>No camera? Type this key into the app instead.</p>
            <CopyText label="Key" text={manualKey} />
            <Form
              onSubmit={(values, form) =>
                confirm.mutateAsync(values, { onError: () => form.reset() })
              }
            >
              <CodeField readOnly={confirm.isPending} />
              <FormError error={confirm.error} />
              <Actions>
                <Button type="submit" tone="primary" isBusy={confirm.isPending}>
                  Turn on
                </Button>
                {onCancel && <Button onClick={onCancel}>Cancel</Button>}
              </Actions>
            </Form>
          </div>
        )}
      </Loaded>
      {/* Without a secret there is no form, and its Cancel is the only way back. */}
      {secret.isError && !secret.data && onCancel && (
        <Actions>
          <Button onClick={onCancel}>Cancel</Button>
        </Actions>
      )}
    </>
  );
}
