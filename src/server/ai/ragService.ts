import crypto from 'crypto';
import { checkPostgresConnection, query, execute } from '../db/postgres.ts';
import { getCatalog } from '../db/database.ts';
import { getPublicCmsContent } from '../db/cmsStore.ts';
import { COMPANY_DATA } from '../../data/company.ts';
import { callNvidiaReranker, isNvidiaConfigured } from './nvidiaClient.ts';

export interface RagDocument {
  id: string;
  sourceType: 'company' | 'product' | 'sku' | 'brand' | 'service' | 'project' | 'faq';
  sourceId: string;
  title: string;
  content: string;
  language: 'en' | 'ar' | 'bilingual';
  metadata: Record<string, any>;
}

export interface RetrievedPassage extends RagDocument {
  score: number;
  reranked?: boolean;
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Build verified DEYSLA knowledge documents from live PostgreSQL (or static seed fallback).
 * Never includes admin-only records (audit logs, complaints, quotes, careers).
 */
export async function buildVerifiedKnowledgeDocuments(): Promise<RagDocument[]> {
  const docs: RagDocument[] = [];
  const [catalog, cms] = await Promise.all([getCatalog(), getPublicCmsContent()]);

  // 1. Company Profile & Offices
  const officesText = (COMPANY_DATA.offices || [])
    .map((o) => `${o.country} (${o.region}): ${o.location}, Phone: ${o.phone}, Email: ${o.email}, Hours: ${o.hours}`)
    .join(' | ');
  docs.push({
    id: 'company-profile',
    sourceType: 'company',
    sourceId: 'company',
    title: `${cms.settings?.company_name || COMPANY_DATA.name} — Company Profile & Regional Offices`,
    content: [
      cms.settings?.tagline || COMPANY_DATA.tagline,
      `Primary Location: ${cms.settings?.contact_primary_location || COMPANY_DATA.contact.primaryLocation}`,
      `Primary Phone: ${cms.settings?.contact_phone || COMPANY_DATA.contact.phone}`,
      `Primary Email: ${cms.settings?.contact_email || COMPANY_DATA.contact.email}`,
      `Regional Offices: ${officesText}`,
      `Director: ${cms.settings?.director_name || COMPANY_DATA.director.name} (${cms.settings?.director_title || COMPANY_DATA.director.title})`,
      `Vision: ${COMPANY_DATA.about?.vision || ''}`,
      `Mission: ${COMPANY_DATA.about?.mission || ''}`,
    ].join('\n'),
    language: 'en',
    metadata: { url: '/contact' },
  });

  // 2. Services
  for (const s of cms.services || []) {
    docs.push({
      id: `service-${s.id}`,
      sourceType: 'service',
      sourceId: s.id,
      title: `Service: ${s.title}`,
      content: [
        s.shortDescription || '',
        s.overview || '',
        Array.isArray(s.subServices) && s.subServices.length > 0
          ? `Sub-services: ${s.subServices.join(', ')}`
          : '',
        Array.isArray(s.deliverables) && s.deliverables.length > 0
          ? `Deliverables: ${s.deliverables.join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      language: 'en',
      metadata: { slug: s.slug, url: `/services/${s.slug}` },
    });
  }

  // 3. Product Families
  for (const p of (catalog.products || []).filter((prod) => prod.status !== 'inactive')) {
    docs.push({
      id: `product-${p.id}`,
      sourceType: 'product',
      sourceId: p.id,
      title: `Product Family: ${p.name}`,
      content: [
        `Category: ${p.categoryName || p.categoryId}`,
        p.description || '',
        Array.isArray(p.subcategories) && p.subcategories.length > 0
          ? `Subcategories: ${p.subcategories.join(', ')}`
          : '',
        Array.isArray(p.keyApplications) && p.keyApplications.length > 0
          ? `Applications: ${p.keyApplications.join(', ')}`
          : '',
        Array.isArray(p.brandIds) && p.brandIds.length > 0
          ? `Authorized Brands: ${p.brandIds.join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      language: 'en',
      metadata: {
        categoryId: p.categoryId,
        slug: p.slug,
        url: `/products/${p.categoryId}/${p.slug || p.id}`,
      },
    });
  }

  // 4. Commercial SKUs
  for (const item of (catalog.catalogItems || []).filter((it) => it.status !== 'inactive')) {
    docs.push({
      id: `sku-${item.id}`,
      sourceType: 'sku',
      sourceId: item.id,
      title: `SKU ${item.sku || item.id}: ${item.name}`,
      content: [
        `Brand: ${item.brand || 'DEYSLA'}`,
        item.partNumber ? `Part Number: ${item.partNumber}` : '',
        `Category: ${item.categoryName || item.categoryId} / ${item.subcategoryName || item.subcategoryId}`,
        item.description || '',
        Array.isArray(item.specs) && item.specs.length > 0
          ? `Specifications: ${item.specs.join('; ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      language: 'en',
      metadata: {
        sku: item.sku || item.id,
        partNumber: item.partNumber || '',
        brand: item.brand || '',
        categoryId: item.categoryId,
        subcategoryId: item.subcategoryId,
      },
    });
  }

  // 5. OEM Brands
  for (const b of (catalog.brands || []).filter((br) => br.status !== 'inactive')) {
    docs.push({
      id: `brand-${b.id}`,
      sourceType: 'brand',
      sourceId: b.id,
      title: `OEM Brand Partner: ${b.name}`,
      content: [
        `Origin: ${b.origin || 'Global'}`,
        b.website ? `Website: ${b.website}` : '',
        b.description || '',
        Array.isArray(b.categoryIds) && b.categoryIds.length > 0
          ? `Categories: ${b.categoryIds.join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      language: 'en',
      metadata: { slug: b.slug, url: `/brands/${b.slug || b.id}` },
    });
  }

  // 6. Projects
  for (const proj of cms.projects || []) {
    docs.push({
      id: `project-${proj.id}`,
      sourceType: 'project',
      sourceId: proj.id,
      title: `Project: ${proj.title}`,
      content: [
        `Category: ${proj.category || ''} | Sector: ${proj.clientSector || ''} | Location: ${proj.location || ''}`,
        proj.shortDescription || '',
        proj.fullOverview || '',
        Array.isArray(proj.technologiesUsed) && proj.technologiesUsed.length > 0
          ? `Technologies: ${proj.technologiesUsed.join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      language: 'en',
      metadata: { slug: proj.slug, url: '/projects' },
    });
  }

  // 7. Bilingual FAQs
  for (const faq of cms.faqs || []) {
    docs.push({
      id: `faq-${faq.id}`,
      sourceType: 'faq',
      sourceId: faq.id,
      title: `FAQ (${faq.category}): ${faq.question_en}`,
      content: [
        `Q (EN): ${faq.question_en}`,
        `A (EN): ${faq.answer_en}`,
        faq.question_ar ? `Q (AR): ${faq.question_ar}` : '',
        faq.answer_ar ? `A (AR): ${faq.answer_ar}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      language: faq.question_ar ? 'bilingual' : 'en',
      metadata: { category: faq.category },
    });
  }

  return docs;
}

/**
 * Idempotently sync verified DEYSLA knowledge into PostgreSQL `ai_documents`.
 * Deduplicates via SHA-256 content_hash.
 */
export async function ingestDeyslaKnowledge(): Promise<{
  totalDocs: number;
  upserted: number;
  skippedUnchanged: number;
}> {
  const docs = await buildVerifiedKnowledgeDocuments();
  const connCheck = await checkPostgresConnection();
  if (!connCheck.connected) {
    return { totalDocs: docs.length, upserted: 0, skippedUnchanged: docs.length };
  }

  const existingRows = await query<{ id: string; content_hash: string }>(
    'SELECT id, content_hash FROM ai_documents'
  );
  const existingMap = new Map(existingRows.map((r) => [r.id, r.content_hash]));

  let upserted = 0;
  let skippedUnchanged = 0;

  for (const doc of docs) {
    const hash = sha256(`${doc.title}\n${doc.content}`);
    if (existingMap.get(doc.id) === hash) {
      skippedUnchanged++;
      continue;
    }

    await execute(
      `INSERT INTO ai_documents (id, source_type, source_id, title, content, language, metadata, content_hash, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, NOW())
       ON CONFLICT (id) DO UPDATE SET
         source_type = EXCLUDED.source_type,
         source_id = EXCLUDED.source_id,
         title = EXCLUDED.title,
         content = EXCLUDED.content,
         language = EXCLUDED.language,
         metadata = EXCLUDED.metadata,
         content_hash = EXCLUDED.content_hash,
         updated_at = NOW()`,
      [
        doc.id,
        doc.sourceType,
        doc.sourceId,
        doc.title.slice(0, 300),
        doc.content,
        doc.language,
        JSON.stringify(doc.metadata || {}),
        hash,
      ]
    );
    upserted++;
  }

  return { totalDocs: docs.length, upserted, skippedUnchanged };
}

function scoreInMemoryDoc(doc: RagDocument, tokens: string[]): number {
  const haystack = `${doc.title}\n${doc.content}`.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (tok.length < 2) continue;
    if (haystack.includes(tok)) {
      score += doc.title.toLowerCase().includes(tok) ? 3 : 1;
    }
  }
  return score;
}

/**
 * Retrieve relevant DEYSLA passages for a query and optionally rerank with Nemotron 3.5 Rerank 1B.
 * Falls back gracefully to original order if reranking fails or is unconfigured.
 */
export async function retrieveAndRerank(
  userQuery: string,
  topK = 5
): Promise<RetrievedPassage[]> {
  const cleanQuery = userQuery.trim();
  if (!cleanQuery) return [];

  let candidates: RetrievedPassage[] = [];
  const connCheck = await checkPostgresConnection();

  if (connCheck.connected) {
    try {
      // Ensure knowledge base is populated if empty
      const [countRow] = await query<{ count: number }>('SELECT COUNT(*)::int AS count FROM ai_documents');
      if (!countRow || countRow.count === 0) {
        await ingestDeyslaKnowledge();
      }

      // 1. Full-text search in PostgreSQL (supports EN & AR via 'simple' config)
      const ftsRows = await query<any>(
        `SELECT id, source_type, source_id, title, content, language, metadata,
                ts_rank(to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, '')),
                        plainto_tsquery('simple', $1)) AS rank
         FROM ai_documents
         WHERE to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, ''))
               @@ plainto_tsquery('simple', $1)
         ORDER BY rank DESC
         LIMIT 15`,
        [cleanQuery]
      );

      candidates = ftsRows.map((r: any) => ({
        id: r.id,
        sourceType: r.source_type,
        sourceId: r.source_id,
        title: r.title,
        content: r.content,
        language: r.language || 'en',
        metadata: r.metadata || {},
        score: Number(r.rank) || 0.5,
      }));

      // 2. Partial ILIKE fallback for SKU codes, part numbers, or short Arabic phrases
      if (candidates.length < 6) {
        const tokens = cleanQuery
          .split(/[\s,.;:!?/\\()]+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 2)
          .slice(0, 4);

        if (tokens.length > 0) {
          const conditions = tokens.map((_, idx) => `(title ILIKE $${idx + 1} OR content ILIKE $${idx + 1})`).join(' OR ');
          const ilikeRows = await query<any>(
            `SELECT id, source_type, source_id, title, content, language, metadata
             FROM ai_documents
             WHERE ${conditions}
             LIMIT 12`,
            tokens.map((t) => `%${t}%`)
          );

          const seen = new Set(candidates.map((c) => c.id));
          for (const r of ilikeRows) {
            if (!seen.has(r.id)) {
              seen.add(r.id);
              candidates.push({
                id: r.id,
                sourceType: r.source_type,
                sourceId: r.source_id,
                title: r.title,
                content: r.content,
                language: r.language || 'en',
                metadata: r.metadata || {},
                score: 0.25,
              });
            }
          }
        }
      }
    } catch (err: any) {
      console.warn('[DEYSLA RAG] PostgreSQL retrieval fallback:', err?.message);
    }
  }

  // In-memory fallback if PostgreSQL is offline or returned 0 candidates
  if (candidates.length === 0) {
    const docs = await buildVerifiedKnowledgeDocuments();
    const tokens = cleanQuery.toLowerCase().split(/[\s,.;:!?/\\()]+/).filter(Boolean);
    candidates = docs
      .map((doc) => ({ ...doc, score: scoreInMemoryDoc(doc, tokens) }))
      .filter((d) => d.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
  }

  if (candidates.length === 0) {
    return [];
  }

  // Rerank with NVIDIA Nemotron 3.5 Rerank 1B if configured and >1 candidate
  if (isNvidiaConfigured() && candidates.length > 1) {
    try {
      const passagesText = candidates.map((c) => `${c.title}\n${c.content}`);
      const rankings = await callNvidiaReranker(cleanQuery, passagesText);
      if (rankings.length > 0) {
        const reranked: RetrievedPassage[] = [];
        for (const r of rankings) {
          const doc = candidates[r.index];
          if (doc) {
            reranked.push({ ...doc, score: r.logit, reranked: true });
          }
        }
        if (reranked.length > 0) {
          return reranked.slice(0, topK);
        }
      }
    } catch (rerankErr: any) {
      console.warn('[DEYSLA RAG] Reranker unavailable, using original retrieval order:', rerankErr?.message);
    }
  }

  return candidates.slice(0, topK);
}
