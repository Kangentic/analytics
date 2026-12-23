'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { INSIGHTS_APP_KEYS, INSIGHTS_APPS } from '@/lib/insights/apps';
import { type InsightsError, requestApi } from '../components/data';
import { Checkbox, CopyText, FormError } from '../components/forms';
import { Loaded } from '../components/Panel';
import { Icon } from '../components/pieces';
import { useTwoFactorStatus } from '../components/TwoFactorSetup';
import { ADMIN, type Team, useApps, useMembers } from './admin';
import type { Me } from './me';
import { People } from './People';
import { Section } from './Section';
import styles from './settings.module.css';

const basePath = process.env.basePath || '';

const NOBODY = {};

function TeamPeople({ me, team }: { me: Me; team: Team }) {
  const members = useMembers(team.id);

  return (
    <Loaded query={members} rows={4}>
      {roles => <People me={me} team={team} members={roles} />}
    </Loaded>
  );
}

/** A rule that is on or off for many people at once, saved as it is ticked. */
function Rule({
  label,
  note,
  path,
  isOn,
  isConfigured,
}: {
  label: string;
  note: string;
  path: string;
  isOn: boolean;
  isConfigured: boolean;
}) {
  const client = useQueryClient();
  const change = useMutation<unknown, InsightsError, boolean>({
    mutationFn: required => requestApi(path, { method: 'POST', body: { required } }),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ADMIN }),
        client.invalidateQueries({ queryKey: ['two-factor'] }),
      ]),
  });

  return (
    <div>
      <Checkbox
        label={label}
        note={note}
        // What was just picked, until the server has said what it is now.
        checked={change.isPending ? change.variables : isOn}
        // Without the key a rule can only be lifted.
        disabled={change.isPending || (!isConfigured && !isOn)}
        onChange={event => change.mutate(event.target.checked)}
      />
      <FormError error={change.error} />
    </div>
  );
}

function TwoFactorRules({ team }: { team: Team | null }) {
  const status = useTwoFactorStatus();

  return (
    <Loaded query={status} rows={2}>
      {({ isConfigured, globalRequired }) => (
        <div className={styles.rules}>
          {!isConfigured && (
            <p>
              Not available. This server has no key to protect the codes with
              (TWO_FACTOR_ENCRYPTION_KEY).
            </p>
          )}
          <Rule
            label="Require it for everyone"
            note="Whoever has not set it up does so the next time they sign in."
            path="admin/2fa/global"
            isOn={globalRequired}
            isConfigured={isConfigured}
          />
          {team && (
            <Rule
              label={`Require it for everyone in ${team.name}`}
              note="The same, for the team alone."
              path={`admin/teams/${team.id}/2fa`}
              isOn={team.twoFactorRequired}
              isConfigured={isConfigured}
            />
          )}
        </div>
      )}
    </Loaded>
  );
}

const trackingCode = (id: string) =>
  `<script defer src="${window.location.origin}${basePath}/script.js" data-website-id="${id}"></script>`;

/** For an admin alone, and drawn only for one. The server refuses everyone else all of it. */
export default function AdminSections({ me }: { me: Me }) {
  const apps = useApps();
  const found = apps.data?.data ?? [];
  // The team is whichever one the apps are in. Its name can change, and another can be made.
  const team = found.find(({ id }) => id === INSIGHTS_APPS.website.id)?.team ?? null;

  return (
    <>
      <Section
        id="people"
        about="Everyone who can sign in. Pick one to change them. An admin sees every app, and anyone else only once they are in the team."
      >
        <Loaded query={apps} rows={4}>
          {() =>
            team ? (
              <TeamPeople me={me} team={team} />
            ) : (
              <People me={me} team={null} members={NOBODY} />
            )
          }
        </Loaded>
      </Section>
      <Section
        id="two-factor-rules"
        about="Who has to use a second step at sign-in. It can also be required of one person, under People. API keys are not asked for one."
      >
        <Loaded query={apps} rows={2}>
          {() => <TwoFactorRules team={team} />}
        </Loaded>
      </Section>
      <Section
        id="apps"
        about="What the dashboard reports on. Each id is built into the app that sends its events, so none of this can be changed here."
      >
        <Loaded query={apps} rows={4}>
          {() => (
            <ul className={styles.list}>
              {INSIGHTS_APP_KEYS.map(key => {
                const { id, name } = INSIGHTS_APPS[key];

                return (
                  <li key={key}>
                    <div>
                      <b>
                        <Icon name={key} />
                        {name}
                      </b>
                      <p>
                        <code>{id}</code>
                      </p>
                      {!found.some(app => app.id === id) && (
                        <p>Not on this server yet. setup.mjs adds it.</p>
                      )}
                    </div>
                    {key === 'website' && (
                      <div className={styles.wide}>
                        <p>The tracking code, for the head of every page:</p>
                        <CopyText label="Tracking code" text={trackingCode(id)} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Loaded>
      </Section>
    </>
  );
}
