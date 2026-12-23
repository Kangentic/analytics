'use client';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { Loaded } from '../components/Panel';
import { Icon, Placeholder } from '../components/pieces';
import { TopBar } from '../components/TopBar';
import { AccountSection, ApiKeysSection, PasswordSection, TwoFactorSection } from './account';
import { type Me, useMe } from './me';
import { PreferencesSection } from './PreferencesSection';
import {
  ADMIN_SECTIONS,
  OWN_SECTIONS,
  SECTIONS,
  type SectionId,
  ShownSection,
  usePickedSection,
} from './sections';
import styles from './settings.module.css';

/** Fetched for an admin alone, which most accounts are not. */
const AdminSections = lazy(() => import('./AdminSections'));

function SectionLinks({
  title,
  ids,
  shown,
}: {
  title: string;
  ids: SectionId[];
  shown: SectionId;
}) {
  return (
    <div>
      <p>{title}</p>
      <ul>
        {ids.map(id => (
          <li key={id}>
            <a href={`#${id}`} aria-current={id === shown || undefined}>
              <Icon name={SECTIONS[id].icon} size={18} />
              {SECTIONS[id].title}
              <Icon name="right" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Sections({ user }: { user: Me }) {
  const picked = usePickedSection(user.isAdmin);
  const shown = picked ?? 'account';
  const last = useRef(picked);

  useEffect(() => {
    if (last.current === picked) {
      return;
    }

    last.current = picked;

    // Back can lead away from under an open dialog, which would hide it and still hold the page.
    for (const dialog of document.querySelectorAll('dialog')) {
      dialog.close();
    }

    window.scrollTo(0, 0);
    document.getElementById(`${picked}-title`)?.focus({ preventScroll: true });
  }, [picked]);

  return (
    <div className={styles.columns} data-picked={picked ?? undefined}>
      <nav className={styles.links} aria-label="Sections">
        <SectionLinks title="Your account" ids={OWN_SECTIONS} shown={shown} />
        {user.isAdmin && <SectionLinks title="Admin" ids={ADMIN_SECTIONS} shown={shown} />}
        <p>
          Version <code>{process.env.currentVersion}</code>
        </p>
      </nav>
      <div className={styles.sections}>
        {/* On a phone, where the list and a section take turns. No section has this name. */}
        <a className={styles.back} href="#all">
          <Icon name="left" />
          All settings
        </a>
        <ShownSection value={shown}>
          <AccountSection user={user} />
          <PasswordSection user={user} />
          <TwoFactorSection />
          <ApiKeysSection />
          <PreferencesSection />
          {user.isAdmin && (
            <Suspense fallback={ADMIN_SECTIONS.includes(shown) && <Placeholder />}>
              <AdminSections me={user} />
            </Suspense>
          )}
        </ShownSection>
      </div>
    </div>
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
            <>
              {passwordChangeRequired && (
                <p className={styles.warning} role="alert">
                  This account still has the password it came with, which anyone can look up.{' '}
                  <a href="#password">Choose your own</a> before anything else.
                </p>
              )}
              <Sections user={user} />
            </>
          )}
        </Loaded>
      </main>
    </div>
  );
}
