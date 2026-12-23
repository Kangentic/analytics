import type { Metadata } from 'next';
import { LogoutPage } from './LogoutPage';

export const metadata: Metadata = { title: 'Sign out' };

export default function () {
  return <LogoutPage />;
}
