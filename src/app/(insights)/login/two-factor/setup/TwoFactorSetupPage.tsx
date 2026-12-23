'use client';
import { useEffect, useState } from 'react';
import { Hydrated } from '../../../components/Hydrated';
import { Loaded } from '../../../components/Panel';
import {
  TwoFactorSetup,
  type TwoFactorStatus,
  useTwoFactorStatus,
} from '../../../components/TwoFactorSetup';
import { SignInFrame } from '../../SignInFrame';
import styles from '../../SignInFrame.module.css';
import { useGoOn } from '../../useEnter';

const basePath = process.env.basePath || '';

/**
 * For an account that must use two factors and has not set them up. Until it has, the API answers it
 * nothing but the setup itself, not even who it is, so this is a page of its own and not Settings.
 */
function RequiredSetup() {
  const status = useTwoFactorStatus();
  const goOn = useGoOn();
  // As the page found it. The setup changes the answer, and the backup codes, which are shown only
  // once, are still on the page when it is asked again.
  const [found, setFound] = useState<TwoFactorStatus>();

  if (!found && status.data) {
    setFound(status.data);
  }

  useEffect(() => {
    if (found?.isEnabled) {
      goOn();
    }
  }, [found]);

  if (found?.isEnabled) {
    return null;
  }

  return (
    <>
      {!found && (
        <Loaded query={status} rows={5}>
          {() => null}
        </Loaded>
      )}
      {found?.isRequired && (
        <div className={styles.step}>
          <p>This account needs a second step at sign-in. Set it up once to go on.</p>
          <TwoFactorSetup onDone={goOn} />
        </div>
      )}
      {/* The rule was lifted since this sign-in, which stays shut out until the next one. */}
      {found && !found.isRequired && (
        <p>This account does not need this any more. Sign out and in again to go on.</p>
      )}
      <a href={`${basePath}/logout`} className={styles.quiet} data-tone="danger">
        Sign out
      </a>
    </>
  );
}

export function TwoFactorSetupPage() {
  return (
    <SignInFrame title="Set up two-factor sign-in">
      <Hydrated>
        <RequiredSetup />
      </Hydrated>
    </SignInFrame>
  );
}
