import fs from 'fs';
import path from 'path';
import type { Pool, PoolClient } from 'pg';
import { getPgPool, checkPostgresConnection } from './postgres.ts';
import { runMigrations } from './migrations/runMigrations.ts';

// Static seed data definitions (used only as documented fallback when optional CMS source is missing)
import { COMPANY_DATA } from '../../data/company.ts';
import { SERVICES_DATA } from '../../data/services.ts';
import { PROJECTS_DATA } from '../../data/projects.ts';
import { GALLERY_DATA } from '../../data/gallery.ts';
import { REVIEWS_DATA } from '../../data/reviews.ts';
import { PRODUCT_CATEGORIES } from '../../data/productCategories.ts';
import { BRAND_EQUIPMENT_ITEMS } from '../../data/brandProducts.ts';
import { PRODUCTS_DATA } from '../../data/products.ts';
import { CATALOG_ITEMS } from '../../data/productCatalogItems.ts';
import { BRANDS_DATA } from '../../data/brands.ts';

export const INITIAL_FAQS = [
  {
    id: 'faq-1',
    category: 'General',
    question_en: 'What core enterprise technology solutions does DEYSLA provide?',
    question_ar: 'ما هي حلول التكنولوجيا المؤسسية الأساسية التي تقدمها ديسلا؟',
    answer_en: 'DEYSLA delivers turnkey enterprise IT infrastructure, structured cabling (Cat6A & Fiber), data center staging, cybersecurity & next-gen firewalls, CCTV IP surveillance, biometric speed gates, industrial automation networking, and business telephony.',
    answer_ar: 'تقدم ديسلا بنية تحتية متكاملة لتقنية المعلومات، التمديدات الهيكلية، تجهيز مراكز البيانات، الأمن السيبراني، المراقبة بالكاميرات، البوابات الأمنية، وشبكات الأتمتة الصناعية.',
    sort_order: 1,
    is_active: true,
  },
  {
    id: 'faq-2',
    category: 'Procurement',
    question_en: 'Are your hardware products and brand alliances genuine OEM components?',
    question_ar: 'هل منتجات الأجهزة والماركات الشريكة أصلية ومعتمدة؟',
    answer_en: 'Yes. All hardware supplied by DEYSLA is 100% genuine OEM certified equipment sourced directly through authorized regional and global distribution channels, complete with manufacturer warranty and serial verification.',
    answer_ar: 'نعم. جميع الأجهزة الموردة من ديسلا أصلية ومعتمدة 100% من المصنعين مباشرة مع ضمان رسمي وتوثيق بالأرقام التسلسلية.',
    sort_order: 2,
    is_active: true,
  },
  {
    id: 'faq-3',
    category: 'Support',
    question_en: 'Where are your regional support offices located?',
    question_ar: 'أين تقع مكاتب الدعم الإقليمية الخاصة بكم؟',
    answer_en: 'DEYSLA operates certified regional facilities in Al Khalidiya, Dammam (Kingdom of Saudi Arabia), BIW Business Park, Al Hidd (Bahrain), and Charleston, West Virginia (United States).',
    answer_ar: 'تعمل مكاتب ديسلا الإقليمية في الخالدية بالدمام (المملكة العربية السعودية)، مجمع البحرين الاستثماري (البحرين)، وتشارلستون في فرجينيا الغربية (الولايات المتحدة).',
    sort_order: 3,
    is_active: true,
  },
  {
    id: 'faq-4',
    category: 'Services',
    question_en: 'How can I request a formal Quotation (RFQ) for an infrastructure project?',
    question_ar: 'كيف يمكنني طلب عرض أسعار رسمي لمشروع بنية تحتية؟',
    answer_en: 'You can build your Bill of Quantities (BOQ) directly on our website via the commercial catalog and submit an RFQ, or reach our regional engineering desk at enquiry-sa@deysla.com or +966-544553670.',
    answer_ar: 'يمكنك إعداد قائمة الكميات الخاصة بك مباشرة عبر موقعنا وتقديم طلب عرض أسعار أو التواصل مع مكتبنا الهندسي عبر enquiry-sa@deysla.com.',
    sort_order: 4,
    is_active: true,
  },
];

export interface TableSeedStats {
  sourceCount: number;
  insertedCount: number;
  preservedCount: number;
  finalCount: number;
  verifiedIdsCount: number;
  missingIds: string[];
}

export interface SeedResult {
  success: boolean;
  message: string;
  counts: Record<string, number>;
  tableStats?: Record<string, TableSeedStats>;
  warnings?: string[];
}

export interface SeedOptions {
  /** Override directory containing catalog.json, cms_content.json, complaints.json, etc. */
  dbDir?: string;
  /** Override path to primary catalog backup JSON */
  catalogBackupPath?: string;
  /** Allow missing recovery JSON files to fall back to empty/static (for unit tests) */
  allowMissingOptional?: boolean;
  /** Optional injected pg Pool (for isolated unit testing without VPS connection) */
  pool?: Pool;
  /** Skip running migrations (for isolated unit tests with mocked client) */
  skipMigrations?: boolean;
  /** If true, fail when a catalog item's brand string cannot be unambiguously mapped to cms_brands */
  strictBrandMapping?: boolean;
}

/**
 * Strictly read and validate a JSON recovery file.
 * - Throws if `required: true` and the file is missing.
 * - Throws if the file exists and contains invalid JSON or wrong top-level type.
 * - Returns `null` ONLY if `required: false` and the file genuinely does not exist.
 */
export function readStrictJsonFile<T>(
  filePath: string,
  expectedType: 'array' | 'object',
  required: boolean
): T | null {
  if (!fs.existsSync(filePath)) {
    if (required) {
      throw new Error(`Missing required recovery file: "${filePath}"`);
    }
    return null;
  }

  let raw: string;
  try {
    raw = fs.readFileSync(filePath, 'utf-8');
  } catch (err: any) {
    throw new Error(`Failed to read recovery file "${filePath}": ${err?.message || 'Read error'}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err: any) {
    throw new Error(`Invalid JSON in recovery file "${filePath}": ${err?.message || 'Parse error'}`);
  }

  if (expectedType === 'array') {
    if (!Array.isArray(parsed)) {
      throw new Error(
        `Unexpected JSON structure in "${filePath}": expected a top-level array, got ${typeof parsed}.`
      );
    }
  } else {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(
        `Unexpected JSON structure in "${filePath}": expected a top-level object, got ${Array.isArray(parsed) ? 'array' : typeof parsed}.`
      );
    }
  }

  return parsed as T;
}

function assertUniqueIds(items: Array<{ id?: unknown }>, label: string, filePath: string): void {
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== 'object') {
      throw new Error(`Malformed ${label} record at index ${i} in "${filePath}": expected object.`);
    }
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id) {
      throw new Error(`Missing required "id" in ${label} record at index ${i} in "${filePath}".`);
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate ID "${id}" found in ${label} ("${filePath}").`);
    }
    seen.add(id);
  }
}

function assertUniqueField(
  items: Array<Record<string, any>>,
  field: string,
  label: string,
  filePath: string
): void {
  const seen = new Map<string, string>();
  for (const item of items) {
    const val = typeof item[field] === 'string' ? item[field].trim() : '';
    if (!val) {
      throw new Error(`Missing required "${field}" in ${label} record "${item.id}" ("${filePath}").`);
    }
    const existingId = seen.get(val);
    if (existingId !== undefined) {
      throw new Error(
        `Duplicate ${label}.${field} "${val}" between records "${existingId}" and "${item.id}" in "${filePath}".`
      );
    }
    seen.set(val, String(item.id));
  }
}

function assertUniqueComposite(
  items: Array<Record<string, any>>,
  fieldA: string,
  fieldB: string,
  label: string,
  filePath: string
): void {
  const seen = new Map<string, string>();
  for (const item of items) {
    const a = typeof item[fieldA] === 'string' ? item[fieldA].trim() : '';
    const b = typeof item[fieldB] === 'string' ? item[fieldB].trim() : '';
    const key = `${a}::${b}`;
    const existingId = seen.get(key);
    if (existingId !== undefined) {
      throw new Error(
        `Duplicate ${label} (${fieldA}, ${fieldB}) = ("${a}", "${b}") between records "${existingId}" and "${item.id}" in "${filePath}".`
      );
    }
    seen.set(key, String(item.id));
  }
}

