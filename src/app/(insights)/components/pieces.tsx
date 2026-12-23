'use client';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import styles from './pieces.module.css';

const PATHS = {
  apps: 'M4 4h6.500v6.500H4Z M13.500 4H20v6.500h-6.500Z M4 13.500h6.500V20H4Z M13.500 13.500H20V20h-6.500Z',
  check: 'M4 12.5 9.5 18 20 6.5',
  chevron: 'm6 9 6 6 6-6',
  close: 'M6 6 18 18 M18 6 6 18',
  desktop: 'M3 4.500h18v12H3Z M12 16.500v4 M8 20.500h8',
  chart: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  eyeOff:
    'M4 4 20 20 M9.9 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-3.2 4 M6.3 6.7C3.500 8.600 2 12 2 12s3.600 7 10 7a10 10 0 0 0 4.500-1',
  gear: 'M10.1 5.3 10.4 2.500 13.6 2.500 13.9 5.3 15.500 5.9 17.500 4.2 19.8 6.500 18.1 8.500 18.7 10.1 21.500 10.4 21.500 13.6 18.7 13.9 18.1 15.500 19.8 17.500 17.500 19.8 15.500 18.1 13.9 18.7 13.6 21.500 10.4 21.500 10.1 18.7 8.500 18.1 6.500 19.8 4.2 17.500 5.9 15.500 5.3 13.9 2.500 13.6 2.500 10.4 5.3 10.1 5.9 8.500 4.2 6.500 6.500 4.2 8.500 5.9Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  grip: 'M9 6h.01 M15 6h.01 M9 12h.01 M15 12h.01 M9 18h.01 M15 18h.01',
  key: 'M8 10.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9Z M11.200 11.800 20.500 2.500 M16 7l3 3',
  left: 'm15 6-6 6 6 6',
  lock: 'M5 11h14v10H5Z M8 11V7.500a4 4 0 0 1 8 0V11',
  map: 'M9 4 3 6.500v13.500L9 17.500l6 2.500 6-2.500V4l-6 2.500L9 4Z M9 4v13.500 M15 6.500V20',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  mobile: 'M7 2.500h10v19H7Z M11 18h2',
  moon: 'M20.500 14.500A9 9 0 0 1 9.500 3.500a9 9 0 1 0 11 11Z',
  people:
    'M9 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z M2.500 19.500c.5-3.300 3-5 6.500-5s6 1.700 6.500 5 M15.500 4.800a3.500 3.500 0 0 1 0 6.400 M18 14.900c2 .7 3.200 2.300 3.500 4.600',
  right: 'm9 6 6 6-6 6',
  rules: 'M3.500 7 5 8.500l3-3.500 M3.500 16 5 17.500l3-3.500 M12 7h8.500 M12 16h8.500',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z M16 16l4.500 4.500',
  shield:
    'M12 2.500 4.500 5.500V11c0 5 3 8.500 7.500 10.500 4.500-2 7.500-5.500 7.500-10.500V5.500Z M8.500 12l2.500 2.500 4.500-5',
  signOut: 'M14 4H5v16h9 M10 12h11 M17 8l4 4-4 4',
  sliders: 'M4 7h9 M17 7h3 M15 4.500v5 M4 17h3 M11 17h9 M9 14.500v5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M12 2v2.500 M12 19.500V22 M2 12h2.500 M19.500 12H22 M4.900 4.900l1.800 1.800 M17.300 17.300l1.800 1.800 M19.100 4.900l-1.800 1.800 M6.700 17.300l-1.800 1.800',
  table: 'M4 5h16v14H4Z M4 10h16 M4 14.500h16 M10 10v9',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M4.500 20.500c.8-3.600 3.800-5.500 7.500-5.500s6.700 1.900 7.500 5.500',
  website: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M3 12h18 M12 3c5 5 5 13 0 18 M12 3c-5 5-5 13 0 18',
};

export type IconName = keyof typeof PATHS;

/** Kangentic's mark: three columns of a board, with a card in the middle one. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill="#c0562f" />
      <g transform="translate(-9 -9) scale(1.18)">
        <rect x="27" y="25" width="12.5" height="44" rx="3" className={styles.markCut} />
        <rect x="43.5" y="25" width="12.5" height="24" rx="3" className={styles.markCut} />
        <rect x="60" y="25" width="12.5" height="44" rx="3" className={styles.markCut} />
        <rect x="43.5" y="55" width="12.5" height="14" rx="3" fill="#e8a33d" />
      </g>
    </svg>
  );
}

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      className={styles.icon}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

export function IconButton({
  icon,
  label,
  isPressed,
  onClick,
  disabled,
}: {
  icon: IconName;
  label: string;
  isPressed?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={styles.iconButton}
      aria-label={label}
      title={label}
      aria-pressed={isPressed}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} />
    </button>
  );
}

/** Swaps a chart for the same numbers in a table, and back. */
export function TableToggle({ isTable, onToggle }: { isTable: boolean; onToggle: () => void }) {
  return (
    <IconButton
      icon={isTable ? 'chart' : 'table'}
      label={isTable ? 'Show as a chart' : 'Show as a table'}
      onClick={onToggle}
    />
  );
}

