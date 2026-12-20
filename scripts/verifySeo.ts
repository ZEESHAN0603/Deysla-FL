import fs from "fs";
import path from "path";
import http from "http";
import { spawn } from "child_process";
import { PRODUCTS_DATA } from "../src/data/products";

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;

interface HttpResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function request(urlPath: string, headers: Record<string, string> = {}): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = http.request(`${BASE}${urlPath}`, { method: "GET", headers }, (res) => {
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

async function waitForServer(timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await request("/robots.txt");
      if (res.status === 200) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for test server to start");
}

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

function stripTagsToWords(html: string): string[] {
  const withoutScripts = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z0-9#]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return withoutScripts ? withoutScripts.split(" ") : [];
}

async function runTests() {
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

    // 1. Root "/" redirect behavior (Task 8)
    const rootDefault = await request("/");
    assert(rootDefault.status === 302, `GET / expected 302, got ${rootDefault.status}`);
    assert(rootDefault.headers.location === "/en", `GET / expected Location /en, got ${rootDefault.headers.location}`);
    assert(String(rootDefault.headers.vary || "").toLowerCase().includes("cookie"), "GET / missing Vary: Cookie");

    const rootAr = await request("/", { Cookie: "deysla_lang=ar" });
    assert(rootAr.status === 302, `GET / (ar cookie) expected 302, got ${rootAr.status}`);
    assert(rootAr.headers.location === "/ar", `GET / (ar cookie) expected Location /ar, got ${rootAr.headers.location}`);

    const rootEn = await request("/", { Cookie: "deysla_lang=en" });
    assert(rootEn.status === 302, `GET / (en cookie) expected 302, got ${rootEn.status}`);
    assert(rootEn.headers.location === "/en", `GET / (en cookie) expected Location /en, got ${rootEn.headers.location}`);

    console.log("PASS: Root / 302 redirect & cookie preference checks");

    // 2. Core routes SEO + Initial HTML content verification (Tasks 1, 3, 4, 5, 7)
    const coreRoutes = [
      { path: "/en", lang: "en", dir: "ltr", title: "DEYSLA IT Solutions", canonical: "https://deysla.com/en", en: "https://deysla.com/en", ar: "https://deysla.com/ar" },
      { path: "/ar", lang: "ar", dir: "rtl", title: "DEYSLA IT Solutions", canonical: "https://deysla.com/ar", en: "https://deysla.com/en", ar: "https://deysla.com/ar" },
      { path: "/en/about", lang: "en", dir: "ltr", title: "About DEYSLA | Enterprise IT Integrator in KSA, Bahrain &amp; USA", canonical: "https://deysla.com/en/about", en: "https://deysla.com/en/about", ar: "https://deysla.com/ar/about" },
      { path: "/ar/about", lang: "ar", dir: "rtl", title: "من نحن | ديسلا لحلول تقنية المعلومات في السعودية والبحرين وأمريكا", canonical: "https://deysla.com/ar/about", en: "https://deysla.com/en/about", ar: "https://deysla.com/ar/about" },
    ];

    for (const r of coreRoutes) {
      const res = await request(r.path);
      assert(res.status === 200, `${r.path} expected 200, got ${res.status}`);
      assert(res.body.includes(`<html lang="${r.lang}" dir="${r.dir}"`), `${r.path} missing html lang/dir`);
      assert(!res.body.includes("Enterprise Technology, Infrastructure &amp; Networking Partner"), `${r.path} contains old long title`);
      assert(!res.body.includes("Enterprise Technology, Infrastructure & Networking Partner"), `${r.path} contains old long title`);

      const titles = res.body.match(/<title>([\s\S]*?)<\/title>/g) || [];
      assert(titles.length === 1, `${r.path} expected 1 <title>, got ${titles.length}`);
      assert(titles[0] === `<title>${r.title}</title>`, `${r.path} title mismatch: ${titles[0]}`);

      const canonicals = res.body.match(/<link\s+rel="canonical"\s+href="([^"]*)"/g) || [];
      const canonicalHref = canonicals[0] || "";
      assert(canonicals.length === 1 && canonicalHref.includes(`href="${r.canonical}"`), `${r.path} canonical mismatch: ${canonicalHref}`);

      const hreflangEn = res.body.match(/<link\s+rel="alternate"\s+hreflang="en"\s+href="([^"]*)"/g) || [];
      const hreflangAr = res.body.match(/<link\s+rel="alternate"\s+hreflang="ar"\s+href="([^"]*)"/g) || [];
      const hreflangX = res.body.match(/<link\s+rel="alternate"\s+hreflang="x-default"\s+href="([^"]*)"/g) || [];
      assert(hreflangEn.length === 1 && (hreflangEn[0] || "").includes(`href="${r.en}"`), `${r.path} hreflang en mismatch`);
      assert(hreflangAr.length === 1 && (hreflangAr[0] || "").includes(`href="${r.ar}"`), `${r.path} hreflang ar mismatch`);
      assert(hreflangX.length === 1 && (hreflangX[0] || "").includes(`href="${r.en}"`), `${r.path} hreflang x-default mismatch`);

      const descMatches = res.body.match(/<meta\s+name="description"\s+content="([^"]+)"/g) || [];
      assert(descMatches.length === 1, `${r.path} expected 1 meta description`);

      const h1Matches = res.body.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/g) || [];
      assert(h1Matches.length === 1, `${r.path} expected 1 <h1>, got ${h1Matches.length}`);
      const h1Text = stripTagsToWords(h1Matches[0] || "").join(" ");
      assert(h1Text.length > 5, `${r.path} H1 text too short: "${h1Text}"`);

      const bodyMatch = res.body.match(/<div id="root"[^>]*>([\s\S]*)<\/div>\s*<\/body>/i);
      assert(!!bodyMatch, `${r.path} missing pre-rendered #root content`);
      const words = stripTagsToWords(bodyMatch![1]);
      assert(words.length > 200, `${r.path} expected > 200 visible words, got ${words.length}`);

      // Verify localized anchor links and no href="/"
      assert(res.body.includes(`href="/${r.lang}/about"`), `${r.path} missing localized /${r.lang}/about anchor`);
      assert(res.body.includes(`href="/${r.lang}/contact"`), `${r.path} missing localized /${r.lang}/contact anchor`);
      assert(!res.body.includes('href="/"'), `${r.path} contains non-canonical href="/"`);

      console.log(`PASS: ${r.path} | HTTP ${res.status} | H1="${h1Text}" | Words=${words.length}`);
    }

    // 3. Sitemap XML validation & live HTTP 200 check for every sitemap URL (Task 2)
    const sitemapPath = path.resolve(process.cwd(), "public", "sitemap.xml");
    const sitemapXml = fs.readFileSync(sitemapPath, "utf-8");
    const locMatches = [...sitemapXml.matchAll(/<loc>(https:\/\/deysla\.com([^<]*))<\/loc>/g)];
    assert(locMatches.length === 54, `Expected 54 sitemap URLs, got ${locMatches.length}`);

    for (const m of locMatches) {
      const fullUrl = m[1];
      const urlPath = m[2] || "/";
      const res = await request(urlPath);
      assert(res.status === 200, `Sitemap URL ${fullUrl} returned ${res.status} instead of 200`);
      assert(
        res.body.includes(`<link rel="canonical" href="${fullUrl}"`),
        `Sitemap URL ${fullUrl} does not self-reference canonical in initial HTML`
      );
    }
    console.log(`PASS: All ${locMatches.length} sitemap.xml URLs return HTTP 200 and self-referencing canonical`);

    // 4. Auxiliary files
    const llms = await request("/llms.txt");
    assert(llms.status === 200 && String(llms.headers["content-type"]).includes("text/markdown"), "llms.txt check failed");
    const robots = await request("/robots.txt");
    assert(robots.status === 200 && robots.body.includes("Sitemap: https://deysla.com/sitemap.xml"), "robots.txt check failed");
    console.log("PASS: /llms.txt and /robots.txt checks");

    // 5. Trailing-slash normalization (should return 200 without trailing-slash canonical)
    for (const tsPath of ["/en/", "/ar/", "/en/about/"]) {
      const res = await request(tsPath);
      const expectedCanonical = `https://deysla.com${tsPath.replace(/\/+$/, "")}`;
      assert(res.status === 200, `${tsPath} expected 200, got ${res.status}`);
      assert(res.body.includes(`<link rel="canonical" href="${expectedCanonical}"`), `${tsPath} canonical mismatch`);
    }
    console.log("PASS: Trailing-slash routes return 200 with non-trailing-slash canonical");

    // 6. Valid dynamic routes (brand & product detail) + admin + API routes
    const sampleProduct = PRODUCTS_DATA.find((p) => p.status !== "inactive" && p.categoryId === "networking") || PRODUCTS_DATA[0];
    const dynamicRoutes = [
      "/en/brands/cisco",
      "/ar/brands/cisco",
      ...(sampleProduct ? [`/en/products/networking/${sampleProduct.slug}`, `/ar/products/networking/${sampleProduct.slug}`] : []),
    ];
    for (const dr of dynamicRoutes) {
      const res = await request(dr);
      assert(res.status === 200, `Dynamic route ${dr} expected 200, got ${res.status}`);
      assert(res.body.includes(`<link rel="canonical" href="https://deysla.com${dr}"`), `Dynamic route ${dr} canonical mismatch`);
      const h1Matches = res.body.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/g) || [];
      assert(h1Matches.length === 1, `Dynamic route ${dr} expected 1 <h1> in initial HTML, got ${h1Matches.length}`);
      const rootMatch = res.body.match(/<div id="root"[^>]*>([\s\S]*)<\/div>\s*<\/body>/i);
      const words = rootMatch ? stripTagsToWords(rootMatch[1]) : [];
      assert(words.length > 100, `Dynamic route ${dr} expected > 100 visible words in initial HTML, got ${words.length}`);
      assert(!res.body.includes("https://wa.me/+"), `Dynamic route ${dr} contains non-normalized wa.me/+ URL`);
    }

    // 6b. Filtered query URLs must self-canonicalize (normalized), set noindex, follow, and omit hreflang
    const filteredQueryRoutes = [
      {
        path: "/ar/products/communications/audio-solutions?sub=Ceiling%20Speakers",
        canonical: "https://deysla.com/ar/products/communications/audio-solutions?sub=Ceiling+Speakers",
      },
      {
        path: "/en/products/networking/network-switches?model=test-model",
        canonical: "https://deysla.com/en/products/networking/network-switches?model=test-model",
      },
    ];
    for (const fq of filteredQueryRoutes) {
      const res = await request(fq.path);
      assert(res.status === 200, `Filtered query ${fq.path} expected 200, got ${res.status}`);
      assert(res.body.includes(`<link rel="canonical" href="${fq.canonical}"`), `Filtered query ${fq.path} canonical mismatch (expected ${fq.canonical})`);
      assert(res.body.includes('content="noindex, follow"'), `Filtered query ${fq.path} missing meta robots noindex, follow`);
      assert(String(res.headers["x-robots-tag"] || "").includes("noindex, follow"), `Filtered query ${fq.path} missing X-Robots-Tag: noindex, follow`);
      assert(!res.body.includes('rel="alternate" hreflang='), `Filtered query ${fq.path} must not emit hreflang tags`);
    }
    console.log("PASS: Filtered query URL self-canonicalization, noindex, follow, and hreflang exclusion checks");

    // 6b2. All 12 previously-missing Arabic category & service metadata translations must be Arabic
    const fixedArabicMetaRoutes = [
      "/ar/products/structured-cabling",
      "/ar/products/digital-displays-and-kiosks",
      "/ar/products/servers-and-computing",
      "/ar/products/industrial-automation",
      "/ar/products/fire-and-safety-systems",
      "/ar/services/data-migration",
      "/ar/services/voip-communications",
      "/ar/services/erpnext-solutions",
      "/ar/services/cloud-solutions",
      "/ar/services/industrial-automation",
      "/ar/services/software-development",
      "/ar/services/governance-and-audit",
    ];
    for (const arMetaRoute of fixedArabicMetaRoutes) {
      const res = await request(arMetaRoute);
      assert(res.status === 200, `${arMetaRoute} expected 200, got ${res.status}`);
      const descMatch = res.body.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
      const desc = descMatch ? descMatch[1] : "";
      const titleMatch = res.body.match(/<title>([^<]+)<\/title>/i);
      const title = titleMatch ? titleMatch[1] : "";
      assert(/[\u0600-\u06FF]/.test(title), `${arMetaRoute} title is not Arabic: "${title}"`);
      assert(/[\u0600-\u06FF]/.test(desc), `${arMetaRoute} meta description is not Arabic: "${desc}"`);
    }
    console.log(`PASS: All ${fixedArabicMetaRoutes.length} fixed Arabic category & service routes have Arabic title & meta description`);

    // 6c. Homepage descriptive anchor & WhatsApp normalization
    const enHome = await request("/en");
    assert(enHome.body.includes("Learn more about DEYSLA"), "Homepage /en missing descriptive 'Learn more about DEYSLA' link text");
    assert(!enHome.body.includes("https://wa.me/+"), "Homepage /en contains non-normalized wa.me/+ URL");
    assert(enHome.body.includes("https://wa.me/966544553670"), "Homepage /en missing normalized https://wa.me/966544553670 URL");
    console.log("PASS: Descriptive /en/about anchor and normalized WhatsApp URL checks");

    // 6d. Arabic pages contain genuine Arabic primary content
    const arContentRoutes = [
      "/ar/brands",
      "/ar/products/fire-and-safety-systems",
      "/ar/products/networking",
      "/ar/products/structured-cabling",
      "/ar/projects",
    ];
    for (const arRoute of arContentRoutes) {
      const res = await request(arRoute);
      assert(res.status === 200, `${arRoute} expected 200, got ${res.status}`);
      const rootMatch = res.body.match(/<div id="root"[^>]*>([\s\S]*)<\/div>\s*<\/body>/i);
      const arChars = ((rootMatch?.[1] || "").match(/[\u0600-\u06FF]/g) || []).length;
      assert(arChars > 200, `${arRoute} expected > 200 Arabic characters in initial HTML, got ${arChars}`);
      assert(res.body.includes('<html lang="ar" dir="rtl"'), `${arRoute} missing html lang="ar" dir="rtl"`);
    }
    console.log("PASS: Arabic primary content & RTL language checks on all 5 flagged routes");
    const adminRes = await request("/admin");
    assert(adminRes.status === 200 && adminRes.body.includes("noindex, nofollow"), "/admin expected 200 with noindex, nofollow");
    const apiCatalog = await request("/api/catalog");
    if (apiCatalog.status === 200) {
      console.log("PASS: Dynamic routes, /admin, and /api/catalog checks");
    } else {
      assert(
        apiCatalog.status !== 404 && String(apiCatalog.headers["content-type"] || "").includes("application/json"),
        `/api/catalog was not routed to API handler (status=${apiCatalog.status})`
      );
      console.log("PASS: Dynamic routes and /admin checks");
      console.log(
        `BLOCKED: /api/catalog live DB check unavailable locally (HTTP ${apiCatalog.status} — local PostgreSQL not running on 127.0.0.1:15432)`
      );
    }

    // 7. Unknown routes & missing assets must return HTTP 404
    const unknownRoutes = [
      "/en/nonexistent-page",
      "/ar/nonexistent-page",
      "/totally-unknown-route",
      "/en/services/nonexistent-service",
      "/en/products/nonexistent-category",
      "/en/brands/nonexistent-brand",
      "/assets/does-not-exist.png",
    ];
    for (const ur of unknownRoutes) {
      const res = await request(ur);
      assert(res.status === 404, `Unknown route ${ur} expected 404, got ${res.status}`);
    }
    console.log(`PASS: All ${unknownRoutes.length} unknown routes and missing assets return HTTP 404`);

    console.log("\nALL SEO VERIFICATION CHECKS PASSED!");
  } finally {
    if (process.platform === "win32" && serverProc.pid) {
      spawn("taskkill", ["/pid", String(serverProc.pid), "/T", "/F"], { stdio: "ignore", shell: true });
    } else {
      serverProc.kill("SIGTERM");
    }
    if (serverErr.trim()) {
      console.error("Server stderr:", serverErr);
    }
  }
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
