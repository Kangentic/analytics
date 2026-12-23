import { DatabaseError, Pool, type PoolClient, type QueryConfig } from 'pg';

/**
 * SQL written by an agent, run under a database login of its own (kangentic/sql/agent-role.sql).
 * What that login can read is decided there, by its grants. This file decides how much of the
 * server one query may take: one at a time, ten seconds, and an answer of a bounded size.
 */
export const MAX_SQL_ROWS = 500;
export const MAX_SQL_ROW_LENGTH = 8_000;
export const SQL_TIMEOUT_SECONDS = 10;

/** Postgres repeats the value it could not read, however long that is. */
const MAX_MESSAGE_LENGTH = 2_000;

type AgentSqlProblem = 'not-configured' | 'busy' | 'refused';

/** Something to tell the agent, in words it can act on. */
export class AgentSqlError extends Error {
  problem: AgentSqlProblem;

  constructor(problem: AgentSqlProblem, message: string) {
    super(message);
    this.name = 'AgentSqlError';
    this.problem = problem;
  }
}

export interface SqlView {
  name: string;
  description: string | null;
  columns: { name: string; type: string; description: string | null }[];
}

export interface SqlAnswer {
  rows: Record<string, unknown>[];
  isCut: boolean;
  milliseconds: number;
}

let pool: Pool | undefined;

function getPool() {
  const connectionString = process.env.AGENT_DATABASE_URL;

  if (!connectionString) {
    throw new AgentSqlError(
      'not-configured',
      'SQL is not set up on this server. The other tools work without it.',
    );
  }

  if (!pool) {
    pool = new Pool({
      connectionString,
      // One at a time: the database shares half a core with everything the apps are sending it.
      max: 1,
      // Long enough for the query in front to finish or run out of time.
      connectionTimeoutMillis: (SQL_TIMEOUT_SECONDS + 2) * 1000,
      query_timeout: (SQL_TIMEOUT_SECONDS + 5) * 1000,
      allowExitOnIdle: true,
    });
    // A connection that drops while idle would otherwise take the whole server down with it.
    pool.on('error', () => {});
  }

  return pool;
}

const REFUSALS: Record<string, string> = {
  // query_canceled
  '57014': `It took longer than ${SQL_TIMEOUT_SECONDS} seconds and was stopped. Limit "at" to a shorter range, and name the event before reading properties.`,
  // configuration_limit_exceeded, which is temp_file_limit
  '53400':
    'It needed more working space than it may have. Limit "at" to a shorter range, or group by fewer columns.',
  // insufficient_privilege
  '42501': 'This login reads only the views that describe_sql_views lists.',
};

/**
 * Postgres's own message, for an agent to correct its query by. It can quote only what the login
 * may read.
 */
function explain(error: unknown) {
  if (!(error instanceof DatabaseError)) {
    return error;
  }

  const { code, message, hint } = error;

  return new AgentSqlError(
    'refused',
    [REFUSALS[code], message, hint].filter(Boolean).join(' ').slice(0, MAX_MESSAGE_LENGTH),
  );
}

/** too_many_connections, and cannot_connect_now while the database starts. */
const BUSY = ['53300', '57P03'];

/**
 * A connection for one query. Apart from waiting its turn, a problem here is not the agent's to fix,
 * and could name the server, so it is left to the caller's log.
 */
async function connect() {
  const pool = getPool();

  try {
    return await pool.connect();
  } catch (error) {
    const isBusy =
      error instanceof DatabaseError
        ? BUSY.includes(error.code)
        : /timeout exceeded when trying to connect/i.test((error as Error).message);

    throw isBusy
      ? new AgentSqlError('busy', 'The database is busy with another query. Try again in a moment.')
      : error;
  }
}

async function withConnection<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await connect();

  try {
    await client.query(`begin read only; set local statement_timeout = '${SQL_TIMEOUT_SECONDS}s'`);

    const result = await work(client);

    await client.query('rollback');

    return result;
  } catch (error) {
    throw explain(error);
  } finally {
    // Closed, never handed on: a lock or a setting must not outlive the query that made it.
    client.release(true);
  }
}

/**
 * Runs one query and returns at most MAX_SQL_ROWS rows. It is wrapped as a subquery, so it can only
 * be something that returns rows. Each row is cut to size before it leaves the database: a single
 * value can be larger than all the memory this server has.
 *
 * It is prepared on its own first, which reads it and runs nothing. Text that is not one whole
 * statement stops there, such as one that closes the bracket of the wrapping to get past the cut.
 */
export async function runAgentSql(query: string): Promise<SqlAnswer> {
  const text = query.trim().replace(/;$/, '');
  const startedAt = performance.now();

  const rows = await withConnection(async client => {
    await client.query({
      text: `prepare agent_query as\n${text}`,
      queryMode: 'extended',
    } as QueryConfig);

    const result = await client.query<{ row: string }>({
      // On lines of its own, so a query that ends in a comment does not take the bracket with it.
      // With the star it is the whole row, even when the query names a column "answer".
      text: `select left(row_to_json(answer.*)::text, ${MAX_SQL_ROW_LENGTH + 1}) as row
from (
${text}
) answer
limit ${MAX_SQL_ROWS + 1}`,
      queryMode: 'extended',
    } as QueryConfig);

    return result.rows;
  });

  if (rows.some(({ row }) => row.length > MAX_SQL_ROW_LENGTH)) {
    throw new AgentSqlError(
      'refused',
      `A row is longer than ${MAX_SQL_ROW_LENGTH} characters. Select fewer or shorter columns.`,
    );
  }

  return {
    rows: rows.slice(0, MAX_SQL_ROWS).map(({ row }) => JSON.parse(row)),
    isCut: rows.length > MAX_SQL_ROWS,
    milliseconds: Math.round(performance.now() - startedAt),
  };
}

/** What there is to query, in the words the database itself holds beside each column. */
export async function describeAgentViews(): Promise<SqlView[]> {
  return withConnection(async client => {
    const { rows } = await client.query<SqlView>(`
      select view.relname as name, obj_description(view.oid, 'pg_class') as description,
        json_agg(json_build_object(
          'name', field.attname,
          'type', format_type(field.atttypid, field.atttypmod),
          'description', col_description(view.oid, field.attnum)
        ) order by field.attnum) as columns
      from pg_class view
      join pg_namespace schema on schema.oid = view.relnamespace
      join pg_attribute field on field.attrelid = view.oid and field.attnum > 0
      where schema.nspname = 'agent' and view.relkind = 'v'
        and has_table_privilege(view.oid, 'select')
      group by view.oid, view.relname
      order by view.relname`);

    return rows;
  });
}