/** The key to a scale of color, between the words for its two ends. */
export function Scale({ from, to, colors }: { from: string; to: string; colors: string[] }) {
  return (
    <span className={styles.scale}>
      {from}
      {colors.map(color => (
        <i key={color} style={{ background: color }} />
      ))}
      {to}
    </span>
  );
}

/** Green while someone is here. The words beside it say the same. */
export function LiveDot({ isOn }: { isOn: boolean }) {
  return <i className={styles.liveDot} data-on={isOn || undefined} />;
}

/** A short explanation behind a question mark, shown on hover, focus or tap. */
export function Hint({ children }: { children: ReactNode }) {
  const id = useId();

  return (
    <span className={styles.hint}>
      <button type="button" aria-label="What this counts" aria-describedby={id}>
        ?
      </button>
      <span role="tooltip" id={id}>
        {children}
      </span>
    </span>
  );
}

export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string; title?: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className={styles.segments}>
      <legend className="sr-only">{label}</legend>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          title={option.title}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

/** A button and what it opens. Closes on Escape, on a click elsewhere and when focus leaves. */
export function Popover({
  label,
  name,
  className,
  align = 'start',
  children,
}: {
  label: ReactNode;
  name?: string;
  className: string;
  align?: 'start' | 'end';
  children: (close: () => void) => ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('pointerdown', onPointerDown);

    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    ref.current.querySelector('button').focus();
  };

  return (
    // The keys and the focus belong to the button and the panel inside; this only listens in.
    <div
      ref={ref}
      className={styles.popover}
      onKeyDown={event => {
        if (isOpen && event.key === 'Escape') {
          close();
        }
      }}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          setIsOpen(false);
        }
      }}
    >
      <button
        type="button"
        className={className}
        aria-label={name}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(open => !open)}
      >
        {label}
      </button>
      {isOpen && (
        <div className={styles.sheet} data-align={align}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  isChecked,
  onClick,
  children,
}: {
  isChecked?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={styles.menuItem} aria-pressed={isChecked} onClick={onClick}>
      {children}
      {isChecked && <Icon name="check" />}
    </button>
  );
}

/** A native dialog: the browser keeps focus inside it, closes it on Escape and gives focus back. */
export function Dialog({
  title,
  isSheet,
  isFitted,
  isForm,
  onClose,
  children,
}: {
  title: ReactNode;
  isSheet?: boolean;
  /** As tall as what is in it, up to the window. Without it the height is fixed, for a list that changes. */
  isFitted?: boolean;
  /** Fitted too, and no wider than its fields. */
  isForm?: boolean;
  onClose: () => void;
  /** Closing it by the function it is given returns the focus. Taking it off the page would not. */
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = () => ref.current.close();

  useEffect(() => {
    const dialog = ref.current;

    if (!dialog.open) {
      dialog.showModal();
    }
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      data-sheet={isSheet || undefined}
      data-fitted={isFitted || isForm || undefined}
      data-form={isForm || undefined}
      aria-labelledby={id}
      onClose={onClose}
      onClick={event => {
        // Only the backdrop: everything inside sits in the div that fills the dialog.
        if (event.target === ref.current) {
          close();
        }
      }}
    >
      <div className={styles.dialogBody}>
        <header>
          <h2 id={id}>{title}</h2>
          <IconButton icon="close" label="Close" onClick={close} />
        </header>
        {typeof children === 'function' ? children(close) : children}
      </div>
    </dialog>
  );
}

export function Notice({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className={styles.notice} role={onRetry ? 'alert' : undefined}>
      <p>{children}</p>
      {onRetry && (
        <button type="button" className={styles.button} onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** Where a list or a chart will be, at about its size, so nothing jumps when it arrives. */
export function Placeholder({ rows = 8 }: { rows?: number }) {
  return (
    <div className={styles.placeholder} role="status">
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} style={{ inlineSize: `${92 - index * 9}%` }} />
      ))}
    </div>
  );
}

const slug = (value: string) => value.replace(/[ ./]/g, '-').toLowerCase();

/** A version is not in the name of its system's picture. Whatever is none of these is a Linux. */
const SYSTEM_ICONS = [
  ['Windows', 'windows-11'],
  ['macOS', 'mac-os'],
  ['iOS', 'ios'],
  ['Android', 'android-os'],
];

function iconPath(dimension: string, value: string) {
  switch (dimension) {
    case 'country':
    case 'os':
    case 'browser':
    case 'device':
      return `${dimension}/${slug(value)}`;
    case 'region':
      return `country/${slug(value.split('-')[0])}`;
    case 'osVersion':
      return `os/${SYSTEM_ICONS.find(([system]) => value.startsWith(system))?.[1] ?? 'linux'}`;
  }
}

/** The flag, system or browser beside a name. Decoration: the name always says the same. */
export function ValueIcon({ dimension, value }: { dimension: string; value: string | null }) {
  const [isMissing, setIsMissing] = useState(false);
  const path = value && iconPath(dimension, value);

  if (!path || isMissing) {
    return null;
  }

  return (
    <img
      className={styles.valueIcon}
      data-flag={path.startsWith('country/') || undefined}
      src={`${process.env.basePath || ''}/images/${path}.png`}
      alt=""
      loading="lazy"
      onError={() => setIsMissing(true)}
    />
  );
}
