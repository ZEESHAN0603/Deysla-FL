import fs from "fs";
import path from "path";
import React from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { AppShell } from "../src/App";
import { SERVICES_DATA } from "../src/data/services";
import { PRODUCT_CATEGORIES } from "../src/data/productCategories";
import { PRODUCTS_DATA } from "../src/data/products";
import { BRANDS_DATA } from "../src/data/brands";
import { injectSeoIntoHtml } from "../src/seo/htmlInjector";

const DIST_DIR = path.resolve(process.cwd(), "dist");
const TEMPLATE_PATH = path.join(DIST_DIR, "index.html");

function getRoutesToPrerender(): string[] {
  const staticPaths = [
    "",
    "/about",
    "/services",
    "/products",
    "/brands",
    "/projects",
    "/gallery",
    "/careers",
    "/contact",
    "/privacy",
    "/terms",
    "/cookies",
  ];

  const servicePaths = SERVICES_DATA.map((s) => `/services/${s.slug}`);
  const categoryPaths = PRODUCT_CATEGORIES.map((c) => `/products/${c.slug}`);
  const brandPaths = BRANDS_DATA.filter((b) => b.status !== "inactive").map(
    (b) => `/brands/${b.slug}`
  );
  const productPaths = PRODUCTS_DATA.filter(
    (p) => p.status !== "inactive" && p.categoryId && p.slug
  ).map((p) => `/products/${p.categoryId}/${p.slug}`);

  const allSubPaths = Array.from(
    new Set([
      ...staticPaths,
      ...servicePaths,
      ...categoryPaths,
      ...brandPaths,
      ...productPaths,
    ])
  );
  const routes: string[] = [];
  for (const lang of ["en", "ar"] as const) {
    for (const sub of allSubPaths) {
      routes.push(`/${lang}${sub}`);
    }
  }
  return routes;
}

async function run() {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error(`Missing build template at ${TEMPLATE_PATH}. Run "vite build" first.`);
  }

  const templateHtml = fs.readFileSync(TEMPLATE_PATH, "utf-8");
  const routes = getRoutesToPrerender();
  let successCount = 0;

  for (const route of routes) {
    const renderedHtml = renderToString(
      React.createElement(
        StaticRouter,
        { location: route },
        React.createElement(AppShell)
      )
    );

    const finalHtml = injectSeoIntoHtml(templateHtml, route, renderedHtml);
    const outDir = path.join(DIST_DIR, route.replace(/^\/+/, ""));
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "index.html"), finalHtml, "utf-8");
    successCount++;
  }

  console.log(`[Prerender] Successfully pre-rendered ${successCount} localized routes into dist/.`);
}

run().catch((err) => {
  console.error("[Prerender] Failed:", err);
  process.exit(1);
});
