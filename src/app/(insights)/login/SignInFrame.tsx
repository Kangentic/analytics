import type { ReactNode } from 'react';
import { Mark } from '../components/pieces';
import styles from './SignInFrame.module.css';

/** What sign-in and sign-out look like: the mark, a heading and one narrow column. */
export function SignInFrame({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className={styles.frame}>
      <div>
        <Mark size={40} />
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}
