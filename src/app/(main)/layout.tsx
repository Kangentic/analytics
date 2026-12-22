import { type ReactNode, Suspense } from 'react';
import { generateUmamiMetadata, UmamiRootLayout } from '@/app/UmamiRootLayout';
import { App } from './App';

export const generateMetadata = generateUmamiMetadata;

export default function ({ children }: { children: ReactNode }) {
  return (
    <UmamiRootLayout>
      <Suspense>
        <App>{children}</App>
      </Suspense>
    </UmamiRootLayout>
  );
}
