import type { Metadata } from 'next';
import { Hydrated } from '../components/Hydrated';
import { SettingsPage } from './SettingsPage';

export const metadata: Metadata = { title: 'Settings' };

export default function () {
  return (
    <Hydrated>
      <SettingsPage />
    </Hydrated>
  );
}
