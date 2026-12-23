// Runs the analytics stack from kangentic/compose.yml (the pinned images, a throwaway project) and
// checks the parts that would hurt to get wrong in production:
//   - setup.mjs: the three apps at their pinned ids and names in a team, the saved goals, the
//     team's four boards exactly as boardDefinitions() builds them, and a view-only MCP key that
//     reads the apps over /mcp and the boards and goals over REST; a second run changes nothing,
//     a plain run never overwrites a board or doubles a goal renamed in Umami, and
//     --update-boards restores both.
//   - a desktop-shaped /api/send lands with the install id as the session's distinct id only, and
//     the install stays one session when its address and User-Agent change.
//   - the 13-month id swap: every count per app-day unchanged, no install id left before the
//     cutoff, nothing after the cutoff touched, the dry run changes nothing, and a rerun is a no-op.
//   - deleting one install removes its rows and nobody else's.
//   - the read-only role reads events and cannot read credentials or write.
//   - the agents' login reads its views and nothing else: no id, no city, no property off the list, not
//     even through an error message, and no key that means anything in a second query. The MCP tool
//     run_sql answers from them with the view-only key.
//   - the dashboard's routes answer the view-only key under every filter, with numbers that hold on
//     a real Postgres.
//   - the identity guard stops both jobs when an unknown table carries a session id.
//   - a dump restores into a scratch database with the same row counts, and over a database that has
//     the agents' views once those are dropped, as restore.sh does.
//
//   node --test kangentic/test/
//
// Needs Docker. Linux (CI) works as is. On Docker Desktop, point ANALYTICS_TEST_DATA_DIR at a
// directory inside the Docker VM holding empty postgres/ and backups/ directories (Postgres
// cannot initdb on a Windows bind mount); kangentic/README.md, "Testing", shows how.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DASHBOARD_REQUESTS } from '../scripts/replay.mjs';
import {
  BOARD_LAYOUTS,
  DESKTOP_WEBSITE_ID,
  GOALS,
  MOBILE_WEBSITE_ID,
  WEBSITE_WEBSITE_ID,
  boardDefinitions,
  createClient,
  printBoards,
  setup,
} from '../scripts/setup.mjs';
import { IMAGE_REPOSITORY, expectedImage, pinnedImage } from '../tooling/umami-image.mjs';

const analyticsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectName = `analytics-test-${process.pid}`;
const port = process.env.ANALYTICS_TEST_PORT ?? '3311';
const baseUrl = `http://127.0.0.1:${port}`;
const workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'analytics-test-'));
const envFile = path.join(workDirectory, '.env');
const secretsDirectory = path.join(workDirectory, 'secrets');

let dataDirectory = process.env.ANALYTICS_TEST_DATA_DIR;
if (!dataDirectory) {
  dataDirectory = path.join(workDirectory, 'data');
  fs.mkdirSync(path.join(dataDirectory, 'postgres'), { recursive: true });
  fs.mkdirSync(path.join(dataDirectory, 'backups'), { recursive: true });
  fs.chmodSync(path.join(dataDirectory, 'backups'), 0o777);
}

const composeEnvironment = {
  ...process.env,
  ANALYTICS_TEST_PORT: port,
  ANALYTICS_SECRETS_DIR: secretsDirectory,
  ANALYTICS_LABELS_SHA: 'test',
};

function compose(args, { input, allowFailure = false } = {}) {
  const result = spawnSync('docker', [
    'compose', '-p', projectName, '--env-file', envFile,
    '-f', path.join(analyticsDirectory, 'compose.yml'),
    '-f', path.join(analyticsDirectory, 'test', 'compose.test.yml'),
    ...args,
  ], { encoding: 'utf8', input, env: composeEnvironment, maxBuffer: 64 * 1024 * 1024 });
  if (!allowFailure && result.status !== 0) {
    throw new Error(`docker compose ${args.join(' ')} exited ${result.status}\n${result.stdout}\n${result.stderr}`);
  }
  return result;
}

// psql in the jobs container, exactly as the box's scripts run it.
function jobs(args, options) {
  return compose(['--profile', 'jobs', 'run', '--rm', '-T', '--no-deps', 'jobs', ...args], options);
}
/** The same with more in its environment, which keeps a password out of the arguments of psql. */
function jobsWith(environment, args, options) {
  const variables = Object.entries(environment).flatMap(([name, value]) => ['-e', `${name}=${value}`]);
  return compose(['--profile', 'jobs', 'run', '--rm', '-T', '--no-deps', ...variables, 'jobs', ...args], options);
}
/**
 * Runs the box's own scripts, mounted in the jobs container. There is no Docker in there, so what
 * they pass to `docker compose run ... jobs` runs right where it is.
 */
function onTheBox(commands, { environment = {}, analyticsEnv = '' } = {}) {
  const variables = Object.entries({ ...environment, ANALYTICS_ENV_FILE: '/tmp/analytics.env', ANALYTICS_ENV: analyticsEnv })
    .flatMap(([name, value]) => ['-e', `${name}=${value}`]);
  return compose(['--profile', 'jobs', 'run', '--rm', '-T', '--no-deps', '-v', `${path.join(analyticsDirectory, 'scripts')}:/scripts:ro`, ...variables, 'jobs', 'bash', '-c', `
    set -euo pipefail
    printf '%s\\n' "$ANALYTICS_ENV" > "$ANALYTICS_ENV_FILE"
    docker() {
      while [ "$1" != jobs ]; do
        if [ "$1" = -e ]; then
          shift
          case "$1" in *=*) export "$1" ;; esac
        fi
        shift
      done
      shift
      "$@"
    }
    export -f docker
    ${commands}`]);
}
function sql(text) {
  return jobs(['psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', text]).stdout.trim();
}
function sqlFile(file, variables, { allowFailure = false } = {}) {
  const variableArgs = Object.entries(variables).flatMap(([name, value]) => ['-v', `${name}=${value}`]);
  return jobs(['psql', '-X', '-v', 'ON_ERROR_STOP=1', ...variableArgs, '-f', `/sql/${file}`], { allowFailure });
}

