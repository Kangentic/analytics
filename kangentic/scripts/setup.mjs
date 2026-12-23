// Umami setup, run from a workstation over an SSH port forward before the tunnel exists (or
// against the public URL later). See kangentic/README.md, "First stand-up".
//
//   ssh -N -L 3310:<umami container ip>:3000 relay-prod        (the README shows how to find it)
//   UMAMI_URL=http://127.0.0.1:3310 \
//   UMAMI_ADMIN_PASSWORD=<new admin password> \
//   UMAMI_MCP_PASSWORD=<password for the mcp user> \
//   node kangentic/scripts/setup.mjs --mcp-key-out <file>
//
// Converges, never clobbers:
//   1. The stock admin/umami login gets UMAMI_ADMIN_PASSWORD. Later runs log in with it.
//   2. A team, "Kangentic", owns the three apps, so a view-only member can read them.
//   3. The three apps, each at the fixed id its client ships, with its pinned name and domain.
//   4. A view-only `mcp` user in the team, and one API key for it named "claude-mcp", written
//      to --mcp-key-out (mode 0600) the one time the server shows it. MCP (/mcp) takes API keys
//      only; a view-only key cannot create, change or delete anything.
// Prints the ids as JSON.
//
// Where to go and who to log in as, for a run that spells both out instead of exporting them:
//   --url <address>                the server, in place of UMAMI_URL (which defaults to
//                                  http://127.0.0.1:3310, the port forward to production)
//   --admin-password-file <file>   read the admin password from this file, in place of
//                                  UMAMI_ADMIN_PASSWORD; never printed
// Together they let a caller run this with no environment of its own and no secret on its command
// line. There is deliberately no default password file: this script writes, so the credential stays
// something the caller named.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { isEntrypoint } from '../tooling/lib/is-entrypoint.mjs';

// Every app id is shipped by its client, so a rebuild from scratch must recreate the app with the
// same id: the desktop app's constant, kangentic.com's src/utils/analytics.mjs, and
// kangentic-mobile's UMAMI_MOBILE_WEBSITE_ID.
export const DESKTOP_WEBSITE_ID = '7c1d6b0e-3f5a-4e2b-9a61-2d8c4f0b9e37';
export const WEBSITE_WEBSITE_ID = 'dd5df302-eeab-4900-a5c8-740900f9556c';
export const MOBILE_WEBSITE_ID = 'e19c12ef-3990-42d6-b835-98ea37a5fdec';
export const TEAM_NAME = 'Kangentic';
export const MCP_USERNAME = 'mcp';
export const MCP_KEY_NAME = 'claude-mcp';
// The team is already called Kangentic, so each app takes the plain name of what it is.
export const APPS = [
  { key: 'desktop', id: DESKTOP_WEBSITE_ID, name: 'Desktop', domain: 'desktop.kangentic.com' },
  { key: 'web', id: WEBSITE_WEBSITE_ID, name: 'Website', domain: 'kangentic.com' },
  { key: 'mobile', id: MOBILE_WEBSITE_ID, name: 'Mobile', domain: 'mobile.kangentic.com' },
];

const listOf = (body) => (Array.isArray(body) ? body : (body?.data ?? []));

export function createClient(baseUrl) {
  async function call(method, path, { token, body } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return { status: response.status, ok: response.ok, body: parsed };
  }
  async function must(method, path, options) {
    const result = await call(method, path, options);
    if (!result.ok) {
      throw new Error(`${method} ${path} answered ${result.status}: ${JSON.stringify(result.body)}`);
    }
    return result.body;
  }
  async function login(username, password) {
    const result = await call('POST', '/api/auth/login', { body: { username, password } });
    return result.ok ? result.body.token : null;
  }
  return { call, must, login };
}

async function findTeam(client, asAdmin) {
  return listOf(await client.must('GET', '/api/teams?pageSize=100', asAdmin))
    .find((candidate) => candidate.name === TEAM_NAME);
}

