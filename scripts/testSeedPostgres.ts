import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  readStrictJsonFile,
  loadAndValidateSeedData,
  seedPostgresDatabase,
  validateImagePath,
  valuesMatch,
} from '../src/server/db/seedPostgres.ts';

/**
 * In-memory mock PostgreSQL Pool/Client supporting:
 * - BEGIN / COMMIT / ROLLBACK snapshots
 * - INSERT INTO <table> (...) VALUES (...) ON CONFLICT (...) DO NOTHING
 * - SELECT * FROM <table>
 * - SELECT id, <col> AS val FROM <table>
 * - SELECT id, <colA> AS a, <colB> AS b FROM <table>
 * - Optional failure/corruption injection on BEGIN, a target table, or a field value
 */
function createMockPool(
  options: {
    failOnTable?: string;
    failOnBegin?: boolean;
    failOnConnect?: boolean;
    corruptOnInsert?: { table: string; field: string; value: any };
  } = {}
) {
  const committedTables = new Map<string, Map<string, Record<string, any>>>();
  let txTables: Map<string, Map<string, Record<string, any>>> | null = null;
  const events: string[] = [];
  let released = false;

  const cloneTables = (src: Map<string, Map<string, Record<string, any>>>) => {
    const copy = new Map<string, Map<string, Record<string, any>>>();
    for (const [t, rows] of src.entries()) {
      const rowCopy = new Map<string, Record<string, any>>();
      for (const [k, v] of rows.entries()) rowCopy.set(k, { ...v });
      copy.set(t, rowCopy);
    }
    return copy;
  };

  const client: any = {
    query: async (sql: string, params: any[] = []) => {
      const trimmed = sql.trim();
      if (trimmed === 'BEGIN') {
        if (options.failOnBegin) {
          throw new Error('Simulated BEGIN failure');
        }
        events.push('BEGIN');
        txTables = cloneTables(committedTables);
        return { rows: [], rowCount: 0 };
      }
      if (trimmed === 'COMMIT') {
        events.push('COMMIT');
        if (txTables) {
          committedTables.clear();
          for (const [k, v] of txTables.entries()) committedTables.set(k, v);
          txTables = null;
        }
        return { rows: [], rowCount: 0 };
      }
      if (trimmed === 'ROLLBACK') {
        events.push('ROLLBACK');
        txTables = null;
        return { rows: [], rowCount: 0 };
      }

      const active = txTables || committedTables;

      const selectAllMatch = trimmed.match(/^SELECT \* FROM ([a-z_]+)$/i);
      if (selectAllMatch) {
        const tbl = selectAllMatch[1];
        const rows = [...(active.get(tbl)?.values() ?? [])].map((r) => ({ ...r }));
        return { rows, rowCount: rows.length };
      }

      const singleUniqueMatch = trimmed.match(/^SELECT id, ([a-z_]+) AS val FROM ([a-z_]+)$/i);
      if (singleUniqueMatch) {
        const [, col, tbl] = singleUniqueMatch;
        const rows = [...(active.get(tbl)?.values() ?? [])].map((r) => ({ id: r.id, val: r[col] }));
        return { rows, rowCount: rows.length };
      }

      const compUniqueMatch = trimmed.match(/^SELECT id, ([a-z_]+) AS a, ([a-z_]+) AS b FROM ([a-z_]+)$/i);
      if (compUniqueMatch) {
        const [, colA, colB, tbl] = compUniqueMatch;
        const rows = [...(active.get(tbl)?.values() ?? [])].map((r) => ({ id: r.id, a: r[colA], b: r[colB] }));
        return { rows, rowCount: rows.length };
      }

      const insertMatch = trimmed.match(/^INSERT INTO ([a-z_]+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i);
      if (insertMatch) {
        const tbl = insertMatch[1];
        const cols = insertMatch[2].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        const valTokens = insertMatch[3].split(',').map((v) => v.trim());
        if (options.failOnTable && tbl === options.failOnTable) {
          throw new Error(`Simulated database failure on table "${tbl}"`);
        }
        if (!active.has(tbl)) active.set(tbl, new Map());
        const tblMap = active.get(tbl)!;
        const pk = String(params[0]);
        if (tblMap.has(pk)) {
          return { rows: [], rowCount: 0 };
        }
        const rowObj: Record<string, any> = {};
        cols.forEach((c, idx) => {
          const tok = valTokens[idx] || '';
          const paramMatch = tok.match(/^\$(\d+)/);
          if (paramMatch) {
            rowObj[c] = params[parseInt(paramMatch[1], 10) - 1];
          } else if (/^TRUE$/i.test(tok)) {
            rowObj[c] = true;
          } else if (/^FALSE$/i.test(tok)) {
            rowObj[c] = false;
          } else if (/^NOW\(\)$/i.test(tok)) {
            rowObj[c] = new Date();
          } else {
            rowObj[c] = tok.replace(/^'|'$/g, '');
          }
        });
        if (options.corruptOnInsert && options.corruptOnInsert.table === tbl) {
          rowObj[options.corruptOnInsert.field] = options.corruptOnInsert.value;
        }
        tblMap.set(pk, rowObj);
        return { rows: [], rowCount: 1 };
      }

      return { rows: [], rowCount: 0 };
    },
    release: () => {
      released = true;
      events.push('RELEASE');
    },
  };

  const pool: any = {
    connect: async () => {
      if (options.failOnConnect) {
        throw new Error('Simulated pool.connect() failure');
      }
      released = false;
      return client;
    },
  };

  return {
    pool,
    committedTables,
    events,
    isReleased: () => released,
  };
}

function copyDirJsonFiles(srcDir: string, destDir: string) {
  for (const f of ['catalog.json', 'cms_content.json', 'complaints.json', 'quotes.json', 'careers.json', 'audit_logs.json']) {
    const src = path.join(srcDir, f);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(destDir, f));
    }
  }
}