function assertValidTimestamp(value: unknown, fieldName: string, recordId: string, filePath: string): Date {
  if (value === undefined || value === null || value === '') {
    return new Date();
  }
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid timestamp "${String(value)}" in ${fieldName} for record "${recordId}" ("${filePath}").`);
  }
  return d;
}

export function validateImagePath(
  value: unknown,
  fieldName: string,
  recordId: string,
  filePath: string,
  warnings: string[]
): void {
  if (value === undefined || value === null || value === '') return;
  if (typeof value !== 'string') {
    throw new Error(`Invalid ${fieldName} (must be string) for record "${recordId}" ("${filePath}").`);
  }
  const trimmed = value.trim();
  if (trimmed === '') return;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      new URL(trimmed);
      return;
    } catch {
      throw new Error(
        `Invalid remote URL "${trimmed}" in ${fieldName} for record "${recordId}" ("${filePath}").`
      );
    }
  }

  if (!trimmed.startsWith('/assets/') && !trimmed.startsWith('/uploads/')) {
    throw new Error(
      `Invalid image path "${trimmed}" in ${fieldName} for record "${recordId}" ("${filePath}"). Expected /assets/, /uploads/, or http(s)://.`
    );
  }

  // Reject Windows backslashes, null bytes, and URL-encoded traversal
  if (trimmed.includes('\\') || trimmed.includes('\0')) {
    throw new Error(
      `Unsafe image path "${trimmed}" in ${fieldName} for record "${recordId}" ("${filePath}").`
    );
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    throw new Error(
      `Malformed URL encoding in image path "${trimmed}" in ${fieldName} for record "${recordId}" ("${filePath}").`
    );
  }

  if (decoded.includes('\\') || decoded.includes('\0')) {
    throw new Error(
      `Unsafe encoded separator in image path "${trimmed}" in ${fieldName} for record "${recordId}" ("${filePath}").`
    );
  }

  const segments = decoded.split('/').filter((s) => s.length > 0);
  if (segments.some((seg) => seg === '..' || seg === '.')) {
    throw new Error(
      `Path traversal detected in image path "${trimmed}" in ${fieldName} for record "${recordId}" ("${filePath}").`
    );
  }

  const normalized = path.posix.normalize(decoded);
  if (!normalized.startsWith('/uploads/') && !normalized.startsWith('/assets/')) {
    throw new Error(
      `Normalized image path "${normalized}" escapes allowed prefixes in ${fieldName} for record "${recordId}" ("${filePath}").`
    );
  }

  // Distinguish invalid path syntax from missing local file (e.g., in minimal review packages)
  if (normalized.startsWith('/uploads/')) {
    const fn = normalized.replace(/^\/uploads\//, '');
    const inData = fs.existsSync(path.resolve(process.cwd(), 'data', 'uploads', fn));
    const inLegacy = fs.existsSync(path.resolve(process.cwd(), 'public', 'assets', 'uploads', fn));
    if (!inData && !inLegacy) {
      warnings.push(`Referenced upload file not found locally for ${recordId} (${fieldName}: "${trimmed}").`);
    }
  } else if (normalized.startsWith('/assets/')) {
    const inPublic = fs.existsSync(path.resolve(process.cwd(), 'public', normalized.replace(/^\//, '')));
    if (!inPublic) {
      warnings.push(`Referenced static asset not found locally for ${recordId} (${fieldName}: "${trimmed}").`);
    }
  }
}

function assertJsonbSerializable(value: unknown, fieldName: string, recordId: string): string {
  try {
    return JSON.stringify(value ?? null);
  } catch (err: any) {
    throw new Error(`Non-JSONB-serializable value in ${fieldName} for record "${recordId}": ${err?.message}`);
  }
}

function getStaticSettingsDefaults(): Record<string, any> {
  return {
    company_name: COMPANY_DATA.name,
    tagline: COMPANY_DATA.tagline,
    director_name: COMPANY_DATA.director.name,
    director_title: COMPANY_DATA.director.title,
    director_image: COMPANY_DATA.director.image,
    director_message: COMPANY_DATA.director.message,
    contact_phone: COMPANY_DATA.contact.phone,
    contact_phone_formatted: COMPANY_DATA.contact.phoneFormatted,
    contact_email: COMPANY_DATA.contact.email,
    contact_primary_location: COMPANY_DATA.contact.primaryLocation,
    contact_primary_city: COMPANY_DATA.contact.primaryCity,
    contact_primary_country: COMPANY_DATA.contact.primaryCountry,
    offices_data: COMPANY_DATA.offices,
    global_presence_data: COMPANY_DATA.globalPresence,
    company_stats: COMPANY_DATA.stats,
    about_data: COMPANY_DATA.about,
  };
}

function getStaticDefaultPages() {
  return [
    { id: 'page-home', slug: 'home', title_en: 'Home', title_ar: 'الرئيسية', meta_title: 'DEYSLA IT Solutions | Enterprise Infrastructure & Security', meta_description: 'Empowering businesses across KSA, Bahrain, and USA with turnkey enterprise technology solutions.', is_published: true },
    { id: 'page-about', slug: 'about', title_en: 'About Us', title_ar: 'من نحن', meta_title: 'About DEYSLA IT Solutions | Vision, Leadership & Heritage', meta_description: 'Learn about our journey, leadership, core pillars, and regional footprint.', is_published: true },
    { id: 'page-services', slug: 'services', title_en: 'Services', title_ar: 'خدماتنا', meta_title: 'Enterprise IT Services & Engineering | DEYSLA IT Solutions', meta_description: 'Comprehensive technology solutions from data centers to cybersecurity and industrial automation.', is_published: true },
    { id: 'page-products', slug: 'products', title_en: 'Products & Brands', title_ar: 'المنتجات والعلامات التجارية', meta_title: 'Commercial Hardware Catalogue & OEM Partners | DEYSLA', meta_description: 'Procure certified enterprise IT hardware, networking, cabling, and surveillance systems.', is_published: true },
    { id: 'page-projects', slug: 'projects', title_en: 'Projects', title_ar: 'مشاريعنا', meta_title: 'Enterprise Technology Case Studies & Turnkey Projects | DEYSLA', meta_description: 'Explore completed data center, cabling, security, and automation projects.', is_published: true },
    { id: 'page-gallery', slug: 'gallery', title_en: 'Showcase Gallery', title_ar: 'معرض الأعمال', meta_title: 'Technology Operations & Staging Gallery | DEYSLA', meta_description: 'Field installations, staging benchmarks, and technology deployments.', is_published: true },
    { id: 'page-careers', slug: 'careers', title_en: 'Careers', title_ar: 'الوظائف', meta_title: 'Careers & Engineering Opportunities | DEYSLA IT Solutions', meta_description: 'Join our team of technology professionals in Saudi Arabia and regional hubs.', is_published: true },
    { id: 'page-contact', slug: 'contact', title_en: 'Contact Us', title_ar: 'اتصل بنا', meta_title: 'Contact Regional Engineering Hubs | DEYSLA IT Solutions', meta_description: 'Get in touch with our offices in Dammam, Bahrain, or the USA.', is_published: true },
  ];
}

function getStaticDefaultSections() {
  return [
    {
      id: 'sec-home-hero',
      page_slug: 'home',
      section_key: 'hero',
      title: 'Empowering Businesses Through Innovative Technology',
      subtitle: 'Enterprise IT Infrastructure, Networking, Security & Automation',
      content: {
        heading: 'EMPOWERING BUSINESSES THROUGH INNOVATIVE TECHNOLOGY SOLUTIONS',
        tagline: 'Leading enterprise hardware distribution, turnkey deployment, and digital engineering across KSA, Bahrain, and USA.',
        ctaPrimaryText: 'Explore Solutions',
        ctaPrimaryLink: '/services',
        ctaSecondaryText: 'Request Quotation',
        ctaSecondaryLink: '/cart',
        videoSrc: '/assets/video/hero.mp4',
      },
      sort_order: 1,
      is_visible: true,
    },
    {
      id: 'sec-home-company_intro',
      page_slug: 'home',
      section_key: 'company_intro',
      title: 'End-to-End Enterprise Technology Partner',
      subtitle: 'Engineering Excellence & Certified Distribution',
      content: {
        description: 'DEYSLA IT Solutions is a premier technology provider operating across Saudi Arabia, the Kingdom of Bahrain, and the United States. We specialize in supply, deployment, and lifecycle maintenance of mission-critical IT infrastructure.',
        badge: 'ISO Compliant Engineering & OEM Alliances',
      },
      sort_order: 2,
      is_visible: true,
    },
    {
      id: 'sec-home-stats',
      page_slug: 'home',
      section_key: 'stats',
      title: 'Proven Scale & Regional Impact',
      subtitle: 'Key Milestones',
      content: COMPANY_DATA.stats,
      sort_order: 3,
      is_visible: true,
    },
  ];
}

export interface ValidatedSeedData {
  settings: Record<string, any>;
  pages: any[];
  sections: any[];
  services: any[];
  categories: any[];
  products: any[];
  catalogItems: any[];
  brands: any[];
  brandEquipment: any[];
  projects: any[];
  gallery: any[];
  reviews: any[];
  faqs: any[];
  complaints: any[];
  quotes: any[];
  careers: any[];
  auditLogs: any[];
  catalogSourcePath: string;
  cmsSourcePath: string;
  warnings: string[];
}

/**
 * Load and validate all recovery JSON files, relationships, secondary unique keys,
 * brand mappings, image paths, and timestamps BEFORE opening any DB transaction.
 */
export function loadAndValidateSeedData(options: SeedOptions = {}): ValidatedSeedData {
  const dbDir = options.dbDir || path.resolve(process.cwd(), 'data', 'db');
  const catalogFile = path.join(dbDir, 'catalog.json');
  const latestBackup =
    options.catalogBackupPath ||
    path.resolve(process.cwd(), '.backups', 'db', 'mysql_catalog_admin_manual_2026-10-18T13-30-57-186Z.json');
  const cmsContentFile = path.join(dbDir, 'cms_content.json');
  const complaintsFile = path.join(dbDir, 'complaints.json');
  const quotesFile = path.join(dbDir, 'quotes.json');
  const careersFile = path.join(dbDir, 'careers.json');
  const auditFile = path.join(dbDir, 'audit_logs.json');
  const warnings: string[] = [];

  // 1. Catalog source: prefer latest verified MySQL manual backup if present, else required catalog.json
  const catalogSourcePath = fs.existsSync(latestBackup) ? latestBackup : catalogFile;
  const catalogRequired = !options.allowMissingOptional;
  const rawCatalog = readStrictJsonFile<Record<string, any>>(catalogSourcePath, 'object', catalogRequired);

  // Also inspect data/db/catalog.json if different from catalogSourcePath to reconcile non-overlapping products (e.g., ID 156 vs 189156)
  const secondaryCatalog =
    catalogSourcePath !== catalogFile && fs.existsSync(catalogFile)
      ? readStrictJsonFile<Record<string, any>>(catalogFile, 'object', false)
      : null;

  let products: any[] = rawCatalog ? [...rawCatalog.products] : [...PRODUCTS_DATA];
  const catalogItems: any[] = rawCatalog ? [...rawCatalog.catalogItems] : [...CATALOG_ITEMS];
  const brands: any[] = rawCatalog ? [...rawCatalog.brands] : [...BRANDS_DATA];
  const categories: any[] = rawCatalog?.categories ? [...rawCatalog.categories] : [...PRODUCT_CATEGORIES];
  const brandEquipment: any[] = rawCatalog
    ? [...rawCatalog.brandEquipmentItems]
    : [...BRAND_EQUIPMENT_ITEMS];

  if (rawCatalog) {
    if (!Array.isArray(rawCatalog.products)) throw new Error(`Missing "products" array in "${catalogSourcePath}".`);
    if (!Array.isArray(rawCatalog.catalogItems)) throw new Error(`Missing "catalogItems" array in "${catalogSourcePath}".`);
    if (!Array.isArray(rawCatalog.brands)) throw new Error(`Missing "brands" array in "${catalogSourcePath}".`);
    if (!Array.isArray(rawCatalog.brandEquipmentItems)) throw new Error(`Missing "brandEquipmentItems" array in "${catalogSourcePath}".`);
    if (rawCatalog.categories !== undefined && !Array.isArray(rawCatalog.categories)) {
      throw new Error(`Invalid "categories" field (expected array) in "${catalogSourcePath}".`);
    }
  } else {
    warnings.push(`Optional catalog recovery file missing (${catalogSourcePath}); using static catalog defaults.`);
  }

  // Preserve non-overlapping products from data/db/catalog.json (e.g., ID 156 "Gradient") alongside oct18 (ID 189156 "CCTV1")
  if (secondaryCatalog && Array.isArray(secondaryCatalog.products)) {
    const primaryProdIds = new Set(products.map((p) => p?.id));
    for (const secProd of secondaryCatalog.products) {
      if (secProd?.id && !primaryProdIds.has(secProd.id)) {
        products.push(secProd);
        primaryProdIds.add(secProd.id);
        warnings.push(
          `Reconciled product ID "${secProd.id}" ("${secProd.name}") from "${catalogFile}" not present in "${catalogSourcePath}".`
        );
      }
    }
  }

  const normalizedEquipment = brandEquipment.map((eq, i) => ({
    ...eq,
    id: eq?.id || (eq?.brandId ? `eq-${eq.brandId}-${i}` : ''),
  }));

  assertUniqueIds(categories, 'categories', catalogSourcePath);
  assertUniqueField(categories, 'slug', 'cms_product_categories', catalogSourcePath);
  assertUniqueIds(products, 'products', catalogSourcePath);
  assertUniqueIds(catalogItems, 'catalogItems', catalogSourcePath);
  assertUniqueIds(brands, 'brands', catalogSourcePath);
  assertUniqueIds(normalizedEquipment, 'brandEquipmentItems', catalogSourcePath);

  const categoryIds = new Set(categories.map((c) => c.id));
  const brandIds = new Set(brands.map((b) => b.id));

  // Build unambiguous brand lookup (detect duplicate/ambiguous brand names)
  const brandByNameLower = new Map<string, string>();
  const brandByIdLower = new Map<string, string>();
  for (const b of brands) {
    if (!b.name || typeof b.name !== 'string') {
      throw new Error(`Brand "${b.id}" missing required "name" in "${catalogSourcePath}".`);
    }
    const nameKey = b.name.trim().toLowerCase();
    if (brandByNameLower.has(nameKey)) {
      throw new Error(
        `Ambiguous duplicate brand name "${b.name}" between brand IDs "${brandByNameLower.get(nameKey)}" and "${b.id}" in "${catalogSourcePath}".`
      );
    }
    brandByNameLower.set(nameKey, b.id);
    brandByIdLower.set(b.id.trim().toLowerCase(), b.id);
    validateImagePath(b.logo, 'logo', b.id, catalogSourcePath, warnings);
    assertJsonbSerializable(b.categoryIds || [], 'categoryIds', b.id);
    assertJsonbSerializable(b.productIds || [], 'productIds', b.id);
  }

  for (const p of products) {
    if (!p.name || typeof p.name !== 'string') {
      throw new Error(`Product "${p.id}" missing required "name" in "${catalogSourcePath}".`);
    }
    if (!p.categoryId || !categoryIds.has(p.categoryId)) {
      throw new Error(`Product "${p.id}" references unknown categoryId "${p.categoryId}" in "${catalogSourcePath}".`);
    }
    if (Array.isArray(p.brandIds)) {
      for (const bId of p.brandIds) {
        if (!brandIds.has(bId)) {
          throw new Error(`Product "${p.id}" references unknown brandId "${bId}" in "${catalogSourcePath}".`);
        }
      }
    }
    validateImagePath(p.image, 'image', p.id, catalogSourcePath, warnings);
    assertJsonbSerializable(p.subcategories || [], 'subcategories', p.id);
    assertJsonbSerializable(p.keyApplications || [], 'keyApplications', p.id);
    assertJsonbSerializable(p.brandIds || [], 'brandIds', p.id);
    assertValidTimestamp(p.createdAt, 'createdAt', p.id, catalogSourcePath);
    assertValidTimestamp(p.updatedAt, 'updatedAt', p.id, catalogSourcePath);
  }

  const productIds = new Set(products.map((p) => p.id));
  const resolvedCatalogItems = catalogItems.map((it) => {
    if (!it.name || typeof it.name !== 'string') {
      throw new Error(`Catalog item "${it.id}" missing required "name" in "${catalogSourcePath}".`);
    }
    if (it.categoryId && !categoryIds.has(it.categoryId)) {
      throw new Error(`Catalog item "${it.id}" references unknown categoryId "${it.categoryId}" in "${catalogSourcePath}".`);
    }
    if (it.subcategoryId && !productIds.has(it.subcategoryId)) {
      throw new Error(`Catalog item "${it.id}" references unknown subcategoryId/product "${it.subcategoryId}" in "${catalogSourcePath}".`);
    }

    let resolvedBrandId = '';
    if (it.brandId && typeof it.brandId === 'string' && it.brandId.trim() !== '') {
      const explicitId = it.brandId.trim();
      if (!brandIds.has(explicitId)) {
        throw new Error(`Catalog item "${it.id}" references unknown brandId "${explicitId}" in "${catalogSourcePath}".`);
      }
      resolvedBrandId = explicitId;
    } else if (it.brand && typeof it.brand === 'string' && it.brand.trim() !== '') {
      const key = it.brand.trim().toLowerCase();
      const matched = brandByNameLower.get(key) || brandByIdLower.get(key);
      if (matched) {
        resolvedBrandId = matched;
      } else if (options.strictBrandMapping) {
        throw new Error(
          `Catalog item "${it.id}" has unresolved brand_name "${it.brand}" with no unambiguous match in cms_brands.`
        );
      } else {
        warnings.push(
          `Catalog item "${it.id}" brand_name "${it.brand}" preserved with empty brand_id (no unambiguous single-brand match).`
        );
      }
    }

    validateImagePath(it.image, 'image', it.id, catalogSourcePath, warnings);
    validateImagePath(it.imageWebp, 'imageWebp', it.id, catalogSourcePath, warnings);
    assertJsonbSerializable(it.specs || [], 'specs', it.id);
    assertValidTimestamp(it.createdAt, 'createdAt', it.id, catalogSourcePath);
    assertValidTimestamp(it.updatedAt, 'updatedAt', it.id, catalogSourcePath);

    return {
      ...it,
      resolvedBrandId,
    };
  });

  for (const eq of normalizedEquipment) {
    if (!eq.brandId || !brandIds.has(eq.brandId)) {
      throw new Error(`Brand equipment "${eq.id}" references unknown brandId "${eq.brandId}" in "${catalogSourcePath}".`);
    }
    if (!eq.model || typeof eq.model !== 'string') {
      throw new Error(`Brand equipment "${eq.id}" missing required "model" in "${catalogSourcePath}".`);
    }
    assertJsonbSerializable(eq.specs || {}, 'specs', eq.id);
  }

  // 2. CMS Content recovery (data/db/cms_content.json, optional only if file is absent; partial existing files fail)
  const cmsContent = readStrictJsonFile<Record<string, any>>(cmsContentFile, 'object', false);
  const requiredCmsKeys = ['settings', 'pages', 'sections', 'services', 'projects', 'gallery', 'reviews', 'faqs'] as const;

  if (!cmsContent) {
    warnings.push(`Optional CMS recovery file "${cmsContentFile}" not found; using static CMS defaults.`);
  } else {
    for (const reqKey of requiredCmsKeys) {
      if (cmsContent[reqKey] === undefined) {
        throw new Error(
          `Missing required top-level property "${reqKey}" in CMS recovery file "${cmsContentFile}".`
        );
      }
    }
    for (const arrKey of ['pages', 'sections', 'services', 'projects', 'gallery', 'reviews', 'faqs']) {
      if (!Array.isArray(cmsContent[arrKey])) {
        throw new Error(`Unexpected "${arrKey}" structure in "${cmsContentFile}": expected array.`);
      }
    }
    if (!cmsContent.settings || typeof cmsContent.settings !== 'object' || Array.isArray(cmsContent.settings)) {
      throw new Error(`Unexpected "settings" structure in "${cmsContentFile}": expected object.`);
    }
  }

  const settings = cmsContent ? cmsContent.settings : getStaticSettingsDefaults();
  const pages: any[] = cmsContent ? cmsContent.pages : getStaticDefaultPages();
  const sections: any[] = cmsContent ? cmsContent.sections : getStaticDefaultSections();
  const services: any[] = cmsContent ? cmsContent.services : SERVICES_DATA;
  const projects: any[] = cmsContent ? cmsContent.projects : PROJECTS_DATA;
  const gallery: any[] = cmsContent ? cmsContent.gallery : GALLERY_DATA;
  const reviews: any[] = cmsContent ? cmsContent.reviews : REVIEWS_DATA;
  const faqs: any[] = cmsContent ? cmsContent.faqs : INITIAL_FAQS;

  assertUniqueIds(pages, 'pages', cmsContentFile);
  assertUniqueField(pages, 'slug', 'cms_pages', cmsContentFile);
  assertUniqueIds(sections, 'sections', cmsContentFile);
  assertUniqueComposite(sections, 'page_slug', 'section_key', 'cms_page_sections', cmsContentFile);
  assertUniqueIds(services, 'services', cmsContentFile);
  assertUniqueField(services, 'slug', 'cms_services', cmsContentFile);
  assertUniqueIds(projects, 'projects', cmsContentFile);
  assertUniqueField(projects, 'slug', 'cms_projects', cmsContentFile);
  assertUniqueIds(gallery, 'gallery', cmsContentFile);
  assertUniqueIds(reviews, 'reviews', cmsContentFile);
  assertUniqueIds(faqs, 'faqs', cmsContentFile);

  const pageSlugs = new Set(pages.map((p) => p.slug));
  for (const p of pages) {
    if (!p.title_en || typeof p.title_en !== 'string') {
      throw new Error(`Page "${p.id}" missing required "title_en" in "${cmsContentFile}".`);
    }
  }
  for (const s of sections) {
    if (!s.page_slug || !pageSlugs.has(s.page_slug)) {
      throw new Error(`Page section "${s.id}" references unknown page_slug "${s.page_slug}" in "${cmsContentFile}".`);
    }
    if (!s.section_key || typeof s.section_key !== 'string') {
      throw new Error(`Page section "${s.id}" missing required "section_key" in "${cmsContentFile}".`);
    }
    assertJsonbSerializable(s.content || {}, 'content', s.id);
  }
  for (const srv of services) {
    if (!srv.title || typeof srv.title !== 'string') throw new Error(`Service "${srv.id}" missing required "title".`);
    validateImagePath(srv.image, 'image', srv.id, cmsContentFile, warnings);
  }
  for (const proj of projects) {
    if (!proj.title || typeof proj.title !== 'string') throw new Error(`Project "${proj.id}" missing required "title".`);
    validateImagePath(proj.image, 'image', proj.id, cmsContentFile, warnings);
  }
  for (const gal of gallery) {
    if (!gal.title || !gal.image) throw new Error(`Gallery item "${gal.id}" missing required "title" or "image".`);
    validateImagePath(gal.image, 'image', gal.id, cmsContentFile, warnings);
  }
  for (const rev of reviews) {
    if (!rev.clientName || !rev.quote) throw new Error(`Review "${rev.id}" missing required "clientName" or "quote".`);
  }
  for (const faq of faqs) {
    if (!faq.question_en || !faq.answer_en) throw new Error(`FAQ "${faq.id}" missing required "question_en" or "answer_en".`);
  }

  // 3. Administrative & Operational Records (required unless allowMissingOptional)
  const adminRequired = !options.allowMissingOptional;
  const complaints = readStrictJsonFile<any[]>(complaintsFile, 'array', adminRequired) || [];
  const quotes = readStrictJsonFile<any[]>(quotesFile, 'array', adminRequired) || [];
  const careers = readStrictJsonFile<any[]>(careersFile, 'array', adminRequired) || [];
  const auditLogs = readStrictJsonFile<any[]>(auditFile, 'array', adminRequired) || [];

  assertUniqueIds(complaints, 'complaints', complaintsFile);
  assertUniqueIds(quotes, 'quotes', quotesFile);
  assertUniqueIds(careers, 'careers', careersFile);
  assertUniqueIds(auditLogs, 'audit_logs', auditFile);

  for (const c of complaints) {
    if (!c.name || !c.email || !c.message) {
      throw new Error(`Complaint "${c.id}" missing required name/email/message in "${complaintsFile}".`);
    }
    assertValidTimestamp(c.submittedAt, 'submittedAt', c.id, complaintsFile);
    assertValidTimestamp(c.updatedAt, 'updatedAt', c.id, complaintsFile);
  }
  for (const q of quotes) {
    if (!q.name || !q.email || !q.phone || !q.companyName) {
      throw new Error(`Quote "${q.id}" missing required contact/company fields in "${quotesFile}".`);
    }
    assertJsonbSerializable(q.items || [], 'items', q.id);
    assertValidTimestamp(q.submittedAt, 'submittedAt', q.id, quotesFile);
    assertValidTimestamp(q.updatedAt, 'updatedAt', q.id, quotesFile);
  }
  for (const car of careers) {
    if (!car.name || !car.email) {
      throw new Error(`Career record "${car.id}" missing required name/email in "${careersFile}".`);
    }
    assertValidTimestamp(car.submittedAt, 'submittedAt', car.id, careersFile);
    assertValidTimestamp(car.updatedAt, 'updatedAt', car.id, careersFile);
  }
  for (const l of auditLogs) {
    if (!l.action || !l.entity || !l.entityId) {
      throw new Error(`Audit log "${l.id}" missing required action/entity/entityId in "${auditFile}".`);
    }
    assertValidTimestamp(l.timestamp, 'timestamp', l.id, auditFile);
  }

  return {
    settings,
    pages,
    sections,
    services,
    categories,
    products,
    catalogItems: resolvedCatalogItems,
    brands,
    brandEquipment: normalizedEquipment,
    projects,
    gallery,
    reviews,
    faqs,
    complaints,
    quotes,
    careers,
    auditLogs,
    catalogSourcePath,
    cmsSourcePath: cmsContentFile,
    warnings,
  };
}

function deepEqualJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => deepEqualJson(item, b[idx]));
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Object.prototype.hasOwnProperty.call(objB, k) && deepEqualJson(objA[k], objB[k]));
}

