'use client';
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  useEffect,
  useRef,
  useState,
} from 'react';
import { InsightsError } from './data';
import { formatMoment } from './format';
import styles from './forms.module.css';

/** The shortest password the API takes. */
export const MIN_PASSWORD_LENGTH = 8;

export function Field({
  label,
  note,
  children,
}: {
  label: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <label>
        <span>{label}</span>
        {children}
      </label>
      {note && <p>{note}</p>}
    </div>
  );
}

export function TextField({
  label,
  note,
  ...input
}: { label: string; note?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} note={note}>
      <input type="text" required {...input} />
    </Field>
  );
}

export function SelectField({
  label,
  note,
  options,
  ...select
}: {
  label: string;
  note?: ReactNode;
  options: readonly (readonly [value: string, name: string])[];
} & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} note={note}>
      <select {...select}>
        {options.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Checkbox({
  label,
  note,
  ...input
}: { label: string; note?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={styles.checkbox}>
      <label>
        <input type="checkbox" {...input} />
        <span>{label}</span>
      </label>
      {note && <p>{note}</p>}
    </div>
  );
}

/**
 * Six digits from an authenticator app, which a phone offers to fill in by itself. They change every
 * half a minute, so the form goes off as soon as the last one is there.
 */
export function CodeField(input: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <TextField
      label="Code from your authenticator app"
      name="token"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      title="Six digits"
      className={styles.code}
      onChange={({ target }) => {
        // Apps show them as two groups of three, and some copy the space as well.
        target.value = target.value.replace(/\D/g, '').slice(0, 6);

        if (target.value.length === 6) {
          target.form.requestSubmit();
        }
      }}
      {...input}
    />
  );
}

export function PasswordField(
  input: { label: string; note?: ReactNode } & InputHTMLAttributes<HTMLInputElement>,
) {
  return <TextField type="password" autoCapitalize="none" spellCheck={false} {...input} />;
}

/** One that is being chosen, which a password manager then offers to make up. */
export function NewPasswordField(
  input: { label: string; note?: ReactNode } & InputHTMLAttributes<HTMLInputElement>,
) {
  return (
    <PasswordField
      autoComplete="new-password"
      minLength={MIN_PASSWORD_LENGTH}
      maxLength={255}
      note={`At least ${MIN_PASSWORD_LENGTH} characters.`}
      {...input}
    />
  );
}

export function Button({
  tone,
  isBusy,
  ...button
}: {
  tone?: 'primary' | 'danger';
  isBusy?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...button}
      className={styles.button}
      data-tone={tone}
      disabled={isBusy || button.disabled}
    />
  );
}

/** What went wrong, read out as soon as it is there. */
export function FormError({ error }: { error: Error | null }) {
  const lockedUntil = error instanceof InsightsError && error.lockedUntil;

  return error ? (
    <p className={styles.error} role="alert">
      {error.message}
      {lockedUntil && ` There were too many tries. Try again after ${formatMoment(lockedUntil)}.`}
    </p>
  ) : null;
}

/** That it worked. Always on the page, since a screen reader only reads what changes inside it. */
export function FormDone({ children }: { children: ReactNode }) {
  return (
    <p className={styles.done} role="status">
      {children}
    </p>
  );
}

/** What a form's fields hold, by name. A checkbox that is not ticked is not there. */
export type FormValues = Record<string, string>;

/**
 * A form that never leaves the page. Its fields keep their own values, and hand them over here.
 *
 * It takes one submission at a time, and so asks for the request it started. A button that is off
 * while that runs is not enough: a password manager fills in a code, which sends the form, and
 * presses the button before the page is drawn again. The refusal of the second would then hide what
 * the first one brought.
 */
export function Form({
  onSubmit,
  children,
}: {
  /** The request, or nothing when there was none to send. What went wrong is the caller's to show. */
  onSubmit: (values: FormValues, form: HTMLFormElement) => Promise<unknown> | undefined;
  children: ReactNode;
}) {
  const isSending = useRef(false);

  return (
    <form
      className={styles.form}
      onSubmit={event => {
        event.preventDefault();

        if (isSending.current) {
          return;
        }

        const request = onSubmit(
          Object.fromEntries(new FormData(event.currentTarget)) as FormValues,
          event.currentTarget,
        );
        const release = () => {
          isSending.current = false;
        };

        isSending.current = Boolean(request);
        request?.then(release, release);
      }}
    >
      {children}
    </form>
  );
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}

/** A button that asks before it does anything, in its own place. */
export function Confirm({
  label,
  question,
  action,
  isBusy,
  onConfirm,
}: {
  label: string;
  question: ReactNode;
  /** What the second button says it will do. */
  action: string;
  isBusy?: boolean;
  onConfirm: () => void;
}) {
  const [isAsking, setIsAsking] = useState(false);
  const cancel = useRef<HTMLSpanElement>(null);

  // Enter pressed twice must not be enough, so the focus goes to the button that does nothing.
  useEffect(() => {
    if (isAsking) {
      cancel.current.querySelector('button').focus();
    }
  }, [isAsking]);

  if (!isAsking) {
    return (
      <Button tone="danger" onClick={() => setIsAsking(true)}>
        {label}
      </Button>
    );
  }

  return (
    <div className={styles.confirm} role="group" aria-label={label}>
      <p>{question}</p>
      <span ref={cancel}>
        <Button disabled={isBusy} onClick={() => setIsAsking(false)}>
          Cancel
        </Button>
      </span>
      <Button tone="danger" isBusy={isBusy} onClick={onConfirm}>
        {action}
      </Button>
    </div>
  );
}

/** Text to take somewhere else, with a button that takes it. */
export function CopyText({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState<'copied' | 'failed' | null>(null);

  useEffect(() => {
    if (state) {
      const timer = setTimeout(() => setState(null), 2500);

      return () => clearTimeout(timer);
    }
  }, [state]);

  return (
    <div className={styles.copy}>
      <pre tabIndex={0} aria-label={label}>
        {text}
      </pre>
      <Button
        onClick={() =>
          // Refused by a browser that wants a permission, and missing altogether over plain http.
          Promise.resolve()
            .then(() => navigator.clipboard.writeText(text))
            .then(
              () => setState('copied'),
              () => setState('failed'),
            )
        }
      >
        Copy
      </Button>
      <span role="status">
        {state === 'copied' && 'Copied'}
        {state === 'failed' && 'Select the text and copy it'}
      </span>
    </div>
  );
}
