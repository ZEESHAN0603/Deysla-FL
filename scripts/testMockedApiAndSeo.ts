import express from "express";
import http from "http";
import { handleNodeRequest } from "../src/server/nodeBridge";
import { injectSeoIntoHtml } from "../src/seo/htmlInjector";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

const SAMPLE_HTML = `<!doctype html>
<html lang="en" dir="ltr" class="scroll-smooth">
  <head>
    <title>DEYSLA IT Solutions</title>
    <meta name="description" content="Default description" />
    <meta name="robots" content="index, follow" />
    <meta property="og:url" content="https://deysla.com/en" />
    <meta property="og:title" content="DEYSLA IT Solutions" />
    <meta property="og:description" content="Default description" />
    <meta property="og:locale" content="en_US" />
    <meta name="twitter:url" content="https://deysla.com/en" />
    <meta name="twitter:title" content="DEYSLA IT Solutions" />
    <meta name="twitter:description" content="Default description" />
    <link rel="canonical" href="https://deysla.com/en" />
    <link rel="alternate" hreflang="en" href="https://deysla.com/en" />
    <link rel="alternate" hreflang="ar" href="https://deysla.com/ar" />
    <link rel="alternate" hreflang="x-default" href="https://deysla.com/en" />
  </head>
  <body><div id="root"></div></body>
</html>`;

function verifyDynamicHtml(
  html: string,
  expected: {
    lang: "en" | "ar";
    dir: "ltr" | "rtl";
    title: string;
    description: string;
    enUrl: string;
    arUrl: string;
  }
) {
  const canonicalUrl = expected.lang === "ar" ? expected.arUrl : expected.enUrl;

  assert(
    html.includes(`<html lang="${expected.lang}" dir="${expected.dir}"`),
    `[${canonicalUrl}] html lang/dir mismatch`
  );
  assert(
    html.includes(`<title>${expected.title}</title>`),
    `[${canonicalUrl}] title mismatch; expected "${expected.title}"`
  );
  assert(
    html.includes(`<meta name="description" content="${expected.description}" />`),
    `[${canonicalUrl}] meta description mismatch; expected "${expected.description}"`
  );
  assert(
    html.includes(`<link rel="canonical" href="${canonicalUrl}" />`),
    `[${canonicalUrl}] canonical mismatch`
  );
  assert(
    html.includes(`<link rel="alternate" hreflang="en" href="${expected.enUrl}" />`),
    `[${canonicalUrl}] hreflang="en" mismatch`
  );
  assert(
    html.includes(`<link rel="alternate" hreflang="ar" href="${expected.arUrl}" />`),
    `[${canonicalUrl}] hreflang="ar" mismatch`
  );
  assert(
    html.includes(`<link rel="alternate" hreflang="x-default" href="${expected.enUrl}" />`),
    `[${canonicalUrl}] hreflang="x-default" mismatch`
  );
}

