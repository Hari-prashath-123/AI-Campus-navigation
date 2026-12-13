import { migrate, pool } from './db.mjs';
try {
  await migrate();
  console.log('Wayfinder migration completed.');
} catch (error) {
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
} finally { await pool.end(); }
