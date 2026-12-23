'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { setClientAuthToken } from '@/lib/client';
import { type InsightsError, requestApi } from '../components/data';
import { formatDay } from '../components/format';
import {
  Actions,
  Button,
  CodeField,
  Confirm,
  CopyText,
  Form,
  FormDone,
  FormError,
  type FormValues,
  NewPasswordField,
  PasswordField,
  TextField,
} from '../components/forms';
import { Loaded } from '../components/Panel';
import {
  TWO_FACTOR,
  TwoFactorSetup,
  TwoFactorUnavailable,
  useTwoFactorStatus,
} from '../components/TwoFactorSetup';
import { ME, type Me, ROLE_NAMES } from './me';
import { Section } from './Section';
import styles from './settings.module.css';

const ROLE_NOTES: Record<Me['role'], string> = {
  'view-only': 'You see the apps you were given. The layout of the pages is fixed.',
  user: 'You see the apps you were given, and can arrange their pages your own way.',
  admin: 'You see every app, and manage who else does.',
};

export function AccountSection({ user }: { user: Me }) {
  return (
    <Section id="account" about={ROLE_NOTES[user.role]}>
      <dl className={styles.facts}>
        <div>
          <dt>Username</dt>
          <dd>{user.username}</dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd>{ROLE_NAMES[user.role]}</dd>
        </div>
      </dl>
    </Section>
  );
}

export function PasswordSection({ user }: { user: Me }) {
  const client = useQueryClient();
  const [isDifferent, setIsDifferent] = useState(false);
  const change = useMutation<{ token: string }, InsightsError, FormValues>({
    mutationFn: ({ currentPassword, newPassword }) =>
      requestApi('me/password', { method: 'POST', body: { currentPassword, newPassword } }),
    onSuccess: ({ token }) => {
      // The change ends every session of this account, this one included. This is the next one.
      setClientAuthToken(token);

      return client.invalidateQueries({ queryKey: ME });
    },
  });

  return (
    <Section
      id="password"
      about="Changing it signs you out everywhere else. Your API keys keep working."
    >
      <Form
        onSubmit={(values, form) => {
          const isTheSame = values.newPassword === values.repeated;

          setIsDifferent(!isTheSame);

          return isTheSame
            ? change.mutateAsync(values, { onSuccess: () => form.reset() })
            : undefined;
        }}
      >
        {/* Tells a password manager which of its entries this is. */}
        <input type="text" autoComplete="username" value={user.username} readOnly hidden />
        <PasswordField
          label="Current password"
          name="currentPassword"
          autoComplete="current-password"
        />
        <NewPasswordField label="New password" name="newPassword" />
        <NewPasswordField label="New password again" name="repeated" note={null} />
        <FormError
          error={isDifferent ? new Error('The two new passwords are different.') : change.error}
        />
        <Actions>
          <Button type="submit" tone="primary" isBusy={change.isPending}>
            Change password
          </Button>
          <FormDone>{change.isSuccess && !isDifferent && 'Password changed'}</FormDone>
        </Actions>
      </Form>
    </Section>
  );
}

