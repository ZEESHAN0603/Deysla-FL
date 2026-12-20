import fs from "fs";
import path from "path";
import http from "http";
import { spawn } from "child_process";
import express from "express";
import { createVcardDownloadHandler } from "../src/server/vcardHandler";

const PORT = 3098;
const BASE = `http://127.0.0.1:${PORT}`;

interface HttpResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function request(baseUrl: string, urlPath: string): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = http.request(`${baseUrl}${urlPath}`, { method: "GET" }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf-8"),
        });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function waitForServer(timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await request(BASE, "/robots.txt");
      if (res.status === 200) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for test server to start");
}

async function testMissingVcfReturns404() {
  const app = express();
  const missingPath = path.resolve(process.cwd(), "public", "en", "contact", "does-not-exist-syedsh.vcf");
  app.get(
    "/en/contact/syedsh.vcf",
    createVcardDownloadHandler({
      candidatePaths: [missingPath],
      downloadFilename: "syedsh.vcf",
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as { port: number };
  const isolatedBase = `http://127.0.0.1:${addr.port}`;

  try {
    const res = await request(isolatedBase, "/en/contact/syedsh.vcf");
    assert(res.status === 404, `Expected 404 for missing VCF, got ${res.status}`);
    assert(
      !res.body.includes(process.cwd()) && !res.body.includes("does-not-exist"),
      `404 body must not expose filesystem paths, got: ${res.body}`
    );
    console.log("PASS: Missing VCF file returns HTTP 404 without exposing filesystem paths");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function testProductionServerVcfAndRoutes() {
  const serverProc = spawn("npx", ["tsx", "server.ts"], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: "production" },
    stdio: ["ignore", "pipe", "pipe"],
    shell: true,
  });

  let serverErr = "";
  serverProc.stderr?.on("data", (d) => {
    serverErr += d.toString();
  });

  try {
    await waitForServer();

    // 1-5: GET /en/contact/syedsh.vcf
    const vcfRes = await request(BASE, "/en/contact/syedsh.vcf");
    assert(vcfRes.status === 200, `Expected 200 for /en/contact/syedsh.vcf, got ${vcfRes.status}`);

    const contentType = String(vcfRes.headers["content-type"] || "").toLowerCase();
    assert(
      contentType.includes("text/vcard") && contentType.includes("charset=utf-8"),
      `Expected Content-Type text/vcard; charset=utf-8, got "${contentType}"`
    );

    const disposition = String(vcfRes.headers["content-disposition"] || "");
    assert(
      disposition.includes("attachment") && disposition.includes('filename="syedsh.vcf"'),
      `Expected Content-Disposition attachment with filename="syedsh.vcf", got "${disposition}"`
    );

    assert(vcfRes.body.includes("BEGIN:VCARD"), "VCF body missing BEGIN:VCARD");
    assert(vcfRes.body.includes("VERSION:3.0"), "VCF body missing VERSION:3.0");
    assert(vcfRes.body.includes("END:VCARD"), "VCF body missing END:VCARD");

    const expectedVcf = fs.readFileSync(
      path.resolve(process.cwd(), "public", "en", "contact", "syedsh.vcf"),
      "utf-8"
    );
    assert(vcfRes.body === expectedVcf, "Served VCF body does not match source VCF file");

    assert(
      !vcfRes.body.toLowerCase().includes("<!doctype html") &&
        !vcfRes.body.toLowerCase().includes("<html") &&
        !vcfRes.body.includes('id="root"'),
      "VCF response must not contain SPA HTML"
    );
    console.log("PASS: GET /en/contact/syedsh.vcf returns 200, text/vcard, attachment, and exact VCF content");

    // 7: Existing routes, APIs, and SPA fallback continue working
    const rootRes = await request(BASE, "/");
    assert(rootRes.status === 302, `Expected 302 for /, got ${rootRes.status}`);

    const contactRes = await request(BASE, "/en/contact");
    assert(contactRes.status === 200, `Expected 200 for /en/contact, got ${contactRes.status}`);
    assert(contactRes.body.toLowerCase().includes("<html"), "Expected HTML for /en/contact");

    const llmsRes = await request(BASE, "/llms.txt");
    assert(llmsRes.status === 200, `Expected 200 for /llms.txt, got ${llmsRes.status}`);

    const apiRes = await request(BASE, "/api/catalog");
    const apiContentType = String(apiRes.headers["content-type"] || "").toLowerCase();
    assert(
      (apiRes.status === 200 || apiRes.status === 500) && apiContentType.includes("application/json"),
      `Expected /api/catalog to reach API handler (200 or 500 JSON), got ${apiRes.status} (${apiContentType})`
    );

    const unknownRes = await request(BASE, "/en/this-route-does-not-exist-vcf-test");
    assert(unknownRes.status === 404, `Expected 404 for unknown route, got ${unknownRes.status}`);

    console.log("PASS: Existing routes (/ , /en/contact, /llms.txt, /api/catalog, 404 fallback) continue working");
  } finally {
    if (process.platform === "win32" && serverProc.pid) {
      spawn("taskkill", ["/pid", String(serverProc.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      serverProc.kill();
    }
    if (serverErr.trim()) {
      console.error("[Server stderr]:", serverErr.trim());
    }
  }
}

async function run() {
  await testMissingVcfReturns404();
  await testProductionServerVcfAndRoutes();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
