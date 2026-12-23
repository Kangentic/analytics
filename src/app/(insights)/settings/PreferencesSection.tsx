'use client';
import { useMemo } from 'react';
import { INSIGHTS_PERIODS } from '@/lib/insights/periods';
import { formatMoment } from '../components/format';
import { SelectField } from '../components/forms';
import { Segments } from '../components/pieces';
import {
  getDeviceTimezone,
  type Preferences,
  setPreferences,
  usePreferences,
} from '../components/preferences';
import { PERIOD_NAMES } from '../components/Toolbar';
import { useTheme } from '../components/useTheme';
import { Section } from './Section';
import styles from './settings.module.css';

const THEMES = [
  { value: 'device', label: 'Same as this device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

const TIME_FORMAT_NAMES: Record<Preferences['timeFormat'], string> = {
  auto: 'Automatic',
  '12h': '1:00 PM',
  '24h': '13:00',
};

/** Every timezone this browser knows, and the one in use, which it may know under another name. */
function getTimezones(current: string | null) {
  const names = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC']);

  if (current) {
    names.add(current);
  }

  return [...names].sort().map(name => [name, name.replaceAll('_', ' ')] as const);
}

export function PreferencesSection() {
  const { period, timezone, timeFormat } = usePreferences();
  const { choice, pickTheme } = useTheme();
  const timezones = useMemo(() => getTimezones(timezone), [timezone]);

  return (
    <Section
      id="preferences"
      title="Preferences"
      about="Kept in this browser, and saved as you pick them."
    >
      <div className={styles.preferences}>
        <div>
          <p>Theme</p>
          <Segments
            label="Theme"
            options={THEMES}
            value={choice ?? 'device'}
            onChange={value => pickTheme(value === 'device' ? null : value)}
          />
        </div>
        <div>
          <p>Range a page opens on</p>
          <Segments
            label="Range a page opens on"
            options={INSIGHTS_PERIODS.map(value => ({
              value,
              label: value,
              title: PERIOD_NAMES[value],
            }))}
            value={period}
            onChange={value => setPreferences({ period: value })}
          />
        </div>
        <div>
          <p>Time</p>
          <Segments
            label="Time"
            options={(['auto', '12h', '24h'] as const).map(value => ({
              value,
              label: TIME_FORMAT_NAMES[value],
            }))}
            value={timeFormat}
            onChange={value => setPreferences({ timeFormat: value })}
          />
        </div>
        <SelectField
          label="Timezone"
          value={timezone ?? ''}
          onChange={event => setPreferences({ timezone: event.target.value || null })}
          options={[
            ['', `Same as this device (${getDeviceTimezone().replaceAll('_', ' ')})`],
            ...timezones,
          ]}
          note={`Days and hours on every page are in this one. It is ${formatMoment(
            new Date().toISOString(),
          )} there now.`}
        />
      </div>
    </Section>
  );
}
