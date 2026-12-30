import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { handleNodeRequest } from './src/server/nodeBridge';
import { POST as contactHandler } from './app/api/contact/route';
import { POST as quoteHandler } from './app/api/quote/route';
import { POST as careersHandler } from './app/api/careers/route';
import { GET as verifySmtpHandler } from './app/api/verify-smtp/route';
import { POST as chatHandler } from './app/api/chat/route';
import { handleAdminApiRequest } from './src/server/adminApiHandler';
import { createVcardDownloadHandler } from './src/server/vcardHandler';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const app = express();
const PORT = process.env.PORT || 3000;

// Trust only the local reverse proxy (Nginx on 127.0.0.1 / ::1), never arbitrary forwarded headers
app.set('trust proxy', 'loopback');

// Security headers (HSTS only when served over HTTPS / behind trusted loopback TLS proxy)
app.use((req, res, next) => {
  if (req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }
  next();
});

// API Routes
app.all('/api/catalog', (req, res) => {
  handleNodeRequest(req, res, handleAdminApiRequest);
});

app.all('/api/cms*', (req, res) => {
  handleNodeRequest(req, res, handleAdminApiRequest);
});

app.post('/api/admin/upload-image', (req, res) => {
  handleNodeRequest(req, res, handleAdminApiRequest, { maxBodyBytes: 8 * 1024 * 1024 });
});

app.all('/api/admin*', (req, res) => {
  handleNodeRequest(req, res, handleAdminApiRequest);
});

app.post('/api/contact', (req, res) => {
  handleNodeRequest(req, res, contactHandler);
});

app.post('/api/quote', (req, res) => {
  handleNodeRequest(req, res, quoteHandler);
});

app.post('/api/careers', (req, res) => {
  handleNodeRequest(req, res, careersHandler);
});

app.get('/api/verify-smtp', (req, res) => {
  handleNodeRequest(req, res, verifySmtpHandler);
});

app.post('/api/chat', (req, res) => {
  handleNodeRequest(req, res, chatHandler);
});


import fs from 'fs';
import { ensureUploadsDir, getUploadsDir, getLegacyUploadsDir } from './src/server/imageService';
import { injectSeoIntoHtml } from './src/seo/htmlInjector';
import { STATIC_PAGE_SEO, hasFilterQueryParams } from './src/seo/seoMeta';
import { SERVICES_DATA } from './src/data/services';
import { PRODUCT_CATEGORIES } from './src/data/productCategories';
import { PRODUCTS_DATA } from './src/data/products';
import { BRANDS_DATA } from './src/data/brands';
import { getPublicCmsContent } from './src/server/db/cmsStore';
import { getCatalog } from './src/server/db/database';

// Ensure persistent uploads directory is initialized
const uploadsDir = ensureUploadsDir();
const legacyUploads = getLegacyUploadsDir();

console.log(`[DEYSLA Storage] Uploads storage directory initialized at: "${uploadsDir}"`);

const staticUploadOptions = {
  maxAge: '7d',
  dotfiles: 'ignore' as const,
  setHeaders: (res: express.Response) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
  },
};

// 1. Serve persistent uploads via /uploads with fallback to legacy uploads
app.use('/uploads', express.static(uploadsDir, staticUploadOptions));
if (fs.existsSync(legacyUploads)) {
  app.use('/uploads', express.static(legacyUploads, staticUploadOptions));
}

// 2. Serve legacy /assets/uploads from uploadsDir with fallback to public/assets/uploads
app.use('/assets/uploads', express.static(uploadsDir, staticUploadOptions));
if (fs.existsSync(legacyUploads)) {
  app.use('/assets/uploads', express.static(legacyUploads, staticUploadOptions));
}

// 3. Serve /llms.txt explicitly as Markdown (never fall through to SPA index.html)
const distPath = path.resolve(process.cwd(), 'dist');
const publicPath = path.resolve(process.cwd(), 'public');

app.get('/llms.txt', (_req, res) => {
  const distLlms = path.join(distPath, 'llms.txt');
  const publicLlms = path.join(publicPath, 'llms.txt');
  const targetPath = fs.existsSync(distLlms) ? distLlms : publicLlms;
  if (fs.existsSync(targetPath)) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(targetPath);
  }
  return res.status(404).type('text/plain').send('llms.txt not found');
});

