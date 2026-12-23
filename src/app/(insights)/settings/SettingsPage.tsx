'use client';
import { lazy, Suspense } from 'react';
import { Loaded } from '../components/Panel';
import { Placeholder } from '../components/pieces';
import { TopBar } from '../components/TopBar';
import { AccountSection, ApiKeysSection, PasswordSection, TwoFactorSection } from './account';
import { useMe } from './me';
import { PreferencesSection } from './PreferencesSection';
import { Section } from './Section';
import styles from './settings.module.css';

/** Fetched for an admin alone, which most accounts are not. */
const AdminSections = lazy(() => import('./AdminSections'));

const SECTIONS = [
  ['account', 'Account'],
  ['password', 'Password'],
  ['two-factor', 'Two-factor sign-in'],
  ['api-keys', 'API keys'],
  ['preferences', 'Preferences'],
] as const;

const ADMIN_SECTIONS = [
  ['people', 'People'],
  ['two-factor-rules', 'Two-factor rules'],
  ['apps', 'Apps'],
] as const;

function SectionLinks({ isAdmin }: { isAdmin: boolean }) {
  return (
    <nav className={styles.links} aria-label="Sections">
      <ul>
        {[...SECTIONS, ...(isAdmin ? ADMIN_SECTIONS : []), ['version', 'Version'] as const].map(
          ([id, title]) => (
            <li key={id}>
              <a href={`#${id}`}>{title}</a>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

export function SettingsPage() {
  const me = useMe();

  return (
    <div className={styles.page}>
      <TopBar />
      <main>
        <h1 className={styles.title}>Settings</h1>
        <Loaded query={me} rows={6}>
          {({ user, passwordChangeRequired }) => (
            <div className={styles.columns}>
              <SectionLinks isAdmin={user.isAdmin} />
              <div className={styles.sections}>
                {passwordChangeRequired && (
                  <p className={styles.warning} role="alert">
                    This account still has the password it came with, which anyone can look up.{' '}
                    <a href="#password">Choose your own</a> before anything else.
                  </p>
                )}
                <AccountSection user={user} />
                <PasswordSection user={user} />
                <TwoFactorSection />
                <ApiKeysSection />
                <PreferencesSection />
                {user.isAdmin && (
                  <Suspense fallback={<Placeholder />}>
                    <AdminSections me={user} />
                  </Suspense>
                )}
                <Section id="version" title="Version">
                  <p>
                    <code>{process.env.currentVersion}</code>
                  </p>
                </Section>
              </div>
            </div>
          )}
        </Loaded>
      </main>
    </div>
  );
}