export function valuesMatch(expected: unknown, actual: unknown): boolean {
  if (expected === actual) return true;
  if (expected === null || expected === undefined || actual === null || actual === undefined) {
    return expected === actual;
  }

  // Date / timestamp comparison (handles Date vs ISO string from PostgreSQL/JSON)
  if (expected instanceof Date || actual instanceof Date) {
    const msA = expected instanceof Date ? expected.getTime() : new Date(String(expected)).getTime();
    const msB = actual instanceof Date ? actual.getTime() : new Date(String(actual)).getTime();
    return !Number.isNaN(msA) && !Number.isNaN(msB) && msA === msB;
  }

  // JSONB object/array vs serialized JSON string comparison
  if (typeof expected === 'object' || typeof actual === 'object') {
    let parsedExp = expected;
    let parsedAct = actual;
    if (typeof expected === 'string') {
      try {
        parsedExp = JSON.parse(expected);
      } catch {
        return false;
      }
    }
    if (typeof actual === 'string') {
      try {
        parsedAct = JSON.parse(actual);
      } catch {
        return false;
      }
    }
    return deepEqualJson(parsedExp, parsedAct);
  }

  // Both strings that may be JSON (e.g. JSONB stored as string in mock or text)
  if (typeof expected === 'string' && typeof actual === 'string') {
    const tExp = expected.trim();
    const tAct = actual.trim();
    if ((tExp.startsWith('{') || tExp.startsWith('[')) && (tAct.startsWith('{') || tAct.startsWith('['))) {
      try {
        return deepEqualJson(JSON.parse(tExp), JSON.parse(tAct));
      } catch {
        // fall through to direct string comparison
      }
    }
  }

  return expected === actual;
}