export async function setup({ baseUrl, adminPassword, mcpPassword, mcpKeyOut, log = console.log }) {
  if (!adminPassword || adminPassword.length < 12) throw new Error('UMAMI_ADMIN_PASSWORD must be at least 12 characters');
  const client = createClient(baseUrl);

  // 1. Admin password.
  let adminToken = await client.login('admin', adminPassword);
  if (!adminToken) {
    const stockToken = await client.login('admin', 'umami');
    if (!stockToken) throw new Error('admin login failed with both UMAMI_ADMIN_PASSWORD and the stock password');
    await client.must('POST', '/api/me/password', {
      token: stockToken,
      body: { currentPassword: 'umami', newPassword: adminPassword },
    });
    adminToken = await client.login('admin', adminPassword);
    if (!adminToken) throw new Error('admin login failed right after the password change');
    log('admin: stock password replaced');
  } else {
    log('admin: password already set');
  }
  const asAdmin = { token: adminToken };

  // 2. The team.
  let team = await findTeam(client, asAdmin);
  if (!team) {
    // Answers [team, the owner's membership].
    const created = await client.must('POST', '/api/teams', { ...asAdmin, body: { name: TEAM_NAME } });
    team = Array.isArray(created) ? created[0] : created;
    log(`team: created ${team.id}`);
  }
  const teamId = team.id;

  // 3. The apps, found by their pinned id only: a lookup by name would create a second app the
  // moment a name changed.
  const ownWebsites = listOf(await client.must('GET', '/api/websites?pageSize=200', asAdmin));
  const teamWebsites = listOf(await client.must('GET', `/api/teams/${teamId}/websites?pageSize=200`, asAdmin));
  const known = [...teamWebsites, ...ownWebsites];
  const websites = {};
  for (const app of APPS) {
    let website = known.find((candidate) => candidate.id === app.id);
    if (!website) {
      // Answers 200 with a null body for an id that does not exist.
      const byId = await client.call('GET', `/api/websites/${app.id}`, asAdmin);
      if (byId.ok && byId.body) website = byId.body;
    }
    if (!website) {
      website = await client.must('POST', '/api/websites', {
        ...asAdmin,
        body: { id: app.id, name: app.name, domain: app.domain, teamId },
      });
      log(`app ${app.key}: created ${website.id}`);
    } else {
      if (website.teamId !== teamId) {
        await client.must('POST', `/api/websites/${website.id}/transfer`, { ...asAdmin, body: { teamId } });
        log(`app ${app.key}: moved to the team`);
      }
      if (website.name !== app.name || website.domain !== app.domain) {
        await client.must('POST', `/api/websites/${website.id}`, {
          ...asAdmin,
          body: { name: app.name, domain: app.domain },
        });
        log(`app ${app.key}: renamed from ${website.name} (${website.domain}) to ${app.name} (${app.domain})`);
      }
    }
    if (website.id !== app.id) throw new Error(`app ${app.key} has id ${website.id}, expected ${app.id}`);
    websites[app.key] = website.id;
  }

  // 4. The MCP user and its key.
  if (mcpPassword) {
    if (mcpPassword.length < 12) throw new Error('UMAMI_MCP_PASSWORD must be at least 12 characters');
    const users = listOf(await client.must('GET', '/api/admin/users?pageSize=200', asAdmin));
    let mcpUser = users.find((candidate) => candidate.username === MCP_USERNAME);
    if (!mcpUser) {
      mcpUser = await client.must('POST', '/api/users', {
        ...asAdmin,
        body: { username: MCP_USERNAME, password: mcpPassword, role: 'view-only' },
      });
      log(`user ${MCP_USERNAME}: created (view-only)`);
    } else if (mcpUser.role !== 'view-only') {
      throw new Error(`user ${MCP_USERNAME} exists with role ${mcpUser.role}; expected view-only`);
    }
    const members = listOf(await client.must('GET', `/api/teams/${teamId}/users?pageSize=200`, asAdmin));
    if (!members.some((member) => member.userId === mcpUser.id)) {
      await client.must('POST', `/api/teams/${teamId}/users`, {
        ...asAdmin,
        body: { userId: mcpUser.id, role: 'team-view-only' },
      });
      log(`user ${MCP_USERNAME}: added to the team as view-only`);
    }
    const mcpToken = await client.login(MCP_USERNAME, mcpPassword);
    if (!mcpToken) throw new Error(`login as ${MCP_USERNAME} failed; is UMAMI_MCP_PASSWORD the one it was created with?`);
    const keys = listOf(await client.must('GET', '/api/me/api-keys', { token: mcpToken }));
    if (keys.some((key) => key.name === MCP_KEY_NAME)) {
      log(`api key ${MCP_KEY_NAME}: exists (a key is shown once; delete it to mint a new one)`);
    } else {
      if (!mcpKeyOut) throw new Error('--mcp-key-out <file> is required to mint the MCP key');
      const created = await client.must('POST', '/api/me/api-keys', { token: mcpToken, body: { name: MCP_KEY_NAME } });
      fs.writeFileSync(mcpKeyOut, `${created.key}\n`, { mode: 0o600 });
      log(`api key ${MCP_KEY_NAME}: created, written to ${mcpKeyOut}`);
    }
  }

  return { teamId, websites };
}

// The command line. An unknown or misspelled flag, or a flag where the key file belongs, stops the
// run before it reaches the server, rather than running as a plain run or writing the key to a file
// named after a flag.
export function parseCommandLine(args) {
  const { values } = parseArgs({
    args,
    strict: true,
    allowPositionals: false,
    options: {
      'mcp-key-out': { type: 'string' },
      url: { type: 'string' },
      'admin-password-file': { type: 'string' },
    },
  });
  return {
    mcpKeyOut: values['mcp-key-out'],
    url: values.url,
    adminPasswordFile: values['admin-password-file'],
  };
}

/**
 * The admin password, from --admin-password-file when given and UMAMI_ADMIN_PASSWORD otherwise.
 * There is no default file on purpose: this script writes to whatever server --url names, so the
 * credential it writes with stays something the caller spelled out.
 */
export function readAdminPassword({ adminPasswordFile, environmentPassword }) {
  if (adminPasswordFile === undefined) return environmentPassword;
  const password = fs.readFileSync(adminPasswordFile, 'utf8').trim();
  if (password === '') throw new Error(`${adminPasswordFile} holds no admin password`);
  return password;
}

if (isEntrypoint(import.meta.url)) {
  const commandLine = parseCommandLine(process.argv.slice(2));
  const baseUrl = commandLine.url ?? process.env.UMAMI_URL ?? 'http://127.0.0.1:3310';
  const adminPassword = readAdminPassword({
    adminPasswordFile: commandLine.adminPasswordFile,
    environmentPassword: process.env.UMAMI_ADMIN_PASSWORD,
  });
  const result = await setup({
    baseUrl,
    adminPassword,
    mcpPassword: process.env.UMAMI_MCP_PASSWORD,
    mcpKeyOut: commandLine.mcpKeyOut,
  });
  console.log(JSON.stringify(result, null, 2));
}