/** Calls one MCP tool with the view-only key setup.mjs wrote, as an agent does. */
async function callTool(name, toolArguments = {}) {
  const response = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${fs.readFileSync(mcpKeyFile, 'utf8').trim()}`,
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/call',
      'mcp-name': name,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name,
        arguments: toolArguments,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientInfo': { name: 'analytics-test', version: '1.0.0' },
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    }),
  });
  return { status: response.status, text: await response.text() };
}

async function waitForHealthy(service, timeoutMilliseconds) {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    const containerId = compose(['ps', '-q', service]).stdout.trim();
    if (containerId) {
      const health = spawnSync('docker', ['inspect', '-f', '{{.State.Health.Status}}', containerId], { encoding: 'utf8' }).stdout.trim();
      if (health === 'healthy') return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  compose(['logs', '--tail', '50', service], { allowFailure: true });
  throw new Error(`${service} did not become healthy`);
}

const umamiPostgresPassword = crypto.randomBytes(18).toString('hex');
const adminPassword = crypto.randomBytes(12).toString('hex');
const mcpPassword = crypto.randomBytes(12).toString('hex');
const readerPassword = crypto.randomBytes(12).toString('hex');
const agentPassword = crypto.randomBytes(12).toString('hex');
const mcpKeyFile = path.join(workDirectory, 'mcp-key');

// The dashboard and its tools are newer than the image an older pin names, as SESSION_FILL_REGION's
// test explains.
const runsThisSourcesImage = pinnedImage(fs.readFileSync(path.join(analyticsDirectory, 'compose.yml'), 'utf8')).startsWith(`${expectedImage()}@`);
const skipOnAnOlderImage = runsThisSourcesImage ? false : 'compose.yml does not pin the image built from this Umami source yet (kangentic/README.md, "Our image")';

before(async () => {
  fs.mkdirSync(secretsDirectory, { recursive: true });
  fs.writeFileSync(envFile, [
    `ANALYTICS_DB_PASSWORD=${umamiPostgresPassword}`,
    `UMAMI_APP_SECRET=${crypto.randomBytes(32).toString('hex')}`,
    `ANALYTICS_AGENT_PASSWORD=${agentPassword}`,
    `ANALYTICS_DATA_DIR=${dataDirectory}`,
    '',
  ].join('\n'));
  compose(['up', '-d', 'db', 'umami']);
  await waitForHealthy('db', 120_000);
  await waitForHealthy('umami', 240_000);
}, { timeout: 400_000 });

after(() => {
  compose(['--profile', 'jobs', 'down', '-v', '--remove-orphans'], { allowFailure: true });
  // Postgres owns its files as uid 70; remove them from inside a container.
  if (!process.env.ANALYTICS_TEST_DATA_DIR) {
    spawnSync('docker', ['run', '--rm', '-v', `${dataDirectory}:/data`, 'alpine:3', 'sh', '-c', 'rm -rf /data/postgres /data/backups'], { encoding: 'utf8' });
  }
  fs.rmSync(workDirectory, { recursive: true, force: true });
});

describe('setup.mjs', () => {
  let firstRun;
  const keyFile = mcpKeyFile;
  const storedParameters = (boardName) => JSON.parse(sql(`SELECT parameters FROM board WHERE name = '${boardName}'`));

  test('creates the apps at their pinned ids, the goals, the team\'s four boards and a view-only MCP key', async () => {
    const logLines = [];
    firstRun = await setup({ baseUrl, adminPassword, mcpPassword, mcpKeyOut: keyFile, log: (line) => logLines.push(line) });
    assert.deepEqual(firstRun.websites, { desktop: DESKTOP_WEBSITE_ID, web: WEBSITE_WEBSITE_ID, mobile: MOBILE_WEBSITE_ID });
    assert.equal(
      sql(`SELECT string_agg(name || '=' || domain, ',' ORDER BY name) FROM website WHERE team_id = '${firstRun.teamId}' AND deleted_at IS NULL`),
      'Desktop=desktop.kangentic.com,Mobile=mobile.kangentic.com,Website=kangentic.com',
    );
    assert.equal(sql("SELECT count(*) FROM report WHERE type = 'goal'"), String(GOALS.length));
    assert.deepEqual(Object.keys(firstRun.goals).sort(), GOALS.map((goal) => goal.name).sort());
    // Owned by the team, so its members and the mcp key read them; no user owns a board.
    assert.equal(sql(`SELECT string_agg(name, ',' ORDER BY name) FROM board WHERE team_id = '${firstRun.teamId}'`), 'Desktop,Mobile,Overview,Website');
    assert.equal(sql('SELECT count(*) FROM board WHERE user_id IS NOT NULL'), '0');
    for (const definition of boardDefinitions({ websites: firstRun.websites, goals: firstRun.goals, boards: firstRun.boards })) {
      assert.deepEqual(storedParameters(definition.name), definition.parameters, definition.name);
    }
    // The Overview is written after the boards its badges open, so it names their real ids.
    assert.deepEqual(storedParameters('Overview').entityBoards, {
      [DESKTOP_WEBSITE_ID]: firstRun.boards.Desktop,
      [WEBSITE_WEBSITE_ID]: firstRun.boards.Website,
      [MOBILE_WEBSITE_ID]: firstRun.boards.Mobile,
    });
    assert.equal(sql("SELECT role FROM \"user\" WHERE username = 'mcp'"), 'view-only');
    assert.equal(sql("SELECT count(*) FROM \"user\" WHERE username = 'admin' AND password LIKE '$2%'"), '1');
    assert.match(fs.readFileSync(keyFile, 'utf8'), /^umami_/);
  });

  test('a second run changes nothing', async () => {
    const logLines = [];
    const secondRun = await setup({ baseUrl, adminPassword, mcpPassword, mcpKeyOut: keyFile, log: (line) => logLines.push(line) });
    assert.deepEqual(secondRun, firstRun);
    assert.ok(logLines.every((line) => !/created|replaced|moved|added|renamed|updated/.test(line)), logLines.join('\n'));
    assert.equal(sql('SELECT count(*) FROM board'), '4');
    assert.equal(sql("SELECT count(*) FROM report WHERE type = 'goal'"), String(GOALS.length));
    assert.equal(sql('SELECT count(*) FROM api_key'), '1');
  });

  test('a plain run restores app names and leaves an edited board alone; --update-boards restores the board', async () => {
    const client = createClient(baseUrl);
    const asAdmin = { token: await client.login('admin', adminPassword) };
    await client.must('POST', `/api/websites/${WEBSITE_WEBSITE_ID}`, { ...asAdmin, body: { name: 'kangentic.com' } });
    await client.must('POST', `/api/boards/${firstRun.boards.Desktop}`, { ...asAdmin, body: { parameters: { rows: [] } } });

    const plainLines = [];
    const plainRun = await setup({ baseUrl, adminPassword, log: (line) => plainLines.push(line) });
    assert.deepEqual(plainRun, firstRun);
    assert.ok(plainLines.some((line) => line.startsWith('app web: renamed')), plainLines.join('\n'));
    assert.equal(sql("SELECT name FROM website WHERE domain = 'kangentic.com' AND deleted_at IS NULL"), 'Website');
    assert.deepEqual(storedParameters('Desktop'), { rows: [] }, 'a plain run never overwrites a board');

    const updateLines = [];
    const updateRun = await setup({ baseUrl, adminPassword, updateBoards: true, log: (line) => updateLines.push(line) });
    assert.deepEqual(updateRun, firstRun, 'the update keeps every board and goal id');
    assert.deepEqual(updateLines.filter((line) => /updated|created|renamed/.test(line)), ['board Desktop: updated to the layout']);
    const desktop = boardDefinitions({ websites: firstRun.websites, goals: firstRun.goals, boards: firstRun.boards }).find((board) => board.name === 'Desktop');
    assert.deepEqual(storedParameters('Desktop'), desktop.parameters);
    assert.equal(sql('SELECT count(*) FROM board'), '4');

    assert.deepEqual(await printBoards({ baseUrl, adminPassword }), BOARD_LAYOUTS);
  });

  test('a plain run leaves an Overview without badge targets alone; --update-boards adds them', async () => {
    // The Overview as a release before entityBoards wrote it: the same rows, and no badge targets.
    const client = createClient(baseUrl);
    const asAdmin = { token: await client.login('admin', adminPassword) };
    await client.must('POST', `/api/boards/${firstRun.boards.Overview}`, { ...asAdmin, body: { parameters: { rows: storedParameters('Overview').rows } } });
    assert.equal(storedParameters('Overview').entityBoards, undefined);

    const plainLines = [];
    const plainRun = await setup({ baseUrl, adminPassword, log: (line) => plainLines.push(line) });
    assert.deepEqual(plainRun, firstRun);
    assert.deepEqual(plainLines.filter((line) => /^board /.test(line) && !line.endsWith('matches the layout')), [
      'board Overview: differs from the layout, left as is (--update-boards rewrites it, --print-boards shows it)',
    ]);
    assert.equal(storedParameters('Overview').entityBoards, undefined, 'a plain run never overwrites a board');

    const updateLines = [];
    const updateRun = await setup({ baseUrl, adminPassword, updateBoards: true, log: (line) => updateLines.push(line) });
    assert.deepEqual(updateRun, firstRun, 'the update keeps every board id');
    assert.deepEqual(updateLines.filter((line) => /updated|created|renamed/.test(line)), ['board Overview: updated to the layout']);
    assert.deepEqual(storedParameters('Overview').entityBoards, {
      [DESKTOP_WEBSITE_ID]: firstRun.boards.Desktop,
      [WEBSITE_WEBSITE_ID]: firstRun.boards.Website,
      [MOBILE_WEBSITE_ID]: firstRun.boards.Mobile,
    });
  });

  test('a goal renamed or counting another event is found again, never doubled; --update-boards restores it', async () => {
    const renamedGoalId = firstRun.goals['Finished a task'];
    const redirectedGoalId = firstRun.goals['Hit an error'];
    const websiteBoardId = firstRun.boards.Website;
    // The drift is made in the database, so the goal endpoint --update-boards calls is not also
    // the one that set the test up.
    sql(`UPDATE report SET name = 'Tasks finished' WHERE report_id = '${renamedGoalId}'`);
    sql(`UPDATE report SET parameters = '{"type":"event","value":"app_crash"}' WHERE report_id = '${redirectedGoalId}'`);
    sql(`UPDATE board SET description = 'Edited in Umami' WHERE board_id = '${websiteBoardId}'`);
    const goalName = (goalId) => sql(`SELECT name FROM report WHERE report_id = '${goalId}'`);
    const goalEvent = (goalId) => sql(`SELECT parameters->>'value' FROM report WHERE report_id = '${goalId}'`);

    const plainLines = [];
    const plainRun = await setup({ baseUrl, adminPassword, log: (line) => plainLines.push(line) });
    assert.deepEqual(plainRun, firstRun, 'the renamed goal is adopted, not created again');
    assert.equal(sql("SELECT count(*) FROM report WHERE type = 'goal'"), String(GOALS.length));
    assert.deepEqual(plainLines.filter((line) => /^(goal|board) /.test(line) && !line.endsWith('matches the layout')), [
      'goal Finished a task: found as "Tasks finished", the one goal counting task_complete; left as named (--update-boards renames it back)',
      'goal Hit an error: counts {"type":"event","value":"app_crash"}, not event app_error; left as is (--update-boards rewrites it)',
      'board Website: differs from the layout, left as is (--update-boards rewrites it, --print-boards shows it)',
    ]);
    assert.equal(goalName(renamedGoalId), 'Tasks finished');
    assert.equal(goalEvent(redirectedGoalId), 'app_crash');

    const updateLines = [];
    const updateRun = await setup({ baseUrl, adminPassword, updateBoards: true, log: (line) => updateLines.push(line) });
    assert.deepEqual(updateRun, firstRun);
    assert.deepEqual(updateLines.filter((line) => /updated|created|renamed/.test(line)), [
      'goal Finished a task: renamed back from "Tasks finished"',
      'goal Hit an error: updated to event app_error',
      'board Website: updated to the layout',
    ]);
    assert.equal(goalName(renamedGoalId), 'Finished a task');
    assert.equal(goalEvent(redirectedGoalId), 'app_error');
    assert.equal(sql("SELECT count(*) FROM report WHERE type = 'goal'"), String(GOALS.length));
    const websiteLayout = BOARD_LAYOUTS.find((layout) => layout.name === 'Website');
    assert.equal(sql(`SELECT description FROM board WHERE board_id = '${websiteBoardId}'`), websiteLayout.description);
  });

  test('the MCP key lists the three apps and nothing else answers to it', async () => {
    const key = fs.readFileSync(keyFile, 'utf8').trim();
    const { status, text } = await callTool('list_websites');
    assert.equal(status, 200, text);
    assert.ok(text.includes(DESKTOP_WEBSITE_ID), text);
    assert.ok(text.includes(firstRun.websites.web) && text.includes(firstRun.websites.mobile), text);
    // The key cannot change anything: a view-only user cannot create an app.
    const createAttempt = await fetch(`${baseUrl}/api/websites`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ name: 'nope', domain: 'nope.example' }),
    });
    assert.notEqual(createAttempt.status, 200);
  });

  test('the MCP key reads the team\'s boards and the goals admin saved, and cannot change a board', async () => {
    const key = fs.readFileSync(keyFile, 'utf8').trim();
    const asKey = { headers: { authorization: `Bearer ${key}` } };
    const teamBoards = await fetch(`${baseUrl}/api/teams/${firstRun.teamId}/boards?pageSize=100`, asKey);
    const teamBoardsText = await teamBoards.text();
    assert.equal(teamBoards.status, 200, teamBoardsText);
    assert.deepEqual(JSON.parse(teamBoardsText).data.map((board) => board.name).sort(), ['Desktop', 'Mobile', 'Overview', 'Website']);
    const board = await fetch(`${baseUrl}/api/boards/${firstRun.boards.Desktop}`, asKey);
    assert.equal(board.status, 200, await board.text());
    // A Goal panel loads its saved goal as the viewer: one admin saved must resolve for a
    // view-only team member.
    const goalName = 'Started an agent session';
    const goal = await fetch(`${baseUrl}/api/websites/${DESKTOP_WEBSITE_ID}/goals/${firstRun.goals[goalName]}`, asKey);
    const goalText = await goal.text();
    assert.equal(goal.status, 200, goalText);
    assert.equal(JSON.parse(goalText).name, goalName);
    const editAttempt = await fetch(`${baseUrl}/api/boards/${firstRun.boards.Desktop}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ name: 'nope' }),
    });
    assert.notEqual(editAttempt.status, 200);
  });
});

