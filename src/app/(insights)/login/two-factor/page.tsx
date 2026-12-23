import type { Metadata } from 'next';
import { TwoFactorPage } from './TwoFactorPage';

export const metadata: Metadata = { title: 'Sign in' };

export default function () {
  return <TwoFactorPage />;
}
