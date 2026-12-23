'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pager } from '../components/BreakdownPanel';
import { type InsightsError, requestApi } from '../components/data';
import { formatExact } from '../components/format';
import {
  Actions,
  Button,
  Checkbox,
  Confirm,
  Form,
  FormDone,
  FormError,
  type FormValues,
  MIN_PASSWORD_LENGTH,
  NewPasswordField,
  SelectField,
  TextField,
} from '../components/forms';
import { Loaded } from '../components/Panel';
import { Dialog, Icon, Notice } from '../components/pieces';
import { TWO_FACTOR, useTwoFactorStatus } from '../components/TwoFactorSetup';
import { ADMIN, PEOPLE_PER_PAGE, type Person, type Team, type TeamRole, usePeople } from './admin';
import { ME, type Me, ROLE_NAMES, type UserRole } from './me';
import styles from './settings.module.css';

const ROLES = Object.entries(ROLE_NAMES);

const TEAM_ROLE_NAMES: Record<TeamRole, string> = {
  'team-view-only': 'View only',
  'team-member': 'Member',
  'team-manager': 'Manager',
  'team-owner': 'Owner',
};

/** What can be given. The team has one owner, from the day it was made. */
const TEAM_ROLES = Object.entries(TEAM_ROLE_NAMES).filter(([role]) => role !== 'team-owner');

const post = (path: string, body: unknown) => requestApi(path, { method: 'POST', body });

/** Reads every list again, and who is signed in, since an admin is on the list as well. */
function useRefresh() {
  const client = useQueryClient();

  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ADMIN }),
      client.invalidateQueries({ queryKey: ME }),
    ]);
}

const Username = (input: { defaultValue?: string }) => (
  <TextField
    label="Username"
    name="username"
    maxLength={255}
    // A name that is not only spaces, which nobody could see or type.
    pattern=".*\S.*"
    title="A name"
    autoComplete="off"
    autoCapitalize="none"
    spellCheck={false}
    {...input}
  />
);

/** Shown as it is typed: whoever sets it has to pass it on. */
const PasswordToPassOn = (field: { label: string; note: string; required?: boolean }) => (
  <NewPasswordField name="password" type="text" autoComplete="off" {...field} />
);

function AddPerson({
  team,
  onDone,
  onClose,
}: {
  team: Team | null;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const refresh = useRefresh();
  const [role, setRole] = useState<UserRole>('view-only');
  const add = useMutation<{ username: string; teamError?: Error }, InsightsError, FormValues>({
    mutationFn: async ({ username, password, isLetIn }) => {
      const user = await requestApi<Person>('users', {
        method: 'POST',
        body: { username: username.trim(), password, role },
      });

      try {
        if (isLetIn) {
          await post(`teams/${team.id}/users`, {
            userId: user.id,
            role: role === 'view-only' ? 'team-view-only' : 'team-member',
          });
        }
      } catch (teamError) {
        return { username: user.username, teamError: teamError as Error };
      }

      return { username: user.username };
    },
    onSettled: refresh,
  });

  return (
    <Dialog title="Add someone" isForm onClose={onClose}>
      {close => (
        <div className={styles.dialog}>
          {add.data?.teamError ? (
            // The account is there, so trying again would only say that the name is taken.
            <>
              <p role="alert">
                <b>{add.data.username} was added, but sees no app yet.</b> Adding them to the team
                failed: {add.data.teamError.message} Pick them in the list to try that again.
              </p>
              <Actions>
                <Button onClick={close}>Close</Button>
              </Actions>
            </>
          ) : (
            <Form
              onSubmit={values =>
                add.mutateAsync(values, {
                  onSuccess: ({ username, teamError }) => {
                    if (!teamError) {
                      onDone(`${username} added`);
                      close();
                    }
                  },
                })
              }
            >
              <Username />
              <PasswordToPassOn
                label="Password"
                note={`At least ${MIN_PASSWORD_LENGTH} characters. Pass it on yourself. They can change it in Settings.`}
              />
              <SelectField
                label="Role"
                options={ROLES}
                value={role}
                onChange={event => setRole(event.target.value as UserRole)}
                note={
                  role === 'admin' ? 'An admin sees every app and manages everyone.' : undefined
                }
              />
              {team && role !== 'admin' && (
                <Checkbox
                  label="Let them see the apps"
                  name="isLetIn"
                  defaultChecked
                  note={`Adds them to ${team.name}. Without it they see nothing yet.`}
                />
              )}
              <FormError error={add.error} />
              <Actions>
                <Button type="submit" tone="primary" isBusy={add.isPending}>
                  Add
                </Button>
                <Button onClick={close}>Cancel</Button>
              </Actions>
            </Form>
          )}
        </div>
      )}
    </Dialog>
  );
}

function PersonTwoFactor({ person }: { person: Person }) {
  const client = useQueryClient();
  const queryKey = [...ADMIN, 'two-factor', person.id];
  const twoFactor = useQuery<{ isEnabled: boolean }, InsightsError>({
    queryKey,
    queryFn: () => requestApi(`admin/users/${person.id}/2fa`),
  });
  const reset = useMutation<unknown, InsightsError>({
    mutationFn: () => requestApi(`admin/users/${person.id}/2fa`, { method: 'DELETE' }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey }),
        // An admin who picked themselves has a section of their own that says whether it is on.
        client.invalidateQueries({ queryKey: TWO_FACTOR }),
      ]),
  });

  return (
    <Loaded query={twoFactor} rows={1}>
      {({ isEnabled }) => (
        <>
          <p>
            Two-factor sign-in is {isEnabled ? 'on' : 'off'} for {person.username}.
          </p>
          {isEnabled && (
            <Confirm
              label="Reset two-factor"
              question="For someone who lost their phone. Their codes and backup codes stop working, and a password is enough until they set it up again."
              action="Reset"
              isBusy={reset.isPending}
              onConfirm={() => reset.mutate()}
            />
          )}
          <FormError error={reset.error} />
        </>
      )}
    </Loaded>
  );
}