describe('a desktop-shaped event', () => {
  const windowsUserAgent = (chromeVersion) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion}.0.0.0 Safari/537.36`;
  const desktopEvent = (installId) => ({
    website: DESKTOP_WEBSITE_ID,
    hostname: 'desktop.kangentic.com',
    url: '/0.71.0',
    title: '0.71.0',
    language: 'en-GB',
    id: installId,
  });
  // The client address and country ride Cloudflare's headers (CLIENT_IP_HEADER in compose.yml),
  // from documentation ranges.
  // A region rides cf-region-code, which Cloudflare sends only with the zone's "Add visitor location
  // headers" Managed Transform (kangentic/README.md, "Boards").
  const sendFrom = ({ address, country, userAgent, regionCode }) => (payload) => fetch(`${baseUrl}/api/send`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'user-agent': userAgent,
      'cf-connecting-ip': address,
      'cf-ipcountry': country,
      ...(regionCode ? { 'cf-region-code': regionCode } : {}),
    },
    body: JSON.stringify({ type: 'event', payload }),
  });
  const home = { address: '203.0.113.7', country: 'DE', userAgent: windowsUserAgent(142) };

  test('lands with the install id as the distinct id and nowhere in event data', async () => {
    const installId = 'f'.repeat(32);
    const send = sendFrom(home);
    const common = desktopEvent(installId);
    // The page view is dated 40 days back, so the two land in different UTC months: with the
    // fixed SALT_ROTATION they are still one session (one user), where Umami's default monthly
    // salt would make them two.
    const fortyDaysAgo = Math.floor(Date.now() / 1000) - 40 * 24 * 3600;
    for (const payload of [{ ...common, timestamp: fortyDaysAgo }, { ...common, name: 'app_launch', data: { osName: 'Windows', osVersion: '10.0.26100' } }]) {
      const response = await send(payload);
      assert.equal(response.status, 200, await response.text());
    }
    assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id = '${installId}' AND website_id = '${DESKTOP_WEBSITE_ID}' AND country = 'DE' AND os = 'Windows 10'`), '1');
    assert.equal(sql(`SELECT count(*) FROM website_event e JOIN session s USING (session_id) WHERE s.distinct_id = '${installId}'`), '2');
    assert.equal(sql(`SELECT count(DISTINCT date_trunc('month', created_at AT TIME ZONE 'UTC')) FROM website_event`), '2');
    assert.equal(sql(`SELECT count(DISTINCT session_id) FROM website_event`), '1');
    assert.equal(sql(`SELECT uuid_extract_version(session_id) FROM session WHERE distinct_id = '${installId}'`), '5');
    assert.equal(sql("SELECT string_agg(data_key || '=' || coalesce(string_value, ''), ',' ORDER BY data_key) FROM event_data"), 'osName=Windows,osVersion=10.0.26100');
    assert.equal(sql(`SELECT count(*) FROM event_data WHERE string_value = '${installId}'`), '0');
    assert.equal(sql(`SELECT count(*) FROM session_data`), '0');

    sqlFile('delete-install.sql', { install_id: installId, dry_run: 'false' });
    assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id = '${installId}'`), '0');
    assert.equal(sql('SELECT count(*) FROM website_event'), '0');
    assert.equal(sql('SELECT count(*) FROM event_data'), '0');
  });

  // SESSION_FROM_DISTINCT_ID is our patch, so the stock image ignores it. The "Umami image" check
  // keeps compose.yml on our image once it is pinned; until then (a branch whose image CI has not
  // built yet) this has nothing to test.
  const runsOurImage = pinnedImage(fs.readFileSync(path.join(analyticsDirectory, 'compose.yml'), 'utf8')).startsWith(`${IMAGE_REPOSITORY}:`);
  test('stays one session when the install moves to another address and takes an Electron upgrade', {
    skip: runsOurImage ? false : 'compose.yml still pins the stock image; our own is pinned once CI builds it (kangentic/README.md, "Our image")',
  }, async () => {
    const installId = 'e'.repeat(32);
    const moves = [
      home,
      { ...home, address: '198.51.100.23', country: 'GB' },
      { ...home, address: '192.0.2.44', userAgent: windowsUserAgent(143) },
    ];
    for (const [index, place] of moves.entries()) {
      const response = await sendFrom(place)({ ...desktopEvent(installId), name: 'app_launch', data: { launch: index } });
      assert.equal(response.status, 200, await response.text());
    }
    const ofInstall = `FROM website_event e JOIN session s USING (session_id) WHERE s.distinct_id = '${installId}'`;
    assert.equal(sql(`SELECT count(*) ${ofInstall}`), '3');
    assert.equal(sql(`SELECT count(DISTINCT e.session_id) ${ofInstall}`), '1', 'one install is one user');
    // The visit still hashes the address and User-Agent, so each place is its own visit (and its
    // own replay), whichever clock hour the three land in.
    assert.equal(sql(`SELECT count(DISTINCT e.visit_id) ${ofInstall}`), '3', 'each address and User-Agent is its own visit');
    // The cost of one session per install: it keeps what it was first seen with.
    assert.equal(sql(`SELECT country || ' ' || os FROM session WHERE distinct_id = '${installId}'`), 'DE Windows 10');
    assert.equal(sql(`SELECT uuid_extract_version(session_id) FROM session WHERE distinct_id = '${installId}'`), '5', 'the 13-month id swap finds it as a derived id');

    sqlFile('delete-install.sql', { install_id: installId, dry_run: 'false' });
    assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id = '${installId}'`), '0');
  });

  // SESSION_FILL_REGION is our patch on createSession, newer than the image an older pin names, so
  // this runs only on the image built from this checkout's Umami source. CI runs the jobs only once
  // compose.yml pins that image (kangentic/README.md, "Our image").
  const runsThisSourcesImage = pinnedImage(fs.readFileSync(path.join(analyticsDirectory, 'compose.yml'), 'utf8')).startsWith(`${expectedImage()}@`);
  test('takes its region from the first event that brings one from its own country, and keeps it', {
    skip: runsThisSourcesImage ? false : 'compose.yml does not pin the image built from this Umami source yet (kangentic/README.md, "Our image")',
  }, async () => {
    const installId = 'c'.repeat(32);
    const regionOf = (id) => sql(`SELECT coalesce(region, '<none>') FROM session WHERE distinct_id = '${id}'`);
    const launchFrom = async (place, id) => {
      const response = await sendFrom(place)({ ...desktopEvent(id), name: 'app_launch' });
      assert.equal(response.status, 200, await response.text());
    };

    // Seen first with no location headers but the country, as every install was before the zone
    // sent them.
    await launchFrom(home, installId);
    assert.equal(regionOf(installId), '<none>');
    await launchFrom({ ...home, regionCode: 'BE' }, installId);
    assert.equal(regionOf(installId), 'DE-BE', 'the first region from its own country fills the session');
    await launchFrom({ ...home, address: '198.51.100.23', regionCode: 'BY' }, installId);
    assert.equal(regionOf(installId), 'DE-BE', 'a region, once recorded, stays as first seen');
    // Only the region fills. City is out of every board's scope, and the rest stays as first seen.
    assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id = '${installId}' AND city IS NULL AND country = 'DE'`), '1');
    assert.equal(sql(`SELECT count(DISTINCT e.session_id) FROM website_event e JOIN session s USING (session_id) WHERE s.distinct_id = '${installId}'`), '1');

    // A region from another country never lands on a session: it would name a state the session's
    // own country does not have.
    const travellerId = '9'.repeat(32);
    await launchFrom(home, travellerId);
    await launchFrom({ ...home, address: '198.51.100.23', country: 'GB', regionCode: 'ENG' }, travellerId);
    assert.equal(regionOf(travellerId), '<none>');

    for (const id of [installId, travellerId]) {
      sqlFile('delete-install.sql', { install_id: id, dry_run: 'false' });
      assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id = '${id}'`), '0');
    }
  });
});