async function snapshotTableRows(
  client: PoolClient,
  table: string,
  pkCol = 'id'
): Promise<Map<string, Record<string, any>>> {
  const res = await client.query(`SELECT * FROM ${table}`);
  const map = new Map<string, Record<string, any>>();
  for (const row of res.rows) {
    if (row && row[pkCol] !== undefined) {
      map.set(String(row[pkCol]), { ...row });
    }
  }
  return map;
}

async function checkSingleUniqueConflict(
  client: PoolClient,
  table: string,
  uniqueCol: string,
  incoming: Array<{ id: string; [key: string]: any }>,
  sourceFile: string
): Promise<void> {
  if (incoming.length === 0) return;
  const res = await client.query(`SELECT id, ${uniqueCol} AS val FROM ${table}`);
  const dbByVal = new Map<string, string>();
  for (const r of res.rows) {
    if (r.val !== null && r.val !== undefined) {
      dbByVal.set(String(r.val), String(r.id));
    }
  }
  for (const item of incoming) {
    const val = String(item[uniqueCol] ?? '');
    const existingId = dbByVal.get(val);
    if (existingId !== undefined && existingId !== item.id) {
      throw new Error(
        `Secondary unique constraint conflict in "${table}.${uniqueCol}": source record "${item.id}" (${sourceFile}) has ${uniqueCol}="${val}", which already belongs to existing DB record "${existingId}".`
      );
    }
  }
}

