# DEYSLA IT Solutions — Hostinger VPS Deployment, PostgreSQL & NVIDIA AI Guide

## 1. VPS Operating System & Runtime
- **OS:** Ubuntu 22.04 LTS or 24.04 LTS (64-bit)
- **Node.js:** v20 LTS or v22 LTS (`nvm` or NodeSource)
- **Process Manager:** PM2 (`npm install -g pm2`)
- **Reverse Proxy:** Nginx with Certbot (Let's Encrypt HTTPS)

## 2. PostgreSQL Installation & Configuration
```bash
sudo apt update && sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql
```

Create dedicated least-privilege database user and database:
```sql
sudo -u postgres psql
CREATE USER deysla_app WITH PASSWORD 'STRONG_RANDOM_PASSWORD';
CREATE DATABASE deysla OWNER deysla_app ENCODING 'UTF8';
GRANT ALL PRIVILEGES ON DATABASE deysla TO deysla_app;
\c deysla
GRANT ALL ON SCHEMA public TO deysla_app;
\q
```
- Keep PostgreSQL bound to `localhost` (`listen_addresses = 'localhost'` in `postgresql.conf`) and do **not** expose port `5432` publicly.

## 3. Persistent Upload Storage
Create a dedicated directory outside the Git repository and application `dist/` build folder. Uploaded media is stored only on the VPS filesystem (never transferred through GitHub).

Replace `<PM2_USER>` with the actual OS user running the PM2 process:
```bash
# Example inspection commands to identify the PM2 service user and app directory:
whoami
pm2 list

# Adapt <PM2_USER> to your actual PM2 process user (e.g., deysla, ubuntu, or root):
sudo mkdir -p /var/www/deysla-uploads
sudo chown -R <PM2_USER>:<PM2_USER> /var/www/deysla-uploads
sudo chmod 755 /var/www/deysla-uploads
```
Configure the VPS `.env` file (`UPLOADS_DIR` is **required** when `NODE_ENV="production"`):
```dotenv
NODE_ENV="production"
UPLOADS_DIR="/var/www/deysla-uploads"
```
All uploaded images are served at `/uploads/<filename>.webp`.

### 3.1 Migrating Existing Media to Persistent VPS Storage
Copy any existing uploaded images from your local repository (`public/assets/uploads/` and `data/uploads/`) into `/var/www/deysla-uploads/` without overwriting existing VPS files. Adapt `<APP_DIR>` and `<PM2_USER>` to your actual deployment paths:
```bash
sudo mkdir -p /var/www/deysla-uploads
sudo cp -n <APP_DIR>/public/assets/uploads/* /var/www/deysla-uploads/ 2>/dev/null || true
sudo cp -n <APP_DIR>/data/uploads/* /var/www/deysla-uploads/ 2>/dev/null || true
sudo chown -R <PM2_USER>:<PM2_USER> /var/www/deysla-uploads
sudo chmod 644 /var/www/deysla-uploads/* 2>/dev/null || true
sudo chmod 755 /var/www/deysla-uploads
```
> **Note:** In `NODE_ENV=production`, DEYSLA writes new uploads strictly to `UPLOADS_DIR` (`/var/www/deysla-uploads`) and does **not** mirror them into `public/assets/uploads/`. This keeps the Git working tree clean across `git pull`, `npm run build`, and `pm2 reload` restarts without re-uploading images.

## 4. Application Build, Migration & Seeding
```bash
npm ci
npm run lint
npm run build
npm run db:migrate
npm run db:seed
npm run db:check
```

### 4.1 Seeder Validation, Recovery & Transaction Guarantees (`src/server/db/seedPostgres.ts`)
- **Required vs. Optional Recovery Files:**
  - **Required:** `.backups/db/mysql_catalog_admin_manual_2026-10-18T13-30-57-186Z.json` (or `data/db/catalog.json`), `data/db/complaints.json`, `data/db/quotes.json`, `data/db/careers.json`, and `data/db/audit_logs.json`. Missing or invalid JSON aborts pre-import validation before any database writes.
  - **Optional (Documented Fallback):** `data/db/cms_content.json`. If missing, falls back to static `src/data/*.ts` defaults with an explicit warning; if present and malformed, aborts immediately. Intentionally empty arrays (`[]`) in `cms_content.json` are preserved as empty and never replaced with static defaults.
- **Product Reconciliation & Brand Mapping:**
  - Reconciles non-overlapping products between `data/db/catalog.json` (ID `156` "Gradient") and `.backups/db/mysql_catalog_admin_manual_2026-10-18T13-30-57-186Z.json` (ID `189156` "CCTV1"), preserving both (`36` products total).
  - Builds an unambiguous brand-name/ID lookup from `cms_brands` (rejecting duplicate brand names) and populates `cms_catalog_items.brand_id` only on exact, unambiguous matches while always preserving `brand_name` (multi-brand/series labels log warnings with `brand_id=''`).
- **CMS Content Recovery (`data/db/cms_content.json`):** Imports `settings` (16 keys), `pages` (8), `sections` (3), `services` (10), `projects` (4), `gallery` (8), `reviews` (4), and `faqs` (4) while preserving IDs, slugs, EN/AR text, metadata, sort order, visibility, and active/published flags.
- **Pre-Import & Secondary Unique-Constraint Validation:** Verifies top-level JSON types, unique IDs per collection, secondary unique keys (`cms_pages.slug`, `cms_page_sections(page_slug, section_key)`, `cms_services.slug`, `cms_product_categories.slug`, `cms_projects.slug`), `categoryId`/`brandId`/`subcategoryId`/`page_slug` relationships, image path syntax, timestamps, and JSONB serializability. Detects conflicts against existing DB rows before inserting.
- **Single-Transaction Execution, Idempotency & Exact ID Verification:** Migrations run first (`runMigrations()`), then all 17 tables are seeded using one `PoolClient` inside `BEGIN` ... `COMMIT` (rolling back on any error, releasing client even if `BEGIN` fails). Uses `ON CONFLICT (id) DO NOTHING` (`ON CONFLICT (setting_key) DO NOTHING` for `cms_settings`) so existing records and admin edits are never overwritten. Verifies every expected source ID and pre-existing ID after insertion (`verifiedIdsCount`, `missingIds`, `preservedCount`, `finalCount`).

## 5. Process Manager (PM2)
```bash
pm2 start "npx tsx server.ts" --name "deysla-server" --time
pm2 save
pm2 startup
```

## 6. Reverse Proxy (Nginx) & HTTPS (Let's Encrypt)
```nginx
server {
    listen 80;
    server_name deysla.com www.deysla.com;
    return 301 https://deysla.com$request_uri;
}

server {
    listen 443 ssl http2;
    server_name www.deysla.com;

    ssl_certificate /etc/letsencrypt/live/deysla.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/deysla.com/privkey.pem;
    add_header Strict-Transport-Security "max-age=31536000" always;
    return 301 https://deysla.com$request_uri;
}

server {
    listen 443 ssl http2;
    server_name deysla.com;

    ssl_certificate /etc/letsencrypt/live/deysla.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/deysla.com/privkey.pem;
    client_max_body_size 15M;

    # HSTS (omit includeSubDomains/preload unless all subdomains are verified HTTPS-ready)
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options "nosniff" always;

    # Gzip Compression
    gzip on;
    gzip_vary on;
    gzip_types text/plain text/markdown text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript image/svg+xml;

    # Express serves /llms.txt as text/markdown, and /uploads/ & /assets/uploads/ from UPLOADS_DIR
    location = /llms.txt {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
Enable HTTPS:
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d deysla.com -d www.deysla.com
```

## 7. Firewall Rules (UFW)
```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw deny 5432/tcp
sudo ufw enable
```

## 8. Automated PostgreSQL & Media Upload Backups
Ensure `/var/backups/deysla` exists (`sudo mkdir -p /var/backups/deysla`).

**Option A — Cron schedule entries (`crontab -e`):**
```cron
0 2 * * * pg_dump -U deysla_app -h localhost -Fc deysla > /var/backups/deysla/deysla_$(date +\%F).dump && find /var/backups/deysla -name "deysla_*.dump" -type f -mtime +14 -delete
15 2 * * * tar -czf /var/backups/deysla/uploads_$(date +\%F).tar.gz -C /var/www deysla-uploads && find /var/backups/deysla -name "uploads_*.tar.gz" -type f -mtime +14 -delete
```

**Option B — Executable shell script in `/etc/cron.daily/deysla-backup` (`chmod +x`):**
```bash
#!/usr/bin/env bash
set -euo pipefail
mkdir -p /var/backups/deysla
DATE_STR="$(date +%F)"
pg_dump -U deysla_app -h localhost -Fc deysla > "/var/backups/deysla/deysla_${DATE_STR}.dump"
tar -czf "/var/backups/deysla/uploads_${DATE_STR}.tar.gz" -C /var/www deysla-uploads
find /var/backups/deysla -name "deysla_*.dump" -type f -mtime +14 -delete
find /var/backups/deysla -name "uploads_*.tar.gz" -type f -mtime +14 -delete
```

Restore procedure:
```bash
pg_restore -U deysla_app -h localhost -d deysla --clean --if-exists /var/backups/deysla/deysla_YYYY-MM-DD.dump
sudo tar -xzf /var/backups/deysla/uploads_YYYY-MM-DD.tar.gz -C /var/www
sudo chown -R <PM2_USER>:<PM2_USER> /var/www/deysla-uploads
```

### 8.1 Safe Deployment & Restart Workflow
Adapt `<APP_DIR>` to your actual deployment directory:
```bash
cd <APP_DIR>
git pull --ff-only
npm ci
npm run lint
npm run build
pm2 reload deysla-server --update-env
```
Because `/var/www/deysla-uploads` lives outside `<APP_DIR>` and `dist/`, existing uploaded images remain intact across rebuilds and PM2 restarts.

## 9. NVIDIA AI Chatbot Architecture (`/api/chat`)
- **Primary Conversational Model:** `qwen/qwen2.5-72b-instruct` (`https://integrate.api.nvidia.com/v1/chat/completions`) — bilingual EN/AR responses grounded in DEYSLA RAG context.
- **Agent / Tool Workflow Model:** `nvidia/nemotron-3.5-lightning-30b-a3b` — invoked for catalog/SKU/brand/service/FAQ lookups and inquiry/RFQ submission with explicit customer confirmation (`confirmed: true`). Falls back to Qwen if unavailable.
- **Document Reranker:** `nvidia/nemotron-3.5-rerank-1b` (`https://ai.api.nvidia.com/v1/retrieval/nvidia/nemotron-3.5-rerank-1b/reranking`) — reranks PostgreSQL full-text (`ai_documents`) candidates. Falls back to original retrieval order if unavailable.

## 10. Domain & DNS Checklist
- Point `A` record for `deysla.com` and `www.deysla.com` to the Hostinger VPS public IPv4 (only after verifying staging on VPS IP/port and confirming TLS).
- Verify `VITE_GOOGLE_MAPS_API_KEY` HTTP referrer restrictions include the production domain.

## 11. Verification & Test Commands
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm run build` — Production Vite bundle
- `npm run db:check` — Read-only PostgreSQL schema & row-count check
- `npx tsx scripts/testSeedPostgres.ts` — 12-case seeder validation, CMS recovery, transaction/rollback, and idempotency suite
- `npx tsx scripts/testNvidiaChatbot.ts` — RAG, agent tool validation, and `/api/chat` check
- `npm run storage:verify` — Persistent upload & PostgreSQL `cms_media` verification (requires live PostgreSQL)