describe('the 13-month id swap', () => {
  const website = '11111111-1111-4111-8111-111111111111';
  const cutoff = '2025-01-01T00:00:00Z';
  const install = { a: 'a'.repeat(32), b: 'b'.repeat(32), d: 'd'.repeat(32) };
  // a, b, d carry install ids. c is a random (version 4) id with no install id: one the swap
  // itself minted, which ties nothing. f is a site visitor whose id Umami derived (version 5),
  // and with the fixed salt it spans the cutoff.
  const session = {
    a: 'aaaaaaaa-0000-4000-8000-000000000001',
    b: 'bbbbbbbb-0000-4000-8000-000000000002',
    c: 'cccccccc-0000-4000-8000-000000000003',
    d: 'dddddddd-0000-4000-8000-000000000004',
    f: 'ffffffff-0000-5000-8000-000000000006',
  };
  const visit = (letter, number) => `${letter.repeat(8)}-1111-4000-8000-00000000000${number}`;
  const event = (number) => `eeeeeeee-0000-4000-8000-${String(number).padStart(12, '0')}`;

  const countsByDay = `
    SELECT string_agg(line, ';' ORDER BY line) FROM (
      SELECT website_id || ' ' || date_trunc('day', created_at AT TIME ZONE 'UTC')::date || ' ' || count(*) || ' ' || count(DISTINCT session_id) || ' ' || count(DISTINCT visit_id) AS line
      FROM website_event GROUP BY website_id, date_trunc('day', created_at AT TIME ZONE 'UTC')
    ) AS days`;
  const fingerprint = () => sql(`
    SELECT md5(string_agg(row_text, '|' ORDER BY row_text)) FROM (
      SELECT 'e ' || event_id || session_id || visit_id || created_at AS row_text FROM website_event
      UNION ALL SELECT 's ' || session_id || coalesce(distinct_id, '-') || created_at FROM session
      UNION ALL SELECT 'd ' || session_data_id || session_id || coalesce(distinct_id, '-') FROM session_data
      UNION ALL SELECT 'l ' || session_id || distinct_id FROM session_link
      UNION ALL SELECT 'x ' || event_id || session_id || visit_id FROM error_event
    ) AS everything`);

  let countsBefore;
  let afterCutoffBefore;

  before(() => {
    const sessionRow = (id, distinctId, createdAt) =>
      `('${id}', '${website}', 'chrome', 'Windows 10', 'desktop', '', 'en-US', 'DE', '', '', '${createdAt}', ${distinctId ? `'${distinctId}'` : 'NULL'})`;
    const eventRow = (id, sessionId, visitId, createdAt, name) =>
      `('${id}', '${website}', '${sessionId}', '${visitId}', '${createdAt}', '/0.60.0', ${name ? 2 : 1}, ${name ? `'${name}'` : 'NULL'}, 'desktop.kangentic.com')`;
    sql(`
      INSERT INTO session (session_id, website_id, browser, os, device, screen, language, country, region, city, created_at, distinct_id) VALUES
        ${sessionRow(session.a, install.a, '2024-11-03T10:00:00Z')},
        ${sessionRow(session.b, install.b, '2024-12-10T09:00:00Z')},
        ${sessionRow(session.c, null, '2024-12-11T09:00:00Z')},
        ${sessionRow(session.d, install.d, '2025-03-01T09:00:00Z')},
        ${sessionRow(session.f, null, '2024-12-20T15:00:00Z')};
      INSERT INTO website_event (event_id, website_id, session_id, visit_id, created_at, url_path, event_type, event_name, hostname) VALUES
        ${eventRow(event(1), session.a, visit('a', 1), '2024-11-03T10:00:00Z')},
        ${eventRow(event(2), session.a, visit('a', 1), '2024-11-03T10:05:00Z', 'app_launch')},
        ${eventRow(event(3), session.a, visit('a', 2), '2024-11-04T11:00:00Z')},
        ${eventRow(event(4), session.a, visit('a', 3), '2025-02-01T08:00:00Z')},
        ${eventRow(event(5), session.a, visit('a', 3), '2025-02-01T08:10:00Z', 'task_created')},
        ${eventRow(event(6), session.b, visit('b', 1), '2024-12-10T09:00:00Z')},
        ${eventRow(event(7), session.b, visit('b', 1), '2024-12-10T09:30:00Z', 'app_launch')},
        ${eventRow(event(8), session.c, visit('c', 1), '2024-12-11T09:00:00Z')},
        ${eventRow(event(9), session.d, visit('d', 1), '2025-03-01T09:00:00Z')},
        ${eventRow(event(10), session.f, visit('f', 1), '2024-12-20T15:00:00Z')},
        ${eventRow(event(11), session.f, visit('f', 2), '2025-02-10T15:00:00Z')};
      INSERT INTO event_data (event_data_id, website_id, website_event_id, data_key, string_value, data_type, created_at) VALUES
        (gen_random_uuid(), '${website}', '${event(2)}', 'osName', 'Windows', 1, '2024-11-03T10:05:00Z'),
        (gen_random_uuid(), '${website}', '${event(5)}', 'kind', 'manual', 1, '2025-02-01T08:10:00Z');
      INSERT INTO session_data (session_data_id, website_id, session_id, data_key, string_value, data_type, created_at, distinct_id) VALUES
        (gen_random_uuid(), '${website}', '${session.a}', 'plan', 'old', 1, '2024-11-03T10:00:00Z', '${install.a}'),
        (gen_random_uuid(), '${website}', '${session.a}', 'seat', 'new', 1, '2025-02-01T08:00:00Z', '${install.a}');
      INSERT INTO session_link (website_id, session_id, distinct_id, created_at) VALUES
        ('${website}', '${session.a}', '${install.a}', '2024-11-03T10:00:00Z'),
        ('${website}', '${session.b}', '${install.b}', '2024-12-10T09:00:00Z');
      INSERT INTO error_event (website_id, event_id, issue_id, session_id, visit_id, created_at, name, message, stack, frames, tags, handled, url_path, release, environment, browser, os, device) VALUES
        ('${website}', gen_random_uuid(), gen_random_uuid(), '${session.b}', '${visit('b', 1)}', '2024-12-10T09:31:00Z', 'Error', 'boom', '', '[]', '{}', true, '/0.60.0', '0.60.0', 'production', 'chrome', 'Windows 10', 'desktop');
    `);
    countsBefore = sql(`${countsByDay}`);
    afterCutoffBefore = sql(`SELECT string_agg(concat_ws(':', event_id, session_id, visit_id), ',' ORDER BY event_id) FROM website_event WHERE created_at >= '${cutoff}'`);
  });

  test('a dry run changes nothing', () => {
    const before = fingerprint();
    const output = sqlFile('rekey-aged-installs.sql', { dry_run: 'true', cutoff }).stdout;
    assert.match(output, /dry run: rolling back/);
    assert.equal(fingerprint(), before);
  });

  test('moves every linkable event before the cutoff to a fresh id and keeps every count', () => {
    sqlFile('rekey-aged-installs.sql', { dry_run: 'false', cutoff });
    assert.equal(sql(countsByDay), countsBefore);
    assert.equal(sql(`SELECT count(*) FROM website_event e JOIN session s USING (session_id) WHERE e.created_at < '${cutoff}' AND s.distinct_id IS NOT NULL`), '0');
    assert.equal(sql(`SELECT count(*) FROM website_event WHERE created_at < '${cutoff}' AND session_id IN ('${session.a}', '${session.b}', '${session.f}')`), '0');
    assert.equal(sql(`SELECT count(*) FROM website_event WHERE created_at < '${cutoff}' AND visit_id IN ('${visit('a', 1)}', '${visit('a', 2)}', '${visit('b', 1)}', '${visit('f', 1)}')`), '0');
    assert.equal(sql(`SELECT count(*) FROM website_event WHERE created_at < '${cutoff}' AND uuid_extract_version(session_id) = 5`), '0');
    // Three old sessions became three new ones, never merged into one.
    assert.equal(sql(`SELECT count(DISTINCT session_id) FROM website_event WHERE created_at < '${cutoff}' AND session_id <> '${session.c}'`), '3');
    // The random session and everything after the cutoff are untouched.
    assert.equal(sql(`SELECT count(*) FROM website_event WHERE session_id = '${session.c}'`), '1');
    assert.equal(sql(`SELECT string_agg(concat_ws(':', event_id, session_id, visit_id), ',' ORDER BY event_id) FROM website_event WHERE created_at >= '${cutoff}'`), afterCutoffBefore);
    // B lived wholly before the cutoff: its session row (the install id) is gone. A and F
    // straddled it: their rows stay, now dated by their first remaining event.
    assert.equal(sql(`SELECT count(*) FROM session WHERE session_id = '${session.b}'`), '0');
    assert.equal(sql(`SELECT created_at AT TIME ZONE 'UTC' FROM session WHERE session_id = '${session.a}'`), '2025-02-01 08:00:00');
    assert.equal(sql(`SELECT created_at AT TIME ZONE 'UTC' FROM session WHERE session_id = '${session.f}'`), '2025-02-10 15:00:00');
    assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id IS NULL AND uuid_extract_version(session_id) = 4 AND session_id <> '${session.c}'`), '3');
    // Identify data follows its events without the id. B's link went with its session; A's
    // stays, and now ties A only to its rows after the cutoff.
    assert.equal(sql(`SELECT count(*) FROM session_data WHERE created_at < '${cutoff}' AND (distinct_id IS NOT NULL OR session_id = '${session.a}')`), '0');
    assert.equal(sql(`SELECT count(*) FROM session_data WHERE created_at >= '${cutoff}' AND distinct_id = '${install.a}' AND session_id = '${session.a}'`), '1');
    assert.equal(sql(`SELECT count(*) FROM session_link WHERE distinct_id = '${install.b}'`), '0');
    assert.equal(sql(`SELECT string_agg(session_id::text, ',') FROM session_link`), session.a);
    assert.equal(sql(`SELECT count(*) FROM session_link l JOIN website_event e USING (session_id) WHERE e.created_at < '${cutoff}'`), '0');
    // Event data stays on its event; the error moved with its visit.
    assert.equal(sql(`SELECT count(*) FROM event_data d JOIN website_event e ON e.event_id = d.website_event_id`), '2');
    assert.equal(sql(`SELECT count(*) FROM error_event x JOIN website_event e ON e.visit_id = x.visit_id AND e.session_id = x.session_id`), '2');
  });

  test('a second run moves nothing', () => {
    const before = fingerprint();
    const output = sqlFile('rekey-aged-installs.sql', { dry_run: 'false', cutoff }).stdout;
    assert.match(output, /\n\s*0 \|\s*0 \|\s*0 \|\s*0\s*\n/);
    assert.equal(fingerprint(), before);
  });

  test('deleting an install removes its remaining rows and no one else\'s', () => {
    const others = sql(`SELECT count(*) FROM website_event WHERE session_id <> '${session.a}'`);
    const dryRun = sqlFile('delete-install.sql', { install_id: install.a, dry_run: 'true' }).stdout;
    assert.match(dryRun, /website_event\s*\|\s*2/);
    assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id = '${install.a}'`), '1');

    sqlFile('delete-install.sql', { install_id: install.a, dry_run: 'false' });
    assert.equal(sql(`SELECT count(*) FROM session WHERE session_id = '${session.a}'`), '0');
    assert.equal(sql(`SELECT count(*) FROM website_event WHERE session_id = '${session.a}'`), '0');
    assert.equal(sql(`SELECT count(*) FROM session_data WHERE distinct_id = '${install.a}'`), '0');
    assert.equal(sql(`SELECT count(*) FROM session_link WHERE distinct_id = '${install.a}'`), '0');
    assert.equal(sql(`SELECT count(*) FROM event_data WHERE data_key = 'kind'`), '0');
    assert.equal(sql(`SELECT count(*) FROM website_event`), others);
    assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id = '${install.d}'`), '1');
  });

  test('the identity guard stops both jobs when an unknown table carries a session id', () => {
    sql('CREATE TABLE new_thing (session_id uuid)');
    try {
      const rekey = sqlFile('rekey-aged-installs.sql', { dry_run: 'true', cutoff }, { allowFailure: true });
      assert.notEqual(rekey.status, 0);
      assert.match(rekey.stderr, /identity guard: new_thing\.session_id/);
      const remove = sqlFile('delete-install.sql', { install_id: install.d, dry_run: 'false' }, { allowFailure: true });
      assert.notEqual(remove.status, 0);
      assert.equal(sql(`SELECT count(*) FROM session WHERE distinct_id = '${install.d}'`), '1');
    } finally {
      sql('DROP TABLE new_thing');
    }
  });
});

describe('the version prefix strip', () => {
  // Two apps, so the scope can be checked: only the Desktop app's titles may change.
  const desktop = '22222222-2222-4222-8222-222222222222';
  const mobile = '33333333-3333-4333-8333-333333333333';
  const session = { desktop: '44444444-0000-4000-8000-000000000001', mobile: '44444444-0000-4000-8000-000000000002' };
  const event = (number) => `dddddddd-0000-4000-8000-${String(number).padStart(12, '0')}`;
  const titles = (websiteId) =>
    sql(`SELECT string_agg(page_title, ',' ORDER BY page_title) FROM website_event WHERE website_id = '${websiteId}'`);
  const strip = (dryRun) => sqlFile('strip-version-prefix.sql', { website_id: desktop, dry_run: dryRun });
  // psql prints the count as a one-column table; the only all-digit line in it is the value.
  const stripped = (output) => Number(output.split('\n').map((line) => line.trim()).find((line) => /^[0-9]+$/.test(line)));

  before(() => {
    const sessionRow = (id, websiteId) =>
      `('${id}', '${websiteId}', 'chrome', 'Windows 10', 'desktop', '', 'en-GB', 'DE', '', '', '2026-12-07T10:00:00Z')`;
    const eventRow = (id, websiteId, sessionId, urlPath, pageTitle) =>
      `('${id}', '${websiteId}', '${sessionId}', '${sessionId}', '2026-12-07T10:00:00Z', '${urlPath}', 1, '${pageTitle}', 'desktop.kangentic.com')`;
    sql(`
      INSERT INTO session (session_id, website_id, browser, os, device, screen, language, country, region, city, created_at) VALUES
        ${sessionRow(session.desktop, desktop)},
        ${sessionRow(session.mobile, mobile)};
      INSERT INTO website_event (event_id, website_id, session_id, visit_id, created_at, url_path, event_type, page_title, hostname) VALUES
        ${eventRow(event(1), desktop, session.desktop, '/0.70.0', 'Kangentic 0.70.0')},
        ${eventRow(event(2), desktop, session.desktop, '/0.65.0', 'Kangentic 0.65.0')},
        ${eventRow(event(3), desktop, session.desktop, '/0.71.0', '0.71.0')},
        ${eventRow(event(4), mobile, session.mobile, '/home', 'Kangentic 0.70.0')};
    `);
  });

  test('a dry run changes nothing', () => {
    const before = titles(desktop);
    const output = strip('true').stdout;
    assert.match(output, /dry run: rolling back/);
    assert.equal(stripped(output), 2);
    assert.equal(titles(desktop), before);
  });

  test('strips the prefix on the Desktop app only, and leaves a bare title and the path alone', () => {
    assert.equal(stripped(strip('false').stdout), 2);
    assert.equal(titles(desktop), '0.65.0,0.70.0,0.71.0');
    assert.equal(titles(mobile), 'Kangentic 0.70.0', 'another app keeps its title');
    assert.equal(
      sql(`SELECT string_agg(url_path, ',' ORDER BY url_path) FROM website_event WHERE website_id = '${desktop}'`),
      '/0.65.0,/0.70.0,/0.71.0',
      'url_path is what the panel could read instead, and is never written',
    );
  });

  test('a second run changes nothing, so the nightly backup can call it forever', () => {
    assert.equal(stripped(strip('false').stdout), 0);
    assert.equal(titles(desktop), '0.65.0,0.70.0,0.71.0');
  });

  // The steady state, and the case that broke on production. Installs still on an older release
  // keep sending the old shape between nightly runs, so a run must treat a newly arrived prefixed
  // row as ordinary work. The first production dry run (2026-12-07) aborted instead, because the
  // job verified the whole app rather than the rows it had rewritten, and READ COMMITTED showed
  // it an event that landed mid-transaction.
  test('an old-shape row that arrives after a run is ordinary work for the next one', () => {
    sql(`INSERT INTO website_event (event_id, website_id, session_id, visit_id, created_at, url_path, event_type, page_title, hostname) VALUES
      ('${event(5)}', '${desktop}', '${session.desktop}', '${session.desktop}', '2026-12-07T11:00:00Z', '/0.70.0', 1, 'Kangentic 0.70.0', 'desktop.kangentic.com')`);
    assert.equal(stripped(strip('false').stdout), 1);
    assert.equal(titles(desktop), '0.65.0,0.70.0,0.70.0,0.71.0');
  });

  test('the nightly backup runs it as its last step', () => {
    const backup = fs.readFileSync(path.join(analyticsDirectory, 'scripts', 'backup.sh'), 'utf8');
    assert.match(backup, /^"\$script_dir\/strip-version-prefix\.sh"$/m);
  });
});

describe('the stored city clear-out', () => {
  const website = '55555555-5555-4555-8555-555555555555';
  const clear = (...flags) => onTheBox(`bash /scripts/clear-city.sh ${flags.join(' ')}`).stdout;
  // psql prints the count as a one-column table; the only all-digit line in it is the value.
  const counted = (output) => Number(output.split('\n').map((line) => line.trim()).find((line) => /^[0-9]+$/.test(line)));
  const storedCities = () => Number(sql("SELECT count(*) FROM session WHERE city <> ''"));
  const places = () =>
    sql(`SELECT string_agg(concat_ws('/', country, region, coalesce(city, 'none')), ',' ORDER BY session_id) FROM session WHERE website_id = '${website}'`);

  before(() => {
    const row = (number, region, city) =>
      `('66666666-0000-4000-8000-00000000000${number}', '${website}', 'Windows 10', 'ZZ', '${region}', ${city}, '2026-12-07T10:00:00Z')`;
    sql(`INSERT INTO session (session_id, website_id, os, country, region, city, created_at) VALUES
      ${row(1, 'ZZ-AA', "'Testville'")}, ${row(2, 'ZZ-BB', "'Sampletown'")}, ${row(3, 'ZZ-CC', 'NULL')}`);
  });

  test('a dry run counts them and changes nothing', () => {
    const stored = storedCities();
    const output = clear('--dry-run');
    assert.match(output, /dry run: nothing changed/);
    assert.ok(stored >= 2);
    assert.equal(counted(output), stored);
    assert.equal(storedCities(), stored);
    assert.equal(places(), 'ZZ/ZZ-AA/Testville,ZZ/ZZ-BB/Sampletown,ZZ/ZZ-CC/none');
  });

  test('clears every one, and leaves the country and region', () => {
    const stored = storedCities();
    assert.equal(counted(clear()), stored);
    assert.equal(storedCities(), 0);
    assert.equal(places(), 'ZZ/ZZ-AA/none,ZZ/ZZ-BB/none,ZZ/ZZ-CC/none');
  });

  test('a second run finds nothing', () => {
    assert.equal(counted(clear()), 0);
  });

  // It cannot be undone, so only a person runs it.
  test('no timer, deploy or other script runs it', () => {
    for (const directory of ['scripts', 'deploy', 'systemd']) {
      for (const name of fs.readdirSync(path.join(analyticsDirectory, directory))) {
        if (name === 'clear-city.sh') continue;
        assert.doesNotMatch(fs.readFileSync(path.join(analyticsDirectory, directory, name), 'utf8'), /clear-city/, name);
      }
    }
  });
});

describe('the read-only role', () => {
  before(() => {
    compose(['--profile', 'jobs', 'run', '--rm', '-T', '--no-deps', '-e', `ANALYTICS_READER_PASSWORD=${readerPassword}`, 'jobs',
      'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '/sql/reader-role.sql']);
  });
  const asReader = (text) => compose(['--profile', 'jobs', 'run', '--rm', '-T', '--no-deps',
    '-e', 'PGUSER=umami_reader', '-e', `PGPASSWORD=${readerPassword}`, 'jobs',
    'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', text], { allowFailure: true });

  test('reads events', () => {
    const result = asReader('SELECT count(*) >= 0 FROM website_event');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 't');
  });
  test('cannot read credentials', () => {
    for (const table of ['"user"', 'api_key']) {
      const result = asReader(`SELECT count(*) FROM ${table}`);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /permission denied/);
    }
  });
  test('cannot write', () => {
    const result = asReader(`DELETE FROM website_event`);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /read-only transaction|permission denied/);
  });
  test('applying it again is a no-op', () => {
    compose(['--profile', 'jobs', 'run', '--rm', '-T', '--no-deps', '-e', `ANALYTICS_READER_PASSWORD=${readerPassword}`, 'jobs',
      'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '/sql/reader-role.sql']);
    assert.equal(asReader('SELECT 1').stdout.trim(), '1');
  });
});

describe('the dashboard over HTTP', { skip: skipOnAnOlderImage }, () => {
  // Made-up people, by number. The mobile app and the website have no other rows in this database.
  const websites = { website: WEBSITE_WEBSITE_ID, desktop: DESKTOP_WEBSITE_ID, mobile: MOBILE_WEBSITE_ID };
  const idOf = (kind, number) => `5e55000${kind}-0000-4000-8000-${String(number).padStart(12, '0')}`;
  const quoted = (value) => (value === null ? 'NULL' : `'${value}'`);
  const rows = { session: [], website_event: [], event_data: [] };
  const person = (app, number, at, system) =>
    rows.session.push(`('${idOf(0, number)}', '${websites[app]}', '${system}', 'mobile', 'chrome', 'DE', 'DE-BE', ${app === 'website' ? 'NULL' : `'${String(number).padStart(32, 'f')}'`}, ${at})`);
  const event = (app, number, at, urlPath, { version = null, name = null, referrer = null, said = {} } = {}) => {
    const id = idOf(2, rows.website_event.length);
    rows.website_event.push(`('${id}', '${websites[app]}', '${idOf(0, number)}', '${idOf(1, number)}', ${at}, '${urlPath}', ${name ? 2 : 1}, ${[name, version, referrer].map(quoted).join(', ')}, 'kangentic.com')`);
    for (const [key, value] of Object.entries(said)) {
      const [string, number] = typeof value === 'number' ? ['NULL', value] : [quoted(value), 'NULL'];
      rows.event_data.push(`(gen_random_uuid(), '${websites[app]}', '${id}', '${key}', ${string}, ${number}, 1, ${at})`);
    }
  };
  const march = (time) => `'2026-03-${time}Z'::timestamptz`;
  const weeksAgo = (weeks) => `now() - interval '${weeks} weeks'`;
  const between = (from, to) => ({ startAt: Date.parse(`2026-03-${from}T00:00Z`), endAt: Date.parse(`2026-03-${to}T00:00Z`) - 1, timezone: 'UTC' });
  const week = between(10, 17);

  const get = async (route, query = {}) => {
    const response = await fetch(`${baseUrl}/api/insights/${route}?${new URLSearchParams(query)}`, {
      headers: { authorization: `Bearer ${fs.readFileSync(mcpKeyFile, 'utf8').trim()}` },
    });
    const text = await response.text();
    assert.equal(response.status, 200, `${route} ${JSON.stringify(query)} answered ${response.status}: ${text}`);
    return JSON.parse(text);
  };
  const metricsOf = async (app, query) =>
    Object.fromEntries((await get(`${app}/summary`, query)).metrics.map((metric) => [metric.id, metric]));

  before(() => {
    // On record since January, so that March knows who is new.
    person('mobile', 1, "'2026-01-05T10:00Z'", 'iOS');
    event('mobile', 1, "'2026-01-05T10:00Z'", '/home', { version: '8.0.0' });
    // First seen the week before on 9.0.0, then on 9.1.0: one sitting of 40 minutes on two screens.
    person('mobile', 2, march('05T09:00'), 'iOS');
    event('mobile', 2, march('05T09:00'), '/home', { version: '9.0.0', name: 'app_launch', said: { osVersion: '17.2', paired: 'desktop' } });
    event('mobile', 2, march('05T09:01'), '/home', { version: '9.0.0' });
    event('mobile', 2, march('12T10:00'), '/board', { version: '9.1.0' });
    event('mobile', 2, march('12T10:20'), '/settings', { version: '9.1.0' });
    event('mobile', 2, march('12T10:40'), '/board', { version: '9.1.0' });
    // Here for 20 weeks and lately on 9.2.0, and a first install of 9.2.0 five weeks ago.
    person('mobile', 3, weeksAgo(20), 'iOS');
    event('mobile', 3, weeksAgo(20), '/home', { version: '8.0.0' });
    event('mobile', 3, weeksAgo(2), '/home', { version: '9.2.0' });
    person('mobile', 4, weeksAgo(5), 'iOS');
    event('mobile', 4, weeksAgo(5), '/home', { version: '9.2.0' });
    // At 11 o'clock one of three sends a page view, and the other two start an agent.
    for (const number of [10, 11, 12]) person('desktop', number, march('12T09:00'), 'Mac OS');
    event('desktop', 10, march('12T10:29'), '/0.71.0', { name: 'app_launch', said: { osName: 'macOS', osVersion: '15.1', arch: 'arm64', lastRunUptimeSeconds: 1800 } });
    // A first launch, with no run before it to report.
    event('desktop', 11, march('12T10:39'), '/0.71.0', { name: 'app_launch' });
    event('desktop', 10, march('12T10:30'), '/0.71.0');
    event('desktop', 11, march('12T10:40'), '/0.71.0');
    event('desktop', 12, march('12T11:05'), '/0.71.0');
    // A duration that is no number, as anyone could send.
    event('desktop', 10, march('12T11:10'), '/0.71.0', { name: 'session_spawn', said: { agent: 'claude', durationSeconds: 'abc' } });
    event('desktop', 11, march('12T11:20'), '/0.71.0', { name: 'session_spawn', said: { agent: 'codex' } });
    // From a search to the home page, then the docs, in one visit.
    person('website', 20, march('12T10:00'), 'Windows 10');
    event('website', 20, march('12T10:00'), '/', { referrer: 'google.com' });
    event('website', 20, march('12T10:02'), '/docs');
    sql(`
      INSERT INTO session (session_id, website_id, os, device, browser, country, region, distinct_id, created_at) VALUES ${rows.session.join(', ')};
      INSERT INTO website_event (event_id, website_id, session_id, visit_id, created_at, url_path, event_type, event_name, tag, referrer_domain, hostname) VALUES ${rows.website_event.join(', ')};
      INSERT INTO event_data (event_data_id, website_id, website_event_id, data_key, string_value, number_value, data_type, created_at) VALUES ${rows.event_data.join(', ')};`);
  });
  after(() => {
    sql(`
      DELETE FROM event_data WHERE website_event_id::text LIKE '5e550002-%';
      DELETE FROM website_event WHERE event_id::text LIKE '5e550002-%';
      DELETE FROM session WHERE session_id::text LIKE '5e550000-%';`);
  });

  test('every view answers, plain and under each of its filters', { timeout: 120_000 }, async () => {
    const queryOf = { live: {}, layout: {}, growth: { timezone: 'UTC' } };
    for (const [app, routes] of Object.entries(DASHBOARD_REQUESTS)) {
      const answers = await Promise.all(routes.map((route) => get(`${app}/${route}`, queryOf[route] ?? week)));
      const breakdowns = answers.flatMap((answer) => answer.breakdowns ?? []);
      assert.ok(breakdowns.length > 10, app);
      for (const { id, rows: [first] } of breakdowns) {
        const filter = { [id]: first?.value ?? 'x' };
        await Promise.all([
          ...routes.filter((route) => !['live', 'layout'].includes(route)).map((route) => get(`${app}/${route}`, { ...(queryOf[route] ?? week), ...filter })),
          get(`${app}/breakdown`, { ...week, dimension: id }),
        ]);
      }
    }
  });

  test('a session opened says what its row in the list said', async () => {
    for (const app of ['desktop', 'mobile']) {
      const { sessions } = await get(`${app}/sessions`, week);
      assert.ok(sessions.length > 0, app);
      for (const listed of sessions) assert.deepEqual((await get(`${app}/sessions/${listed.id}`)).session, listed);
    }
  });

  test('upgrading makes nobody new', async () => {
    const upgraded = await metricsOf('mobile', { ...week, version: '9.1.0' });
    assert.deepEqual([upgraded.users.previous, upgraded.newUsers.previous], [0, 0]);
    const everyone = await metricsOf('mobile', week);
    assert.deepEqual([everyone.users.previous, everyone.newUsers.previous], [1, 1]);

    const { weekly } = await get('mobile/growth', { timezone: 'UTC', version: '9.2.0' });
    const weekBefore = (weeks) => { const { active, new: fresh } = weekly.at(-1 - weeks); return [active, fresh]; };
    assert.deepEqual([weekBefore(2), weekBefore(4), weekBefore(5)], [[1, 0], [0, 0], [1, 1]]);
  });

  test('a filter keeps a session whole', async () => {
    for (const filter of [{}, { screen: '/board' }, { screen: '/settings' }]) {
      const { sessions, sessionLength } = await metricsOf('mobile', { ...week, ...filter });
      assert.deepEqual([sessions.value, sessionLength.value], [1, 2400], JSON.stringify(filter));
    }
  });

  test('every launch is one session, whatever it says and wherever a period begins', async () => {
    const day = between(12, 13);
    const sessionsUnder = async (query) => {
      const { sessions, sessionLength } = await metricsOf('desktop', query);
      return [sessions.value, sessionLength.value];
    };
    assert.deepEqual(await sessionsUnder(day), [2, 1800]);
    assert.deepEqual(await sessionsUnder({ ...day, agent: 'claude' }), [1, 1800]);
    // The period before ends in the instant of the first launch, where this one begins.
    const startAt = Date.parse('2026-03-12T10:29Z');
    assert.deepEqual(await sessionsUnder({ startAt, endAt: startAt + 24 * 60 * 60 * 1000, timezone: 'UTC' }), [2, 1800]);
  });

  test('a visit keeps how it began under a filter on a later page', async () => {
    const { breakdowns } = await get('website/summary', { ...week, page: '/docs' });
    const firstOf = (id) => breakdowns.find((breakdown) => breakdown.id === id).rows[0]?.value;
    assert.deepEqual([firstOf('channel'), firstOf('entry')], ['organicSearch', '/']);
  });

  test('a share is of the people counted in the same hour, so never over 100%', async () => {
    const { session_spawn: spawned } = await metricsOf('desktop', between(12, 13));
    assert.equal(spawned.value, 66.7);
    assert.equal(spawned.series[11], 0);
  });
});

describe('the agents\' SQL login', () => {
  // Made-up ids and values, in the shape the desktop app and Umami store them. Other tests leave
  // desktop events behind, so these are the only ones from a country that does not exist.
  const installId = 'a9'.repeat(16);
  const sessionId = 'a9e00000-0000-4000-8000-000000000001';
  const visitId = 'a9e00000-0000-4000-8000-000000000002';
  const eventId = 'a9e00000-0000-4000-8000-000000000003';
  const hidden = { city: 'Testville', message: 'secret text', shell: '/home/dev/bin/zsh' };
  const applyRole = (password = agentPassword) =>
    onTheBox('. /scripts/lib.sh; apply_agent_role', { analyticsEnv: `ANALYTICS_AGENT_PASSWORD=${password}` });
  const asAgent = (text) => jobsWith(
    { PGUSER: 'umami_agent', PGPASSWORD: agentPassword },
    ['psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', text],
    { allowFailure: true },
  );
  const read = (text) => {
    const result = asAgent(text);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };

  before(() => {
    applyRole();
    sql(`INSERT INTO session (session_id, website_id, os, country, region, city, distinct_id, created_at)
      VALUES ('${sessionId}', '${DESKTOP_WEBSITE_ID}', 'Mac OS', 'ZZ', 'ZZ-ZZ', '${hidden.city}', '${installId}', now())`);
    sql(`INSERT INTO website_event (event_id, website_id, session_id, visit_id, created_at, url_path, url_query, gclid, event_type, event_name)
      VALUES ('${eventId}', '${DESKTOP_WEBSITE_ID}', '${sessionId}', '${visitId}', now(), '/0.71.0', 'q=private', 'click', 2, 'app_error')`);
    sql(`INSERT INTO event_data (event_data_id, website_id, website_event_id, data_key, string_value, number_value, data_type) VALUES
      (gen_random_uuid(), '${DESKTOP_WEBSITE_ID}', '${eventId}', 'source', 'main', NULL, 1),
      (gen_random_uuid(), '${DESKTOP_WEBSITE_ID}', '${eventId}', 'exitCode', '12.0000', 12, 2),
      (gen_random_uuid(), '${DESKTOP_WEBSITE_ID}', '${eventId}', 'message', '${hidden.message}', NULL, 1),
      (gen_random_uuid(), '${DESKTOP_WEBSITE_ID}', '${eventId}', 'shell', '${hidden.shell}', NULL, 1),
      (gen_random_uuid(), '${DESKTOP_WEBSITE_ID}', '${eventId}', 'aKeyNobodyListed', 'new', NULL, 1)`);
  });
  after(() => {
    sql(`DELETE FROM event_data WHERE website_event_id = '${eventId}'`);
    sql(`DELETE FROM website_event WHERE event_id = '${eventId}'`);
    sql(`DELETE FROM session WHERE session_id = '${sessionId}'`);
  });

  test('reads what an event said, and only what is on the list', () => {
    assert.equal(
      read("SELECT version, event, os, country, region, properties FROM desktop_events WHERE country = 'ZZ'"),
      '0.71.0|app_error|Mac OS|ZZ|ZZ-ZZ|{"source": "main", "exitCode": 12}',
    );
    assert.equal(read("SELECT count(*) FROM users WHERE country = 'ZZ'"), '1');
  });

  test('no view holds an id, a city, a click id, a query string or anything left off the list', () => {
    for (const view of ['desktop_events', 'mobile_events', 'website_events', 'users']) {
      const rows = read(`SELECT to_jsonb(${view}) FROM ${view}`);
      for (const value of [installId, sessionId, visitId, eventId, 'private', 'click', 'aKeyNobodyListed', ...Object.values(hidden)]) {
        assert.ok(!rows.includes(value), `${view} shows ${value}`);
      }
    }
  });

  test('a failed cast cannot quote a value the views leave out', () => {
    const result = asAgent("SELECT count(*) FROM desktop_events, jsonb_each_text(properties) AS property WHERE country = 'ZZ' AND property.value::int > 0");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /invalid input syntax for type integer: "main"/);
    for (const value of Object.values(hidden)) assert.ok(!result.stderr.includes(value), result.stderr);
  });

  test('a key holds within a query and means nothing in the next, even to someone with the id', () => {
    const joined = "SELECT count(*) FROM desktop_events JOIN users USING (user_key, install_key) WHERE users.country = 'ZZ'";
    assert.equal(read(joined), '1');
    const key = "SELECT user_key FROM users WHERE country = 'ZZ'";
    assert.notEqual(read(key), read(key));
    assert.equal(read(`SELECT count(*) FROM users WHERE user_key = md5('${sessionId}' || now()::text)::uuid`), '0');
    assert.match(asAgent('SELECT value FROM salt').stderr, /permission denied/);
  });

  test('has no other table, and cannot write or lift its own limits', () => {
    const readable = read(`SELECT coalesce(string_agg(oid::regclass::text, ',' ORDER BY oid::regclass::text), '') FROM pg_class
      WHERE relkind IN ('r', 'v', 'm', 'p') AND relnamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
        AND has_table_privilege(oid, 'select')`);
    assert.equal(readable, 'desktop_events,mobile_events,users,website_events');
    for (const [text, reason] of [
      ['SELECT count(*) FROM public.session', /permission denied/],
      ['SELECT count(*) FROM public."user"', /permission denied/],
      ["SELECT set_config('statement_timeout', '0', false)", /permission denied/],
      ["SELECT pg_logical_emit_message(false, 'a', 'b')", /permission denied/],
      ["SELECT pg_logical_emit_message(false, 'a', 'b'::bytea)", /permission denied/],
      ['SELECT pg_advisory_lock(1)', /permission denied/],
      ['SELECT pg_try_advisory_xact_lock_shared(1, 2)', /permission denied/],
      ['CREATE TEMP TABLE scratch (a int)', /permission denied|read-only transaction/],
      ['DELETE FROM users', /permission denied|cannot delete|read-only transaction/],
      ['SELECT pg_sleep(20)', /statement timeout/],
    ]) {
      const result = asAgent(text);
      assert.notEqual(result.status, 0, text);
      assert.match(result.stderr, reason);
    }
    assert.equal(read("SELECT current_setting('statement_timeout'), current_setting('temp_file_limit')"), '10s|256MB');
  });

  test('reads the same apps setup.mjs creates', () => {
    const script = fs.readFileSync(path.join(analyticsDirectory, 'sql', 'agent-role.sql'), 'utf8');
    const ids = new Set(script.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g));
    assert.deepEqual([...ids].sort(), [DESKTOP_WEBSITE_ID, MOBILE_WEBSITE_ID, WEBSITE_WEBSITE_ID].sort());
  });

  test('every column is explained, for describe_sql_views to pass on', () => {
    assert.equal(read(`SELECT coalesce(string_agg(attrelid::regclass || '.' || attname, ','), '') FROM pg_attribute JOIN pg_class ON pg_class.oid = attrelid
      WHERE relnamespace = 'agent'::regnamespace AND relkind = 'v' AND attnum > 0 AND col_description(attrelid, attnum) IS NULL`), '');
  });

  test('applying it again changes nothing', () => {
    applyRole();
    assert.equal(read("SELECT count(*) FROM users WHERE country = 'ZZ'"), '1');
  });

  test('taking the password away shuts the login, and putting it back opens it', () => {
    applyRole('');
    assert.match(asAgent('SELECT 1').stderr, /password authentication failed|not permitted to log in/);
    applyRole();
    assert.equal(read('SELECT 1'), '1');
  });

  test('the views do not stop the id swap or a deletion', () => {
    assert.match(sqlFile('rekey-aged-installs.sql', { dry_run: 'true', cutoff: '2025-01-15T00:00:00Z' }).stdout, /dry run: rolling back/);
    assert.match(sqlFile('delete-install.sql', { install_id: installId, dry_run: 'true' }).stdout, /website_event\s*\|\s*1/);
  });

  test('answers the MCP tool run_sql, one read at a time', { skip: skipOnAnOlderImage }, async () => {
    const answer = await callTool('run_sql', { query: "SELECT properties->>'source' AS source, count(*) AS errors FROM desktop_events WHERE country = 'ZZ' GROUP BY 1; -- done" });
    assert.equal(answer.status, 200, answer.text);
    assert.match(answer.text, /"isError":true/, 'a semicolon before a comment is a second statement');
    const plain = await callTool('run_sql', { query: "SELECT properties->>'source' AS source, count(*) AS errors FROM desktop_events WHERE country = 'ZZ' GROUP BY 1;" });
    assert.match(plain.text, /"rows":\[\{"source":"main","errors":1\}\]/);

    // A column by the name the wrapping gives the query itself.
    const named = await callTool('run_sql', { query: "SELECT count(*) AS answer FROM users WHERE country = 'ZZ'" });
    assert.match(named.text, /"rows":\[\{"answer":1\}\]/);

    for (const query of [
      'SELECT 1 AS one; SELECT 2 AS two',
      'SELECT 1 AS one) answer; COMMIT; SELECT (1',
      // Closes the wrapping's bracket to send back rows that were never cut to size.
      "SELECT 1 AS one) answer UNION ALL SELECT repeat('x', 9000) UNION ALL SELECT '1' FROM (SELECT 1 AS two",
      'DELETE FROM users',
      'SET statement_timeout = 0',
      'SELECT count(*) AS n FROM public.session',
      "SELECT repeat('x', 9000) AS long",
    ]) {
      const refused = await callTool('run_sql', { query });
      assert.equal(refused.status, 200, refused.text);
      assert.match(refused.text, /"isError":true/, query);
    }

    const views = await callTool('describe_sql_views');
    assert.match(views.text, /desktop_events/);
    const summary = await callTool('get_dashboard_summary', { app: 'desktop' });
    assert.equal(summary.status, 200);
    assert.doesNotMatch(summary.text, /"isError":true/);
  });
});

describe('backup and restore', () => {
  test('a custom-format dump restores into a scratch database with the same row counts', () => {
    jobs(['pg_dump', '--format=custom', '--compress=6', '--exclude-schema=agent', '--file=/backups/test.dump']);
    jobs(['pg_restore', '--list', '/backups/test.dump']);
    sql('DROP DATABASE IF EXISTS umami_restore_check');
    jobs(['psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', 'postgres', '-c', 'CREATE DATABASE umami_restore_check']);
    jobs(['pg_restore', '--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', '-d', 'umami_restore_check', '/backups/test.dump']);
    const counts = (database) => jobs(['psql', '-X', '-At', '-d', database, '-c',
      "SELECT string_agg(relname || '=' || n_live_tup, ',' ORDER BY relname) FROM pg_stat_user_tables"]).stdout.trim();
    const exact = (database) => ['session', 'website_event', 'event_data', 'session_data', 'website', 'board', 'user', 'api_key', 'team']
      .map((table) => `${table}=${jobs(['psql', '-X', '-At', '-d', database, '-c', `SELECT count(*) FROM "${table}"`]).stdout.trim()}`)
      .join(',');
    assert.ok(counts('umami_restore_check'));
    assert.equal(exact('umami_restore_check'), exact('umami'));

    // The agents' views hold on to the tables a live restore replaces, so restore.sh drops them
    // first and builds them again after.
    const scratch = (args, options) => jobsWith({ PGDATABASE: 'umami_restore_check', ANALYTICS_AGENT_PASSWORD: agentPassword }, args, options);
    const restoreOver = (options) => scratch(['pg_restore', '--clean', '--if-exists', '--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', '-d', 'umami_restore_check', '/backups/test.dump'], options);
    const buildViews = () => scratch(['psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '/sql/agent-role.sql']);
    buildViews();
    assert.match(restoreOver({ allowFailure: true }).stderr, /other objects depend on it/);
    onTheBox('. /scripts/lib.sh; drop_agent_views', { environment: { PGDATABASE: 'umami_restore_check' } });
    restoreOver();
    buildViews();
    assert.equal(exact('umami_restore_check'), exact('umami'));
    jobs(['psql', '-X', '-q', '-d', 'postgres', '-c', 'DROP DATABASE umami_restore_check']);
  });

  test('the scripts leave the agents\' views out of a dump, and out of the way of a restore and a deploy', () => {
    const script = (...parts) => fs.readFileSync(path.join(analyticsDirectory, ...parts), 'utf8');
    const order = (text, ...steps) => {
      const places = steps.map((step) => text.search(step));
      assert.ok(places.every((place) => place >= 0), `missing one of ${steps}`);
      assert.deepEqual(places, [...places].sort((first, second) => first - second));
    };
    assert.match(script('scripts', 'backup.sh'), /pg_dump .*--exclude-schema=agent/);
    order(script('scripts', 'restore.sh'), /^compose stop umami tunnel$/m, /^drop_agent_views$/m, /pg_restore --clean/, /^compose up -d --wait/m, /^apply_agent_role$/m);
    order(script('deploy', 'deploy.sh'), /compose up -d --wait db && drop_agent_views/, /^compose up -d --remove-orphans/m, /^apply_agent_role$/m);
  });
});
