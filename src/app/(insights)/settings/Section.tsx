import { type ReactNode, useContext } from 'react';
import { Icon } from '../components/pieces';
import { SECTIONS, type SectionId, ShownSection } from './sections';
import styles from './settings.module.css';

export function Section({
  id,
  about,
  children,
}: {
  id: SectionId;
  about?: ReactNode;
  children: ReactNode;
}) {
  const { title, icon } = SECTIONS[id];

  return (
    <section
      className={styles.section}
      aria-labelledby={`${id}-title`}
      hidden={useContext(ShownSection) !== id}
    >
      <header>
        <Icon name={icon} size={22} />
        <div>
          <h2 id={`${id}-title`} tabIndex={-1}>
            {title}
          </h2>
          {about && <p>{about}</p>}
        </div>
      </header>
      <div className={styles.card}>{children}</div>
    </section>
  );
}
