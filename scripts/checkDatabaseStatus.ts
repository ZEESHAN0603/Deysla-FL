import { checkPostgresConnection, getPgPool } from '../src/server/db/postgres.ts';

const EXPECTED_TABLES = [
  'cms_migrations',
  'cms_settings',
  'cms_pages',
  'cms_page_sections',
  'cms_services',
  'cms_product_categories',
  'cms_products',
  'cms_catalog_items',
  'cms_brands',
  'cms_brand_equipment',
  'cms_projects',
  'cms_gallery',
  'cms_reviews',
  'cms_faqs',
  'cms_complaints',
  'cms_quotes',
  'cms_careers',
  'cms_audit_logs',
  'cms_media',
];

async function main() {
  console.log('===============================================================');
  console.log('DEYSLA — Safe Read-Only PostgreSQL & Schema Verification');
  console.log('===============================================================\n');

  console.log('1. Checking PostgreSQL Connection...');
  const connCheck = await checkPostgresConnection(true);

  if (!connCheck.connected) {
    console.error(`[ERROR] Unable to connect to PostgreSQL: ${connCheck.error}`);
    process.exit(1);
  }

  console.log(`[OK] Connected to database: "${connCheck.dbName}"\n`);

  const pool = await getPgPool();
  if (!pool) {
    console.error('[ERROR] Could not obtain connection pool.');
    process.exit(1);
  }

  try {
    console.log('2. Inspecting Existing Tables...');
    const { rows: rawTables } = await pool.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
    );
    const existingTables = new Set(rawTables.map((r: any) => r.tablename as string));

    console.log(`Found ${existingTables.size} total tables in public schema.\n`);

    console.log('3. Verifying Required CMS Tables & Row Counts (Read-Only):');
    console.log('---------------------------------------------------------------');
    console.log(String('Table Name').padEnd(28) + String('Status').padEnd(12) + 'Row Count');
    console.log('---------------------------------------------------------------');

    let allTablesExist = true;

    for (const table of EXPECTED_TABLES) {
      if (existingTables.has(table)) {
        const { rows } = await pool.query(`SELECT COUNT(*)::int AS count FROM "${table}"`);
        console.log(table.padEnd(28) + '[FOUND]'.padEnd(12) + `${rows[0].count} rows`);
      } else {
        console.log(table.padEnd(28) + '[MISSING]'.padEnd(12) + '-');
        allTablesExist = false;
      }
    }
    console.log('---------------------------------------------------------------\n');

    console.log('4. Inspecting Applied Migrations:');
    if (existingTables.has('cms_migrations')) {
      const { rows: migrations } = await pool.query(
        'SELECT id, name, applied_at FROM cms_migrations ORDER BY applied_at ASC'
      );
      for (const m of migrations) {
        console.log(` - [${m.id}] ${m.name} (Applied at: ${m.applied_at})`);
      }
    } else {
      console.log(' - cms_migrations table does not exist.');
    }
    console.log('');

    console.log('5. Inspecting Specific Column Definitions:');
    if (existingTables.has('cms_complaints')) {
      const { rows: complaintCols } = await pool.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cms_complaints' AND column_name = 'type'"
      );
      console.log(` - cms_complaints.type column: ${complaintCols.length > 0 ? '[EXISTS]' : '[MISSING]'}`);
    }

    if (existingTables.has('cms_careers')) {
      const { rows: careerCols } = await pool.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'cms_careers' AND column_name = 'notes'"
      );
      console.log(` - cms_careers.notes column: ${careerCols.length > 0 ? '[EXISTS]' : '[MISSING]'}`);
    }
    console.log('');

    console.log('===============================================================');
    if (allTablesExist) {
      console.log('[SUCCESS] All 19 required CMS tables exist and are verified.');
    } else {
      console.log('[WARNING] One or more required tables are missing.');
    }
    console.log('===============================================================');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[FATAL ERROR]', err);
  process.exit(1);
});