// 3b. Serve /en/contact/syedsh.vcf explicitly as a downloadable vCard (never fall through to static or SPA)
app.get(
  '/en/contact/syedsh.vcf',
  createVcardDownloadHandler({
    candidatePaths: [
      path.join(distPath, 'en', 'contact', 'syedsh.vcf'),
      path.join(publicPath, 'en', 'contact', 'syedsh.vcf'),
    ],
    downloadFilename: 'syedsh.vcf',
  })
);

// 3c. Serve /en/contact/beautyz.vcf explicitly as a downloadable vCard (never fall through to static or SPA)
app.get(
  '/en/contact/beautyz.vcf',
  createVcardDownloadHandler({
    candidatePaths: [
      path.join(distPath, 'en', 'contact', 'beautyz.vcf'),
      path.join(publicPath, 'en', 'contact', 'beautyz.vcf'),
    ],
    downloadFilename: 'beautyz.vcf',
  })
);

// 4. Serve frontend static build (disable directory index & trailing-slash redirects so /en and /ar return 200 directly)
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath, { index: false, redirect: false }));
}

// 5. Fallback serve public folder for bundled static assets (e.g. /assets/products/...)
if (fs.existsSync(publicPath)) {
  app.use(express.static(publicPath, { index: false, redirect: false }));
}

function getCookieLang(cookieHeader?: string): 'en' | 'ar' | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|;\s*)deysla_lang=(en|ar)(?:;|$)/);
  if (match && (match[1] === 'en' || match[1] === 'ar')) {
    return match[1];
  }
  return null;
}

// 6. Root "/" redirect: default to /en, or /ar if visitor has deysla_lang=ar cookie (302 temporary so preference can change)
app.get('/', (req, res) => {
  const preferredLang = getCookieLang(req.headers.cookie) === 'ar' ? 'ar' : 'en';
  res.setHeader('Vary', 'Cookie');
  res.setHeader('Cache-Control', 'private, no-cache');
  return res.redirect(302, `/${preferredLang}`);
});

async function resolveDynamicSeoData(normalizedPath: string) {
  const isAdmin =
    normalizedPath === '/admin' ||
    normalizedPath.startsWith('/admin/') ||
    normalizedPath === '/en/admin' ||
    normalizedPath.startsWith('/en/admin/') ||
    normalizedPath === '/ar/admin' ||
    normalizedPath.startsWith('/ar/admin/');
  if (isAdmin) {
    return { valid: true, seoOptions: {} };
  }

  let subPath = normalizedPath;
  if (normalizedPath === '/en' || normalizedPath.startsWith('/en/')) {
    subPath = normalizedPath.slice(3);
  } else if (normalizedPath === '/ar' || normalizedPath.startsWith('/ar/')) {
    subPath = normalizedPath.slice(3);
  } else {
    // Allow legacy unprefixed known routes (client UnprefixedRedirect handles them)
    if (normalizedPath in STATIC_PAGE_SEO.en) {
      return { valid: true, seoOptions: {} };
    }
    // Check unprefixed dynamic service/product/brand routes against static data
    subPath = normalizedPath;
  }

  if (subPath in STATIC_PAGE_SEO.en) {
    return { valid: true, seoOptions: {} };
  }

  let services = SERVICES_DATA;
  let categories = PRODUCT_CATEGORIES;
  let products = PRODUCTS_DATA;
  let brands = BRANDS_DATA;

  if (subPath.startsWith('/services/')) {
    const slug = subPath.slice('/services/'.length);
    if (!slug || slug.includes('/')) return { valid: false, seoOptions: {} };
    try {
      const cms = await getPublicCmsContent();
      if (Array.isArray(cms?.services) && cms.services.length > 0) {
        services = cms.services;
      }
    } catch {
      // Fallback to static services
    }
    const found = services.some((s) => s.slug === slug);
    return { valid: found, seoOptions: { services } };
  }

  if (subPath.startsWith('/products/')) {
    const parts = subPath.slice('/products/'.length).split('/').filter(Boolean);
    if (parts.length < 1 || parts.length > 2) return { valid: false, seoOptions: {} };
    try {
      const catalog = await getCatalog();
      if (Array.isArray(catalog?.categories) && catalog.categories.length > 0) {
        categories = catalog.categories;
      }
      if (Array.isArray(catalog?.products) && catalog.products.length > 0) {
        products = catalog.products;
      }
    } catch {
      // Fallback to static catalog
    }
    const [categorySlug, productSlug] = parts;
    const categoryExists = categories.some((c) => c.slug === categorySlug);
    if (!categoryExists) return { valid: false, seoOptions: {} };
    if (productSlug) {
      const productExists = products.some(
        (p) => (p.slug === productSlug || p.id === productSlug) && p.status !== 'inactive'
      );
      return { valid: productExists, seoOptions: { categories, products } };
    }
    return { valid: true, seoOptions: { categories, products } };
  }

  if (subPath.startsWith('/brands/')) {
    const brandSlug = subPath.slice('/brands/'.length);
    if (!brandSlug || brandSlug.includes('/')) return { valid: false, seoOptions: {} };
    try {
      const catalog = await getCatalog();
      if (Array.isArray(catalog?.brands) && catalog.brands.length > 0) {
        brands = catalog.brands;
      }
    } catch {
      // Fallback to static brands
    }
    const found = brands.some((b) => b.slug === brandSlug && b.status !== 'inactive');
    return { valid: found, seoOptions: { brands } };
  }

  return { valid: false, seoOptions: {} };
}

