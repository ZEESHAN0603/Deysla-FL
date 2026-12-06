import { getCatalog, recordComplaint, recordQuote } from '../db/database.ts';
import { getPublicCmsContent } from '../db/cmsStore.ts';
import { isValidEmail } from '../mail/mailer.ts';
import { COMPANY_DATA } from '../../data/company.ts';
import type { ToolDefinition } from './nvidiaClient.ts';

export const AGENT_TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'search_products',
      description: 'Search DEYSLA active enterprise product families by keyword or category.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search keyword (e.g., firewall, fiber, CCTV, UPS, switch)' },
          limit: { type: 'number', description: 'Max results to return (default 5, max 10)' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_catalog_skus',
      description: 'Search specific commercial hardware SKUs, part numbers, and technical specifications.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'SKU, part number, brand, or hardware name' },
          limit: { type: 'number', description: 'Max results to return (default 5, max 10)' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_brands',
      description: 'Search DEYSLA authorized OEM brand partners (e.g., Cisco, Dell, HPE, Fortinet, Panduit).',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Brand name or category keyword (empty string returns top brands)' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_services',
      description: 'Retrieve DEYSLA enterprise IT & engineering services.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional service keyword (e.g., cabling, data center, CCTV)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_company_info',
      description: 'Retrieve verified DEYSLA company profile, regional offices (KSA, Bahrain, USA), phone, and email.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_faqs',
      description: 'Retrieve verified DEYSLA FAQs in English and Arabic.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional topic keyword' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'submit_customer_inquiry',
      description:
        'Submit a customer inquiry to DEYSLA. MUST ONLY be called with confirmed=true AFTER the customer explicitly confirms the summarized details.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Customer full name (min 2 chars)' },
          email: { type: 'string', description: 'Customer email address' },
          phone: { type: 'string', description: 'Customer phone number (optional)' },
          companyName: { type: 'string', description: 'Company name (optional)' },
          message: { type: 'string', description: 'Inquiry details (min 5 chars)' },
          confirmed: {
            type: 'boolean',
            description: 'Must be true only after the customer explicitly confirms submission.',
          },
        },
        required: ['name', 'email', 'message', 'confirmed'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'submit_quotation_request',
      description:
        'Submit an official Request for Quotation (RFQ) to DEYSLA. MUST ONLY be called with confirmed=true AFTER the customer explicitly confirms all details.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Contact person full name' },
          email: { type: 'string', description: 'Corporate email address' },
          phone: { type: 'string', description: 'Contact phone number' },
          companyName: { type: 'string', description: 'Company or organization name' },
          city: { type: 'string', description: 'Delivery/project city (default Dammam)' },
          projectTimeline: { type: 'string', description: 'Project timeline (e.g., Immediate, 1-3 months)' },
          notes: { type: 'string', description: 'Additional requirements or notes' },
          items: {
            type: 'array',
            description: 'Requested items/SKUs with quantities',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                sku: { type: 'string' },
                brand: { type: 'string' },
                quantity: { type: 'number' },
              },
              required: ['title', 'quantity'],
            },
          },
          confirmed: {
            type: 'boolean',
            description: 'Must be true only after the customer explicitly confirms submission.',
          },
        },
        required: ['name', 'email', 'phone', 'companyName', 'items', 'confirmed'],
      },
    },
  },
];

