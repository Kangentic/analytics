import type { ReactNode } from 'react';
import styles from './settings.module.css';

export function Section({
  id,
  title,
  about,
  children,
}: {
  /** Where the links beside the sections lead. */
  id: string;
  title: string;
  about?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {about && <p className={styles.about}>{about}</p>}
      {children}
    </section>
  );
}