function TurnOff({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const turnOff = useMutation<unknown, InsightsError, FormValues>({
    mutationFn: ({ password, token }) =>
      requestApi('2fa/disable', { method: 'POST', body: { password, token } }),
    onSuccess: onDone,
  });

  return (
    <Form
      onSubmit={(values, form) =>
        turnOff.mutateAsync(values, {
          // The code alone: it is good for one try, and the password may well be right.
          onError: () => {
            form.querySelector<HTMLInputElement>('[name="token"]').value = '';
          },
        })
      }
    >
      <PasswordField label="Password" name="password" autoComplete="current-password" autoFocus />
      <CodeField readOnly={turnOff.isPending} />
      <FormError error={turnOff.error} />
      <Actions>
        <Button type="submit" tone="danger" isBusy={turnOff.isPending}>
          Turn off
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </Actions>
    </Form>
  );
}

export function TwoFactorSection() {
  const client = useQueryClient();
  const status = useTwoFactorStatus();
  const [open, setOpen] = useState<'setup' | 'off' | null>(null);

  const close = () => {
    setOpen(null);

    return client.invalidateQueries({ queryKey: TWO_FACTOR });
  };

  const cancelSetup = () => {
    // Drops the secret nobody will use. If that fails, the next setup replaces it anyway.
    requestApi('2fa/setup/cancel', { method: 'POST' }).catch(() => {});

    return close();
  };

  return (
    <Section
      id="two-factor"
      about="Asks for a code from your phone after your password, so a stolen password is not enough."
    >
      {/* Outside of the status, which is asked again when a rule for everyone changes. The setup ends on
          backup codes that are shown only once, and stays until they are saved. */}
      {open === 'setup' && <TwoFactorSetup onDone={close} onCancel={cancelSetup} />}
      {open === 'off' && <TurnOff onDone={close} onCancel={close} />}
      {!open && (
        <Loaded query={status} rows={2}>
          {({ isConfigured, isEnabled, isRequired }) =>
            isConfigured ? (
              <Actions>
                <p>
                  {isEnabled ? 'On.' : 'Off.'}
                  {isRequired && ' An admin requires it for this account.'}
                </p>
                {!(isEnabled && isRequired) && (
                  <Button onClick={() => setOpen(isEnabled ? 'off' : 'setup')}>
                    {isEnabled ? 'Turn off' : 'Turn on'}
                  </Button>
                )}
              </Actions>
            ) : (
              <TwoFactorUnavailable />
            )
          }
        </Loaded>
      )}
    </Section>
  );
}

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

const API_KEYS = ['api-keys'];

function ApiKeyRow({ apiKey }: { apiKey: ApiKey }) {
  const client = useQueryClient();
  const remove = useMutation<unknown, InsightsError>({
    mutationFn: () => requestApi(`me/api-keys/${apiKey.id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: API_KEYS }),
  });

  return (
    <li>
      <div>
        <b>{apiKey.name}</b>
        <p>
          <code>{apiKey.keyPrefix}...</code> Made {formatDay(apiKey.createdAt)},{' '}
          {apiKey.lastUsedAt ? `last used ${formatDay(apiKey.lastUsedAt)}` : 'never used'}
        </p>
      </div>
      <Confirm
        label="Delete"
        question={`Delete ${apiKey.name}? Whatever uses it stops working at once.`}
        action="Delete key"
        isBusy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
      <FormError error={remove.error} />
    </li>
  );
}

export function ApiKeysSection() {
  const client = useQueryClient();
  const keys = useQuery<ApiKey[], InsightsError>({
    queryKey: API_KEYS,
    queryFn: () => requestApi('me/api-keys'),
  });
  const create = useMutation<ApiKey & { key: string }, InsightsError, FormValues>({
    mutationFn: ({ name }) => requestApi('me/api-keys', { method: 'POST', body: { name } }),
    onSuccess: () => client.invalidateQueries({ queryKey: API_KEYS }),
  });

  return (
    <Section
      id="api-keys"
      about="For scripts and agents, over the API or MCP. A key sees and changes what you can, except accounts and sign-in."
    >
      <Loaded query={keys} rows={2}>
        {list =>
          list.length ? (
            <ul className={styles.list}>
              {list.map(apiKey => (
                <ApiKeyRow key={apiKey.id} apiKey={apiKey} />
              ))}
            </ul>
          ) : (
            <p className={styles.about}>You have none.</p>
          )
        }
      </Loaded>
      {create.data ? (
        <div className={styles.once}>
          <p>
            <b>{create.data.name} is ready.</b> Copy it now. It is not shown again.
          </p>
          <CopyText label="API key" text={create.data.key} />
          <Actions>
            <Button onClick={() => create.reset()}>Done</Button>
          </Actions>
        </div>
      ) : (
        <Form onSubmit={values => create.mutateAsync(values)}>
          <TextField
            label="What the new key is for"
            name="name"
            maxLength={255}
            autoComplete="off"
          />
          <FormError error={create.error} />
          <Actions>
            <Button type="submit" isBusy={create.isPending}>
              Create key
            </Button>
          </Actions>
        </Form>
      )}
    </Section>
  );
}
