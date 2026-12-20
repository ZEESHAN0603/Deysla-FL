import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";
import { useCatalog } from "../../context/CatalogContext";
import { useCmsContent } from "../../context/CmsContentContext";
import { resolveSeoMeta } from "../../seo/seoMeta";

function upsertLink(rel: string, href: string, hreflang?: string) {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  const matches = document.head.querySelectorAll<HTMLLinkElement>(selector);
  // Remove any accidental duplicates
  for (let i = 1; i < matches.length; i++) {
    matches[i].remove();
  }
  let el = matches[0] || null;
  if (!el) {
    el = document.createElement("link");
    el.rel = rel;
    if (hreflang) el.hreflang = hreflang;
    document.head.appendChild(el);
  }
  if (el.getAttribute("href") !== href) {
    el.setAttribute("href", href);
  }
}

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function SeoManager() {
  const location = useLocation();
  const { language } = useLanguage();
  const { categories, products, brands } = useCatalog();
  const { services } = useCmsContent();

  useEffect(() => {
    const resolved = resolveSeoMeta(location.pathname, {
      fallbackLang: language,
      search: location.search,
      services,
      categories,
      products,
      brands,
    });

    if (resolved.isAdmin) {
      document.title = resolved.title;
      upsertMeta("name", "robots", resolved.robots);
      document.head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang]').forEach((el) => el.remove());
      return;
    }

    upsertLink("canonical", resolved.canonicalUrl);
    if (resolved.includeHreflang) {
      upsertLink("alternate", resolved.enUrl, "en");
      upsertLink("alternate", resolved.arUrl, "ar");
      upsertLink("alternate", resolved.xDefaultUrl, "x-default");
    } else {
      document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove());
    }

    document.title = resolved.title;
    upsertMeta("name", "description", resolved.description);
    upsertMeta("name", "robots", resolved.robots);
    upsertMeta("property", "og:url", resolved.canonicalUrl);
    upsertMeta("property", "og:title", resolved.title);
    upsertMeta("property", "og:description", resolved.description);
    upsertMeta("property", "og:locale", resolved.ogLocale);
    upsertMeta("name", "twitter:url", resolved.canonicalUrl);
    upsertMeta("name", "twitter:title", resolved.title);
    upsertMeta("name", "twitter:description", resolved.description);
  }, [location.pathname, location.search, language, categories, products, brands, services]);

  return null;
}