function EditPerson({
  person,
  teamRole,
  team,
  me,
  onSaved,
  onDone,
  onClose,
}: {
  person: Person;
  teamRole?: TeamRole;
  team: Team | null;
  me: Me;
  /** Told of the account as soon as that much is saved, whatever becomes of the rest. */
  onSaved: (person: Person) => void;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const refresh = useRefresh();
  const { data: { isConfigured } = { isConfigured: false } } = useTwoFactorStatus();
  const isMe = person.id === me.id;
  const isOwner = teamRole === 'team-owner';
  // One that is already required can be taken back without the key. Nothing else can.
  const canRequire = isConfigured || person.twoFactorRequired;

  /**
   * Only what is different, one request for each kind. Should one of them fail, the lists are read
   * again, so the next try sends only what is left.
   */
  const save = useMutation<void, InsightsError, FormValues>({
    mutationFn: async values => {
      const username = values.username.trim();
      const changes = {
        ...(username.toLowerCase() !== person.username && { username }),
        ...(values.password && { password: values.password }),
        ...(values.role && values.role !== person.role && { role: values.role }),
      };

      if (Object.keys(changes).length) {
        await post(`users/${person.id}`, changes);
        onSaved({
          ...person,
          username: username.toLowerCase(),
          role: (values.role as UserRole) || person.role,
        });
      }

      if (values.teamRole !== undefined && values.teamRole !== (teamRole ?? '')) {
        const member = `teams/${team.id}/users/${person.id}`;

        if (!values.teamRole) {
          await requestApi(member, { method: 'DELETE' });
        } else if (teamRole) {
          await post(member, { role: values.teamRole });
        } else {
          await post(`teams/${team.id}/users`, { userId: person.id, role: values.teamRole });
        }
      }

      const isRequired = Boolean(values.isRequired);

      if (canRequire && isRequired !== person.twoFactorRequired) {
        await post(`admin/users/${person.id}/2fa`, { required: isRequired });
      }
    },
    onSettled: refresh,
  });
  const remove = useMutation<unknown, InsightsError>({
    mutationFn: () => requestApi(`users/${person.id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  return (
    <Dialog title={person.username} isForm onClose={onClose}>
      {close => {
        const finish = (message: string) => {
          onDone(message);
          close();
        };

        return (
          <div className={styles.dialog}>
            <Form
              onSubmit={values =>
                save.mutateAsync(values, { onSuccess: () => finish(`${values.username} saved`) })
              }
            >
              <Username defaultValue={person.username} />
              {isMe ? (
                <p className={styles.about}>
                  This is you. Your password has{' '}
                  <a href="#password" onClick={close}>
                    a form of its own
                  </a>
                  {isOwner ? '.' : ', and another admin can change your role or delete you.'}
                </p>
              ) : (
                <>
                  <PasswordToPassOn
                    label="New password"
                    note={`At least ${MIN_PASSWORD_LENGTH} characters, or empty to keep the one they have. A new one signs them out.`}
                    required={false}
                  />
                  <SelectField
                    label="Role"
                    name="role"
                    options={ROLES}
                    defaultValue={person.role}
                  />
                </>
              )}
              {team &&
                (isOwner ? (
                  <p className={styles.about}>
                    Owns {team.name}, which cannot be handed to anyone else.
                  </p>
                ) : (
                  <SelectField
                    label={`Role in ${team.name}`}
                    name="teamRole"
                    options={[['', 'Not in it'], ...TEAM_ROLES]}
                    defaultValue={teamRole ?? ''}
                    note="Everyone in it sees the apps. An admin does either way."
                  />
                ))}
              <Checkbox
                label="Require two-factor sign-in"
                name="isRequired"
                defaultChecked={person.twoFactorRequired}
                disabled={!canRequire}
                note={
                  canRequire
                    ? 'Asked for the next time they sign in.'
                    : 'Not available: this server has no key for it.'
                }
              />
              <FormError error={save.error} />
              <Actions>
                <Button type="submit" tone="primary" isBusy={save.isPending}>
                  Save
                </Button>
                <Button onClick={close}>Cancel</Button>
              </Actions>
            </Form>
            <hr />
            <PersonTwoFactor person={person} />
            {!isMe &&
              (isOwner ? (
                <p className={styles.about}>
                  Deleting the owner would delete the team with them, so that is not possible.
                </p>
              ) : (
                <Confirm
                  label="Delete"
                  question={`Delete ${person.username}? Their API keys stop working and the layouts they saved are gone. This cannot be undone.`}
                  action={`Delete ${person.username}`}
                  isBusy={remove.isPending}
                  onConfirm={() =>
                    remove.mutate(undefined, {
                      onSuccess: () => finish(`${person.username} deleted`),
                    })
                  }
                />
              ))}
            <FormError error={remove.error} />
          </div>
        );
      }}
    </Dialog>
  );
}

export function People({
  me,
  team,
  members,
}: {
  me: Me;
  team: Team | null;
  /** Everyone's role in the team, by their id. */
  members: Record<string, TeamRole>;
}) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<'add' | Person | null>(null);
  const [done, setDone] = useState<string>();
  const people = usePeople(search, page);
  const { data: { globalRequired } = { globalRequired: false } } = useTwoFactorStatus();
  const { count = 0 } = people.data ?? {};

  useEffect(() => {
    const next = text.trim();

    // Nothing else to look for, so whoever has already gone on to another page stays there.
    if (next === search) {
      return;
    }

    const timer = setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, 200);

    return () => clearTimeout(timer);
  }, [text, search]);

  // The last one on the last page was deleted.
  useEffect(() => {
    if (page > 1 && people.data && !people.isPlaceholderData && !people.data.data.length) {
      setPage(page - 1);
    }
  }, [page, people.data, people.isPlaceholderData]);

  /** By a rule for everyone, for the team, or for this person: the three the server goes by. */
  const isRequired = ({ id, twoFactorRequired }: Person) =>
    globalRequired || twoFactorRequired || Boolean(team?.twoFactorRequired && members[id]);

  /** A new name can take someone off the list, which then no longer says what they are now. */
  const keep = (saved: Person) =>
    setOpen(current => (current && current !== 'add' && current.id === saved.id ? saved : current));

  const pick = (next: typeof open) => {
    setDone(undefined);
    setOpen(next);
  };

  return (
    <>
      <div className={styles.tools}>
        <label className={styles.search}>
          <Icon name="search" />
          <span className="sr-only">Search people</span>
          <input
            type="search"
            placeholder="Search"
            value={text}
            onChange={event => setText(event.target.value)}
          />
        </label>
        <Button onClick={() => pick('add')}>Add someone</Button>
      </div>
      <FormDone>{done}</FormDone>
      <Loaded query={people} rows={4}>
        {({ data }) =>
          data.length ? (
            <table className={styles.people}>
              <thead>
                <tr>
                  <th scope="col">Username</th>
                  <th scope="col">Role</th>
                  {team && <th scope="col">Team</th>}
                  <th scope="col">Two-factor</th>
                </tr>
              </thead>
              <tbody>
                {data.map(person => (
                  <tr key={person.id}>
                    <th scope="row">
                      <button type="button" title="Edit" onClick={() => pick(person)}>
                        {person.username}
                      </button>
                      {person.id === me.id && ' (you)'}
                    </th>
                    <td>{ROLE_NAMES[person.role]}</td>
                    {team && <td>{TEAM_ROLE_NAMES[members[person.id]] ?? 'Not in it'}</td>}
                    <td>{isRequired(person) ? 'Required' : 'Optional'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Notice>Nobody has that name.</Notice>
          )
        }
      </Loaded>
      {count > PEOPLE_PER_PAGE && (
        <Pager
          page={page}
          hasMore={page * PEOPLE_PER_PAGE < count}
          onPage={setPage}
          note={`${formatExact((page - 1) * PEOPLE_PER_PAGE + 1)} to ${formatExact(
            Math.min(page * PEOPLE_PER_PAGE, count),
          )} of ${formatExact(count)}`}
        />
      )}
      {open === 'add' && <AddPerson team={team} onDone={setDone} onClose={() => setOpen(null)} />}
      {open && open !== 'add' && (
        <EditPerson
          me={me}
          // As it is now, not as it was when the row was picked: half a save may have gone through.
          person={people.data?.data.find(({ id }) => id === open.id) ?? open}
          team={team}
          teamRole={members[open.id]}
          onSaved={keep}
          onDone={setDone}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
