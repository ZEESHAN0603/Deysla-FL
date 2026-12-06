import fs from 'fs';
import path from 'path';
import { getPgPool } from '../src/server/db/postgres.ts';

async function main() {
  const pool = await getPgPool();
  if (!pool) {
    console.error('PostgreSQL pool unavailable');
    process.exit(1);
  }

  const client = await pool.connect();
  try {
    // 1. Complaints
    const complaintsFile = path.resolve('data/db/complaints.json');
    if (fs.existsSync(complaintsFile)) {
      const complaints = JSON.parse(fs.readFileSync(complaintsFile, 'utf-8'));
      let cCount = 0;
      for (const c of complaints) {
        const res = await client.query(
          `INSERT INTO cms_complaints (id, name, email, contact, company_name, message, type, status, notes, submitted_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (id) DO NOTHING`,
          [
            c.id,
            c.name,
            c.email,
            c.contact || '',
            c.companyName || '',
            c.message,
            c.type || 'Contact Enquiry',
            c.status || 'New',
            c.notes || '',
            c.submittedAt ? new Date(c.submittedAt) : new Date(),
            c.updatedAt ? new Date(c.updatedAt) : new Date(),
          ]
        );
        if ((res.rowCount ?? 0) > 0) cCount++;
      }
      console.log(`Synced complaints to PostgreSQL: ${cCount} new records inserted.`);
    }

    // 2. Quotes
    const quotesFile = path.resolve('data/db/quotes.json');
    if (fs.existsSync(quotesFile)) {
      const quotes = JSON.parse(fs.readFileSync(quotesFile, 'utf-8'));
      let qCount = 0;
      for (const q of quotes) {
        const res = await client.query(
          `INSERT INTO cms_quotes (id, name, email, phone, company_name, city, project_timeline, notes, items, status, submitted_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
           ON CONFLICT (id) DO NOTHING`,
          [
            q.id,
            q.name,
            q.email,
            q.phone,
            q.companyName,
            q.city,
            q.projectTimeline,
            q.notes || '',
            JSON.stringify(q.items || []),
            q.status || 'Pending',
            q.submittedAt ? new Date(q.submittedAt) : new Date(),
            q.updatedAt ? new Date(q.updatedAt) : new Date(),
          ]
        );
        if ((res.rowCount ?? 0) > 0) qCount++;
      }
      console.log(`Synced quotes to PostgreSQL: ${qCount} new records inserted.`);
    }

    // 3. Audit logs
    const auditFile = path.resolve('data/db/audit_logs.json');
    if (fs.existsSync(auditFile)) {
      const logs = JSON.parse(fs.readFileSync(auditFile, 'utf-8'));
      let lCount = 0;
      for (const l of logs) {
        const res = await client.query(
          `INSERT INTO cms_audit_logs (id, timestamp, "user", action, entity, entity_id, details)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO NOTHING`,
          [
            l.id,
            l.timestamp ? new Date(l.timestamp) : new Date(),
            l.user || 'admin',
            l.action,
            l.entity,
            l.entityId,
            l.details || '',
          ]
        );
        if ((res.rowCount ?? 0) > 0) lCount++;
      }
      console.log(`Synced audit logs to PostgreSQL: ${lCount} new records inserted.`);
    }

    const cTotal = (await client.query('SELECT COUNT(*)::int AS count FROM cms_complaints')).rows[0].count;
    const qTotal = (await client.query('SELECT COUNT(*)::int AS count FROM cms_quotes')).rows[0].count;
    const aTotal = (await client.query('SELECT COUNT(*)::int AS count FROM cms_audit_logs')).rows[0].count;
    console.log(`Final PostgreSQL counts -> Complaints: ${cTotal}, Quotes: ${qTotal}, Audit Logs: ${aTotal}`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
