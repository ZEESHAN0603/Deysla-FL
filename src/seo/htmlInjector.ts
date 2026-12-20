import { resolveSeoMeta, ResolveSeoOptions } from "./seoMeta";

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function injectSeoIntoHtml(
  templateHtml: string,
  pathname: string,
  renderedBodyHtml?: string,
  options: ResolveSeoOptions = {}
): string {
  const meta = resolveSeoMeta(pathname, options);
  let html = templateHtml;

  // 1. Update <html lang="..." dir="..." class="...">
  html = html.replace(/<html\b[^>]*>/i, () => {
    return `<html lang="${meta.routeLang}" dir="${meta.dir}" class="scroll-smooth ${meta.dir}">`;
  });

  // 2. Update <title>...</title>
  html = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtmlText(meta.title)}</title>`
  );

  // 3. Update meta description & robots
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtmlAttr(meta.description)}" />`
  );
  html = html.replace(
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="robots" content="${escapeHtmlAttr(meta.robots)}" />`
  );

  // 4. Update Open Graph tags
  html = html.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:locale"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:locale" content="${escapeHtmlAttr(meta.ogLocale)}" />`
  );

  // 5. Update Twitter tags
  html = html.replace(
    /<meta\s+name="twitter:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`
  );

  // 6. Update canonical & hreflang links (remove or replace cleanly without duplicates)
  if (!meta.isAdmin) {
    html = html.replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl)}" />`
    );
    if (meta.includeHreflang) {
      html = html.replace(
        /<link\s+rel="alternate"\s+hreflang="en"\s+href="[^"]*"\s*\/?>/i,
        `<link rel="alternate" hreflang="en" href="${escapeHtmlAttr(meta.enUrl)}" />`
      );
      html = html.replace(
        /<link\s+rel="alternate"\s+hreflang="ar"\s+href="[^"]*"\s*\/?>/i,
        `<link rel="alternate" hreflang="ar" href="${escapeHtmlAttr(meta.arUrl)}" />`
      );
      html = html.replace(
        /<link\s+rel="alternate"\s+hreflang="x-default"\s+href="[^"]*"\s*\/?>/i,
        `<link rel="alternate" hreflang="x-default" href="${escapeHtmlAttr(meta.xDefaultUrl)}" />`
      );
    } else {
      // Filtered query states & noindex pages must not emit conflicting hreflang alternates
      html = html.replace(/<link\s+rel="alternate"\s+hreflang="[^"]*"\s+href="[^"]*"\s*\/?>\s*/gi, "");
    }
  } else {
    html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>\s*/gi, "");
    html = html.replace(/<link\s+rel="alternate"\s+hreflang="[^"]*"\s+href="[^"]*"\s*\/?>\s*/gi, "");
  }

  // 7. Update JSON-LD inLanguage
  html = html.replace(
    /"inLanguage":\s*"(?:en|ar)"/i,
    `"inLanguage": "${meta.routeLang}"`
  );

  // 8. Inject pre-rendered React markup into #root if provided
  if (typeof renderedBodyHtml === "string" && renderedBodyHtml.length > 0) {
    html = html.replace(
      /<div id="root"([^>]*)><\/div>/i,
      `<div id="root"$1>${renderedBodyHtml}</div>`
    );
  }

  return html;
}
