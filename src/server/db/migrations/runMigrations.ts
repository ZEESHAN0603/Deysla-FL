import { getPgPool, checkPostgresConnection } from '../postgres.ts';

export interface Migration {
  id: string;
  name: string;
  up: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    id: '001_create_cms_schema',
    name: 'Create CMS and Website Content Tables (PostgreSQL)',
    up: [
      `CREATE TABLE IF NOT EXISTS cms_migrations (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      );`,

      `CREATE TABLE IF NOT EXISTS cms_settings (
        setting_key VARCHAR(100) PRIMARY KEY,
        setting_value TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,

      `CREATE TABLE IF NOT EXISTS cms_pages (
        id VARCHAR(100) PRIMARY KEY,
        slug VARCHAR(100) NOT NULL UNIQUE,
        title_en VARCHAR(255) NOT NULL,
        title_ar VARCHAR(255) DEFAULT '',
        meta_title VARCHAR(255) DEFAULT '',
        meta_description TEXT,
        is_published BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_page_slug ON cms_pages (slug);`,
      `CREATE INDEX IF NOT EXISTS idx_page_published ON cms_pages (is_published);`,

      `CREATE TABLE IF NOT EXISTS cms_page_sections (
        id VARCHAR(100) PRIMARY KEY,
        page_slug VARCHAR(100) NOT NULL,
        section_key VARCHAR(100) NOT NULL,
        title VARCHAR(255) DEFAULT '',
        subtitle VARCHAR(255) DEFAULT '',
        content JSONB DEFAULT '{}'::jsonb,
        sort_order INTEGER DEFAULT 0,
        is_visible BOOLEAN DEFAULT TRUE,
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        CONSTRAINT uq_page_section UNIQUE (page_slug, section_key)
      );`,
      `CREATE INDEX IF NOT EXISTS idx_section_page ON cms_page_sections (page_slug);`,
      `CREATE INDEX IF NOT EXISTS idx_section_order ON cms_page_sections (sort_order);`,

      `CREATE TABLE IF NOT EXISTS cms_services (
        id VARCHAR(100) PRIMARY KEY,
        number VARCHAR(20) DEFAULT '',
        slug VARCHAR(100) NOT NULL UNIQUE,
        title VARCHAR(255) NOT NULL,
        short_description TEXT,
        overview TEXT,
        image VARCHAR(500) DEFAULT '',
        image_alt VARCHAR(255) DEFAULT '',
        icon VARCHAR(100) DEFAULT '',
        sub_services JSONB DEFAULT '[]'::jsonb,
        deliverables JSONB DEFAULT '[]'::jsonb,
        process_steps JSONB DEFAULT '[]'::jsonb,
        relevant_categories JSONB DEFAULT '[]'::jsonb,
        relevant_brand_ids JSONB DEFAULT '[]'::jsonb,
        sort_order INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_service_slug ON cms_services (slug);`,
      `CREATE INDEX IF NOT EXISTS idx_service_active ON cms_services (is_active);`,
      `CREATE INDEX IF NOT EXISTS idx_service_order ON cms_services (sort_order);`,

      `CREATE TABLE IF NOT EXISTS cms_product_categories (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        slug VARCHAR(100) NOT NULL UNIQUE,
        icon VARCHAR(100) DEFAULT '',
        headline VARCHAR(255) DEFAULT '',
        description TEXT,
        featured_image VARCHAR(500) DEFAULT '',
        sort_order INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_cat_slug ON cms_product_categories (slug);`,
      `CREATE INDEX IF NOT EXISTS idx_cat_order ON cms_product_categories (sort_order);`,

      `CREATE TABLE IF NOT EXISTS cms_products (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        slug VARCHAR(150) NOT NULL,
        category_id VARCHAR(100) NOT NULL,
        category_name VARCHAR(255) DEFAULT '',
        description TEXT,
        subcategories JSONB DEFAULT '[]'::jsonb,
        key_applications JSONB DEFAULT '[]'::jsonb,
        image VARCHAR(500) DEFAULT '',
        image_alt VARCHAR(255) DEFAULT '',
        brand_ids JSONB DEFAULT '[]'::jsonb,
        status VARCHAR(20) DEFAULT 'active',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_product_cat ON cms_products (category_id);`,
      `CREATE INDEX IF NOT EXISTS idx_product_status ON cms_products (status);`,

      `CREATE TABLE IF NOT EXISTS cms_catalog_items (
        id VARCHAR(100) PRIMARY KEY,
        sku VARCHAR(100) NOT NULL,
        name VARCHAR(255) NOT NULL,
        part_number VARCHAR(100) DEFAULT '',
        subcategory_id VARCHAR(100) DEFAULT '',
        subcategory_name VARCHAR(255) DEFAULT '',
        category_id VARCHAR(100) NOT NULL,
        category_name VARCHAR(255) DEFAULT '',
        description TEXT,
        badge VARCHAR(100) DEFAULT '',
        specifications JSONB DEFAULT '[]'::jsonb,
        image VARCHAR(500) DEFAULT '',
        image_webp VARCHAR(500) DEFAULT '',
        brand_id VARCHAR(100) DEFAULT '',
        brand_name VARCHAR(100) DEFAULT '',
        status VARCHAR(20) DEFAULT 'active',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_catitem_sku ON cms_catalog_items (sku);`,
      `CREATE INDEX IF NOT EXISTS idx_catitem_cat ON cms_catalog_items (category_id);`,
      `CREATE INDEX IF NOT EXISTS idx_catitem_sub ON cms_catalog_items (subcategory_id);`,
      `CREATE INDEX IF NOT EXISTS idx_catitem_brand ON cms_catalog_items (brand_id);`,
      `CREATE INDEX IF NOT EXISTS idx_catitem_status ON cms_catalog_items (status);`,

      `CREATE TABLE IF NOT EXISTS cms_brands (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        slug VARCHAR(150) NOT NULL,
        logo VARCHAR(500) DEFAULT '',
        category_ids JSONB DEFAULT '[]'::jsonb,
        product_ids JSONB DEFAULT '[]'::jsonb,
        origin VARCHAR(100) DEFAULT 'Global',
        website VARCHAR(255) DEFAULT '',
        description TEXT,
        status VARCHAR(20) DEFAULT 'active',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_brand_slug ON cms_brands (slug);`,
      `CREATE INDEX IF NOT EXISTS idx_brand_status ON cms_brands (status);`,

      `CREATE TABLE IF NOT EXISTS cms_brand_equipment (
        id VARCHAR(100) PRIMARY KEY,
        brand_id VARCHAR(100) NOT NULL,
        model VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT '',
        specs JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_be_brand ON cms_brand_equipment (brand_id);`,

      `CREATE TABLE IF NOT EXISTS cms_projects (
        id VARCHAR(100) PRIMARY KEY,
        slug VARCHAR(150) NOT NULL UNIQUE,
        title VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT '',
        client_sector VARCHAR(150) DEFAULT '',
        location VARCHAR(150) DEFAULT '',
        short_description TEXT,
        full_overview TEXT,
        scope_of_work JSONB DEFAULT '[]'::jsonb,
        technologies_used JSONB DEFAULT '[]'::jsonb,
        image VARCHAR(500) DEFAULT '',
        is_placeholder BOOLEAN DEFAULT FALSE,
        is_featured BOOLEAN DEFAULT FALSE,
        is_active BOOLEAN DEFAULT TRUE,
        sort_order INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_project_slug ON cms_projects (slug);`,
      `CREATE INDEX IF NOT EXISTS idx_project_featured ON cms_projects (is_featured);`,
      `CREATE INDEX IF NOT EXISTS idx_project_active ON cms_projects (is_active);`,

      `CREATE TABLE IF NOT EXISTS cms_gallery (
        id VARCHAR(100) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT '',
        image VARCHAR(500) NOT NULL,
        description TEXT,
        sort_order INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_gallery_order ON cms_gallery (sort_order);`,
      `CREATE INDEX IF NOT EXISTS idx_gallery_active ON cms_gallery (is_active);`,

      `CREATE TABLE IF NOT EXISTS cms_reviews (
        id VARCHAR(100) PRIMARY KEY,
        client_name VARCHAR(255) NOT NULL,
        client_role VARCHAR(150) DEFAULT '',
        company_name VARCHAR(255) DEFAULT '',
        industry VARCHAR(150) DEFAULT '',
        quote TEXT NOT NULL,
        rating INTEGER DEFAULT 5,
        project_ref VARCHAR(150) DEFAULT '',
        is_approved BOOLEAN DEFAULT TRUE,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_review_active ON cms_reviews (is_active);`,
      `CREATE INDEX IF NOT EXISTS idx_review_approved ON cms_reviews (is_approved);`,

      `CREATE TABLE IF NOT EXISTS cms_faqs (
        id VARCHAR(100) PRIMARY KEY,
        category VARCHAR(100) DEFAULT 'General',
        question_en TEXT NOT NULL,
        question_ar TEXT,
        answer_en TEXT NOT NULL,
        answer_ar TEXT,
        sort_order INTEGER DEFAULT 0,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_faq_order ON cms_faqs (sort_order);`,
      `CREATE INDEX IF NOT EXISTS idx_faq_active ON cms_faqs (is_active);`,

      `CREATE TABLE IF NOT EXISTS cms_complaints (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        contact VARCHAR(100) DEFAULT '',
        company_name VARCHAR(255) DEFAULT '',
        message TEXT NOT NULL,
        status VARCHAR(50) DEFAULT 'New',
        notes TEXT,
        submitted_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_complaint_status ON cms_complaints (status);`,
      `CREATE INDEX IF NOT EXISTS idx_complaint_submitted ON cms_complaints (submitted_at);`,

      `CREATE TABLE IF NOT EXISTS cms_quotes (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        phone VARCHAR(100) NOT NULL,
        company_name VARCHAR(255) NOT NULL,
        city VARCHAR(100) NOT NULL,
        project_timeline VARCHAR(100) NOT NULL,
        notes TEXT,
        items JSONB DEFAULT '[]'::jsonb,
        status VARCHAR(50) DEFAULT 'Pending',
        submitted_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_quote_status ON cms_quotes (status);`,
      `CREATE INDEX IF NOT EXISTS idx_quote_submitted ON cms_quotes (submitted_at);`,

      `CREATE TABLE IF NOT EXISTS cms_careers (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        phone VARCHAR(100) NOT NULL,
        position VARCHAR(150) NOT NULL,
        experience VARCHAR(100) DEFAULT '',
        notice_period VARCHAR(100) DEFAULT '',
        portfolio_url VARCHAR(500) DEFAULT '',
        cover_letter TEXT,
        resume_filename VARCHAR(255) DEFAULT '',
        resume_path VARCHAR(500) DEFAULT '',
        status VARCHAR(50) DEFAULT 'New',
        submitted_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_career_status ON cms_careers (status);`,
      `CREATE INDEX IF NOT EXISTS idx_career_submitted ON cms_careers (submitted_at);`,

      `CREATE TABLE IF NOT EXISTS cms_audit_logs (
        id VARCHAR(100) PRIMARY KEY,
        timestamp TIMESTAMPTZ DEFAULT NOW(),
        "user" VARCHAR(100) NOT NULL,
        action VARCHAR(50) NOT NULL,
        entity VARCHAR(50) NOT NULL,
        entity_id VARCHAR(100) NOT NULL,
        details TEXT
      );`,
      `CREATE INDEX IF NOT EXISTS idx_audit_entity ON cms_audit_logs (entity, entity_id);`,
      `CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON cms_audit_logs (timestamp);`,

      `CREATE TABLE IF NOT EXISTS cms_media (
        id VARCHAR(100) PRIMARY KEY,
        filename VARCHAR(255) NOT NULL,
        public_url VARCHAR(500) NOT NULL,
        folder VARCHAR(100) DEFAULT 'uploads',
        size_bytes BIGINT DEFAULT 0,
        mime_type VARCHAR(100) DEFAULT '',
        uploaded_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_media_folder ON cms_media (folder);`,
    ],
  },
  {
    id: '002_enhance_complaints_and_careers',
    name: 'Add inquiry type to complaints and notes to careers',
    up: [
      `ALTER TABLE cms_complaints ADD COLUMN IF NOT EXISTS type VARCHAR(50) DEFAULT 'Contact Enquiry';`,
      `ALTER TABLE cms_careers ADD COLUMN IF NOT EXISTS notes TEXT;`,
    ],
  },
  {
    id: '003_ai_rag_and_chat',
    name: 'Create AI RAG knowledge documents and chatbot session/message tables',
    up: [
      `CREATE TABLE IF NOT EXISTS ai_documents (
        id VARCHAR(150) PRIMARY KEY,
        source_type VARCHAR(50) NOT NULL,
        source_id VARCHAR(120) NOT NULL,
        title VARCHAR(300) NOT NULL,
        content TEXT NOT NULL,
        language VARCHAR(16) DEFAULT 'en',
        metadata JSONB DEFAULT '{}'::jsonb,
        content_hash VARCHAR(64) NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_ai_docs_source ON ai_documents (source_type, source_id);`,
      `CREATE INDEX IF NOT EXISTS idx_ai_docs_fts ON ai_documents USING GIN (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, '')));`,

      `CREATE TABLE IF NOT EXISTS ai_chat_sessions (
        id VARCHAR(100) PRIMARY KEY,
        language VARCHAR(16) DEFAULT 'en',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );`,

      `CREATE TABLE IF NOT EXISTS ai_chat_messages (
        id VARCHAR(120) PRIMARY KEY,
        session_id VARCHAR(100) NOT NULL REFERENCES ai_chat_sessions(id) ON DELETE CASCADE,
        role VARCHAR(20) NOT NULL,
        content TEXT NOT NULL,
        model_used VARCHAR(120) DEFAULT '',
        tool_calls JSONB DEFAULT '[]'::jsonb,
        sources JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );`,
      `CREATE INDEX IF NOT EXISTS idx_ai_msg_session ON ai_chat_messages (session_id, created_at);`,
    ],
  },
];

export async function runMigrations(): Promise<{ success: boolean; appliedCount: number; message: string }> {
  const connCheck = await checkPostgresConnection(true);
  if (!connCheck.connected) {
    return {
      success: false,
      appliedCount: 0,
      message: `PostgreSQL not reachable: ${connCheck.error}. Skipping database migrations.`,
    };
  }

  const pool = await getPgPool();
  if (!pool) {
    return { success: false, appliedCount: 0, message: 'Could not obtain database pool.' };
  }

  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS cms_migrations (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    const { rows } = await client.query('SELECT id FROM cms_migrations');
    const appliedIds = new Set(rows.map((r: any) => r.id));

    let appliedCount = 0;

    for (const migration of MIGRATIONS) {
      if (!appliedIds.has(migration.id)) {
        console.log(`[DEYSLA Migration] Applying migration ${migration.id}: ${migration.name}...`);
        await client.query('BEGIN');
        try {
          for (const sql of migration.up) {
            await client.query(sql);
          }
          await client.query('INSERT INTO cms_migrations (id, name) VALUES ($1, $2)', [
            migration.id,
            migration.name,
          ]);
          await client.query('COMMIT');
        } catch (migErr) {
          await client.query('ROLLBACK');
          throw migErr;
        }
        appliedCount++;
        console.log(`[DEYSLA Migration] Applied migration ${migration.id} successfully.`);
      }
    }

    return {
      success: true,
      appliedCount,
      message: `PostgreSQL migrations checked successfully. Applied ${appliedCount} new migrations.`,
    };
  } catch (err: any) {
    console.error('[DEYSLA Migration Error]', err);
    return {
      success: false,
      appliedCount: 0,
      message: `Migration failed: ${err?.message || 'Unknown error'}`,
    };
  } finally {
    client.release();
  }
}

// Allow direct CLI execution: tsx src/server/db/migrations/runMigrations.ts
if (process.argv[1] && (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('runMigrations.ts'))) {
  console.log('[DEYSLA DB] Running PostgreSQL migrations...');
  runMigrations().then((res) => {
    console.log(res.message);
    process.exit(res.success ? 0 : 1);
  });
}