// 7. Pre-rendered / SEO-injected SPA routing: return 200 for valid routes, 404 for unknown routes & missing assets
app.get('*', async (req, res) => {
  // If request targets a missing asset file, return clean 404 rather than HTML
  if (req.path.match(/\.(png|jpg|jpeg|webp|svg|ico|gif|mp4|webm|pdf|json|css|js|map|woff|woff2|ttf|eot|txt|md|xml)$/i)) {
    return res.status(404).send('Asset not found');
  }

  const normalizedPath = req.path.replace(/\/+$/, '') || '/';
  const rawSearch = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  const isFilteredQuery = hasFilterQueryParams(rawSearch);
  const relativeRoute = normalizedPath.replace(/^\/+/, '');
  if (relativeRoute && !relativeRoute.includes('..')) {
    const prerenderedPath = path.resolve(distPath, relativeRoute, 'index.html');
    if (prerenderedPath.startsWith(distPath + path.sep) && fs.existsSync(prerenderedPath)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      if (isFilteredQuery) {
        const prerenderedHtml = fs.readFileSync(prerenderedPath, 'utf-8');
        const html = injectSeoIntoHtml(prerenderedHtml, normalizedPath, undefined, { search: rawSearch });
        res.setHeader('X-Robots-Tag', 'noindex, follow');
        return res.status(200).send(html);
      }
      return res.sendFile(prerenderedPath);
    }
  }

  const { valid, seoOptions } = await resolveDynamicSeoData(normalizedPath);
  if (!valid) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(404).type('text/plain').send('404 Not Found');
  }

  const indexPath = path.join(distPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    const templateHtml = fs.readFileSync(indexPath, 'utf-8');
    const html = injectSeoIntoHtml(templateHtml, normalizedPath, undefined, { ...seoOptions, search: rawSearch });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (isFilteredQuery) {
      res.setHeader('X-Robots-Tag', 'noindex, follow');
    }
    return res.status(200).send(html);
  } else {
    // If running in development without dist, check public index or return notice
    const publicIndex = path.join(publicPath, 'index.html');
    if (fs.existsSync(publicIndex)) {
      return res.sendFile(publicIndex);
    } else {
      return res.status(503).send('Application build not found. Please run "npm run build" to generate client bundle.');
    }
  }
});

const server = app.listen(PORT, () => {
  console.log(`[DEYSLA Server] Running on http://localhost:${PORT}`);
  console.log(`[DEYSLA Server] Serving static uploads from: ${uploadsDir}`);
});

server.on('error', (err: any) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[DEYSLA Server Error] Port ${PORT} is already in use by another process.`);
    console.error(`To fix: terminate the existing process or run with a different port (e.g. PORT=3002 npm start).\n`);
  } else {
    console.error('[DEYSLA Server Error]:', err);
  }
  process.exit(1);
});

