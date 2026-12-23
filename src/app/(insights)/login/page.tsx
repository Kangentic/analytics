import type { Metadata } from 'next';
import { LoginPage } from './LoginPage';

export const metadata: Metadata = { title: 'Sign in' };

export default function () {
  return <LoginPage />;
}