export async function executeAgentTool(
  toolName: string,
  rawArgs: string
): Promise<Record<string, any>> {
  let args: Record<string, any> = {};
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    return { success: false, error: 'Invalid JSON tool arguments.' };
  }

  switch (toolName) {
    case 'search_products': {
      const q = String(args.query || '').trim().toLowerCase();
      const limit = Math.min(10, Math.max(1, Number(args.limit) || 5));
      const catalog = await getCatalog();
      const active = catalog.products.filter((p) => p.status !== 'inactive');
      const matched = q
        ? active.filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              (p.description || '').toLowerCase().includes(q) ||
              (p.categoryName || '').toLowerCase().includes(q) ||
              (p.subcategories || []).some((s) => s.toLowerCase().includes(q))
          )
        : active;

      return {
        success: true,
        count: matched.length,
        products: matched.slice(0, limit).map((p) => ({
          id: p.id,
          name: p.name,
          category: p.categoryName || p.categoryId,
          description: (p.description || '').slice(0, 220),
          subcategories: p.subcategories || [],
          brands: p.brandIds || [],
          url: `/products/${p.categoryId}/${p.slug || p.id}`,
        })),
      };
    }

    case 'search_catalog_skus': {
      const q = String(args.query || '').trim().toLowerCase();
      const limit = Math.min(10, Math.max(1, Number(args.limit) || 5));
      const catalog = await getCatalog();
      const active = catalog.catalogItems.filter((it) => it.status !== 'inactive');
      const matched = q
        ? active.filter(
            (it) =>
              it.name.toLowerCase().includes(q) ||
              (it.sku || '').toLowerCase().includes(q) ||
              (it.partNumber || '').toLowerCase().includes(q) ||
              (it.brand || '').toLowerCase().includes(q) ||
              (it.description || '').toLowerCase().includes(q)
          )
        : active;

      return {
        success: true,
        count: matched.length,
        items: matched.slice(0, limit).map((it) => ({
          id: it.id,
          sku: it.sku || it.id,
          name: it.name,
          partNumber: it.partNumber || '',
          brand: it.brand || 'DEYSLA',
          category: it.categoryName || it.categoryId,
          specs: (it.specs || []).slice(0, 5),
        })),
      };
    }

    case 'search_brands': {
      const q = String(args.query || '').trim().toLowerCase();
      const catalog = await getCatalog();
      const active = catalog.brands.filter((b) => b.status !== 'inactive');
      const matched = q
        ? active.filter(
            (b) =>
              b.name.toLowerCase().includes(q) ||
              (b.description || '').toLowerCase().includes(q) ||
              (b.origin || '').toLowerCase().includes(q)
          )
        : active;

      return {
        success: true,
        totalActiveBrands: active.length,
        brands: matched.slice(0, 12).map((b) => ({
          id: b.id,
          name: b.name,
          origin: b.origin || 'Global',
          description: (b.description || '').slice(0, 180),
          url: `/brands/${b.slug || b.id}`,
        })),
      };
    }

    case 'get_services': {
      const q = String(args.query || '').trim().toLowerCase();
      const cms = await getPublicCmsContent();
      const matched = q
        ? cms.services.filter(
            (s) =>
              s.title.toLowerCase().includes(q) ||
              (s.shortDescription || '').toLowerCase().includes(q) ||
              (s.subServices || []).some((sub) => sub.toLowerCase().includes(q))
          )
        : cms.services;

      return {
        success: true,
        count: matched.length,
        services: matched.slice(0, 10).map((s) => ({
          id: s.id,
          title: s.title,
          shortDescription: s.shortDescription,
          subServices: (s.subServices || []).slice(0, 6),
          url: `/services/${s.slug}`,
        })),
      };
    }

    case 'get_company_info': {
      return {
        success: true,
        name: COMPANY_DATA.name,
        tagline: COMPANY_DATA.tagline,
        primaryLocation: COMPANY_DATA.contact.primaryLocation,
        phone: COMPANY_DATA.contact.phone,
        email: COMPANY_DATA.contact.email,
        workingHours: 'Sunday - Thursday: 8:00 AM - 5:00 PM (AST)',
        offices: COMPANY_DATA.offices,
      };
    }

    case 'get_faqs': {
      const q = String(args.query || '').trim().toLowerCase();
      const cms = await getPublicCmsContent();
      const matched = q
        ? cms.faqs.filter(
            (f) =>
              f.question_en.toLowerCase().includes(q) ||
              f.answer_en.toLowerCase().includes(q) ||
              (f.question_ar || '').includes(q) ||
              (f.answer_ar || '').includes(q)
          )
        : cms.faqs;

      return {
        success: true,
        faqs: matched.slice(0, 6),
      };
    }

    case 'submit_customer_inquiry': {
      const name = String(args.name || '').trim();
      const email = String(args.email || '').trim();
      const phone = args.phone ? String(args.phone).trim() : '';
      const companyName = args.companyName ? String(args.companyName).trim() : '';
      const message = String(args.message || '').trim();
      const confirmed = args.confirmed === true;

      if (name.length < 2 || name.length > 100) {
        return { success: false, error: 'Full name is required (2 to 100 characters).' };
      }
      if (!isValidEmail(email)) {
        return { success: false, error: 'A valid email address is required.' };
      }
      if (message.length < 5 || message.length > 5000) {
        return { success: false, error: 'Inquiry message must be 5 to 5000 characters.' };
      }
      if (!confirmed) {
        return {
          success: false,
          requiresConfirmation: true,
          summary: { name, email, phone, companyName, message },
          instruction: 'Please ask the customer to explicitly confirm these details before submitting.',
        };
      }

      const record = await recordComplaint({
        name,
        email,
        contact: phone || undefined,
        companyName: companyName || undefined,
        message,
        type: 'Contact Enquiry',
      });

      return {
        success: true,
        referenceId: record.id,
        status: record.status,
        message: 'Inquiry recorded successfully in DEYSLA system.',
      };
    }

    case 'submit_quotation_request': {
      const name = String(args.name || '').trim();
      const email = String(args.email || '').trim();
      const phone = String(args.phone || '').trim();
      const companyName = String(args.companyName || '').trim();
      const city = String(args.city || 'Dammam').trim();
      const projectTimeline = String(args.projectTimeline || 'Immediate (1-2 weeks)').trim();
      const notes = args.notes ? String(args.notes).trim() : '';
      const items = Array.isArray(args.items) ? args.items : [];
      const confirmed = args.confirmed === true;

      if (name.length < 2) return { success: false, error: 'Contact name is required.' };
      if (!isValidEmail(email)) return { success: false, error: 'A valid corporate email is required.' };
      if (phone.length < 6) return { success: false, error: 'A valid phone number is required.' };
      if (companyName.length < 2) return { success: false, error: 'Company name is required.' };
      if (items.length === 0) return { success: false, error: 'At least one item is required for an RFQ.' };

      const sanitizedItems = items.slice(0, 25).map((it: any) => ({
        title: String(it.title || 'Requested Hardware').slice(0, 200),
        sku: it.sku ? String(it.sku).slice(0, 100) : undefined,
        brand: it.brand ? String(it.brand).slice(0, 100) : undefined,
        quantity: Math.max(1, parseInt(it.quantity, 10) || 1),
      }));

      if (!confirmed) {
        return {
          success: false,
          requiresConfirmation: true,
          summary: { name, email, phone, companyName, city, projectTimeline, notes, items: sanitizedItems },
          instruction: 'Please ask the customer to explicitly confirm this RFQ summary before submitting.',
        };
      }

      const rfqReference = `DEY-RFQ-${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 90)}`;
      const saved = await recordQuote({
        rfqReference,
        name,
        email,
        phone,
        companyName,
        city,
        projectTimeline,
        notes,
        items: sanitizedItems,
      });

      return {
        success: true,
        rfqReference: saved.id,
        status: saved.status,
        message: 'Quotation request recorded successfully in DEYSLA system.',
      };
    }

    default:
      return { success: false, error: `Unknown tool "${toolName}".` };
  }
}
