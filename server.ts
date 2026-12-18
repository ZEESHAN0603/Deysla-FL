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

// 4. Serve frontend static build
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
}

// 5. Fallback serve public folder for bundled static assets (e.g. /assets/products/...)
if (fs.existsSync(publicPath)) {
  app.use(express.static(publicPath));
}

// 6. SPA fallback routing: return index.html for page navigation, 404 for missing static assets
app.get('*', (req, res) => {
  // If request targets a missing asset file, return clean 404 rather than HTML
  if (req.path.match(/\.(png|jpg|jpeg|webp|svg|ico|gif|mp4|webm|pdf|json|css|js|map|woff|woff2|ttf|eot|txt|md|xml)$/i)) {
    return res.status(404).send('Asset not found');
  }

  const indexPath = path.join(distPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    // If running in development without dist, check public index or return notice
    const publicIndex = path.join(publicPath, 'index.html');
    if (fs.existsSync(publicIndex)) {
      res.sendFile(publicIndex);
    } else {
      res.status(503).send('Application build not found. Please run "npm run build" to generate client bundle.');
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

