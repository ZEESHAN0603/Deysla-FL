import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import sharp from 'sharp';
import {
  getUploadsDir,
  getLegacyUploadsDir,
  ensureUploadsDir,
  validateImagePath,
  processAndSaveImageUpload,
} from '../src/server/imageService.ts';
import { handleNodeRequest } from '../src/server/nodeBridge.ts';

async function createTestPngBase64(width = 64, height = 64): Promise<string> {
  const buf = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 245, g: 120, b: 30, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function sendRawHttpRequest(options: {
  port: number;
  path: string;
  method: string;
  headers?: Record<string, string>;
  chunks?: Buffer[];
}): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: options.port,
        path: options.path,
        method: options.method,
        headers: options.headers,
      },
      (res) => {
        const resChunks: Buffer[] = [];
        res.on('data', (c) => resChunks.push(c));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(resChunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    if (options.chunks) {
      for (const chunk of options.chunks) {
        req.write(chunk);
      }
    }
    req.end();
  });
}

async function runTests() {
  const origNodeEnv = process.env.NODE_ENV;
  const origUploadsDir = process.env.UPLOADS_DIR;
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'deysla-upload-test-'));
  const externalUploadsDir = path.join(tempRoot, 'var-www-deysla-uploads');
  const legacyDir = getLegacyUploadsDir();
  const legacySnapshotBefore = fs.existsSync(legacyDir)
    ? new Set(fs.readdirSync(legacyDir))
    : new Set<string>();

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      passed++;
      console.log(`[PASS] ${name}`);
    } catch (err) {
      failed++;
      console.error(`[FAIL] ${name}:`, err);
    }
  }

  try {
    console.log('=== DEYSLA Image Upload Persistence & Security Test Suite ===\n');
    const pngBase64 = await createTestPngBase64();

    // 1. Production without UPLOADS_DIR fails safely
    await test('1. Production without UPLOADS_DIR fails with actionable error', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.UPLOADS_DIR;
      assert.throws(() => getUploadsDir(), /UPLOADS_DIR environment variable must be set/i);
      assert.throws(() => ensureUploadsDir(), /UPLOADS_DIR environment variable must be set/i);
    });

    // 2. Development without UPLOADS_DIR retains existing fallback
    await test('2. Development without UPLOADS_DIR retains data/uploads fallback', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.UPLOADS_DIR;
      assert.equal(getUploadsDir(), path.resolve(process.cwd(), 'data', 'uploads'));
    });

    // 3. Production upload writes to external UPLOADS_DIR, returns /uploads/*.webp, inserts DB, no Git mirroring
    let prodUploadUrl = '';
    let prodDiskPath = '';
    await test('3. Production upload -> external UPLOADS_DIR, /uploads/*.webp, cms_media insert, no Git mirroring', async () => {
      process.env.NODE_ENV = 'production';
      process.env.UPLOADS_DIR = externalUploadsDir;

      let insertedParams: any[] = [];
      let insertedSql = '';
      const prodUpload = await processAndSaveImageUpload(pngBase64, 'vps-prod-test', {
        isPgConfiguredFn: () => true,
        executeFn: async (sql: string, params?: any[]) => {
          insertedSql = sql;
          insertedParams = params || [];
          return { rows: [], rowCount: 1 } as any;
        },
      });

      assert.equal(prodUpload.success, true, `Expected upload success, got: ${prodUpload.error}`);
      assert.ok(prodUpload.url);
      assert.match(prodUpload.url!, /^\/uploads\/vps-prod-test-\d+-[a-f0-9]{8}\.webp$/);
      prodUploadUrl = prodUpload.url!;

      const uploadedFilename = path.basename(prodUploadUrl);
      prodDiskPath = path.join(externalUploadsDir, uploadedFilename);
      assert.equal(fs.existsSync(prodDiskPath), true);

      const diskMeta = await sharp(prodDiskPath).metadata();
      assert.equal(diskMeta.format, 'webp');

      assert.match(insertedSql, /INSERT INTO cms_media/i);
      assert.equal(insertedParams[1], uploadedFilename);
      assert.equal(insertedParams[2], prodUploadUrl);
      assert.equal(insertedParams[3], fs.statSync(prodDiskPath).size);

      assert.equal(
        fs.existsSync(path.join(legacyDir, uploadedFilename)),
        false,
        'Production upload must NOT mirror into public/assets/uploads/'
      );
    });

    // 4. Static serving & simulated restart persistence
    const preExistingFilename = 'pre-existing-asset.webp';
    const preExistingPath = path.join(externalUploadsDir, preExistingFilename);
    await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .webp()
      .toFile(preExistingPath);

    await test('4. Express static serving, existing images, and persistence across simulated restart', async () => {
      process.env.NODE_ENV = 'production';
      process.env.UPLOADS_DIR = externalUploadsDir;

      const createExpressServer = () => {
        const app = express();
        const dir = ensureUploadsDir();
        app.use(
          '/uploads',
          express.static(dir, {
            maxAge: '7d',
            dotfiles: 'ignore',
            setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
          })
        );
        return app;
      };

      const server1 = createExpressServer().listen(0);
      const port1 = (server1.address() as any).port;
      const res1 = await fetch(`http://127.0.0.1:${port1}${prodUploadUrl}`);
      assert.equal(res1.status, 200);
      assert.equal(res1.headers.get('x-content-type-options'), 'nosniff');
      assert.match(res1.headers.get('content-type') || '', /image\/webp/);
      assert.equal(Buffer.from(await res1.arrayBuffer()).equals(fs.readFileSync(prodDiskPath)), true);

      const existingRes = await fetch(`http://127.0.0.1:${port1}/uploads/${preExistingFilename}`);
      assert.equal(existingRes.status, 200);
      await new Promise<void>((resolve) => {
        server1.closeAllConnections?.();
        server1.close(() => resolve());
      });

      const server2 = createExpressServer().listen(0);
      const port2 = (server2.address() as any).port;
      const resAfterRestart = await fetch(`http://127.0.0.1:${port2}${prodUploadUrl}`);
      assert.equal(resAfterRestart.status, 200);
      await new Promise<void>((resolve) => {
        server2.closeAllConnections?.();
        server2.close(() => resolve());
      });
    });

    // 5. Local dev upload without Postgres configured
    await test('5. Local dev upload compatibility without Postgres configured', async () => {
      process.env.NODE_ENV = 'development';
      const devUploadsDir = path.join(tempRoot, 'dev-uploads');
      process.env.UPLOADS_DIR = devUploadsDir;
      const devUpload = await processAndSaveImageUpload(pngBase64, 'dev-compat-test', {
        isPgConfiguredFn: () => false,
      });
      assert.equal(devUpload.success, true);
      const devFilename = path.basename(devUpload.url!);
      const devLegacyMirror = path.join(legacyDir, devFilename);
      if (fs.existsSync(devLegacyMirror) && !legacySnapshotBefore.has(devFilename)) {
        fs.unlinkSync(devLegacyMirror);
      }
      process.env.UPLOADS_DIR = externalUploadsDir;
    });

    // 6. DB failure rollback preserves pre-existing files
    await test('6. DB insert failure removes only newly created file and preserves existing files', async () => {
      process.env.NODE_ENV = 'production';
      process.env.UPLOADS_DIR = externalUploadsDir;
      const filesBeforeFail = new Set(fs.readdirSync(externalUploadsDir));

      const dbFailUpload = await processAndSaveImageUpload(pngBase64, 'db-fail-rollback', {
        isPgConfiguredFn: () => true,
        executeFn: async () => {
          throw new Error('Simulated PostgreSQL connection lost');
        },
      });
      assert.equal(dbFailUpload.success, false);
      assert.match(dbFailUpload.error || '', /Simulated PostgreSQL connection lost/);
      assert.deepEqual(new Set(fs.readdirSync(externalUploadsDir)), filesBeforeFail);
      assert.equal(fs.existsSync(preExistingPath), true);

      const noPgProdUpload = await processAndSaveImageUpload(pngBase64, 'no-pg-prod', {
        isPgConfiguredFn: () => false,
      });
      assert.equal(noPgProdUpload.success, false);
      assert.deepEqual(new Set(fs.readdirSync(externalUploadsDir)), filesBeforeFail);
    });

    // 7. Image input validation: invalid base64, unsupported MIME, fake image content, >5MB
    await test('7. Rejects invalid base64, unsupported Data URI MIME, non-image content, and >5MB images', async () => {
      process.env.NODE_ENV = 'production';
      process.env.UPLOADS_DIR = externalUploadsDir;

      const badChars = await processAndSaveImageUpload('data:image/png;base64,not!valid@base64#', 'bad1', {
        isPgConfiguredFn: () => true,
        executeFn: async () => ({ rows: [], rowCount: 1 } as any),
      });
      assert.equal(badChars.success, false);
      assert.match(badChars.error || '', /Invalid base64/i);

      const badPadding = await processAndSaveImageUpload('data:image/png;base64,YWJjZGU', 'bad2', {
        isPgConfiguredFn: () => true,
        executeFn: async () => ({ rows: [], rowCount: 1 } as any),
      });
      assert.equal(badPadding.success, false);
      assert.match(badPadding.error || '', /Invalid base64/i);

      const htmlMime = await processAndSaveImageUpload(
        `data:text/html;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`,
        'bad-mime',
        { isPgConfiguredFn: () => true, executeFn: async () => ({ rows: [], rowCount: 1 } as any) }
      );
      assert.equal(htmlMime.success, false);
      assert.match(htmlMime.error || '', /Unsupported or invalid image MIME/i);

      const bmpMime = await processAndSaveImageUpload(
        `data:image/bmp;base64,${Buffer.from('BMfakebmpdata12345').toString('base64')}`,
        'bmp-mime',
        { isPgConfiguredFn: () => true, executeFn: async () => ({ rows: [], rowCount: 1 } as any) }
      );
      assert.equal(bmpMime.success, false);

      const fakePng = await processAndSaveImageUpload(
        `data:image/png;base64,${Buffer.from('this-is-plain-text-not-a-png').toString('base64')}`,
        'fake-png',
        { isPgConfiguredFn: () => true, executeFn: async () => ({ rows: [], rowCount: 1 } as any) }
      );
      assert.equal(fakePng.success, false);
      assert.match(fakePng.error || '', /Invalid image content/i);

      const over5Mb = await processAndSaveImageUpload(
        `data:image/png;base64,${Buffer.alloc(5 * 1024 * 1024 + 64, 0x41).toString('base64')}`,
        'too-big',
        { isPgConfiguredFn: () => true, executeFn: async () => ({ rows: [], rowCount: 1 } as any) }
      );
      assert.equal(over5Mb.success, false);
      assert.match(over5Mb.error || '', /5MB/i);
    });

    // 8. Path validation: empty, traversal, encoded traversal, backslash, absolute, sibling prefix, symlink
    await test('8. Path validation blocks empty, traversal, encoded, backslash, absolute, sibling prefix, and symlink escapes', () => {
      process.env.NODE_ENV = 'production';
      process.env.UPLOADS_DIR = externalUploadsDir;

      assert.equal(validateImagePath('').valid, false);
      assert.equal(validateImagePath('/uploads/').valid, false);
      assert.equal(validateImagePath('/assets/uploads/').valid, false);
      assert.equal(validateImagePath('/assets/').valid, false);
      assert.equal(validateImagePath('/uploads/../../etc/passwd.png').valid, false);
      assert.equal(validateImagePath('/uploads/%2e%2e/secret.png').valid, false);
      assert.equal(validateImagePath('/uploads/%252e%252e/secret.png').valid, false);
      assert.equal(validateImagePath('/uploads/..\\secret.png').valid, false);
      assert.equal(validateImagePath('\\etc\\passwd.png').valid, false);
      assert.equal(validateImagePath('/etc/passwd.png').valid, false);
      assert.equal(validateImagePath('C:\\Windows\\win.png').valid, false);

      const siblingDir = path.join(tempRoot, 'var-www-deysla-uploads-secret');
      fs.mkdirSync(siblingDir, { recursive: true });
      const siblingFile = path.join(siblingDir, 'secret.png');
      fs.writeFileSync(siblingFile, 'fake');
      assert.equal(
        validateImagePath('/uploads/../var-www-deysla-uploads-secret/secret.png').valid,
        false
      );

      // Symlink escape test (when OS permissions allow creating symlinks)
      const symlinkPath = path.join(externalUploadsDir, 'symlink-escape.png');
      try {
        fs.symlinkSync(siblingFile, symlinkPath);
        assert.equal(validateImagePath('/uploads/symlink-escape.png').valid, false);
      } catch (symErr: any) {
        if (symErr?.code !== 'EPERM' && symErr?.code !== 'EACCES') {
          throw symErr;
        }
      } finally {
        if (fs.existsSync(symlinkPath)) {
          fs.unlinkSync(symlinkPath);
        }
      }

      // Legitimate paths remain valid
      assert.equal(validateImagePath(prodUploadUrl).valid, true);
      assert.equal(validateImagePath(`/uploads/${preExistingFilename}`).valid, true);
    });

    // 9. Node bridge request-body limits: Content-Length, malformed Content-Length, chunked 413, handler never called
    await test('9. Node bridge rejects Content-Length & chunked oversized requests with reliable 413 and never calls handler', async () => {
      let handlerCallCount = 0;
      const bridgeServer = http.createServer((req, res) => {
        handleNodeRequest(
          req,
          res,
          async () => {
            handlerCallCount++;
            return Response.json({ success: true });
          },
          { maxBodyBytes: 1024 }
        );
      });
      await new Promise<void>((resolve) => bridgeServer.listen(0, resolve));
      const bridgePort = (bridgeServer.address() as any).port;

      try {
        // Malformed Content-Length
        const badLenRes = await sendRawHttpRequest({
          port: bridgePort,
          path: '/api/admin/upload-image',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': '-5' },
        });
        assert.equal(badLenRes.statusCode, 400);
        assert.equal(handlerCallCount, 0);

        const sciLenRes = await sendRawHttpRequest({
          port: bridgePort,
          path: '/api/admin/upload-image',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': '1e2' },
        });
        assert.equal(sciLenRes.statusCode, 400);
        assert.equal(handlerCallCount, 0);

        // Oversized with Content-Length
        const clPayload = Buffer.from(JSON.stringify({ imageBase64: 'A'.repeat(2048) }));
        const clRes = await sendRawHttpRequest({
          port: bridgePort,
          path: '/api/admin/upload-image',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': String(clPayload.length),
          },
          chunks: [clPayload],
        });
        assert.equal(clRes.statusCode, 413);
        assert.equal(JSON.parse(clRes.body).success, false);
        assert.equal(handlerCallCount, 0);

        // Oversized chunked request without Content-Length
        const chunk1 = Buffer.from('{"imageBase64":"' + 'A'.repeat(600));
        const chunk2 = Buffer.from('B'.repeat(600) + '"}');
        const chunkedRes = await sendRawHttpRequest({
          port: bridgePort,
          path: '/api/admin/upload-image',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Transfer-Encoding': 'chunked',
          },
          chunks: [chunk1, chunk2],
        });
        assert.equal(chunkedRes.statusCode, 413);
        assert.equal(JSON.parse(chunkedRes.body).success, false);
        assert.equal(handlerCallCount, 0);

        // Valid chunked request without Content-Length succeeds and invokes handler
        const okChunkedRes = await sendRawHttpRequest({
          port: bridgePort,
          path: '/api/admin/upload-image',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Transfer-Encoding': 'chunked',
          },
          chunks: [Buffer.from('{"ok":true}')],
        });
        assert.equal(okChunkedRes.statusCode, 200);
        assert.equal(JSON.parse(okChunkedRes.body).success, true);
        assert.equal(handlerCallCount, 1);
      } finally {
        await new Promise<void>((resolve) => {
          bridgeServer.closeAllConnections?.();
          bridgeServer.close(() => resolve());
        });
      }
    });

    // 10. Sharp partial-file cleanup, atomic non-overwriting promotion, collision retry, and promotion failure
    await test('10. Sharp partial-file cleanup, single final WebP, collision safety, and promotion failure cleanup', async () => {
      process.env.NODE_ENV = 'production';
      process.env.UPLOADS_DIR = externalUploadsDir;

      const filesBefore = new Set(fs.readdirSync(externalUploadsDir));

      // 10a. Sharp failure after creating a partial temp file removes all temp/partial files
      const partialRes = await processAndSaveImageUpload(pngBase64, 'sharp-partial', {
        isPgConfiguredFn: () => true,
        executeFn: async () => ({ rows: [], rowCount: 1 } as any),
        writeWebpFn: async (_buf, destPath) => {
          fs.writeFileSync(destPath, Buffer.from('RIFF_PARTIAL_WEBP'));
          throw new Error('Simulated Sharp write failure');
        },
      });
      assert.equal(partialRes.success, false);
      assert.match(partialRes.error || '', /Simulated Sharp write failure/);
      assert.deepEqual(new Set(fs.readdirSync(externalUploadsDir)), filesBefore);

      // 10b. Promotion failure cleans up temp file and creates no final file
      const promoFailRes = await processAndSaveImageUpload(pngBase64, 'promo-fail', {
        isPgConfiguredFn: () => true,
        executeFn: async () => ({ rows: [], rowCount: 1 } as any),
        promoteTempFileFn: () => {
          const err: any = new Error('Simulated promotion EACCES');
          err.code = 'EACCES';
          throw err;
        },
      });
      assert.equal(promoFailRes.success, false);
      assert.match(promoFailRes.error || '', /Simulated promotion EACCES/);
      assert.deepEqual(new Set(fs.readdirSync(externalUploadsDir)), filesBefore);

      // 10c. Collision on first promotion attempt retries and never overwrites existing file
      const existingSentinel = 'KEEP_EXISTING_BYTES';
      let collisionCount = 0;
      let collidedTarget = '';
      const collisionRes = await processAndSaveImageUpload(pngBase64, 'collision-safe', {
        isPgConfiguredFn: () => true,
        executeFn: async () => ({ rows: [], rowCount: 1 } as any),
        promoteTempFileFn: (tempPath, destPath) => {
          if (collisionCount === 0) {
            collisionCount++;
            collidedTarget = destPath;
            fs.writeFileSync(collidedTarget, existingSentinel);
            // Real fs.linkSync throws EEXIST because collidedTarget already exists
          }
          fs.linkSync(tempPath, destPath);
        },
      });
      assert.equal(collisionRes.success, true);
      assert.ok(collisionRes.url);
      assert.notEqual(path.basename(collisionRes.url!), path.basename(collidedTarget));
      assert.equal(fs.readFileSync(collidedTarget, 'utf8'), existingSentinel, 'Existing file must never be overwritten');

      const filesAfter = fs.readdirSync(externalUploadsDir);
      assert.equal(
        filesAfter.some((f) => f.startsWith('.tmp-')),
        false,
        'No temporary files may remain after upload'
      );
      const newFiles = filesAfter.filter((f) => !filesBefore.has(f) && f !== path.basename(collidedTarget));
      assert.deepEqual(newFiles, [path.basename(collisionRes.url!)], 'Exactly one final WebP file should be created');
    });

    console.log(`\nSummary: ${passed} passed, ${failed} failed`);
    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    process.env.NODE_ENV = origNodeEnv;
    if (origUploadsDir === undefined) {
      delete process.env.UPLOADS_DIR;
    } else {
      process.env.UPLOADS_DIR = origUploadsDir;
    }
    sharp.cache(false);
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Ignore Windows temp handle release delay
    }
  }
}

runTests().catch((err) => {
  console.error('[TEST SUITE FATAL ERROR]', err);
  process.exit(1);
});