async function checkCompositeUniqueConflict(
  client: PoolClient,
  table: string,
  colA: string,
  colB: string,
  incoming: Array<{ id: string; [key: string]: any }>,
  sourceFile: string
): Promise<void> {
  if (incoming.length === 0) return;
  const res = await client.query(`SELECT id, ${colA} AS a, ${colB} AS b FROM ${table}`);
  const dbByKey = new Map<string, string>();
  for (const r of res.rows) {
    dbByKey.set(`${r.a}::${r.b}`, String(r.id));
  }
  for (const item of incoming) {
    const key = `${item[colA]}::${item[colB]}`;
    const existingId = dbByKey.get(key);
    if (existingId !== undefined && existingId !== item.id) {
      throw new Error(
        `Secondary unique constraint conflict in "${table} (${colA}, ${colB})": source record "${item.id}" (${sourceFile}) has (${item[colA]}, ${item[colB]}), which already belongs to existing DB record "${existingId}".`
      );
    }
  }
}

async function verifyTableRecords(
  client: PoolClient,
  table: string,
  expectedRecords: Array<{ pk: string; fields: Record<string, any> }>,
  preRows: Map<string, Record<string, any>>,
  insertedCount: number,
  pkCol = 'id'
): Promise<TableSeedStats> {
  const afterRows = await snapshotTableRows(client, table, pkCol);
  const expectedIds = expectedRecords.map((r) => r.pk);
  const missingIds = expectedIds.filter((id) => !afterRows.has(id));
  if (missingIds.length > 0) {
    throw new Error(
      `Post-insert verification failed for "${table}": ${missingIds.length} expected source ID(s) missing after insert (${missingIds.slice(0, 5).join(', ')}).`
    );
  }

  // 1. Verify pre-existing records remained completely unchanged
  for (const [prevId, prevRow] of preRows.entries()) {
    const afterRow = afterRows.get(prevId);
    if (!afterRow) {
      throw new Error(
        `Post-insert preservation failed for "${table}": pre-existing record "${prevId}" disappeared during seed.`
      );
    }
    for (const [col, prevVal] of Object.entries(prevRow)) {
      if (!valuesMatch(prevVal, afterRow[col])) {
        throw new Error(
          `Post-insert preservation failed for "${table}" record "${prevId}" field "${col}": expected ${JSON.stringify(prevVal)}, got ${JSON.stringify(afterRow[col])}.`
        );
      }
    }
  }

  // 2. Verify newly inserted records match expected source fields
  for (const exp of expectedRecords) {
    if (preRows.has(exp.pk)) continue; // pre-existing row was preserved, not overwritten
    const afterRow = afterRows.get(exp.pk);
    if (!afterRow) {
      throw new Error(`Post-insert verification failed for "${table}": record "${exp.pk}" not found.`);
    }
    for (const [col, expVal] of Object.entries(exp.fields)) {
      const actVal = afterRow[col];
      if (!valuesMatch(expVal, actVal)) {
        throw new Error(
          `Post-insert field mismatch in "${table}" record "${exp.pk}" field "${col}": expected ${JSON.stringify(expVal)}, got ${JSON.stringify(actVal)}.`
        );
      }
    }
  }

  return {
    sourceCount: expectedIds.length,
    insertedCount,
    preservedCount: preRows.size,
    finalCount: afterRows.size,
    verifiedIdsCount: expectedIds.length - missingIds.length,
    missingIds,
  };
}

