#!/usr/bin/env node
/**
 * The three production checks /release runs after a deploy, in one command:
 *
 *   1. The team's boards on the live server still deep-equal BOARD_LAYOUTS. This is the same read
 *      `node kangentic/scripts/setup.mjs --print-boards` makes (its `printBoards`), compared
 *      instead of printed.
 *   2. The view-only `mcp` API key can still GET /api/teams/<team>/boards, and sees every board.
 *   3. That key reads the dashboard: every route a page opens with answers 200 (not the two a click
 *      opens, one breakdown in full and one session), and the agents' SQL has its views. The
 *      desktop's two heaviest routes are read a second time, over 90 days. Only the time each took
 *      is printed, never what it said, since a release report can end up somewhere public. A server
 *      with no agent password answers that SQL is not set up, which is reported and passes.
 *
 * Why a script: the skill may not chain commands or use `$(...)`, so there is no single Bash call
 * that reads a secret file into an environment variable without echoing it. Here the admin
 * password goes into UMAMI_ADMIN_PASSWORD for this process only, the way `setup.mjs` reads it, and
 * the key into a request header. Neither secret is ever printed.
 *
 * Usage: node <checkout>/kangentic/tooling/verify-release.mjs
 *          [--admin-password-file <file>] [--mcp-key-file <file>]
 *   UMAMI_URL               the server, https://analytics.kangentic.com by default
 *   --admin-password-file   default <checkout>/.secrets-local/analytics/umami-admin-password.txt
 *   --mcp-key-file          default <checkout>/.secrets-local/analytics/mcp-api-key
 * <checkout> is the checkout this script lives in, so run the main checkout's copy: a task
 * worktree has no `.secrets-local/`.
 *
 * Exit 0 when all three hold, 1 when one fails (each failure on stderr), 2 for a usage error or
 * a secret file that cannot be read.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { DASHBOARD_REQUESTS } from '../scripts/replay.mjs';
import { BOARD_LAYOUTS, TEAM_NAME, createClient, printBoards } from '../scripts/setup.mjs';
import { isEntrypoint } from './lib/is-entrypoint.mjs';

const CHECKOUT_ROOT = path.join(import.meta.dirname, '..', '..');
const DEFAULT_URL = 'https://analytics.kangentic.com';
const DEFAULT_ADMIN_PASSWORD_FILE = path.join(CHECKOUT_ROOT, '.secrets-local', 'analytics', 'umami-admin-password.txt');
const DEFAULT_MCP_KEY_FILE = path.join(CHECKOUT_ROOT, '.secrets-local', 'analytics', 'mcp-api-key');

class UsageError extends Error {}

function readSecret(filePath, what) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    const detail = error instanceof Error && 'code' in error ? error.code : String(error);
    throw new UsageError(`could not read the ${what} from ${filePath} (${detail})`);
  }
  const secret = text.trim();
  if (secret === '') throw new UsageError(`${filePath} holds no ${what}`);
  return secret;
}

const listOf = (body) => (Array.isArray(body) ? body : (body?.data ?? []));

/** Every way the live boards differ from BOARD_LAYOUTS, by board name, or an empty array. */
export function describeBoardDrift(liveBoards, layouts = BOARD_LAYOUTS) {
  const problems = [];
  for (const layout of layouts) {
    const live = liveBoards.find((board) => board.name === layout.name);
    if (!live) problems.push(`board ${layout.name}: missing from the team`);
    else if (!isDeepStrictEqual(live, layout)) problems.push(`board ${layout.name}: differs from BOARD_LAYOUTS`);
  }
  for (const live of liveBoards) {
    if (!layouts.some((layout) => layout.name === live.name)) problems.push(`board ${live.name}: on the team, not in BOARD_LAYOUTS`);
  }
  // Every board matched by name, yet the list is not the layouts: a second board under a layout's
  // name, or another order. Still not what --print-boards should print.
  if (problems.length === 0 && !isDeepStrictEqual(liveBoards, layouts)) {
    problems.push('boards: the list as a whole differs from BOARD_LAYOUTS (a duplicate board name, or another order)');
  }
  return problems;
}

async function checkBoards(baseUrl) {
  const liveBoards = await printBoards({ baseUrl, adminPassword: process.env.UMAMI_ADMIN_PASSWORD });
  const problems = describeBoardDrift(liveBoards);
  if (problems.length > 0) {
    problems.push('read them with `setup.mjs --print-boards`; `--update-boards` restores the layout');
    return problems;
  }
  console.log(`boards: the ${liveBoards.length} team boards deep-equal BOARD_LAYOUTS`);
  return [];
}