async function main() {
  console.log('===============================================================');
  console.log('DEYSLA — Extended PostgreSQL Seeder Verification Suite');
  console.log('===============================================================\n');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'deysla-seed-test-'));
  const realDbDir = path.resolve(process.cwd(), 'data', 'db');
  const realBackup = path.resolve(
    process.cwd(),
    '.backups',
    'db',
    'mysql_catalog_admin_manual_2026-10-18T13-30-57-186Z.json'
  );

  try {
    // --- JSON VALIDATION TESTS ---
    // 1. Missing optional cms_content.json
    const dir1 = path.join(tmpRoot, 'case1');
    fs.mkdirSync(dir1, { recursive: true });
    copyDirJsonFiles(realDbDir, dir1);
    fs.unlinkSync(path.join(dir1, 'cms_content.json'));
    const data1 = loadAndValidateSeedData({ dbDir: dir1, catalogBackupPath: realBackup });
    assert(data1.warnings.some((w) => w.includes('cms_content.json')) && data1.services.length > 0);
    console.log('[PASS] 1. Missing optional cms_content.json uses documented fallback.');

    // 2. Missing required recovery file
    const dir2 = path.join(tmpRoot, 'case2');
    fs.mkdirSync(dir2, { recursive: true });
    copyDirJsonFiles(realDbDir, dir2);
    fs.unlinkSync(path.join(dir2, 'complaints.json'));
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir2, catalogBackupPath: realBackup }),
      /Missing required recovery file/
    );
    console.log('[PASS] 2. Missing required complaints.json fails pre-import validation.');

    // 3. Malformed JSON (including malformed optional cms_content.json)
    const dir3 = path.join(tmpRoot, 'case3');
    fs.mkdirSync(dir3, { recursive: true });
    copyDirJsonFiles(realDbDir, dir3);
    fs.writeFileSync(path.join(dir3, 'cms_content.json'), '{ invalid json', 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir3, catalogBackupPath: realBackup }),
      /Invalid JSON in recovery file/
    );
    console.log('[PASS] 3. Existing malformed cms_content.json throws informative error.');

    // 4. Unexpected JSON structure & missing required fields & invalid field types
    const dir4 = path.join(tmpRoot, 'case4');
    fs.mkdirSync(dir4, { recursive: true });
    copyDirJsonFiles(realDbDir, dir4);
    fs.writeFileSync(path.join(dir4, 'careers.json'), '{"not":"an array"}', 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir4, catalogBackupPath: realBackup }),
      /expected a top-level array/
    );
    copyDirJsonFiles(realDbDir, dir4);
    const badCms = JSON.parse(fs.readFileSync(path.join(dir4, 'cms_content.json'), 'utf-8'));
    delete badCms.pages[0].title_en;
    fs.writeFileSync(path.join(dir4, 'cms_content.json'), JSON.stringify(badCms), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir4, catalogBackupPath: realBackup }),
      /missing required "title_en"/
    );
    console.log('[PASS] 4. Unexpected JSON structure & missing required CMS field rejected.');

    // 5. Duplicate IDs, duplicate slugs, duplicate (page_slug, section_key)
    const dir5 = path.join(tmpRoot, 'case5');
    fs.mkdirSync(dir5, { recursive: true });
    copyDirJsonFiles(realDbDir, dir5);
    const dupPageCms = JSON.parse(fs.readFileSync(path.join(dir5, 'cms_content.json'), 'utf-8'));
    dupPageCms.pages[1].slug = dupPageCms.pages[0].slug; // duplicate slug, distinct ID
    fs.writeFileSync(path.join(dir5, 'cms_content.json'), JSON.stringify(dupPageCms), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir5, catalogBackupPath: realBackup }),
      /Duplicate cms_pages\.slug/
    );

    copyDirJsonFiles(realDbDir, dir5);
    const dupSecCms = JSON.parse(fs.readFileSync(path.join(dir5, 'cms_content.json'), 'utf-8'));
    dupSecCms.sections.push({ ...dupSecCms.sections[0], id: 'sec-dup-id' }); // same (page_slug, section_key)
    fs.writeFileSync(path.join(dir5, 'cms_content.json'), JSON.stringify(dupSecCms), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir5, catalogBackupPath: realBackup }),
      /Duplicate cms_page_sections \(page_slug, section_key\)/
    );
    console.log('[PASS] 5. Duplicate page slug and duplicate (page_slug, section_key) rejected.');

    // --- RELATIONSHIP & BRAND MAPPING TESTS ---
    // 6. Invalid product-category, invalid page-section, missing brand, ambiguous brand, invalid catalog ref
    const dir6 = path.join(tmpRoot, 'case6');
    fs.mkdirSync(dir6, { recursive: true });
    copyDirJsonFiles(realDbDir, dir6);
    const relCatPath = path.join(dir6, 'rel_catalog.json');

    // Invalid category
    const catBad1 = JSON.parse(fs.readFileSync(realBackup, 'utf-8'));
    catBad1.products[0].categoryId = 'missing-cat';
    fs.writeFileSync(relCatPath, JSON.stringify(catBad1), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir6, catalogBackupPath: relCatPath }),
      /unknown categoryId/
    );

    // Ambiguous duplicate brand names
    const catBad2 = JSON.parse(fs.readFileSync(realBackup, 'utf-8'));
    catBad2.brands.push({ ...catBad2.brands[0], id: 'cisco-dup' });
    fs.writeFileSync(relCatPath, JSON.stringify(catBad2), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir6, catalogBackupPath: relCatPath }),
      /Ambiguous duplicate brand name/
    );

    // Missing explicit brandId on SKU
    const catBad3 = JSON.parse(fs.readFileSync(realBackup, 'utf-8'));
    catBad3.catalogItems[0].brandId = 'non-existent-brand';
    fs.writeFileSync(relCatPath, JSON.stringify(catBad3), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir6, catalogBackupPath: relCatPath }),
      /unknown brandId/
    );

    // Invalid subcategoryId/product ref on SKU
    const catBad4 = JSON.parse(fs.readFileSync(realBackup, 'utf-8'));
    catBad4.catalogItems[0].subcategoryId = 'non-existent-product';
    fs.writeFileSync(relCatPath, JSON.stringify(catBad4), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir6, catalogBackupPath: relCatPath }),
      /unknown subcategoryId/
    );

    // Invalid page-section relationship
    const badSecCms = JSON.parse(fs.readFileSync(path.join(dir6, 'cms_content.json'), 'utf-8'));
    badSecCms.sections[0].page_slug = 'non-existent-page';
    fs.writeFileSync(path.join(dir6, 'cms_content.json'), JSON.stringify(badSecCms), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dir6, catalogBackupPath: realBackup }),
      /unknown page_slug/
    );
    console.log('[PASS] 6. Invalid category, brand, catalog ref, ambiguous brand, and page-section checks passed.');

    // --- INTENTIONALLY EMPTY CMS ARRAYS ---
    const dirEmpty = path.join(tmpRoot, 'caseEmpty');
    fs.mkdirSync(dirEmpty, { recursive: true });
    copyDirJsonFiles(realDbDir, dirEmpty);
    const emptyCms = JSON.parse(fs.readFileSync(path.join(dirEmpty, 'cms_content.json'), 'utf-8'));
    emptyCms.faqs = [];
    emptyCms.reviews = [];
    fs.writeFileSync(path.join(dirEmpty, 'cms_content.json'), JSON.stringify(emptyCms), 'utf-8');
    const emptyData = loadAndValidateSeedData({ dbDir: dirEmpty, catalogBackupPath: realBackup });
    assert(emptyData.faqs.length === 0 && emptyData.reviews.length === 0, 'Empty CMS arrays must stay empty');
    console.log('[PASS] 7. Intentionally empty CMS arrays preserved without static replacement.');

    // --- FULL RECOVERY, PRODUCT RECONCILIATION (156 + 189156), COMMIT & EXACT ID VERIFICATION ---
    const mock1 = createMockPool();
    const res1 = await seedPostgresDatabase({
      dbDir: realDbDir,
      catalogBackupPath: realBackup,
      pool: mock1.pool,
      skipMigrations: true,
    });
    assert(res1.success === true, `Expected seed success, got: ${res1.message}`);
    assert(mock1.events.includes('BEGIN') && mock1.events.includes('COMMIT'), 'Expected BEGIN and COMMIT');
    assert(!mock1.events.includes('ROLLBACK'), 'Did not expect ROLLBACK');
    assert(mock1.isReleased(), 'Expected client.release()');
    // Both 156 (Gradient) and 189156 (CCTV1) preserved => 36 products
    assert(res1.counts.cms_products === 36, `Expected 36 reconciled products, got ${res1.counts.cms_products}`);
    assert(mock1.committedTables.get('cms_products')!.has('156'), 'Expected product 156 preserved');
    assert(mock1.committedTables.get('cms_products')!.has('189156'), 'Expected product 189156 preserved');
    assert(res1.tableStats!.cms_products.verifiedIdsCount === 36 && res1.tableStats!.cms_products.missingIds.length === 0);
    // Verify Arabic FAQ content preserved
    const faq1 = mock1.committedTables.get('cms_faqs')!.get('faq-1')!;
    assert(/[\u0600-\u06FF]/.test(String(faq1.question_ar)), 'Expected Arabic FAQ text preserved');
    console.log('[PASS] 8. Full recovery committed (36 products incl. 156 & 189156, Arabic FAQs, exact ID verification).');

    // --- ROLLBACK ON FAILURE ---
    const mockFail = createMockPool({ failOnTable: 'cms_quotes' });
    const resFail = await seedPostgresDatabase({
      dbDir: realDbDir,
      catalogBackupPath: realBackup,
      pool: mockFail.pool,
      skipMigrations: true,
    });
    assert(resFail.success === false && mockFail.events.includes('ROLLBACK') && !mockFail.events.includes('COMMIT'));
    assert(mockFail.isReleased() && mockFail.committedTables.size === 0);
    console.log('[PASS] 9. Simulated insertion failure rolled back cleanly with 0 partial records.');

    // --- BEGIN FAILURE & POOL.CONNECT FAILURE ---
    const mockBeginFail = createMockPool({ failOnBegin: true });
    const resBeginFail = await seedPostgresDatabase({
      dbDir: realDbDir,
      catalogBackupPath: realBackup,
      pool: mockBeginFail.pool,
      skipMigrations: true,
    });
    assert(resBeginFail.success === false && mockBeginFail.isReleased() && !mockBeginFail.events.includes('ROLLBACK'));

    const mockConnFail = createMockPool({ failOnConnect: true });
    const resConnFail = await seedPostgresDatabase({
      dbDir: realDbDir,
      catalogBackupPath: realBackup,
      pool: mockConnFail.pool,
      skipMigrations: true,
    });
    assert(resConnFail.success === false && resConnFail.message.includes('Failed to acquire PostgreSQL client'));
    console.log('[PASS] 10. BEGIN failure releases client and pool.connect() failure returns success=false.');

    // --- SECONDARY UNIQUE CONFLICT AGAINST EXISTING DB RECORD ---
    const mockConflict = createMockPool();
    mockConflict.committedTables.set(
      'cms_pages',
      new Map([['existing-admin-page', { id: 'existing-admin-page', slug: 'home' }]])
    );
    const resConflict = await seedPostgresDatabase({
      dbDir: realDbDir,
      catalogBackupPath: realBackup,
      pool: mockConflict.pool,
      skipMigrations: true,
    });
    assert(
      resConflict.success === false &&
        resConflict.message.includes('Secondary unique constraint conflict') &&
        mockConflict.events.includes('ROLLBACK')
    );
    console.log('[PASS] 11. Secondary unique conflict (cms_pages.slug) detected and rolled back.');

    // --- IDEMPOTENT SECOND SEED & ADMIN RECORD PRESERVATION ---
    const prodRow = mock1.committedTables.get('cms_products')!.get('156')!;
    prodRow.name = 'ADMIN_EDITED_GRADIENT';
    const res2 = await seedPostgresDatabase({
      dbDir: realDbDir,
      catalogBackupPath: realBackup,
      pool: mock1.pool,
      skipMigrations: true,
    });
    assert(res2.success === true);
    assert(res2.tableStats!.cms_products.insertedCount === 0 && res2.tableStats!.cms_products.preservedCount === 36);
    assert(mock1.committedTables.get('cms_products')!.get('156')!.name === 'ADMIN_EDITED_GRADIENT');
    console.log('[PASS] 12. Idempotent second seed inserted 0 duplicates and preserved admin-edited record.');

    assert(readStrictJsonFile(path.join(tmpRoot, 'absent.json'), 'array', false) === null);

    // --- NEW AUDIT-CLOSING TESTS ---
    // 13. Partial CMS recovery file missing a required top-level key
    const dirPartial = path.join(tmpRoot, 'casePartialCms');
    fs.mkdirSync(dirPartial, { recursive: true });
    copyDirJsonFiles(realDbDir, dirPartial);
    const partialCms = JSON.parse(fs.readFileSync(path.join(dirPartial, 'cms_content.json'), 'utf-8'));
    delete partialCms.services;
    fs.writeFileSync(path.join(dirPartial, 'cms_content.json'), JSON.stringify(partialCms), 'utf-8');
    assert.throws(
      () => loadAndValidateSeedData({ dbDir: dirPartial, catalogBackupPath: realBackup }),
      /Missing required top-level property "services"/
    );
    console.log('[PASS] 13. Partial cms_content.json missing a required top-level key threw informative error.');

    // 14. Field-level mismatch triggers rollback
    const mockCorrupt = createMockPool({
      corruptOnInsert: { table: 'cms_products', field: 'name', value: 'CORRUPTED_NAME' },
    });
    const resCorrupt = await seedPostgresDatabase({
      dbDir: realDbDir,
      catalogBackupPath: realBackup,
      pool: mockCorrupt.pool,
      skipMigrations: true,
    });
    assert(
      resCorrupt.success === false &&
        resCorrupt.message.includes('Post-insert field mismatch') &&
        mockCorrupt.events.includes('ROLLBACK') &&
        !mockCorrupt.events.includes('COMMIT') &&
        mockCorrupt.committedTables.size === 0
    );
    console.log('[PASS] 14. Field-level post-insert mismatch triggered ROLLBACK cleanly.');

    // 15. JSONB & Timestamp comparison normalization
    assert(valuesMatch({ b: 2, a: [1, 3] }, '{"a":[1,3],"b":2}') === true);
    assert(valuesMatch(new Date('2026-10-18T13:30:57.186Z'), '2026-10-18T13:30:57.186Z') === true);
    assert(valuesMatch({ a: 1 }, { a: 2 }) === false);
    console.log('[PASS] 15. JSONB object/string and Date/ISO timestamp comparisons behave reliably.');

    // 16. Image path traversal & legitimate filename checks
    const warnTmp: string[] = [];
    // Valid paths & legitimate double-dot filenames
    validateImagePath('/uploads/file..name.webp', 'image', 'test-1', 'test.json', warnTmp);
    validateImagePath('/assets/products/cat..6a.png', 'image', 'test-2', 'test.json', warnTmp);
    validateImagePath('https://cdn.example.com/assets/switch.webp', 'image', 'test-3', 'test.json', warnTmp);

    // Local traversal
    assert.throws(
      () => validateImagePath('/uploads/../secret.png', 'image', 'bad-1', 'test.json', warnTmp),
      /Path traversal detected/
    );
    assert.throws(
      () => validateImagePath('/assets/../../etc/passwd', 'image', 'bad-2', 'test.json', warnTmp),
      /Path traversal detected/
    );
    // URL-encoded traversal
    assert.throws(
      () => validateImagePath('/uploads/%2e%2e/secret.png', 'image', 'bad-3', 'test.json', warnTmp),
      /Path traversal detected/
    );
    // Windows backslash traversal
    assert.throws(
      () => validateImagePath('/uploads/..\\secret.png', 'image', 'bad-4', 'test.json', warnTmp),
      /Unsafe image path/
    );
    assert.throws(
      () => validateImagePath('/assets/%2e%2e%5csecret.png', 'image', 'bad-5', 'test.json', warnTmp),
      /Unsafe encoded separator/
    );
    console.log('[PASS] 16. Image path traversal (local, URL-encoded, Windows backslash) rejected; double-dot filenames & HTTPS accepted.');

    console.log('\n[ALL 16 EXTENDED SEEDER TESTS PASSED]');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[SEED TEST FAILED]', err);
  process.exit(1);
});