export async function seedPostgresDatabase(options: SeedOptions = {}): Promise<SeedResult> {
  // Step 1-3: Load & validate all JSON files, relationships, secondary unique keys, brand mapping
  let data: ValidatedSeedData;
  try {
    data = loadAndValidateSeedData(options);
  } catch (valErr: any) {
    console.error('[DEYSLA DB Seed Validation Error]', valErr?.message);
    return {
      success: false,
      message: `Pre-import validation failed: ${valErr?.message || 'Invalid seed data'}`,
      counts: {},
    };
  }

  // Step 4: Check database connectivity
  if (!options.pool) {
    console.log('[DEYSLA DB] Checking PostgreSQL connection for seeding...');
    const connCheck = await checkPostgresConnection(true);
    if (!connCheck.connected) {
      return {
        success: false,
        message: `PostgreSQL not reachable: ${connCheck.error}. Seed script skipped.`,
        counts: {},
        warnings: data.warnings,
      };
    }
  }

  // Step 5: Run migrations separately outside the seed transaction
  if (!options.skipMigrations) {
    const migrationResult = await runMigrations();
    if (!migrationResult.success) {
      return {
        success: false,
        message: `Migrations failed: ${migrationResult.message}`,
        counts: {},
        warnings: data.warnings,
      };
    }
  }

  const pool = options.pool || (await getPgPool());
  if (!pool) {
    return {
      success: false,
      message: 'Could not obtain database pool.',
      counts: {},
      warnings: data.warnings,
    };
  }

  // Step 6: Acquire one client; handle BEGIN failure safely and always release in finally
  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch (connErr: any) {
    return {
      success: false,
      message: `Failed to acquire PostgreSQL client: ${connErr?.message || 'Connection error'}`,
      counts: {},
      warnings: data.warnings,
    };
  }

  const counts: Record<string, number> = {};
  const tableStats: Record<string, TableSeedStats> = {};
  let txStarted = false;

  try {
    // Step 7: Begin one transaction
    await client.query('BEGIN');
    txStarted = true;

    // Check secondary unique constraints against existing DB rows before inserting
    await checkSingleUniqueConflict(client, 'cms_pages', 'slug', data.pages, data.cmsSourcePath);
    await checkCompositeUniqueConflict(client, 'cms_page_sections', 'page_slug', 'section_key', data.sections, data.cmsSourcePath);
    await checkSingleUniqueConflict(
      client,
      'cms_services',
      'slug',
      data.services.map((s) => ({ ...s, slug: s.slug || s.id })),
      data.cmsSourcePath
    );
    await checkSingleUniqueConflict(
      client,
      'cms_product_categories',
      'slug',
      data.categories.map((c) => ({ ...c, slug: c.slug || c.id })),
      data.catalogSourcePath
    );
    await checkSingleUniqueConflict(
      client,
      'cms_projects',
      'slug',
      data.projects.map((p) => ({ ...p, slug: p.slug || p.id })),
      data.cmsSourcePath
    );

    // Snapshot pre-existing rows per table for exact field-level preservation verification
    const preRows = {
      settings: await snapshotTableRows(client, 'cms_settings', 'setting_key'),
      pages: await snapshotTableRows(client, 'cms_pages'),
      sections: await snapshotTableRows(client, 'cms_page_sections'),
      services: await snapshotTableRows(client, 'cms_services'),
      categories: await snapshotTableRows(client, 'cms_product_categories'),
      products: await snapshotTableRows(client, 'cms_products'),
      catalogItems: await snapshotTableRows(client, 'cms_catalog_items'),
      brands: await snapshotTableRows(client, 'cms_brands'),
      brandEquipment: await snapshotTableRows(client, 'cms_brand_equipment'),
      projects: await snapshotTableRows(client, 'cms_projects'),
      gallery: await snapshotTableRows(client, 'cms_gallery'),
      reviews: await snapshotTableRows(client, 'cms_reviews'),
      faqs: await snapshotTableRows(client, 'cms_faqs'),
      complaints: await snapshotTableRows(client, 'cms_complaints'),
      quotes: await snapshotTableRows(client, 'cms_quotes'),
      careers: await snapshotTableRows(client, 'cms_careers'),
      auditLogs: await snapshotTableRows(client, 'cms_audit_logs'),
    };

    // 1. Settings
    const settingsEntries = Object.entries(data.settings);
    let settingsInserted = 0;
    const expectedSettings: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const [key, val] of settingsEntries) {
      const valueStr = typeof val === 'object' ? JSON.stringify(val) : String(val ?? '');
      expectedSettings.push({ pk: key, fields: { setting_key: key, setting_value: valueStr } });
      const res = await client.query(
        `INSERT INTO cms_settings (setting_key, setting_value, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (setting_key) DO NOTHING`,
        [key, valueStr]
      );
      settingsInserted += res.rowCount ?? 0;
    }
    tableStats.cms_settings = await verifyTableRecords(
      client,
      'cms_settings',
      expectedSettings,
      preRows.settings,
      settingsInserted,
      'setting_key'
    );
    counts.cms_settings = tableStats.cms_settings.finalCount;

    // 2. Pages
    let pagesInserted = 0;
    const expectedPages: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const p of data.pages) {
      const id = p.id || `page-${p.slug}`;
      const rowFields = {
        id,
        slug: p.slug,
        title_en: p.title_en,
        title_ar: p.title_ar || '',
        meta_title: p.meta_title || '',
        meta_description: p.meta_description || '',
        is_published: p.is_published !== false,
      };
      expectedPages.push({ pk: id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_pages (id, slug, title_en, title_ar, meta_title, meta_description, is_published, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (id) DO NOTHING`,
        [id, rowFields.slug, rowFields.title_en, rowFields.title_ar, rowFields.meta_title, rowFields.meta_description, rowFields.is_published]
      );
      pagesInserted += res.rowCount ?? 0;
    }
    tableStats.cms_pages = await verifyTableRecords(client, 'cms_pages', expectedPages, preRows.pages, pagesInserted);
    counts.cms_pages = tableStats.cms_pages.finalCount;

    // 3. Page Sections
    let sectionsInserted = 0;
    const expectedSections: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (let i = 0; i < data.sections.length; i++) {
      const s = data.sections[i];
      const id = s.id || `sec-${s.page_slug}-${s.section_key}`;
      const contentStr = typeof s.content === 'object' ? JSON.stringify(s.content) : String(s.content || '{}');
      const rowFields = {
        id,
        page_slug: s.page_slug,
        section_key: s.section_key,
        title: s.title || '',
        subtitle: s.subtitle || '',
        content: contentStr,
        sort_order: s.sort_order ?? i + 1,
        is_visible: s.is_visible !== false,
      };
      expectedSections.push({ pk: id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_page_sections (id, page_slug, section_key, title, subtitle, content, sort_order, is_visible, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, NOW())
         ON CONFLICT (id) DO NOTHING`,
        [id, rowFields.page_slug, rowFields.section_key, rowFields.title, rowFields.subtitle, contentStr, rowFields.sort_order, rowFields.is_visible]
      );
      sectionsInserted += res.rowCount ?? 0;
    }
    tableStats.cms_page_sections = await verifyTableRecords(
      client,
      'cms_page_sections',
      expectedSections,
      preRows.sections,
      sectionsInserted
    );
    counts.cms_page_sections = tableStats.cms_page_sections.finalCount;

    // 4. Services
    let servicesInserted = 0;
    const expectedServices: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (let i = 0; i < data.services.length; i++) {
      const s = data.services[i];
      const rowFields = {
        id: s.id,
        number: s.number || String(i + 1).padStart(2, '0'),
        slug: s.slug || s.id,
        title: s.title,
        short_description: s.shortDescription || '',
        overview: s.overview || '',
        image: s.image || '',
        image_alt: s.imageAlt || s.title,
        icon: s.icon || '',
        sub_services: JSON.stringify(s.subServices || []),
        deliverables: JSON.stringify(s.deliverables || []),
        process_steps: JSON.stringify(s.process || s.processSteps || []),
        relevant_categories: JSON.stringify(s.relevantCategories || []),
        relevant_brand_ids: JSON.stringify(s.relevantBrandIds || []),
        sort_order: s.sort_order ?? i + 1,
        is_active: s.is_active !== false,
      };
      expectedServices.push({ pk: s.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_services (
          id, number, slug, title, short_description, overview, image, image_alt, icon,
          sub_services, deliverables, process_steps, relevant_categories, relevant_brand_ids, sort_order, is_active
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb, $15, $16)
        ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.number, rowFields.slug, rowFields.title, rowFields.short_description,
          rowFields.overview, rowFields.image, rowFields.image_alt, rowFields.icon,
          rowFields.sub_services, rowFields.deliverables, rowFields.process_steps,
          rowFields.relevant_categories, rowFields.relevant_brand_ids, rowFields.sort_order, rowFields.is_active,
        ]
      );
      servicesInserted += res.rowCount ?? 0;
    }
    tableStats.cms_services = await verifyTableRecords(
      client,
      'cms_services',
      expectedServices,
      preRows.services,
      servicesInserted
    );
    counts.cms_services = tableStats.cms_services.finalCount;

    // 5. Product Categories
    let catsInserted = 0;
    const expectedCats: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (let i = 0; i < data.categories.length; i++) {
      const c = data.categories[i];
      const rowFields = {
        id: c.id,
        name: c.name,
        slug: c.slug || c.id,
        icon: c.icon || '',
        headline: c.headline || '',
        description: c.description || '',
        featured_image: c.featuredImage || '',
        sort_order: i + 1,
        is_active: true,
      };
      expectedCats.push({ pk: c.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_product_categories (id, name, slug, icon, headline, description, featured_image, sort_order, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [rowFields.id, rowFields.name, rowFields.slug, rowFields.icon, rowFields.headline, rowFields.description, rowFields.featured_image, rowFields.sort_order]
      );
      catsInserted += res.rowCount ?? 0;
    }
    tableStats.cms_product_categories = await verifyTableRecords(
      client,
      'cms_product_categories',
      expectedCats,
      preRows.categories,
      catsInserted
    );
    counts.cms_product_categories = tableStats.cms_product_categories.finalCount;

    // 6. Products
    let prodsInserted = 0;
    const expectedProds: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const p of data.products) {
      const createdAt = p.createdAt ? new Date(p.createdAt) : new Date();
      const updatedAt = p.updatedAt ? new Date(p.updatedAt) : new Date();
      const rowFields = {
        id: p.id,
        name: p.name,
        slug: p.slug || p.id,
        category_id: p.categoryId,
        category_name: p.categoryName || '',
        description: p.description || '',
        subcategories: JSON.stringify(p.subcategories || []),
        key_applications: JSON.stringify(p.keyApplications || []),
        image: p.image || '/assets/placeholder-product.svg',
        image_alt: p.imageAlt || p.name,
        brand_ids: JSON.stringify(p.brandIds || []),
        status: p.status || 'active',
        created_at: createdAt,
        updated_at: updatedAt,
      };
      expectedProds.push({ pk: p.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_products (
          id, name, slug, category_id, category_name, description, subcategories,
          key_applications, image, image_alt, brand_ids, status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11::jsonb, $12, $13, $14)
        ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.name, rowFields.slug, rowFields.category_id, rowFields.category_name,
          rowFields.description, rowFields.subcategories, rowFields.key_applications,
          rowFields.image, rowFields.image_alt, rowFields.brand_ids, rowFields.status, createdAt, updatedAt,
        ]
      );
      prodsInserted += res.rowCount ?? 0;
    }
    tableStats.cms_products = await verifyTableRecords(
      client,
      'cms_products',
      expectedProds,
      preRows.products,
      prodsInserted
    );
    counts.cms_products = tableStats.cms_products.finalCount;

    // 7. Catalog Items (Commercial SKUs with validated brand_id mapping)
    let skusInserted = 0;
    const expectedSkus: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const it of data.catalogItems) {
      const createdAt = it.createdAt ? new Date(it.createdAt) : new Date();
      const updatedAt = it.updatedAt ? new Date(it.updatedAt) : new Date();
      const rowFields = {
        id: it.id,
        sku: it.sku || it.id,
        name: it.name,
        part_number: it.partNumber || '',
        subcategory_id: it.subcategoryId || '',
        subcategory_name: it.subcategoryName || '',
        category_id: it.categoryId || '',
        category_name: it.categoryName || '',
        description: it.description || '',
        badge: it.badge || '',
        specifications: JSON.stringify(it.specs || []),
        image: it.image || '/assets/placeholder-product.svg',
        image_webp: it.imageWebp || it.image || '/assets/placeholder-product.svg',
        brand_id: it.resolvedBrandId || '',
        brand_name: it.brand || 'DEYSLA',
        status: it.status || 'active',
        created_at: createdAt,
        updated_at: updatedAt,
      };
      expectedSkus.push({ pk: it.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_catalog_items (
          id, sku, name, part_number, subcategory_id, subcategory_name, category_id, category_name,
          description, badge, specifications, image, image_webp, brand_id, brand_name, status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15, $16, $17, $18)
        ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.sku, rowFields.name, rowFields.part_number, rowFields.subcategory_id,
          rowFields.subcategory_name, rowFields.category_id, rowFields.category_name, rowFields.description,
          rowFields.badge, rowFields.specifications, rowFields.image, rowFields.image_webp,
          rowFields.brand_id, rowFields.brand_name, rowFields.status, createdAt, updatedAt,
        ]
      );
      skusInserted += res.rowCount ?? 0;
    }
    tableStats.cms_catalog_items = await verifyTableRecords(
      client,
      'cms_catalog_items',
      expectedSkus,
      preRows.catalogItems,
      skusInserted
    );
    counts.cms_catalog_items = tableStats.cms_catalog_items.finalCount;

    // 8. Brands
    let brandsInserted = 0;
    const expectedBrands: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const b of data.brands) {
      const createdAt = b.createdAt ? new Date(b.createdAt) : new Date();
      const updatedAt = b.updatedAt ? new Date(b.updatedAt) : new Date();
      const rowFields = {
        id: b.id,
        name: b.name,
        slug: b.slug || b.id,
        logo: b.logo || '',
        category_ids: JSON.stringify(b.categoryIds || []),
        product_ids: JSON.stringify(b.productIds || []),
        origin: b.origin || 'Global',
        website: b.website || '',
        description: b.description || '',
        status: b.status || 'active',
        created_at: createdAt,
        updated_at: updatedAt,
      };
      expectedBrands.push({ pk: b.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_brands (
          id, name, slug, logo, category_ids, product_ids, origin, website, description, status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.name, rowFields.slug, rowFields.logo, rowFields.category_ids,
          rowFields.product_ids, rowFields.origin, rowFields.website, rowFields.description,
          rowFields.status, createdAt, updatedAt,
        ]
      );
      brandsInserted += res.rowCount ?? 0;
    }
    tableStats.cms_brands = await verifyTableRecords(
      client,
      'cms_brands',
      expectedBrands,
      preRows.brands,
      brandsInserted
    );
    counts.cms_brands = tableStats.cms_brands.finalCount;

    // 9. Brand Equipment
    let eqInserted = 0;
    const expectedEq: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const eq of data.brandEquipment) {
      const rowFields = {
        id: eq.id,
        brand_id: eq.brandId,
        model: eq.model,
        category: eq.category || '',
        specs: JSON.stringify(eq.specs || {}),
      };
      expectedEq.push({ pk: eq.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_brand_equipment (id, brand_id, model, category, specs, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
         ON CONFLICT (id) DO NOTHING`,
        [rowFields.id, rowFields.brand_id, rowFields.model, rowFields.category, rowFields.specs]
      );
      eqInserted += res.rowCount ?? 0;
    }
    tableStats.cms_brand_equipment = await verifyTableRecords(
      client,
      'cms_brand_equipment',
      expectedEq,
      preRows.brandEquipment,
      eqInserted
    );
    counts.cms_brand_equipment = tableStats.cms_brand_equipment.finalCount;

    // 10. Projects
    let projInserted = 0;
    const expectedProjects: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (let i = 0; i < data.projects.length; i++) {
      const proj = data.projects[i];
      const rowFields = {
        id: proj.id,
        slug: proj.slug || proj.id,
        title: proj.title,
        category: proj.category || '',
        client_sector: proj.clientSector || '',
        location: proj.location || '',
        short_description: proj.shortDescription || '',
        full_overview: proj.fullOverview || '',
        scope_of_work: JSON.stringify(proj.scopeOfWork || []),
        technologies_used: JSON.stringify(proj.technologiesUsed || []),
        image: proj.image || '',
        is_placeholder: Boolean(proj.isPlaceholder),
        is_featured: proj.isFeatured !== undefined ? Boolean(proj.isFeatured) : i < 2,
        is_active: proj.isActive !== false,
        sort_order: proj.sort_order ?? i + 1,
      };
      expectedProjects.push({ pk: proj.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_projects (
          id, slug, title, category, client_sector, location, short_description,
          full_overview, scope_of_work, technologies_used, image, is_placeholder, is_featured, is_active, sort_order, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12, $13, $14, $15, NOW(), NOW())
        ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.slug, rowFields.title, rowFields.category, rowFields.client_sector,
          rowFields.location, rowFields.short_description, rowFields.full_overview,
          rowFields.scope_of_work, rowFields.technologies_used, rowFields.image,
          rowFields.is_placeholder, rowFields.is_featured, rowFields.is_active, rowFields.sort_order,
        ]
      );
      projInserted += res.rowCount ?? 0;
    }
    tableStats.cms_projects = await verifyTableRecords(
      client,
      'cms_projects',
      expectedProjects,
      preRows.projects,
      projInserted
    );
    counts.cms_projects = tableStats.cms_projects.finalCount;

    // 11. Gallery
    let galInserted = 0;
    const expectedGallery: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (let i = 0; i < data.gallery.length; i++) {
      const gal = data.gallery[i];
      const rowFields = {
        id: gal.id,
        title: gal.title,
        category: gal.category || '',
        image: gal.image,
        description: gal.description || '',
        sort_order: gal.sort_order ?? i + 1,
        is_active: gal.is_active !== false,
      };
      expectedGallery.push({ pk: gal.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_gallery (id, title, category, image, description, sort_order, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
         ON CONFLICT (id) DO NOTHING`,
        [rowFields.id, rowFields.title, rowFields.category, rowFields.image, rowFields.description, rowFields.sort_order, rowFields.is_active]
      );
      galInserted += res.rowCount ?? 0;
    }
    tableStats.cms_gallery = await verifyTableRecords(
      client,
      'cms_gallery',
      expectedGallery,
      preRows.gallery,
      galInserted
    );
    counts.cms_gallery = tableStats.cms_gallery.finalCount;

    // 12. Reviews
    let revInserted = 0;
    const expectedReviews: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const rev of data.reviews) {
      const rowFields = {
        id: rev.id,
        client_name: rev.clientName,
        client_role: rev.clientRole || '',
        company_name: rev.companyName || '',
        industry: rev.industry || '',
        quote: rev.quote,
        rating: rev.rating || 5,
        project_ref: rev.projectRef || '',
        is_approved: rev.is_approved !== false,
        is_active: rev.is_active !== false,
      };
      expectedReviews.push({ pk: rev.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_reviews (
          id, client_name, client_role, company_name, industry, quote, rating, project_ref, is_approved, is_active, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
        ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.client_name, rowFields.client_role, rowFields.company_name,
          rowFields.industry, rowFields.quote, rowFields.rating, rowFields.project_ref,
          rowFields.is_approved, rowFields.is_active,
        ]
      );
      revInserted += res.rowCount ?? 0;
    }
    tableStats.cms_reviews = await verifyTableRecords(
      client,
      'cms_reviews',
      expectedReviews,
      preRows.reviews,
      revInserted
    );
    counts.cms_reviews = tableStats.cms_reviews.finalCount;

    // 13. FAQs
    let faqInserted = 0;
    const expectedFaqs: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (let i = 0; i < data.faqs.length; i++) {
      const faq = data.faqs[i];
      const rowFields = {
        id: faq.id,
        category: faq.category || 'General',
        question_en: faq.question_en,
        question_ar: faq.question_ar || '',
        answer_en: faq.answer_en,
        answer_ar: faq.answer_ar || '',
        sort_order: faq.sort_order ?? i + 1,
        is_active: faq.is_active !== false,
      };
      expectedFaqs.push({ pk: faq.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_faqs (id, category, question_en, question_ar, answer_en, answer_ar, sort_order, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
         ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.category, rowFields.question_en, rowFields.question_ar,
          rowFields.answer_en, rowFields.answer_ar, rowFields.sort_order, rowFields.is_active,
        ]
      );
      faqInserted += res.rowCount ?? 0;
    }
    tableStats.cms_faqs = await verifyTableRecords(
      client,
      'cms_faqs',
      expectedFaqs,
      preRows.faqs,
      faqInserted
    );
    counts.cms_faqs = tableStats.cms_faqs.finalCount;

    // 14. Complaints
    let compInserted = 0;
    const expectedComplaints: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const c of data.complaints) {
      const submittedAt = c.submittedAt ? new Date(c.submittedAt) : new Date();
      const updatedAt = c.updatedAt ? new Date(c.updatedAt) : new Date();
      const rowFields = {
        id: c.id,
        name: c.name,
        email: c.email,
        contact: c.contact || '',
        company_name: c.companyName || '',
        message: c.message,
        type: c.type || 'Contact Enquiry',
        status: c.status || 'New',
        notes: c.notes || '',
        submitted_at: submittedAt,
        updated_at: updatedAt,
      };
      expectedComplaints.push({ pk: c.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_complaints (id, name, email, contact, company_name, message, type, status, notes, submitted_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.name, rowFields.email, rowFields.contact, rowFields.company_name,
          rowFields.message, rowFields.type, rowFields.status, rowFields.notes, submittedAt, updatedAt,
        ]
      );
      compInserted += res.rowCount ?? 0;
    }
    tableStats.cms_complaints = await verifyTableRecords(
      client,
      'cms_complaints',
      expectedComplaints,
      preRows.complaints,
      compInserted
    );
    counts.cms_complaints = tableStats.cms_complaints.finalCount;

    // 15. Quotes
    let quoteInserted = 0;
    const expectedQuotes: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const q of data.quotes) {
      const submittedAt = q.submittedAt ? new Date(q.submittedAt) : new Date();
      const updatedAt = q.updatedAt ? new Date(q.updatedAt) : new Date();
      const rowFields = {
        id: q.id,
        name: q.name,
        email: q.email,
        phone: q.phone,
        company_name: q.companyName,
        city: q.city || 'Dammam',
        project_timeline: q.projectTimeline || 'Immediate (1-2 weeks)',
        notes: q.notes || '',
        items: JSON.stringify(q.items || []),
        status: q.status || 'Pending',
        submitted_at: submittedAt,
        updated_at: updatedAt,
      };
      expectedQuotes.push({ pk: q.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_quotes (id, name, email, phone, company_name, city, project_timeline, notes, items, status, submitted_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
         ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.name, rowFields.email, rowFields.phone, rowFields.company_name,
          rowFields.city, rowFields.project_timeline, rowFields.notes, rowFields.items,
          rowFields.status, submittedAt, updatedAt,
        ]
      );
      quoteInserted += res.rowCount ?? 0;
    }
    tableStats.cms_quotes = await verifyTableRecords(
      client,
      'cms_quotes',
      expectedQuotes,
      preRows.quotes,
      quoteInserted
    );
    counts.cms_quotes = tableStats.cms_quotes.finalCount;

    // 16. Careers
    let carInserted = 0;
    const expectedCareers: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const car of data.careers) {
      const submittedAt = car.submittedAt ? new Date(car.submittedAt) : new Date();
      const updatedAt = car.updatedAt ? new Date(car.updatedAt) : new Date();
      const rowFields = {
        id: car.id,
        name: car.name,
        email: car.email,
        phone: car.phone || '',
        position: car.position || 'General Technical Application',
        experience: car.experience || '',
        notice_period: car.noticePeriod || '',
        portfolio_url: car.portfolioUrl || '',
        cover_letter: car.coverLetter || '',
        resume_filename: car.resumeFilename || '',
        resume_path: car.resumePath || '',
        status: car.status || 'New',
        notes: car.notes || '',
        submitted_at: submittedAt,
        updated_at: updatedAt,
      };
      expectedCareers.push({ pk: car.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_careers (
          id, name, email, phone, position, experience, notice_period, portfolio_url,
          cover_letter, resume_filename, resume_path, status, notes, submitted_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        ON CONFLICT (id) DO NOTHING`,
        [
          rowFields.id, rowFields.name, rowFields.email, rowFields.phone, rowFields.position,
          rowFields.experience, rowFields.notice_period, rowFields.portfolio_url, rowFields.cover_letter,
          rowFields.resume_filename, rowFields.resume_path, rowFields.status, rowFields.notes,
          submittedAt, updatedAt,
        ]
      );
      carInserted += res.rowCount ?? 0;
    }
    tableStats.cms_careers = await verifyTableRecords(
      client,
      'cms_careers',
      expectedCareers,
      preRows.careers,
      carInserted
    );
    counts.cms_careers = tableStats.cms_careers.finalCount;

    // 17. Audit Logs
    let logInserted = 0;
    const expectedLogs: Array<{ pk: string; fields: Record<string, any> }> = [];
    for (const l of data.auditLogs) {
      const ts = l.timestamp ? new Date(l.timestamp) : new Date();
      const rowFields = {
        id: l.id,
        timestamp: ts,
        user: l.user || 'admin',
        action: l.action,
        entity: l.entity,
        entity_id: l.entityId,
        details: l.details || '',
      };
      expectedLogs.push({ pk: l.id, fields: rowFields });
      const res = await client.query(
        `INSERT INTO cms_audit_logs (id, timestamp, "user", action, entity, entity_id, details)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [rowFields.id, ts, rowFields.user, rowFields.action, rowFields.entity, rowFields.entity_id, rowFields.details]
      );
      logInserted += res.rowCount ?? 0;
    }
    tableStats.cms_audit_logs = await verifyTableRecords(
      client,
      'cms_audit_logs',
      expectedLogs,
      preRows.auditLogs,
      logInserted
    );
    counts.cms_audit_logs = tableStats.cms_audit_logs.finalCount;

    await client.query('COMMIT');
    console.log('[DEYSLA DB] PostgreSQL transactional seed committed:', tableStats);

    return {
      success: true,
      message: 'Transactional PostgreSQL seed completed successfully. All existing records preserved.',
      counts,
      tableStats,
      warnings: data.warnings,
    };
  } catch (err: any) {
    if (txStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rbErr: any) {
        console.error('[DEYSLA DB Rollback Error]', rbErr?.message);
      }
    }
    console.error('[DEYSLA DB Seed Error — Rolled Back]', err?.message);
    return {
      success: false,
      message: `Seeding failed and rolled back: ${err?.message || 'Unknown error'}`,
      counts: {},
      warnings: data.warnings,
    };
  } finally {
    client.release();
  }
}

// Allow direct CLI execution: tsx src/server/db/seedPostgres.ts
if (
  process.argv[1] &&
  (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` ||
    process.argv[1].endsWith('seedPostgres.ts'))
) {
  console.log('[DEYSLA DB] Executing Hardened PostgreSQL Seed Script...');
  seedPostgresDatabase().then((res) => {
    console.log(res.message);
    if (res.tableStats) {
      console.log(JSON.stringify(res.tableStats, null, 2));
    }
    process.exit(res.success ? 0 : 1);
  });
}