async function checkMcpKey(baseUrl, mcpKey) {
  const client = createClient(baseUrl);
  const adminToken = await client.login('admin', process.env.UMAMI_ADMIN_PASSWORD);
  if (!adminToken) return ['mcp key: the admin login failed, so the team could not be found'];
  const team = listOf(await client.must('GET', '/api/teams?pageSize=100', { token: adminToken })).find(
    (candidate) => candidate.name === TEAM_NAME,
  );
  if (!team) return [`mcp key: no team named ${TEAM_NAME}`];
  const result = await client.call('GET', `/api/teams/${team.id}/boards?pageSize=100`, { token: mcpKey });
  if (result.status !== 200) return [`mcp key: GET /api/teams/<team>/boards answered ${result.status}`];
  const seen = new Set(listOf(result.body).map((board) => board.name));
  const unseen = BOARD_LAYOUTS.filter((layout) => !seen.has(layout.name)).map((layout) => layout.name);
  if (unseen.length > 0) return [`mcp key: answered 200 but does not see ${unseen.join(', ')}`];
  console.log(`mcp key: GET /api/teams/<team>/boards answered 200 with all ${BOARD_LAYOUTS.length} boards`);
  return [];
}

/** Every route the dashboard's pages open with, read as an agent would: with the view-only key. */
export const DASHBOARD_ROUTES = Object.entries(DASHBOARD_REQUESTS).flatMap(([app, names]) =>
  names.map((name) => `${app}/${name}`),
);

// The other routes take no range, and refuse one.
const rangeOf = (route, period) => (/\/(summary|properties|sessions)$/.test(route) ? `?period=${period}` : '');

// The heaviest reads there are, timed over 90 days as well: a query that reads more than its range
// costs little on a workstation's disk and many seconds on the server's volume.
const LONG_READS = ['desktop/summary', 'desktop/properties'];

/** What is wrong with the dashboard for this key, or an empty array. Times go to `log`. */
export async function checkDashboard(client, mcpKey, log = console.log) {
  const problems = [];
  const times = [];
  // 30 days, not the 24 hours a page opens on: the times are there to show a slow release.
  const read = async (route, period = '30d') => {
    const startedAt = performance.now();
    const { status, body } = await client.call('GET', `/api/insights/${route}${rangeOf(route, period)}`, { token: mcpKey });
    return { status, body, milliseconds: Math.round(performance.now() - startedAt) };
  };
  // One at a time, so each time is the route's own.
  for (const route of DASHBOARD_ROUTES) {
    const { status, milliseconds } = await read(route);
    if (status === 200) times.push(`${route} ${milliseconds} ms`);
    else problems.push(`dashboard: GET /api/insights/${route} answered ${status} to the mcp key`);
  }
  for (const route of LONG_READS) {
    const { status, milliseconds } = await read(route, '90d');
    if (status === 200) times.push(`${route} over 90 days ${milliseconds} ms`);
    else problems.push(`dashboard: GET /api/insights/${route} over 90 days answered ${status} to the mcp key`);
  }
  const sql = await read('sql');
  if (sql.status === 200 && sql.body?.views?.length > 0) times.push(`sql views ${sql.milliseconds} ms`);
  else if (sql.status === 200) problems.push('dashboard: SQL for agents is set up but has no view to read; deploy.sh builds them');
  else if (sql.body?.error?.code === 'sql-not-configured') log('dashboard: SQL for agents is not set up (ANALYTICS_AGENT_PASSWORD is empty)');
  else problems.push(`dashboard: GET /api/insights/sql answered ${sql.status} to the mcp key`);
  if (problems.length === 0) log(`dashboard: every route a page opens with answered 200 to the mcp key (${times.join(', ')})`);
  return problems;
}

async function main(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        'admin-password-file': { type: 'string' },
        'mcp-key-file': { type: 'string' },
      },
    }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error('usage: node kangentic/tooling/verify-release.mjs [--admin-password-file <file>] [--mcp-key-file <file>]');
    return 2;
  }
  const baseUrl = process.env.UMAMI_URL ?? DEFAULT_URL;
  let mcpKey;
  try {
    process.env.UMAMI_ADMIN_PASSWORD = readSecret(values['admin-password-file'] ?? DEFAULT_ADMIN_PASSWORD_FILE, 'admin password');
    mcpKey = readSecret(values['mcp-key-file'] ?? DEFAULT_MCP_KEY_FILE, 'mcp API key');
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.message);
      return 2;
    }
    throw error;
  }
  const problems = [];
  const checks = [
    () => checkBoards(baseUrl),
    () => checkMcpKey(baseUrl, mcpKey),
    () => checkDashboard(createClient(baseUrl), mcpKey),
  ];
  for (const check of checks) {
    try {
      problems.push(...(await check()));
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }
  for (const problem of problems) console.error(`- ${problem}`);
  return problems.length === 0 ? 0 : 1;
}

if (isEntrypoint(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
