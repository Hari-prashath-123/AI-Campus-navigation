import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

// A project-local configuration is authoritative when present. This avoids an
// unrelated inherited DATABASE_URL silently selecting a different database.
// In deployments without a local file, standard environment variables apply.
try {
  const local = parseEnv(readFileSync('.env.local', 'utf8'));
  if (Object.hasOwn(local, 'DATABASE_URL')) process.env.DATABASE_URL = local.DATABASE_URL;
  for (const key of ['WAYFINDER_ADMIN_TOKEN', 'PORT', 'OVERTURE_PYTHON', 'OVERTURE_PYTHONPATH']) {
    if (Object.hasOwn(local, key) && (key === 'OVERTURE_PYTHON' || key === 'OVERTURE_PYTHONPATH' || !Object.hasOwn(process.env, key))) process.env[key] = local[key];
  }
} catch (error) { if (error.code !== 'ENOENT') throw error; }
export const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required. See README.md for setup.');
export const pool = new pg.Pool({ connectionString: databaseUrl });

export async function migrate() {
  const folder = new URL('./migrations/', import.meta.url);
  const files = (await readdir(folder)).filter(name => /^\d+.*\.sql$/.test(name)).sort();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const file of files) await client.query(await readFile(new URL(file, folder), 'utf8'));
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