async function run() {
  // 1. Isolated Express + handleNodeRequest test with mocked /api/catalog and /api/cms/content
  const app = express();
  const mockCatalogHandler = async () =>
    new Response(
      JSON.stringify({
        success: true,
        products: [
          {
            id: "mock-1",
            slug: "mock-core-switch",
            name: "Mock Core Switch",
            description: "High-density L3 enterprise core switch.",
            categoryId: "networking",
            status: "active",
          },
        ],
        brands: [
          {
            id: "b-mock",
            slug: "mock-oem",
            name: "MockOEM",
            description: "Authorized enterprise networking OEM partner.",
            status: "active",
          },
        ],
        categories: [
          {
            id: "networking",
            slug: "networking",
            name: "Enterprise Networking",
            description: "Switching & routing",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );

  const mockCmsHandler = async () =>
    new Response(
      JSON.stringify({
        success: true,
        services: [
          {
            id: "svc-mock",
            slug: "mock-cloud-audit",
            title: "Mock Cloud Audit",
            shortDescription: "Comprehensive cloud governance and security audit.",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );

  app.get("/api/catalog", (req, res) => handleNodeRequest(req, res, mockCatalogHandler));
  app.get("/api/cms/content", (req, res) => handleNodeRequest(req, res, mockCmsHandler));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as { port: number };

  try {
    const getJson = (path: string) =>
      new Promise<{ status: number; body: any }>((resolve, reject) => {
        http.get(`http://127.0.0.1:${addr.port}${path}`, (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => {
            resolve({
              status: res.statusCode || 0,
              body: JSON.parse(Buffer.concat(chunks).toString("utf-8")),
            });
          });
        }).on("error", reject);
      });

    const catRes = await getJson("/api/catalog");
    assert(catRes.status === 200 && catRes.body.success === true, "Mocked /api/catalog failed");
    assert(catRes.body.products[0].slug === "mock-core-switch", "Mocked /api/catalog payload mismatch");

    const cmsRes = await getJson("/api/cms/content");
    assert(cmsRes.status === 200 && cmsRes.body.success === true, "Mocked /api/cms/content failed");
    assert(cmsRes.body.services[0].slug === "mock-cloud-audit", "Mocked /api/cms/content payload mismatch");

    console.log("PASS: Isolated mocked /api/catalog & /api/cms/content handler tests");

    // 2. Dynamic CMS SEO metadata injection tests for EN & AR products, brands, and services
    const seoCases = [
      {
        path: "/en/products/networking/mock-core-switch",
        lang: "en" as const,
        dir: "ltr" as const,
        title: "Mock Core Switch | Networking | DEYSLA",
        description: "High-density L3 enterprise core switch.",
        enUrl: "https://deysla.com/en/products/networking/mock-core-switch",
        arUrl: "https://deysla.com/ar/products/networking/mock-core-switch",
      },
      {
        path: "/ar/products/networking/mock-core-switch",
        lang: "ar" as const,
        dir: "rtl" as const,
        title: "Mock Core Switch | الشبكات المؤسسية | ديسلا",
        description: "High-density L3 enterprise core switch.",
        enUrl: "https://deysla.com/en/products/networking/mock-core-switch",
        arUrl: "https://deysla.com/ar/products/networking/mock-core-switch",
      },
      {
        path: "/en/brands/mock-oem",
        lang: "en" as const,
        dir: "ltr" as const,
        title: "MockOEM | Authorized DEYSLA Technology Partner",
        description: "Authorized enterprise networking OEM partner.",
        enUrl: "https://deysla.com/en/brands/mock-oem",
        arUrl: "https://deysla.com/ar/brands/mock-oem",
      },
      {
        path: "/ar/brands/mock-oem",
        lang: "ar" as const,
        dir: "rtl" as const,
        title: "MockOEM | شريك تقنية معتمد لدى ديسلا",
        description: "Authorized enterprise networking OEM partner.",
        enUrl: "https://deysla.com/en/brands/mock-oem",
        arUrl: "https://deysla.com/ar/brands/mock-oem",
      },
      {
        path: "/en/services/mock-cloud-audit",
        lang: "en" as const,
        dir: "ltr" as const,
        title: "Mock Cloud Audit | DEYSLA Enterprise Services",
        description: "Comprehensive cloud governance and security audit.",
        enUrl: "https://deysla.com/en/services/mock-cloud-audit",
        arUrl: "https://deysla.com/ar/services/mock-cloud-audit",
      },
      {
        path: "/ar/services/mock-cloud-audit",
        lang: "ar" as const,
        dir: "rtl" as const,
        title: "Mock Cloud Audit | خدمات ديسلا المؤسسية",
        description: "Comprehensive cloud governance and security audit.",
        enUrl: "https://deysla.com/en/services/mock-cloud-audit",
        arUrl: "https://deysla.com/ar/services/mock-cloud-audit",
      },
    ];

    for (const c of seoCases) {
      const html = injectSeoIntoHtml(SAMPLE_HTML, c.path, undefined, {
        categories: catRes.body.categories,
        products: catRes.body.products,
        brands: catRes.body.brands,
        services: cmsRes.body.services,
      });
      verifyDynamicHtml(html, c);
    }

    console.log("PASS: Isolated dynamic CMS SEO metadata injection tests (EN & AR products, brands, services)");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
