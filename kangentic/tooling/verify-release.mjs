#!/usr/bin/env node
/**
 * The production checks /release runs after a deploy, in one command:
 *
 *   1. The pages. Every page of the dashboard answers 200 to a browser that is not signed in (the
 *      sign-in happens in the page), and an address from before the dashboard moved to the root
 *      still leads to its page with its query.
 *   2. The dashboard, read with the view-only `mcp` API key: every route a page opens with answers
 *      200 (not the two a click opens, one breakdown in full and one session), and the agents' SQL
 *      has its views. The desktop's two heaviest routes are read a second time, over 90 days. Only
 *      the time each took is printed, never what it said, since a release report can end up
 *      somewhere public. A server with no agent password answers that SQL is not set up, which is
 *      reported and passes.
 *   3. The sign-in. A made-up name and password is refused as a wrong one, so the route is there
 *      and reads the accounts. It counts as one of the ten failed sign-ins an address gets in 15
 *      minutes.
 *
 * Why a script: the skill may not chain commands or use `$(...)`, so there is no single Bash call
 * that reads the key's file into a request header without echoing it. The key is never printed.
 *
 * Usage: node <checkout>/kangentic/tooling/verify-release.mjs [--mcp-key-file <file>]
 *   UMAMI_URL        the server, https://analytics.kangentic.com by default
 *   --mcp-key-file   default <checkout>/.secrets-local/analytics/mcp-api-key
 * <checkout> is the checkout this script lives in, so run the main checkout's copy: a task
 * worktree has no `.secrets-local/`.
 *
 * Exit 0 when all hold, 1 when one fails (each failure on stderr), 2 for a usage error or a key
 * file that cannot be read.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { DASHBOARD_REQUESTS } from '../scripts/replay.mjs';
import { createClient } from '../scripts/setup.mjs';
import { isEntrypoint } from './lib/is-entrypoint.mjs';

const CHECKOUT_ROOT = path.join(import.meta.dirname, '..', '..');
const DEFAULT_URL = 'https://analytics.kangentic.com';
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

/** Every page a person can open by its address. */
export const PAGES = ['/', ...Object.keys(DASHBOARD_REQUESTS).map((app) => `/${app}`), '/settings', '/login'];

// An address the dashboard had until it moved to the root, and where it leads now.
const OLD_ADDRESS = '/insights/desktop?period=7d';
const ITS_PAGE = '/desktop?period=7d';

/** What is wrong with the pages, or an empty array. */
export async function checkPages(baseUrl, log = console.log) {
  const problems = [];
  const read = async (address) => {
    const response = await fetch(new URL(address, baseUrl), { redirect: 'manual' });
    await response.arrayBuffer();
    return response;
  };
  for (const page of PAGES) {
    const { status } = await read(page);
    if (status !== 200) problems.push(`pages: ${page} answered ${status}`);
  }
  const old = await read(OLD_ADDRESS);
  const location = old.headers.get('location');
  const target = location === null ? undefined : new URL(location, baseUrl);
  const leadsTo = target && `${target.pathname}${target.search}`;
  if (old.status < 300 || old.status > 399 || leadsTo !== ITS_PAGE) {
    problems.push(`pages: ${OLD_ADDRESS} answered ${old.status}${leadsTo ? ` to ${leadsTo}` : ''}, not a redirect to ${ITS_PAGE}`);
  }
  if (problems.length === 0) log(`pages: ${PAGES.join(', ')} answered 200, and ${OLD_ADDRESS} leads to ${ITS_PAGE}`);
  return problems;
}

const SIGN_IN = '/api/auth/login';

/** What is wrong with the sign-in, or an empty array. Asked once, with a name nobody has. */
export async function checkSignIn(client, log = console.log) {
  const { status, body } = await client.call('POST', SIGN_IN, {
    body: { username: 'release-check-nobody', password: 'release-check-wrong' },
  });
  const code = body?.error?.code;
  if (status !== 401 || code !== 'incorrect-username-password') {
    return [`sign-in: POST ${SIGN_IN} answered ${status}${code ? ` (${code})` : ''} to a wrong password, not 401 (incorrect-username-password)`];
  }
  log('sign-in: a wrong password is refused');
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
      options: { 'mcp-key-file': { type: 'string' } },
    }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error('usage: node kangentic/tooling/verify-release.mjs [--mcp-key-file <file>]');
    return 2;
  }
  const baseUrl = process.env.UMAMI_URL ?? DEFAULT_URL;
  let mcpKey;
  try {
    mcpKey = readSecret(values['mcp-key-file'] ?? DEFAULT_MCP_KEY_FILE, 'mcp API key');
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.message);
      return 2;
    }
    throw error;
  }
  const client = createClient(baseUrl);
  const problems = [];
  for (const check of [() => checkPages(baseUrl), () => checkSignIn(client), () => checkDashboard(client, mcpKey)]) {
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
