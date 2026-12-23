import { createContext, useSyncExternalStore } from 'react';
import type { IconName } from '../components/pieces';

/** Every section, by what the address says after its #. */
export const SECTIONS = {
  account: { title: 'Account', icon: 'user' },
  password: { title: 'Password', icon: 'lock' },
  'two-factor': { title: 'Two-factor sign-in', icon: 'shield' },
  'api-keys': { title: 'API keys', icon: 'key' },
  preferences: { title: 'Preferences', icon: 'sliders' },
  people: { title: 'People', icon: 'people' },
  'two-factor-rules': { title: 'Two-factor rules', icon: 'rules' },
  apps: { title: 'Apps', icon: 'apps' },
} as const satisfies Record<string, { title: string; icon: IconName }>;

export type SectionId = keyof typeof SECTIONS;

export const OWN_SECTIONS: SectionId[] = [
  'account',
  'password',
  'two-factor',
  'api-keys',
  'preferences',
];
export const ADMIN_SECTIONS: SectionId[] = ['people', 'two-factor-rules', 'apps'];

/** The one section on show. The others stay on the page, unseen, with whatever was typed in them. */
export const ShownSection = createContext<SectionId>('account');

function subscribe(listener: () => void) {
  // The router writes an address while React is busy drawing, when nothing may ask it to draw more.
  const soon = () => queueMicrotask(listener);

  window.addEventListener('hashchange', soon);
  // The menu's link to Settings only takes the # away, which no hashchange tells.
  window.navigation?.addEventListener('currententrychange', soon);

  return () => {
    window.removeEventListener('hashchange', soon);
    window.navigation?.removeEventListener('currententrychange', soon);
  };
}

/** The section the address asks for, or null when it asks for none that this reader has. */
export function usePickedSection(isAdmin: boolean): SectionId | null {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => '',
  );

  return [...OWN_SECTIONS, ...(isAdmin ? ADMIN_SECTIONS : [])].find(id => id === hash) ?? null;
}
