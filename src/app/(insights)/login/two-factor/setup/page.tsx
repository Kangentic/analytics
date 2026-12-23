import type { Metadata } from 'next';
import { TwoFactorSetupPage } from './TwoFactorSetupPage';

export const metadata: Metadata = { title: 'Set up two-factor sign-in' };

export default function () {
  return <TwoFactorSetupPage />;
}
