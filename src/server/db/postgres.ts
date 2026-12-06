import { Pool, PoolClient, QueryResultRow } from 'pg';
import dotenv from 'dotenv';
import path from 'path';

// Ensure environment variables are loaded
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export interface DatabaseConfig {
  connectionString?: string;
  host: string;
  port: number;
  user: string;
  password?: string;
  database: string;
  ssl?: {
    rejectUnauthorized: boolean;
  };
  max?: number;
  connectionTimeoutMillis?: number;
}

let pool: Pool | null = null;
let isConnected = false;
let lastCheckTime = 0;
let connectionError: string | null = null;

export function getDatabaseConfig(): DatabaseConfig {
  const connectionString = process.env.DATABASE_URL?.trim() || undefined;
  const host = process.env.DB_HOST || process.env.PGHOST || 'localhost';
  const port = parseInt(process.env.DB_PORT || process.env.PGPORT || '5432', 10);
  const user = process.env.DB_USER || process.env.PGUSER || '';
  const password = process.env.DB_PASSWORD || process.env.PGPASSWORD || '';
  const database = process.env.DB_NAME || process.env.PGDATABASE || 'deysla';
  const useSsl = process.env.DB_SSL === 'true' || process.env.PGSSL === 'true';
  const rejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';

  return {
    connectionString,
    host,
    port,
    user,
    password,
    database,
    max: 10,
    connectionTimeoutMillis: 5000,
    ...(useSsl ? { ssl: { rejectUnauthorized } } : {}),
  };
}

export function isPostgresConfigured(): boolean {
  const config = getDatabaseConfig();
  return Boolean(config.connectionString || (config.user && config.database));
}

export async function getPgPool(): Promise<Pool | null> {
  if (pool) return pool;

  if (!isPostgresConfigured()) {
    connectionError = 'Database credentials not configured in environment (DATABASE_URL or DB_USER + DB_NAME required).';
    return null;
  }

  const config = getDatabaseConfig();

  try {
    pool = new Pool({
      ...(config.connectionString
        ? { connectionString: config.connectionString }
        : {
            host: config.host,
            port: config.port,
            user: config.user,
            password: config.password,
            database: config.database,
          }),
      ssl: config.ssl,
      max: config.max || 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: config.connectionTimeoutMillis || 5000,
    });

    pool.on('error', (err) => {
      console.error('[DEYSLA PostgreSQL Pool Error]', err.message);
      isConnected = false;
      connectionError = err.message;
    });

    return pool;
  } catch (err: any) {
    connectionError = err?.message || 'Failed to initialize PostgreSQL pool';
    console.warn(`[DEYSLA PostgreSQL Pool Init Error] ${connectionError}`);
    pool = null;
    return null;
  }
}

export async function checkPostgresConnection(
  force = false
): Promise<{ connected: boolean; error: string | null; dbName?: string }> {
  const now = Date.now();
  if (!force && lastCheckTime > 0 && now - lastCheckTime < 15000) {
    return {
      connected: isConnected,
      error: connectionError,
      dbName: getDatabaseConfig().database,
    };
  }

  lastCheckTime = now;

  if (!isPostgresConfigured()) {
    isConnected = false;
    connectionError = 'PostgreSQL credentials (DB_USER, DB_NAME or DATABASE_URL) are not configured. Running in static fallback mode.';
    return { connected: false, error: connectionError };
  }

  try {
    const currentPool = await getPgPool();
    if (!currentPool) {
      isConnected = false;
      return { connected: false, error: connectionError || 'Could not create connection pool' };
    }

    const client = await currentPool.connect();
    try {
      await client.query('SELECT 1');
      isConnected = true;
      connectionError = null;
      return { connected: true, error: null, dbName: getDatabaseConfig().database };
    } finally {
      client.release();
    }
  } catch (err: any) {
    isConnected = false;
    connectionError = err?.message || 'Unknown database connection error';
    return { connected: false, error: connectionError, dbName: getDatabaseConfig().database };
  }
}

export async function query<T extends QueryResultRow = any>(sql: string, params: any[] = []): Promise<T[]> {
  const currentPool = await getPgPool();
  if (!currentPool) {
    throw new Error('PostgreSQL connection pool unavailable');
  }

  const result = await currentPool.query<T>(sql, params);
  return result.rows;
}

export async function execute<T extends QueryResultRow = any>(
  sql: string,
  params: any[] = []
): Promise<{ rowCount: number; rows: T[] }> {
  const currentPool = await getPgPool();
  if (!currentPool) {
    throw new Error('PostgreSQL connection pool unavailable');
  }

  const result = await currentPool.query<T>(sql, params);
  return { rowCount: result.rowCount ?? 0, rows: result.rows };
}

export async function withTransaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const currentPool = await getPgPool();
  if (!currentPool) {
    throw new Error('PostgreSQL connection pool unavailable');
  }

  const client = await currentPool.connect();
  await client.query('BEGIN');
  try {
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    isConnected = false;
  }
}
