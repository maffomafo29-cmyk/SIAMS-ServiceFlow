import { Pool } from 'pg';
const pool = new Pool({ connectionString: process.env.SIAMS_SF_DATABASE_URL });
const r = await pool.query(`SELECT * FROM sf_quotes WHERE quote_number = 'QT-2026-2005' LIMIT 1`);
const row = r.rows[0];
if (row) {
  for (const k of Object.keys(row)) {
    if (/date|created|at$/i.test(k)) console.log(k, '=', String(row[k]));
  }
} else {
  const cols = await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name='sf_quotes'`);
  console.log('columns:', cols.rows.map(c => c.column_name).join(', '));
}
await pool.end();
